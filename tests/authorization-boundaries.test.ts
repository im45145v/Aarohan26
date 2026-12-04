import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ getServerEnv: () => ({ CRON_SECRET: "test-secret" }) }));
vi.mock("@/server/current-user", () => ({ currentUser: vi.fn() }));
vi.mock("@/server/staff", () => ({
  StaffError: class StaffError extends Error {},
  exportStaffCsv: vi.fn(),
}));

import { isAuthorizedCron } from "@/server/cron-auth";
import { POST as exportPost } from "@/app/api/staff/export/route";

describe("non-session authorization boundaries", () => {
  it("requires the cron secret", () => {
    const request = (secret?: string) => new Request("https://app.example/api/cron", {
      headers: secret ? { "x-cron-secret": secret } : {},
    });
    expect(isAuthorizedCron(request())).toBe(false);
    expect(isAuthorizedCron(request("wrong"))).toBe(false);
    expect(isAuthorizedCron(request("test-secret"))).toBe(true);
  });

  it("keeps POST export disabled", async () => {
    const response = await exportPost(new Request("https://app.example/api/staff/export", {
      method: "POST", headers: { origin: "https://app.example" },
    }));
    expect(response.status).toBe(405);
  });
});
