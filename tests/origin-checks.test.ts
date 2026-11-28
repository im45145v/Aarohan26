import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/current-user", () => ({ currentUser: vi.fn() }));
vi.mock("@/server/checkin", () => ({ CheckinError: class CheckinError extends Error {}, syncScans: vi.fn() }));
vi.mock("@/server/messaging", () => ({
  ChatRateLimitError: class ChatRateLimitError extends Error {},
  NudgeError: class NudgeError extends Error {},
  createAnnouncement: vi.fn(), getReadableChannel: vi.fn(), markChatRead: vi.fn(),
  markNotificationRead: vi.fn(), moderateChat: vi.fn(), postChatMessage: vi.fn(),
  reportChatMessage: vi.fn(), sendPocNudge: vi.fn(),
}));
vi.mock("@/server/payments/checkout", () => ({
  checkoutErrorStatus: vi.fn(), createCheckout: vi.fn(), verifyCheckoutHint: vi.fn(),
}));
vi.mock("@/server/payments/settlement", () => ({ refundOrder: vi.fn(), reconcileGatewayOrder: vi.fn() }));

import { POST as checkout } from "@/app/api/checkout/route";
import { POST as verify } from "@/app/api/orders/[id]/verify/route";
import { POST as refund } from "@/app/api/orders/[id]/refund/route";
import { POST as reconcile } from "@/app/api/orders/[id]/reconcile/route";
import { POST as scan } from "@/app/api/scan/sync/route";
import { POST as star } from "@/app/api/stars/route";
import { POST as subscribe, DELETE as unsubscribe } from "@/app/api/push/subscriptions/route";
import { POST as nudge } from "@/app/api/poc/nudge/route";
import { POST as message } from "@/app/api/chat/[channelId]/messages/route";
import { POST as chatRead } from "@/app/api/chat/[channelId]/read/route";
import { POST as moderate } from "@/app/api/chat/moderation/route";
import { POST as inboxRead } from "@/app/api/inbox/[id]/read/route";
import { POST as announce } from "@/app/api/staff/announcements/route";
import { POST as testAnnouncement } from "@/app/api/staff/announcements/test/route";
import { currentUser } from "@/server/current-user";

const order = { params: Promise.resolve({ id: "111111111111111111111111" }) };
const channel = { params: Promise.resolve({ channelId: "111111111111111111111111" }) };
const routes: [string, (request: Request) => Promise<Response>][] = [
  ["checkout", checkout],
  ["verify", (request) => verify(request, order)],
  ["refund", (request) => refund(request, order)],
  ["reconcile", (request) => reconcile(request, order)],
  ["scan", scan],
  ["star", star],
  ["subscribe", subscribe],
  ["unsubscribe", unsubscribe],
  ["nudge", nudge],
  ["chat message", (request) => message(request, channel)],
  ["chat read", (request) => chatRead(request, channel)],
  ["moderation", moderate],
  ["inbox read", (request) => inboxRead(request, order)],
  ["announcement", announce],
  ["test announcement", testAnnouncement],
];

describe("authenticated mutation origins", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(currentUser).mockResolvedValue(null);
  });

  it.each(routes)("rejects cross-origin %s before accessing the session", async (_name, handler) => {
    const request = new Request("https://app.example/api", {
      method: "POST",
      headers: { origin: "https://other.example" },
      body: "{}",
    });
    expect((await handler(request)).status).toBe(403);
    expect(currentUser).not.toHaveBeenCalled();
  });

  it.each(routes)("preserves same-origin authentication for %s", async (_name, handler) => {
    const request = new Request("https://app.example/api", {
      method: "POST",
      headers: { origin: "https://app.example" },
      body: "{}",
    });
    expect((await handler(request)).status).toBe(401);
  });
});
