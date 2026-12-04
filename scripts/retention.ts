import mongoose from "mongoose";
import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { z } from "zod";
import { loadScriptEnv, getDatabaseEnv } from "../src/lib/env";
import { getRetentionEligibleAt } from "../src/lib/retention";
import { FestSettings } from "../src/models/FestSettings";
import { ChatMessage } from "../src/models/ChatMessage";
import { User } from "../src/models/User";

const anonymizedMessage = "[Message removed after the retention period]";
const daysSchema = z.coerce.number().int().min(0).max(3650);
const booleanSchema = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");

async function main() {
  await loadScriptEnv();
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--execute" && arg !== "--dry-run")) {
    throw new Error("Use no arguments for a dry run or --execute to apply retention.");
  }
  if (args.includes("--execute") && args.includes("--dry-run")) {
    throw new Error("Choose either --execute or --dry-run.");
  }
  const execute = args.includes("--execute");
  const days = daysSchema.parse(process.env.RETENTION_DAYS_AFTER_FEST ?? "30");
  const anonymizeChat = booleanSchema.parse(process.env.RETENTION_ANONYMIZE_CHAT ?? "false");
  const env = getDatabaseEnv();
  await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB });
  try {
    const settings = await FestSettings.findById("fest")
      .select("endDate timezone")
      .lean<{ endDate: Date; timezone: string }>();
    if (!settings?.endDate || !settings.timezone) {
      throw new Error("Fest end date and timezone are required for retention.");
    }
    const eligibleAt = getRetentionEligibleAt(settings.endDate, settings.timezone, days);
    const eligible = Date.now() >= eligibleAt.getTime();
    const userQuery = {
      $or: [
        { idDocKey: { $exists: true, $ne: null } },
        { phone: { $exists: true, $ne: null } },
        { emergencyContact: { $exists: true, $ne: null } },
      ],
    };
    const messageQuery = {
      createdAt: { $lt: eligibleAt },
      body: { $ne: anonymizedMessage },
    };
    const [idDocuments, phoneNumbers, emergencyContacts, chatMessages] = eligible
      ? await Promise.all([
          User.countDocuments({ idDocKey: { $exists: true, $ne: null } }),
          User.countDocuments({ phone: { $exists: true, $ne: null } }),
          User.countDocuments({ emergencyContact: { $exists: true, $ne: null } }),
          anonymizeChat ? ChatMessage.countDocuments(messageQuery) : Promise.resolve(0),
        ])
      : [0, 0, 0, 0];

    console.log(
      JSON.stringify({
        dryRun: !execute,
        eligibleAt: eligibleAt.toISOString(),
        eligible,
        idDocuments,
        phoneNumbers,
        emergencyContacts,
        chatMessages,
        chatAnonymizationEnabled: anonymizeChat,
      }),
    );

    if (!execute || !eligible) return;

    const aws = z
      .object({
        APP_AWS_REGION: z.string().min(1),
        S3_BUCKET_UPLOADS: z.string().min(1),
      })
      .parse(process.env);
    const s3 = new S3Client({ region: aws.APP_AWS_REGION });
    const idDocumentKey = (userId: string, key: string) =>
      z
        .string()
        .regex(new RegExp(`^uploads/${userId}/[a-f0-9-]{36}$`))
        .parse(key);
    let deletedIdDocuments = 0;
    let clearedPhoneNumbers = 0;
    let clearedEmergencyContacts = 0;

    const cursor = User.find(userQuery).select("+idDocKey phone emergencyContact").lean().cursor();
    for await (const user of cursor) {
      const userId = String(user._id);
      if (user.idDocKey) {
        const key = idDocumentKey(userId, user.idDocKey);
        await s3.send(new DeleteObjectCommand({ Bucket: aws.S3_BUCKET_UPLOADS, Key: key }));
        const result = await User.updateOne(
          { _id: user._id, idDocKey: user.idDocKey },
          { $unset: { idDocKey: 1 } },
        );
        deletedIdDocuments += result.modifiedCount;
      }

      if (user.phone) {
        const result = await User.updateOne(
          { _id: user._id, phone: user.phone },
          { $unset: { phone: 1 } },
        );
        clearedPhoneNumbers += result.modifiedCount;
      }
      if (user.emergencyContact) {
        const result = await User.updateOne(
          { _id: user._id, emergencyContact: user.emergencyContact },
          { $unset: { emergencyContact: 1 } },
        );
        clearedEmergencyContacts += result.modifiedCount;
      }
    }

    let anonymizedMessages = 0;
    if (anonymizeChat) {
      const result = await ChatMessage.updateMany(messageQuery, {
        $set: { body: anonymizedMessage },
      });
      anonymizedMessages = result.modifiedCount;
    }
    console.log(
      JSON.stringify({
        dryRun: false,
        eligible: true,
        deletedIdDocuments,
        clearedPhoneNumbers,
        clearedEmergencyContacts,
        anonymizedMessages,
      }),
    );
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  const errorType = error instanceof Error ? error.name : "UnknownError";
  console.error(JSON.stringify({ error: "retention_failed", errorType }));
  process.exitCode = 1;
});
