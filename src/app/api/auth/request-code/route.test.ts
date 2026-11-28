import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/otp", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/otp")>();
  return { ...actual, requestOtp: vi.fn() };
});
vi.mock("@/server/staff", () => ({ StaffError: class StaffError extends Error {} }));

import { OtpRequestRateLimitError, requestOtp } from "@/server/otp";
import { POST } from "./route";

function request(body: string, origin = "https://app.example") {
  return new Request("https://app.example/api/auth/request-code", {
    method: "POST",
    headers: { origin, "content-type": "application/json", "x-forwarded-for": "forged, 192.0.2.1" },
    body,
  });
}

describe("OTP request endpoint", () => {
  beforeEach(() => vi.resetAllMocks());

  it("reports rate limits without attempting to send another code", async () => {
    vi.mocked(requestOtp).mockRejectedValue(new OtpRequestRateLimitError());
    const response = await POST(request(JSON.stringify({ email: " Test@Example.com " })));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("3600");
    expect(requestOtp).toHaveBeenCalledWith("test@example.com", "192.0.2.1");
  });

  it("accepts valid requests without caching the response", async () => {
    const response = await POST(request(JSON.stringify({ email: "test@example.com" })));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ email: "test@example.com" });
  });

  it("rejects malformed or cross-origin requests", async () => {
    expect((await POST(request("{}"))).status).toBe(400);
    expect((await POST(request("not-json"))).status).toBe(400);
    expect((await POST(request("{}", "https://other.example"))).status).toBe(403);
    expect(requestOtp).not.toHaveBeenCalled();
  });
});
