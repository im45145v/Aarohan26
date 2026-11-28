import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/current-user", () => ({ currentUser: vi.fn() }));
vi.mock("@/server/messaging", () => ({
  NudgeError: class NudgeError extends Error {
    constructor(message: string, public readonly status: number) { super(message); }
  },
  ChatRateLimitError: class ChatRateLimitError extends Error {},
  sendPocNudge: vi.fn(),
  postChatMessage: vi.fn(),
  getReadableChannel: vi.fn(),
}));
vi.mock("@/server/checkin", () => ({
  CheckinError: class CheckinError extends Error {
    constructor(message: string, public readonly status: number) { super(message); }
  },
  syncScans: vi.fn(),
}));

import { currentUser } from "@/server/current-user";
import { ChatRateLimitError, NudgeError, postChatMessage, sendPocNudge } from "@/server/messaging";
import { CheckinError, syncScans } from "@/server/checkin";
import { POST as chat } from "@/app/api/chat/[channelId]/messages/route";
import { POST as nudge } from "@/app/api/poc/nudge/route";
import { POST as scan } from "@/app/api/scan/sync/route";

const request = () => new Request("https://app.example/", { method: "POST", body: "{}" });

describe("rate-limited route responses", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(currentUser).mockResolvedValue({ id: "user", roles: [{ role: "participant" }] });
  });

  it("includes Retry-After for chat, scan sync and nudge throttling", async () => {
    vi.mocked(postChatMessage).mockRejectedValue(new ChatRateLimitError());
    vi.mocked(syncScans).mockRejectedValue(new CheckinError("Try later.", 429));
    vi.mocked(sendPocNudge).mockRejectedValue(new NudgeError("Try later.", 429));
    const responses = [
      await chat(request(), { params: Promise.resolve({ channelId: "channel" }) }),
      await scan(request()),
      await nudge(request()),
    ];
    expect(responses.map((response) => response.status)).toEqual([429, 429, 429]);
    expect(responses.map((response) => response.headers.get("Retry-After"))).toEqual(["10", "60", "21600"]);
  });
});
