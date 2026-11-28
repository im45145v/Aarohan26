import { describe, expect, it } from "vitest";
import { extractTicketToken, hashTicketToken, resolveManifestScan, type ManifestEntry } from "./checkin";

const ticket: ManifestEntry = {
  registrationId: "registration-a",
  eventId: "event-a",
  eventTitle: "Football",
  tokenHash: "a".repeat(64),
  shortCode: "ABC-234",
  displayName: "Attendee",
  college: "Ranchi",
  status: "confirmed",
};

describe("offline ticket and scan rules", () => {
  it("accepts only opaque A26 ticket strings", () => {
    expect(extractTicketToken("A26:abcDEF0123456789_-XYZ1")).toBe("abcDEF0123456789_-XYZ1");
    expect(extractTicketToken("A26:short")).toBeNull();
    expect(extractTicketToken("A26:abcDEF0123456789_-XYZ1@example.test")).toBeNull();
    expect(extractTicketToken("https://example.com/?email=someone@example.com")).toBeNull();
  });
  it("hashes the opaque token for scanner manifests instead of storing the raw value", async () => {
    const token = "abcDEF0123456789_-XYZ1";
    const hash = await hashTicketToken(token);
    expect(hash).toMatch(/^[a-f\d]{64}$/);
    expect(hash).not.toContain(token);
  });
  it("classifies valid, duplicate, wrong-event, void, and unknown tokens", () => {
    expect(resolveManifestScan(ticket.tokenHash, [ticket], [], "event-a").kind).toBe("valid");
    expect(resolveManifestScan(ticket.tokenHash, [{ ...ticket, checkedInAt: "2026-11-28T12:00:00Z" }], [], "event-a").kind).toBe("duplicate");
    expect(resolveManifestScan(ticket.tokenHash, [ticket], [], "event-b").kind).toBe("wrong_event");
    expect(resolveManifestScan("b".repeat(64), [], ["b".repeat(64)], "event-a").kind).toBe("void");
    expect(resolveManifestScan("c".repeat(64), [], [], "event-a").kind).toBe("unknown");
  });
});
