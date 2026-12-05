import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ getServerEnv: vi.fn() }));
vi.mock("@/models/Event", () => ({ Event: { exists: vi.fn() } }));
vi.mock("@/server/messaging", () => ({ publishRealtime: vi.fn() }));

import { getServerEnv } from "@/lib/env";
import { Event } from "@/models/Event";
import { publishRealtime } from "@/server/messaging";
import { publishScoreUpdate } from "./score-realtime";

describe("public score updates", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getServerEnv).mockReturnValue({ NEXT_PUBLIC_DEMO: false } as ReturnType<typeof getServerEnv>);
  });

  it("publishes only an empty invalidation for visible non-demo events", async () => {
    vi.mocked(Event.exists).mockResolvedValue({ _id: "event" });
    await publishScoreUpdate("event");
    expect(Event.exists).toHaveBeenCalledWith({
      _id: "event", status: { $in: ["open", "closed"] }, isDemo: { $ne: true },
    });
    expect(vi.mocked(publishRealtime).mock.calls).toEqual([
      ["scores:live", "score.update", {}],
      ["scores:event:event", "score.update", {}],
    ]);
  });

  it("does not publish for events outside the public visibility filter", async () => {
    vi.mocked(Event.exists).mockResolvedValue(null);
    await publishScoreUpdate("hidden");
    expect(publishRealtime).not.toHaveBeenCalled();
  });

  it("allows demo events only when demo visibility is enabled", async () => {
    vi.mocked(getServerEnv).mockReturnValue({ NEXT_PUBLIC_DEMO: true } as ReturnType<typeof getServerEnv>);
    vi.mocked(Event.exists).mockResolvedValue({ _id: "demo" });
    await publishScoreUpdate("demo");
    expect(Event.exists).toHaveBeenCalledWith({
      _id: "demo", status: { $in: ["open", "closed"] },
    });
  });
});