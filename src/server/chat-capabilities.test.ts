import { describe, expect, it } from "vitest";
import { subscribeCapabilities } from "./chat-capabilities";

const participant = { id: "000000000000000000000001", roles: [] };
const memberChannel = "000000000000000000000002";
const otherChannel = "000000000000000000000003";
const pocChannel = "000000000000000000000004";

describe("chat capabilities", () => {
  it("only grants subscribe for current memberships and the user's own inbox", () => {
    expect(subscribeCapabilities(participant, [
      { id: memberChannel, resource: { kind: "event", eventId: "e", isMember: true } },
      { id: otherChannel, resource: { kind: "event", eventId: "other", isMember: false } },
      { id: pocChannel, resource: { kind: "poc" } },
    ])).toEqual({
      [`user:${participant.id}`]: ["subscribe"],
      [`chat:${memberChannel}`]: ["subscribe"],
    });
  });

  it("rejects malformed or wildcard identities instead of widening permissions", () => {
    expect(() => subscribeCapabilities({ ...participant, id: "*" }, [])).toThrow();
    expect(() => subscribeCapabilities(participant, [
      { id: "*", resource: { kind: "announcements" } },
    ])).toThrow();
  });
});
