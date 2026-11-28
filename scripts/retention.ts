import mongoose from "mongoose";
import { z } from "zod";
import { loadScriptEnv, getDatabaseEnv } from "../src/lib/env";
import { nextDate, startOfZonedDay } from "../src/lib/time";
import { FestSettings } from "../src/models/FestSettings";
import { User } from "../src/models/User";

async function main() {
  await loadScriptEnv();
  const days = z.coerce.number().int().min(0).max(3650)
    .parse(process.env.RETENTION_DAYS_AFTER_FEST ?? "30");
  const env = getDatabaseEnv();
  await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB });
  try {
    const settings = await FestSettings.findById("fest").select("endDate timezone")
      .lean<{ endDate: Date; timezone: string }>();
    if (!settings?.endDate || !settings.timezone) {
      throw new Error("Fest end date and timezone are required for retention.");
    }
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: settings.timezone, year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(settings.endDate);
    const part = (type: string) => parts.find((value) => value.type === type)?.value;
    const lastDay = `${part("year")}-${part("month")}-${part("day")}`;
    const eligibleAt = new Date(startOfZonedDay(nextDate(lastDay), settings.timezone).getTime() + days * 86_400_000);
    const eligible = Date.now() >= eligibleAt.getTime();
    const [idDocuments, profiles] = eligible ? await Promise.all([
      User.countDocuments({ idDocKey: { $exists: true, $ne: null } }),
      User.countDocuments({ $or: [{ phone: { $exists: true, $ne: null } }, { emergencyContact: { $exists: true, $ne: null } }] }),
    ]) : [0, 0];
    console.log(JSON.stringify({ dryRun: true, eligibleAt: eligibleAt.toISOString(), eligible, idDocuments, profiles }));
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv.includes("--execute")) {
  console.error("Retention execution is disabled until concurrent updates and storage failures are handled safely.");
  process.exitCode = 1;
} else {
  main().catch(() => {
    console.error("Retention dry run failed; check the database and fest settings. No data was changed.");
    process.exitCode = 1;
  });
}
