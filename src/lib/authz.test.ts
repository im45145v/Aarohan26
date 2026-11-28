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
import { can, getAuthorizationUser, getPocCollegeIds, type Action, type AuthzUser } from "./authz";

describe("authorization", () => {
  const participant: AuthzUser = { id: "p", roles: [] };
  const admin: AuthzUser = { id: "a", roles: [{ role: "admin" }] };
  const poc: AuthzUser = { id: "c", roles: [{ role: "college_poc", collegeId: "college-a" }] };
  const manager: AuthzUser = {
    id: "m",
    roles: [{ role: "event_manager", eventIds: ["event-a"] }],
  };
  const volunteer: AuthzUser = { id: "v", roles: [{ role: "volunteer", eventIds: ["event-a"] }] };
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
