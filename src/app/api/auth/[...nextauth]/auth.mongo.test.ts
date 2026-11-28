import { createHash, createHmac, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connectDb } from "@/lib/db";
import { OtpCode } from "@/models/OtpCode";
import { RateLimit } from "@/models/RateLimit";

const uri = process.env.MONGO_TEST_URI;
const secret = "test-only-auth-secret-at-least-32-characters";
const ip = "192.0.2.1";

describe.runIf(Boolean(uri))("Auth.js credentials HTTP flow", () => {
  const database = `aarohan_auth_http_test_${randomUUID().replaceAll("-", "")}`;
  let authRoute: typeof import("./route");

  beforeAll(async () => {
    vi.stubEnv("MONGODB_URI", uri!);
    vi.stubEnv("MONGODB_DB", database);
    vi.stubEnv("APP_URL", "http://localhost:3000");
    vi.stubEnv("FEST_NAME", "Aarohan26");
    vi.stubEnv("FEST_TIMEZONE", "Asia/Kolkata");
    vi.stubEnv("FEST_START_DATE", "2026-12-01");
    vi.stubEnv("FEST_END_DATE", "2026-12-03");
    vi.stubEnv("AUTH_SECRET", secret);
    vi.stubEnv("AUTH_TRUST_HOST", "true");
    await connectDb();
    authRoute = await import("./route");
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });

  it("accepts a valid code through Auth.js and issues a session cookie", async () => {
    const email = `auth-${randomUUID()}@example.test`;
    const code = "123456";
    await OtpCode.create({
      email, codeHash: createHmac("sha256", secret).update(`${email}\0${code}`).digest("hex"),
      sentAt: new Date(), expiresAt: new Date(Date.now() + 600_000), attempts: 0,
    });
    const csrfResponse = await authRoute.GET(new NextRequest("http://localhost:3000/api/auth/csrf"));
    const { csrfToken } = await csrfResponse.json() as { csrfToken: string };
    const cookie = csrfResponse.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
    const callback = await authRoute.POST(new NextRequest("http://localhost:3000/api/auth/callback/credentials", {
      method: "POST",
      headers: {
        cookie, "content-type": "application/x-www-form-urlencoded",
        "x-auth-return-redirect": "1", "x-forwarded-for": ip,
      },
      body: new URLSearchParams({ email, code, csrfToken, callbackUrl: "http://localhost:3000/welcome" }),
    }), { params: Promise.resolve({ nextauth: ["callback", "credentials"] }) });
    expect(callback.status).toBe(200);
    expect((await callback.json() as { url: string }).url).toBe("http://localhost:3000/welcome");
    expect(callback.headers.getSetCookie().some((value) => value.startsWith("authjs.session-token="))).toBe(true);
    expect((await OtpCode.findOne({ email }).lean())?.usedAt).toBeTruthy();
  });

  it("returns 429 before checking credentials once the HTTP bucket is exhausted", async () => {
    const bucket = Math.floor(Date.now() / 3_600_000);
    const id = createHash("sha256").update(`otp-verify-http-ip:${ip}:${bucket}`).digest("hex");
    await RateLimit.updateOne(
      { _id: id },
      { $set: { count: 100, expiresAt: new Date((bucket + 1) * 3_600_000) } },
      { upsert: true },
    );
    const response = await authRoute.POST(new NextRequest("http://localhost:3000/api/auth/callback/credentials", {
      method: "POST", headers: { "x-forwarded-for": ip },
    }), { params: Promise.resolve({ nextauth: ["callback", "credentials"] }) });
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("3600");
  });
});
