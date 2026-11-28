import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({
  handlers: { GET: vi.fn(), POST: vi.fn(async () => new Response(null, { status: 204 })) },
}));
vi.mock("@/lib/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimit: vi.fn() }));

import { handlers } from "@/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { POST } from "./route";

const request = () => new NextRequest("https://app.example/api/auth/callback/credentials", {
  method: "POST",
  headers: { "x-forwarded-for": "forged, 192.0.2.1" },
});
const context = (nextauth: string[]) => ({ params: Promise.resolve({ nextauth }) });

describe("credential callback rate limit", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns a 429 with Retry-After before invoking Auth.js", async () => {
    vi.mocked(consumeRateLimit).mockResolvedValue(false);
    const response = await POST(request(), context(["callback", "credentials"]));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("3600");
    expect(consumeRateLimit).toHaveBeenCalledWith("otp-verify-http-ip:192.0.2.1", 100, 3_600_000);
    expect(handlers.POST).not.toHaveBeenCalled();
  });

  it("passes allowed credential callbacks and other Auth.js operations through", async () => {
    vi.mocked(consumeRateLimit).mockResolvedValue(true);
    expect((await POST(request(), context(["callback", "credentials"]))).status).toBe(204);
    expect((await POST(request(), context(["signout"]))).status).toBe(204);
    expect(consumeRateLimit).toHaveBeenCalledTimes(1);
    expect(handlers.POST).toHaveBeenCalledTimes(2);
  });
});
