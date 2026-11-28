import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/current-user", () => ({ currentUser: vi.fn() }));
vi.mock("@/lib/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimit: vi.fn() }));
vi.mock("@/server/uploads", () => ({ createUpload: vi.fn() }));
vi.mock("@/server/staff", () => ({ StaffError: class StaffError extends Error {} }));

import { currentUser } from "@/server/current-user";
import { consumeRateLimit } from "@/lib/rate-limit";
import { createUpload } from "@/server/uploads";
import { POST } from "./route";

const request = (origin = "https://app.example") => new Request("https://app.example/api/uploads", {
  method: "POST",
  headers: { origin, "content-type": "application/json" },
  body: JSON.stringify({ type: "image/png", size: 10, checksum: "test" }),
});

describe("upload URL route", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(currentUser).mockResolvedValue({ id: "user", roles: [{ role: "participant" }] });
  });

  it("limits signed-in users before generating a URL", async () => {
    vi.mocked(consumeRateLimit).mockResolvedValue(false);
    const response = await POST(request());
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(consumeRateLimit).toHaveBeenCalledWith("upload-url:user", 10, 60_000);
    expect(createUpload).not.toHaveBeenCalled();
  });

  it("returns an uncached signed URL when allowed", async () => {
    vi.mocked(consumeRateLimit).mockResolvedValue(true);
    vi.mocked(createUpload).mockResolvedValue({ key: "key", url: "https://example.test/upload" });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ key: "key", url: "https://example.test/upload" });
  });

  it("rejects cross-origin and signed-out requests before signing", async () => {
    expect((await POST(request("https://other.example"))).status).toBe(403);
    vi.mocked(currentUser).mockResolvedValue(null);
    expect((await POST(request())).status).toBe(401);
    expect(createUpload).not.toHaveBeenCalled();
  });
});
