import { createHmac, randomInt } from "node:crypto";
import { z } from "zod";
import { connectDb } from "@/lib/db";
import { getAuthEnv } from "@/lib/env";
import { consumeRateLimit } from "@/lib/rate-limit";
import { OtpCode } from "@/models/OtpCode";
import { sendOtpEmail } from "@/server/email";

export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const credentialsSchema = z.object({
  email: emailSchema,
  code: z.string().regex(/^\d{6}$/),
});
export const hashCode = (secret: string, email: string, code: string) =>
  createHmac("sha256", secret).update(`${email}\0${code}`).digest("hex");

export class OtpRequestRateLimitError extends Error {
  constructor() {
    super("Too many code requests. Please try again later.");
  }
}

export async function requestOtp(emailInput: unknown, ip: string): Promise<void> {
  const email = emailSchema.parse(emailInput);
  const env = getAuthEnv();
  await connectDb();
  await OtpCode.init();
  const [emailAllowed, ipAllowed] = await Promise.all([
    consumeRateLimit(`otp-request-email:${email}`, 5, 60 * 60_000),
    consumeRateLimit(`otp-request-ip:${ip}`, 30, 60 * 60_000),
  ]);
  if (!emailAllowed || !ipAllowed) throw new OtpRequestRateLimitError();
  const now = new Date();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const codeHash = hashCode(env.AUTH_SECRET, email, code);
  let issued;
  try {
    issued = await OtpCode.findOneAndUpdate(
      {
        email,
        $and: [
          {
            $or: [
              { sentAt: { $lte: new Date(now.getTime() - 30_000) } },
              { sentAt: { $exists: false } },
            ],
          },
          {
            $or: [
              { attempts: { $lt: 5 } },
              { expiresAt: { $lte: now } },
              { attempts: { $exists: false } },
            ],
          },
        ],
      },
      {
        $set: {
          codeHash,
          sentAt: now,
          expiresAt: new Date(now.getTime() + env.OTP_TTL_MINUTES * 60_000),
          attempts: 0,
          ip,
        },
        $unset: { usedAt: 1 },
      },
      { upsert: true, returnDocument: "after" },
    );
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000)
      return;
    throw error;
  }
  try {
    await sendOtpEmail(email, code, env.OTP_TTL_MINUTES);
  } catch (error) {
    await OtpCode.deleteOne({ _id: issued._id, codeHash });
    throw error;
  }
}

/** The attempt increment and successful consumption are conditional atomic writes. */
export async function verifyOtp(
  emailInput: unknown,
  codeInput: unknown,
  ip: string,
): Promise<string | null> {
  const parsed = credentialsSchema.safeParse({ email: emailInput, code: codeInput });
  if (!parsed.success) return null;
  const { email, code } = parsed.data;
  const env = getAuthEnv();
  await connectDb();
  const allowed = await consumeRateLimit(`otp-verify-ip:${ip}`, 100, 60 * 60_000);
  if (!allowed) return null;
  const now = new Date();
  const attempted = await OtpCode.findOneAndUpdate(
    { email, expiresAt: { $gt: now }, usedAt: { $exists: false }, attempts: { $lt: 5 } },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  );
  if (!attempted) return null;
  const consumed = await OtpCode.findOneAndUpdate(
    {
      _id: attempted._id,
      codeHash: hashCode(env.AUTH_SECRET, email, code),
      expiresAt: { $gt: now },
      usedAt: { $exists: false },
      attempts: { $lte: 5 },
    },
    { $set: { usedAt: now } },
    { returnDocument: "after" },
  );
  return consumed ? email : null;
}
