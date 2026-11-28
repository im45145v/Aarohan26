import { cache } from "react";
import { connectDb } from "@/lib/db";
import { User } from "@/models/User";

export type Role = "participant" | "volunteer" | "event_manager" | "college_poc" | "admin";
export type Grant = {
  role: Role;
  collegeId?: { toString(): string } | string;
  eventIds?: unknown[];
};
export type AuthzUser = { id: string; roles: Grant[] };
// Actions use "resource:verb[-scope]" so later steps extend this single policy.
export type Action =
  | "profile:edit-own"
  | "user:read"
  | "role:assign"
  | "refund:create"
  | "registration:approve-college"
  | "team:approve-college";
export type Resource = { userId?: string; collegeId?: string; collegeApproval?: boolean };

export function can(user: AuthzUser, action: Action, resource: Resource = {}): boolean {
  const admin = user.roles.some((grant) => grant.role === "admin");
  switch (action) {
    case "profile:edit-own":
      return resource.userId === user.id;
    case "user:read":
      return admin || resource.userId === user.id;
    case "role:assign":
    case "refund:create":
      return admin;
    case "registration:approve-college":
    case "team:approve-college":
      return (
        resource.collegeApproval === true &&
        (admin ||
          (resource.collegeId !== undefined && getPocCollegeIds(user).includes(resource.collegeId)))
      );
    default:
      return false;
  }
}

export function getPocCollegeIds(user: AuthzUser): string[] {
  return user.roles
    .filter((grant) => grant.role === "college_poc" && grant.collegeId)
    .map((grant) => String(grant.collegeId));
}

/** React cache is scoped to the current server render/request, not the session lifetime. */
export const getAuthorizationUser = cache(async (id: string): Promise<AuthzUser | null> => {
  await connectDb();
  const user = await User.findOne({ _id: id, deletedAt: { $exists: false } })
    .select("roles")
    .lean();
  if (!user) return null;
  return { id: String(user._id), roles: user.roles as Grant[] };
});
