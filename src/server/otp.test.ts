import { beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  data: null as null | {
    _id: string;
    email: string;
    codeHash: string;
    expiresAt: Date;
    attempts: number;
    usedAt?: Date;
  },
}));
vi.mock("@/lib/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/lib/env", () => ({
  getAuthEnv: () => ({ AUTH_SECRET: "a".repeat(32), OTP_TTL_MINUTES: 10 }),
}));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimit: vi.fn(async () => true) }));
vi.mock("@/server/email", () => ({ sendOtpEmail: vi.fn(async () => {}) }));
vi.mock("@/models/OtpCode", () => ({
  OtpCode: {
    findOneAndUpdate: vi.fn(
      async (
        query: Record<string, unknown>,
        update: { $inc?: unknown; $set?: { usedAt: Date } },
      ) => {
        const row = fixtures.data;
        if (!row || row.usedAt || row.expiresAt <= new Date()) return null;
        if (update.$inc) {
          if (row.email !== query.email || row.attempts >= 5) return null;
          row.attempts++;
          return { ...row };
        }
        if (query._id !== row._id || query.codeHash !== row.codeHash || row.attempts > 5)
          return null;
        row.usedAt = update.$set?.usedAt;
        return { ...row };
      },
    ),
  },
}));
import { hashCode, verifyOtp } from "./otp";

describe("OTP verification", () => {
  const email = "test@example.com";
  beforeEach(() => {
    fixtures.data = {
      _id: "one",
      email,
      codeHash: hashCode("a".repeat(32), email, "123456"),
      expiresAt: new Date(Date.now() + 60_000),
      attempts: 0,
    };
  });
  it("blocks the sixth attempt, including a correct code, after five failures", async () => {
    for (let i = 0; i < 5; i++) expect(await verifyOtp(email, "000000", "ip")).toBeNull();
    expect(await verifyOtp(email, "123456", "ip")).toBeNull();
    expect(fixtures.data?.attempts).toBe(5);
  });
  it("accepts a correct code once, including on the fifth attempt", async () => {
    for (let i = 0; i < 4; i++) await verifyOtp(email, "000000", "ip");
    expect(await verifyOtp(email, "123456", "ip")).toBe(email);
    expect(await verifyOtp(email, "123456", "ip")).toBeNull();
  });
  it("rejects expired and malformed codes", async () => {
    fixtures.data!.expiresAt = new Date(Date.now() - 1);
    expect(await verifyOtp(email, "123456", "ip")).toBeNull();
    expect(await verifyOtp(email, "12", "ip")).toBeNull();
  });
});
