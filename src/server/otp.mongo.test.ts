import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/server/email", () => ({ sendOtpEmail: vi.fn(async () => {}) }));
import { sendOtpEmail } from "@/server/email";
import { OtpRequestRateLimitError, requestOtp, verifyOtp } from "@/server/otp";
import { OtpCode } from "@/models/OtpCode";

const uri = process.env.MONGO_TEST_URI;
describe.runIf(Boolean(uri))("OTP with MongoDB", () => {
  const emails: string[] = [];
  const address = () => {
    const email = `otp-${randomUUID()}@example.test`;
    emails.push(email);
    return email;
  };
  beforeAll(() => {
    vi.stubEnv("MONGODB_URI", uri!);
    vi.stubEnv("MONGODB_DB", "aarohan_otp_integration_test");
    vi.stubEnv("APP_URL", "http://localhost:3000");
    vi.stubEnv("FEST_NAME", "Aarohan26");
    vi.stubEnv("FEST_TIMEZONE", "Asia/Kolkata");
    vi.stubEnv("FEST_START_DATE", "2026-12-01");
    vi.stubEnv("FEST_END_DATE", "2026-12-03");
    vi.stubEnv("AUTH_SECRET", "test-only-auth-secret-at-least-32-characters");
    vi.stubEnv("OTP_TTL_MINUTES", "10");
  });
  afterAll(async () => {
    await OtpCode.deleteMany({ email: { $in: emails } });
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });
  it("persists only the hash and consumes a code atomically once", async () => {
    const email = address();
    const ip = randomUUID();
    await requestOtp(email, ip);
    const call = vi.mocked(sendOtpEmail).mock.lastCall!;
    const code = call[1];
    const row = await OtpCode.findOne({ email }).select("+codeHash").lean();
    expect(row.codeHash).not.toContain(code);
    const results = await Promise.all([verifyOtp(email, code, ip), verifyOtp(email, code, ip)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await verifyOtp(email, code, ip)).toBeNull();
  });
  it("blocks further verification and resends after five incorrect attempts", async () => {
    const email = address();
    const ip = randomUUID();
    await requestOtp(email, ip);
    const code = vi.mocked(sendOtpEmail).mock.lastCall![1];
    const wrong = code === "000000" ? "999999" : "000000";
    for (let i = 0; i < 5; i++) expect(await verifyOtp(email, wrong, ip)).toBeNull();
    expect(await verifyOtp(email, code, ip)).toBeNull();
    await OtpCode.updateOne({ email }, { $set: { sentAt: new Date(Date.now() - 31_000) } });
    const calls = vi.mocked(sendOtpEmail).mock.calls.length;
    await requestOtp(email, ip);
    expect(vi.mocked(sendOtpEmail).mock.calls).toHaveLength(calls);
  });
  it("reports an email request limit without sending an extra code", async () => {
    const email = address();
    const ip = randomUUID();
    for (let i = 0; i < 5; i++) await requestOtp(email, ip);
    const calls = vi.mocked(sendOtpEmail).mock.calls.length;
    await expect(requestOtp(email, ip)).rejects.toBeInstanceOf(OtpRequestRateLimitError);
    expect(vi.mocked(sendOtpEmail).mock.calls).toHaveLength(calls);
  });
});
