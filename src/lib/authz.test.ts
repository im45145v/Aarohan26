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
import { can, getAuthorizationUser, getPocCollegeIds, type AuthzUser } from "./authz";

describe("authorization", () => {
  const participant: AuthzUser = { id: "p", roles: [] };
  const admin: AuthzUser = { id: "a", roles: [{ role: "admin" }] };
  const poc: AuthzUser = { id: "c", roles: [{ role: "college_poc", collegeId: "college-a" }] };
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
