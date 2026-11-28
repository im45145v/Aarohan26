import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  roles: [] as { role: string; collegeId?: string }[],
  deleted: false,
}));
vi.mock("@/lib/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/models/User", () => ({
  User: {
    findOne: vi.fn(() => ({
      select: () => ({
        lean: async () => (db.deleted ? null : { _id: "person", roles: [...db.roles] }),
      }),
    })),
  },
}));
import {
  can,
  getAuthorizationUser,
  getPocCollegeIds,
  type Action,
  type AuthzUser,
  type Role,
  type Resource,
} from "./authz";

describe("authorization", () => {
  const participant: AuthzUser = { id: "p", roles: [] };
  const admin: AuthzUser = { id: "a", roles: [{ role: "admin" }] };
  const poc: AuthzUser = { id: "c", roles: [{ role: "college_poc", collegeId: "college-a" }] };
  const manager: AuthzUser = {
    id: "m",
    roles: [{ role: "event_manager", eventIds: ["event-a"] }],
  };
  const volunteer: AuthzUser = { id: "v", roles: [{ role: "volunteer", eventIds: ["event-a"] }] };
  const subjects: Record<Role, AuthzUser> = {
    participant,
    volunteer,
    event_manager: manager,
    college_poc: poc,
    admin,
  };
  const policyCases: {
    action: Action;
    resource: (user: AuthzUser) => Resource;
    allowed: Role[];
  }[] = [
    { action: "profile:edit-own", resource: (user) => ({ userId: user.id }), allowed: ["participant", "volunteer", "event_manager", "college_poc", "admin"] },
    { action: "profile:edit-own", resource: () => ({ userId: "another-user" }), allowed: [] },
    { action: "user:read", resource: (user) => ({ userId: user.id }), allowed: ["participant", "volunteer", "event_manager", "college_poc", "admin"] },
    { action: "user:read", resource: () => ({ userId: "another-user" }), allowed: ["admin"] },
    { action: "role:assign", resource: () => ({}), allowed: ["admin"] },
    { action: "college:manage", resource: () => ({}), allowed: ["admin"] },
    { action: "event:create", resource: () => ({}), allowed: ["admin"] },
    { action: "event:edit-config", resource: () => ({}), allowed: ["admin"] },
    { action: "event:edit-content", resource: () => ({ eventId: "event-a" }), allowed: ["event_manager", "admin"] },
    { action: "event:edit-content", resource: () => ({ eventId: "event-b" }), allowed: ["admin"] },
    { action: "registration:list", resource: () => ({ eventId: "event-a" }), allowed: ["event_manager", "admin"] },
    { action: "registration:list", resource: () => ({ eventId: "event-b" }), allowed: ["admin"] },
    { action: "registration:list", resource: () => ({ collegeId: "college-a" }), allowed: ["college_poc", "admin"] },
    { action: "registration:list", resource: () => ({ collegeId: "college-b" }), allowed: ["admin"] },
    { action: "registration:list", resource: () => ({}), allowed: ["admin"] },
    { action: "registration:comp", resource: () => ({}), allowed: ["admin"] },
    { action: "refund:create", resource: () => ({}), allowed: ["admin"] },
    { action: "export:event", resource: () => ({ eventId: "event-a" }), allowed: ["event_manager", "admin"] },
    { action: "export:event", resource: () => ({ eventId: "event-b" }), allowed: ["admin"] },
    { action: "export:event", resource: () => ({}), allowed: ["admin"] },
    { action: "export:college", resource: () => ({ collegeId: "college-a" }), allowed: ["college_poc", "admin"] },
    { action: "export:college", resource: () => ({ collegeId: "college-b" }), allowed: ["admin"] },
    { action: "export:college", resource: () => ({}), allowed: ["admin"] },
    { action: "finance:read", resource: () => ({}), allowed: ["admin"] },
    { action: "audit:read", resource: () => ({}), allowed: ["admin"] },
    { action: "registration:approve-college", resource: () => ({ collegeId: "college-a", collegeApproval: true }), allowed: ["college_poc", "admin"] },
    { action: "registration:approve-college", resource: () => ({ collegeId: "college-a", collegeApproval: false }), allowed: [] },
    { action: "registration:approve-college", resource: () => ({ collegeId: "college-b", collegeApproval: true }), allowed: ["admin"] },
    { action: "team:approve-college", resource: () => ({ collegeId: "college-a", collegeApproval: true }), allowed: ["college_poc", "admin"] },
    { action: "team:approve-college", resource: () => ({ collegeId: "college-a", collegeApproval: false }), allowed: [] },
    { action: "team:approve-college", resource: () => ({ collegeId: "college-b", collegeApproval: true }), allowed: ["admin"] },
  ];

  it.each(policyCases)("$action with scope $resource", ({ action, resource, allowed }) => {
    for (const role of Object.keys(subjects) as Role[]) {
      expect(can(subjects[role], action, resource(subjects[role]))).toBe(allowed.includes(role));
    }
  });
  const adminOnly: Action[] = [
    "role:assign",
    "college:manage",
    "event:create",
    "event:edit-config",
    "registration:comp",
    "refund:create",
    "finance:read",
    "audit:read",
  ];

  it.each(adminOnly)("restricts %s to admins regardless of scope", (action) => {
    for (const resource of [{}, { eventId: "event-a", collegeId: "college-a" }]) {
      expect(can(admin, action, resource)).toBe(true);
      for (const user of [participant, manager, volunteer, poc]) {
        expect(can(user, action, resource)).toBe(false);
      }
    }
  });

  it.each(["event:edit-content", "export:event"] as const)(
    "restricts %s to assigned events",
    (action) => {
      expect(can(admin, action)).toBe(true);
      expect(can(manager, action, { eventId: "event-a" })).toBe(true);
      expect(can(manager, action, { eventId: "event-b" })).toBe(false);
      expect(can(manager, action)).toBe(false);
      for (const user of [participant, volunteer, poc]) {
        expect(can(user, action, { eventId: "event-a", collegeId: "college-a" })).toBe(false);
      }
    },
  );

  it("scopes registration lists to assigned events or the POC's college", () => {
    expect(can(admin, "registration:list", { collegeId: "college-b" })).toBe(true);
    expect(can(manager, "registration:list", { eventId: "event-a" })).toBe(true);
    expect(can(manager, "registration:list", { eventId: "event-b" })).toBe(false);
    expect(can(poc, "registration:list", { collegeId: "college-a" })).toBe(true);
    expect(can(poc, "registration:list", { collegeId: "college-b" })).toBe(false);
    for (const user of [participant, volunteer, manager, poc]) {
      expect(can(user, "registration:list")).toBe(false);
    }
  });

  it("scopes college exports to the POC's grant, while allowing admin preview", () => {
    expect(can(admin, "export:college", { collegeId: "college-b" })).toBe(true);
    expect(can(poc, "export:college", { collegeId: "college-a" })).toBe(true);
    expect(can(poc, "export:college", { collegeId: "college-b" })).toBe(false);
    for (const user of [participant, volunteer, manager, poc]) {
      expect(can(user, "export:college")).toBe(false);
    }
  });
  it("allows a participant to edit and read only their own user", () => {
    expect(can(participant, "profile:edit-own", { userId: "p" })).toBe(true);
    expect(can(participant, "user:read", { userId: "p" })).toBe(true);
    expect(can(participant, "user:read", { userId: "someone-else" })).toBe(false);
    expect(can(participant, "role:assign")).toBe(false);
  });
  it("allows admins to read users and assign roles but not edit another profile", () => {
    expect(can(admin, "user:read", { userId: "p" })).toBe(true);
    expect(can(admin, "role:assign")).toBe(true);
    expect(can(admin, "profile:edit-own", { userId: "p" })).toBe(false);
  });
  it("allows only admins to create refunds", () => {
    expect(can(admin, "refund:create")).toBe(true);
    expect(can(participant, "refund:create")).toBe(false);
    expect(can(poc, "refund:create")).toBe(false);
    expect(can({ id: "manager", roles: [{ role: "event_manager" }] }, "refund:create")).toBe(false);
    expect(can({ id: "volunteer", roles: [{ role: "volunteer" }] }, "refund:create")).toBe(false);
  });
  it("does not grant a POC generic access to other users", () => {
    expect(getPocCollegeIds(poc)).toEqual(["college-a"]);
    expect(can(poc, "user:read", { userId: "college-b-user" })).toBe(false);
  });
  it("scopes college approval to the grant and enabled events", () => {
    for (const action of ["team:approve-college", "registration:approve-college"] as const) {
      expect(can(poc, action, { collegeId: "college-a", collegeApproval: true })).toBe(true);
      expect(can(poc, action, { collegeId: "college-b", collegeApproval: true })).toBe(false);
      expect(can(poc, action, { collegeId: "college-a", collegeApproval: false })).toBe(false);
      expect(can(admin, action, { collegeId: "college-b", collegeApproval: true })).toBe(true);
      expect(can(admin, action, { collegeId: "college-b", collegeApproval: false })).toBe(false);
    }
  });
  it("scopes chat reads and posts to persisted channel membership", () => {
    const eventMember = { kind: "event" as const, eventId: "event-a", isMember: true };
    const otherEvent = { kind: "event" as const, eventId: "event-b", isMember: false };
    expect(can(participant, "chat:read", { chat: eventMember })).toBe(true);
    expect(can(participant, "chat:post", { chat: eventMember })).toBe(true);
    expect(can(participant, "chat:read", { chat: otherEvent })).toBe(false);
    expect(can(participant, "chat:post", { chat: { kind: "announcements", isMember: true } })).toBe(false);
    expect(can(admin, "chat:post", { chat: { kind: "announcements" } })).toBe(true);
    expect(can(poc, "chat:read", { chat: { kind: "poc" } })).toBe(true);
    expect(can(poc, "chat:post", { chat: { kind: "poc" } })).toBe(true);
    expect(can(poc, "chat:delete", { chat: { kind: "event", eventId: "event-a", isMember: true } })).toBe(false);
    expect(can(manager, "chat:delete", { chat: { kind: "event", eventId: "event-a" } })).toBe(true);
    expect(can(manager, "chat:delete", { chat: { kind: "event", eventId: "event-b" } })).toBe(false);
  });
  it("limits event-manager announcements to assigned events and user inbox to its owner", () => {
    expect(can(manager, "announcement:create", { audience: { kind: "event", eventIds: ["event-a"] } })).toBe(true);
    expect(can(manager, "announcement:create", { audience: { kind: "event", eventIds: ["event-a", "event-b"] } })).toBe(false);
    expect(can(manager, "announcement:create", { audience: { kind: "college" } })).toBe(false);
    expect(can(participant, "announcement:read", { userId: "p" })).toBe(true);
    expect(can(participant, "announcement:read", { userId: "someone-else" })).toBe(false);
  });
  it("allows scanner grants only for covered events and keeps volunteer privileges narrow", () => {
    const scopedVolunteer: AuthzUser = {
      id: "v",
      roles: [{ role: "volunteer", eventIds: ["event-a"] }],
    };
    const allEventsVolunteer: AuthzUser = { id: "v2", roles: [{ role: "volunteer" }] };
    expect(can(scopedVolunteer, "checkin:scan", { eventId: "event-a" })).toBe(true);
    expect(can(scopedVolunteer, "checkin:scan", { eventId: "event-b" })).toBe(false);
    expect(can(allEventsVolunteer, "checkin:scan", { eventId: "event-b" })).toBe(true);
    expect(can(manager, "checkin:scan", { eventId: "event-a" })).toBe(true);
    expect(can(manager, "checkin:scan", { eventId: "event-b" })).toBe(false);
    expect(can(poc, "checkin:list", { collegeId: "college-a" })).toBe(true);
    expect(can(poc, "checkin:list", { collegeId: "college-b" })).toBe(false);
    expect(can(poc, "checkin:scan", { eventId: "event-a" })).toBe(false);
    expect(can(volunteer, "registration:list", { eventId: "event-a" })).toBe(false);
    expect(can(volunteer, "export:event", { eventId: "event-a" })).toBe(false);
    expect(can(manager, "checkin:override", { eventId: "event-a" })).toBe(true);
    expect(can(manager, "checkin:override", { eventId: "event-b" })).toBe(false);
  });
  it("limits event and team chat to members, assigned managers and admins", () => {
    for (const kind of ["event", "team"] as const) {
      const channel = { kind, eventId: "event-a" };
      expect(can(participant, "chat:read", { chat: channel })).toBe(false);
      expect(can(participant, "chat:post", { chat: { ...channel, isMember: true } })).toBe(true);
      expect(can(manager, "chat:read", { chat: channel })).toBe(true);
      expect(can(manager, "chat:delete", { chat: channel })).toBe(true);
      expect(can(manager, "chat:mute", { chat: { ...channel, eventId: "event-b" } })).toBe(false);
      expect(can(poc, "chat:delete", { chat: { ...channel, isMember: true } })).toBe(false);
      expect(can(poc, "chat:mute", { chat: channel })).toBe(false);
      expect(can(admin, "chat:delete", { chat: channel })).toBe(true);
      expect(can(participant, "chat:report", { chat: channel })).toBe(false);
      expect(can(participant, "chat:report", { chat: { ...channel, isMember: true } })).toBe(true);
      expect(can(participant, "chat:post", {
        chat: { ...channel, isMember: true, readOnlyForParticipants: true },
      })).toBe(false);
    }
    expect(can(manager, "chat:mute")).toBe(false);
    expect(can(admin, "chat:mute")).toBe(true);
  });
  it("restricts announcements and POC chat while allowing POC normal membership", () => {
    const announcements = { kind: "announcements" as const };
    const pocChannel = { kind: "poc" as const };
    expect(can(participant, "chat:read", { chat: announcements })).toBe(true);
    expect(can(participant, "chat:post", { chat: announcements })).toBe(false);
    expect(can(manager, "chat:post", { chat: announcements })).toBe(false);
    expect(can(admin, "chat:post", { chat: announcements })).toBe(true);
    expect(can(participant, "chat:read", { chat: pocChannel })).toBe(false);
    expect(can(volunteer, "chat:read", { chat: pocChannel })).toBe(false);
    for (const user of [poc, manager, admin]) {
      expect(can(user, "chat:post", { chat: pocChannel })).toBe(true);
    }
    expect(can(poc, "chat:post", {
      chat: { kind: "team", eventId: "event-b", isMember: true },
    })).toBe(true);
  });
  it("limits announcement authors and inbox reads to their scope", () => {
    expect(can(manager, "announcement:create", {
      audience: { kind: "event", eventIds: ["event-a"] },
    })).toBe(true);
    expect(can(manager, "announcement:create", {
      audience: { kind: "event", eventIds: ["event-a", "event-b"] },
    })).toBe(false);
    expect(can(manager, "announcement:create", {
      audience: { kind: "event", eventIds: [] },
    })).toBe(false);
    for (const user of [participant, volunteer, manager, poc]) {
      expect(can(user, "announcement:create", { audience: { kind: "college" } })).toBe(false);
    }
    expect(can(admin, "announcement:create", { audience: { kind: "college" } })).toBe(true);
    expect(can(poc, "announcement:read", { userId: poc.id })).toBe(true);
    expect(can(poc, "announcement:read", { userId: "college-b-user" })).toBe(false);
  });
  it("only lets POCs nudge a target in their granted college", () => {
    expect(can(poc, "nudge:send", { collegeId: "college-a" })).toBe(true);
    expect(can(poc, "nudge:send", { collegeId: "college-b" })).toBe(false);
    expect(can(manager, "nudge:send", { collegeId: "college-a" })).toBe(false);
    expect(can(admin, "nudge:send", { collegeId: "college-b" })).toBe(true);
    expect(can(admin, "nudge:send")).toBe(false);
  });
  beforeEach(() => {
    db.roles = [];
    db.deleted = false;
  });
  it("loads grants afresh after revocation, without requiring a new session", async () => {
    db.roles = [{ role: "admin" }];
    const first = await getAuthorizationUser("person");
    expect(first && can(first, "role:assign")).toBe(true);
    db.roles = [];
    const next = await getAuthorizationUser("person");
    expect(next && can(next, "role:assign")).toBe(false);
    db.deleted = true;
    expect(await getAuthorizationUser("person")).toBeNull();
  });
});
