import { describe, expect, it } from "vitest";
import { can, type Action, type AuthzUser, type Resource } from "../src/lib/authz";

const admin = { id: "admin", roles: [{ role: "admin" as const }] };
const participant = { id: "participant", roles: [{ role: "participant" as const }] };
const volunteer = { id: "volunteer", roles: [{ role: "volunteer" as const, eventIds: ["A"] }] };
const manager = { id: "manager", roles: [{ role: "event_manager" as const, eventIds: ["A"] }] };
const pocA = { id: "poc-a", roles: [{ role: "college_poc" as const, collegeId: "A" }] };
const managerB = { id: "manager-b", roles: [{ role: "event_manager" as const, eventIds: ["B"] }] };
const pocB = { id: "poc-b", roles: [{ role: "college_poc" as const, collegeId: "B" }] };
const owner = { id: "target", roles: [{ role: "participant" as const }] };
const principals = { admin, manager, managerB, pocA, pocB, volunteer, participant, owner };
type Principal = keyof typeof principals;
const scoped: Resource = { eventId: "A", collegeId: "A", userId: "target", collegeApproval: true };
const policies: { actions: Action[]; resource: Resource; allowed: Principal[] }[] = [
  {
    actions: ["role:assign", "college:manage", "event:create", "event:edit-config",
      "registration:comp", "refund:create", "finance:read", "audit:read"],
    resource: scoped, allowed: ["admin"],
  },
  {
    actions: ["event:edit-content", "export:event", "fixture:edit", "score:edit",
      "certificate:issue", "checkin:override"],
    resource: scoped, allowed: ["admin", "manager"],
  },
  { actions: ["registration:list", "checkin:list"], resource: scoped, allowed: ["admin", "manager", "pocA"] },
  { actions: ["export:college", "nudge:send"], resource: scoped, allowed: ["admin", "pocA"] },
  { actions: ["checkin:scan"], resource: scoped, allowed: ["admin", "manager", "volunteer"] },
  {
    actions: ["registration:approve-college", "team:approve-college"],
    resource: scoped, allowed: ["admin", "pocA"],
  },
  {
    actions: ["registration:approve-college", "team:approve-college"],
    resource: { ...scoped, collegeApproval: false }, allowed: [],
  },
  { actions: ["profile:edit-own", "announcement:read"], resource: scoped, allowed: ["owner"] },
  { actions: ["user:read", "certificate:read"], resource: scoped, allowed: ["admin", "owner"] },
  {
    actions: ["chat:read", "chat:post", "chat:report", "chat:delete", "chat:mute"],
    resource: { chat: { kind: "event", eventId: "A", isMember: false } },
    allowed: ["admin", "manager"],
  },
  {
    actions: ["announcement:create"],
    resource: { audience: { kind: "event", eventIds: ["A"] } }, allowed: ["admin", "manager"],
  },
  {
    actions: ["announcement:create"],
    resource: { audience: { kind: "event", eventIds: ["A", "B"] } }, allowed: ["admin"],
  },
];

describe("authorisation matrix", () => {
  it.each(policies.flatMap(({ actions, resource, allowed }) =>
    actions.map((action) => ({ action, resource, allowed })),
  ))("enforces scoped policy for $action", ({ action, resource, allowed }) => {
    for (const [name, user] of Object.entries(principals)) {
      expect(can(user, action, resource), `${name}: ${action}`).toBe(allowed.some((principal) => principal === name));
    }
  });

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
    for (const action of ["registration:list", "checkin:list", "export:college", "nudge:send",
      "registration:approve-college", "team:approve-college"] as const) {
      expect(can(pocA, action, { collegeId: "B", collegeApproval: true }), action).toBe(false);
      expect(can(pocA, action, { collegeId: "A", collegeApproval: true }), action).toBe(true);
    }
  });

  it("keeps certificates owned by one participant", () => {
    expect(can(participant, "certificate:read", { userId: "participant" })).toBe(true);
    expect(can(participant, "certificate:read", { userId: "someone-else" })).toBe(false);
  });

  it("keeps the public fixture read action public", () => {
    expect(can({ id: "guest", roles: [] } satisfies AuthzUser, "fixture:read")).toBe(true);
  });
});
