import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/current-user", () => ({ currentUser: vi.fn() }));
vi.mock("@/lib/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimit: vi.fn() }));
vi.mock("@/server/payments/checkout", () => ({
  createCheckout: vi.fn(),
  checkoutErrorStatus: vi.fn(),
}));

import { currentUser } from "@/server/current-user";
import { consumeRateLimit } from "@/lib/rate-limit";
import { createCheckout } from "@/server/payments/checkout";
import { POST } from "./route";

describe("checkout rate limiting", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(currentUser).mockResolvedValue({ id: "user", roles: [{ role: "participant" }] });
  });

  it("rejects excess attempts before creating an order and supplies Retry-After", async () => {
    vi.mocked(consumeRateLimit).mockResolvedValue(false);
    const response = await POST(new Request("https://app.example/api/checkout", {
      method: "POST", body: JSON.stringify({ registrationId: "example" }),
    }));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(createCheckout).not.toHaveBeenCalled();
  });
});
