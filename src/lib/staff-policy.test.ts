import { describe, expect, it } from "vitest";
import {
  canRemoveAdmin,
  compRegistrationInput,
  eventContentInput,
  isSameGrant,
  normaliseRoleScope,
  roleGrantInput,
  resolveRegistrationScope,
} from "./staff-policy";
import type { AuthzUser } from "./authz";

const userId = "0123456789abcdef01234567";
const eventId = "1123456789abcdef01234567";
const anotherEventId = "2123456789abcdef01234567";
const collegeId = "3123456789abcdef01234567";

describe("staff policy inputs", () => {
  it("accepts omitted optional comp fields and an optional existing team", () => {
    const solo = compRegistrationInput.parse({
      eventId,
      email: "attendee@example.com",
      collegeId: "",
      teamId: "",
      reason: "Organiser approved comp",
    });
    expect(solo.collegeId).toBeUndefined();
    expect(solo.teamId).toBeUndefined();
    expect(compRegistrationInput.safeParse({
      eventId,
      email: "attendee@example.com",
      teamId: anotherEventId,
      reason: "Organiser approved comp",
    }).success).toBe(true);
  });

  it("allows only event description, rules, and early close fields", () => {
    expect(eventContentInput.safeParse({ description: "Updated overview", rules: "Updated rules" }).success).toBe(true);
    expect(eventContentInput.safeParse({ closeRegistration: true }).success).toBe(true);
    for (const forbidden of ["feePaise", "capacity", "collegeApproval", "slots", "regOpenAt"]) {
      expect(eventContentInput.safeParse({ [forbidden]: 1 }).success).toBe(false);
    }
    expect(eventContentInput.safeParse({ description: "safe", feePaise: 0 }).success).toBe(false);
  });

  it("requires a scoped event-manager grant, binds POCs to one college, and supports all-event volunteers", () => {
    expect(roleGrantInput.safeParse({ operation: "grant", userId, role: "event_manager" }).success).toBe(false);
    expect(roleGrantInput.safeParse({ operation: "grant", userId, role: "college_poc" }).success).toBe(false);
    expect(roleGrantInput.safeParse({ operation: "grant", userId, role: "college_poc", collegeId, eventIds: [eventId] }).success).toBe(false);
    expect(roleGrantInput.safeParse({ operation: "grant", userId, role: "volunteer" }).success).toBe(true);
    expect(roleGrantInput.safeParse({ operation: "grant", userId, role: "admin", eventIds: [eventId] }).success).toBe(false);
  });

  it("normalizes scoped grants and identifies exactly matching grants", () => {
    const grant = roleGrantInput.parse({
      operation: "grant",
      userId,
      role: "event_manager",
      eventIds: [anotherEventId, eventId],
    });
    const scope = normaliseRoleScope(grant);
    expect(scope).toEqual({ role: "event_manager", eventIds: [eventId, anotherEventId] });
    expect(isSameGrant(scope, { role: "event_manager", eventIds: [eventId, anotherEventId] })).toBe(true);
    expect(isSameGrant(scope, { role: "event_manager", eventIds: [eventId] })).toBe(false);
    expect(isSameGrant({ role: "college_poc", collegeId }, { role: "college_poc", collegeId })).toBe(true);
  });

  it("protects the last admin but allows revocation when another active admin remains", () => {
    expect(canRemoveAdmin(1, "admin")).toBe(false);
    expect(canRemoveAdmin(2, "admin")).toBe(true);
    expect(canRemoveAdmin(0, "event_manager")).toBe(true);
  });

  it("derives POC query scope from grants and rejects client-selected colleges", () => {
    const poc: AuthzUser = {
      id: userId,
      roles: [{ role: "college_poc", collegeId }],
    };
    expect(resolveRegistrationScope(poc, {})).toEqual({
      ok: true,
      query: { collegeId },
    });
    expect(resolveRegistrationScope(poc, { eventId })).toEqual({
      ok: true,
      query: { collegeId, eventId },
    });
    expect(resolveRegistrationScope(poc, { collegeId: anotherEventId })).toEqual({
      ok: false,
      message: "College POC requests cannot choose a college.",
    });
  });

  it("allows admin college preview while restricting event managers to granted events", () => {
    const admin: AuthzUser = { id: userId, roles: [{ role: "admin" }] };
    const manager: AuthzUser = {
      id: "4123456789abcdef01234567",
      roles: [{ role: "event_manager", eventIds: [eventId] }],
    };
    expect(resolveRegistrationScope(admin, { collegeId })).toEqual({
      ok: true,
      query: { collegeId },
    });
    expect(resolveRegistrationScope(manager, {})).toEqual({
      ok: true,
      query: { eventId: { $in: [eventId] } },
    });
    expect(resolveRegistrationScope(manager, { eventId: anotherEventId }).ok).toBe(false);
  });
});
