import { describe, expect, it } from "vitest";
import { can, type AuthzUser } from "../src/lib/authz";

const admin = { id: "admin", roles: [{ role: "admin" as const }] };
const participant = { id: "participant", roles: [{ role: "participant" as const }] };
const volunteer = { id: "volunteer", roles: [{ role: "volunteer" as const, eventIds: ["A"] }] };
const manager = { id: "manager", roles: [{ role: "event_manager" as const, eventIds: ["A"] }] };
const pocA = { id: "poc-a", roles: [{ role: "college_poc" as const, collegeId: "A" }] };

describe("authorisation matrix", () => {
  it("allows only admins and assigned managers to edit fixtures and scores", () => {
    expect(can(admin, "fixture:edit", { eventId: "A" })).toBe(true);
    expect(can(manager, "score:edit", { eventId: "A" })).toBe(true);
    expect(can(manager, "score:edit", { eventId: "B" })).toBe(false);
    expect(can(participant, "score:edit", { eventId: "A" })).toBe(false);
    expect(can(volunteer, "score:edit", { eventId: "A" })).toBe(false);
    expect(can(pocA, "fixture:edit", { eventId: "A" })).toBe(false);
  });

  it("keeps college POC targets isolated", () => {
    expect(can(pocA, "export:college", { collegeId: "A" })).toBe(true);
    expect(can(pocA, "export:college", { collegeId: "B" })).toBe(false);
    expect(can(pocA, "checkin:list", { collegeId: "A" })).toBe(true);
    expect(can(pocA, "checkin:list", { collegeId: "B" })).toBe(false);
    expect(can(pocA, "nudge:send", { collegeId: "B" })).toBe(false);
  });

  it("keeps certificates owned by one participant", () => {
    expect(can(participant, "certificate:read", { userId: "participant" })).toBe(true);
    expect(can(participant, "certificate:read", { userId: "someone-else" })).toBe(false);
  });

  it("keeps the public fixture read action public", () => {
    expect(can({ id: "guest", roles: [] } satisfies AuthzUser, "fixture:read")).toBe(true);
  });
});
