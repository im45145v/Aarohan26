import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), reconcile: vi.fn() }));
vi.mock("@/server/cron-auth", () => ({ isAuthorizedCron: mocks.authorize }));
vi.mock("@/server/payments/settlement", () => ({ reconcilePendingOrders: mocks.reconcile }));
import { POST } from "./route";

describe("reconciliation cron response", () => {
  beforeEach(() => {
    mocks.authorize.mockReturnValue(true);
    mocks.reconcile.mockReset();
  });

  it("reports incomplete reconciliation as unavailable", async () => {
    mocks.reconcile.mockResolvedValue({
      checked: 1, captured: 0, failed: 0, refundsRetried: 0,
      missingRegistrations: 0, lookupErrors: 1, refundErrors: 0,
    });
    expect((await POST(new Request("https://example.test/api/cron/reconcile", { method: "POST" }))).status).toBe(503);
  });

  it("returns success when reconciliation has no errors or mismatches", async () => {
    mocks.reconcile.mockResolvedValue({
      checked: 1, captured: 0, failed: 0, refundsRetried: 0,
      missingRegistrations: 0, lookupErrors: 0, refundErrors: 0,
    });
    expect((await POST(new Request("https://example.test/api/cron/reconcile", { method: "POST" }))).status).toBe(200);
  });
});
