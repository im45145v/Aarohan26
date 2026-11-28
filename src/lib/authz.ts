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
  | "college:manage"
  | "event:create"
  | "event:edit-config"
  | "event:edit-content"
  | "registration:list"
  | "registration:comp"
  | "refund:create"
  | "export:event"
  | "export:college"
  | "finance:read"
  | "audit:read"
  | "registration:approve-college"
  | "team:approve-college"
  | "chat:read"
  | "chat:post"
  | "chat:delete"
  | "chat:mute"
  | "chat:report"
  | "announcement:create"
  | "announcement:read"
  | "nudge:send"
  | "checkin:scan"
  | "checkin:list"
  | "checkin:override"
  | "fixture:read"
  | "fixture:edit"
  | "score:edit"
  | "certificate:issue"
  | "certificate:read";
export type ChatResource = {
  kind: "event" | "team" | "announcements" | "poc" | "dm";
  eventId?: string;
  /** Membership must be resolved from persisted registrations or teams, never from input. */
  isMember?: boolean;
  readOnlyForParticipants?: boolean;
};
export type AnnouncementAudience =
  | { kind: "all" | "college" | "role" | "poc" }
  | { kind: "event"; eventIds: string[] };
export type Resource = {
  userId?: string;
  eventId?: string;
  collegeId?: string;
  collegeApproval?: boolean;
  chat?: ChatResource;
  audience?: AnnouncementAudience;
};

export function hasRole(user: AuthzUser, role: Role): boolean {
  return user.roles.some((grant) => grant.role === role);
}

export function isAdmin(user: AuthzUser): boolean {
  return hasRole(user, "admin");
}

export function canAccessStaff(user: AuthzUser): boolean {
  return (
    isAdmin(user) ||
    hasRole(user, "volunteer") ||
    getEventManagerEventIds(user).some((eventId) =>
      can(user, "registration:list", { eventId }),
    ) ||
    getPocCollegeIds(user).some((collegeId) =>
      can(user, "registration:list", { collegeId }),
    )
  );
}

export function getEventManagerEventIds(user: AuthzUser): string[] {
  return user.roles
    .filter((grant) => grant.role === "event_manager")
    .flatMap((grant) => (grant.eventIds ?? []).map(String));
}

export function can(user: AuthzUser, action: Action, resource: Resource = {}): boolean {
  const admin = isAdmin(user);
  const managesEvent =
    resource.eventId !== undefined &&
    getEventManagerEventIds(user).includes(resource.eventId);
  const ownsCollege =
    resource.collegeId !== undefined && getPocCollegeIds(user).includes(resource.collegeId);
  const channel = resource.chat;
  const managesChannelEvent =
    !!channel?.eventId && getEventManagerEventIds(user).includes(channel.eventId);
  const channelStaff = admin || managesChannelEvent;
  const canReadChannel = (() => {
    if (!channel) return false;
    switch (channel.kind) {
      case "announcements":
        return true;
      case "poc":
        return admin || getPocCollegeIds(user).length > 0 || getEventManagerEventIds(user).length > 0;
      case "event":
      case "team":
        return channelStaff || channel.isMember === true;
      case "dm":
        return channel.isMember === true;
    }
  })();
  switch (action) {
    case "fixture:read":
      return true;
    case "fixture:edit":
    case "score:edit":
    case "certificate:issue":
      return admin || managesEvent;
    case "certificate:read":
      return admin || resource.userId === user.id;
    case "profile:edit-own":
      return resource.userId === user.id;
    case "user:read":
      return admin || resource.userId === user.id;
    case "role:assign":
    case "college:manage":
    case "event:create":
    case "event:edit-config":
    case "registration:comp":
    case "refund:create":
    case "finance:read":
    case "audit:read":
      return admin;
    case "event:edit-content":
    case "export:event":
      return admin || managesEvent;
    case "registration:list":
    case "checkin:list":
      return admin || managesEvent || ownsCollege;
    case "checkin:scan":
      return admin || managesEvent || user.roles.some(
        (grant) => grant.role === "volunteer" &&
          resource.eventId !== undefined &&
          (!grant.eventIds?.length || grant.eventIds.some((eventId) => String(eventId) === resource.eventId)),
      );
    case "checkin:override":
      return admin || managesEvent;
    case "export:college":
      return admin || ownsCollege;
    case "registration:approve-college":
    case "team:approve-college":
      return (
        resource.collegeApproval === true &&
        (admin || ownsCollege)
      );
    case "chat:read":
    case "chat:report":
      return canReadChannel;
    case "chat:post":
      if (!channel || !canReadChannel) return false;
      if (channel.kind === "announcements") return admin;
      if (channel.readOnlyForParticipants) return channelStaff;
      return true;
    case "chat:delete":
      return !!channel && (admin ||
        ((channel.kind === "event" || channel.kind === "team") && managesChannelEvent));
    case "chat:mute":
      // Without a channel this means a global mute, which only admins may issue.
      return admin ||
        (!!channel && (channel.kind === "event" || channel.kind === "team") && managesChannelEvent);
    case "announcement:create":
      if (!resource.audience) return false;
      if (admin) return true;
      return resource.audience.kind === "event" &&
        resource.audience.eventIds.length > 0 &&
        resource.audience.eventIds.every((eventId) =>
          getEventManagerEventIds(user).includes(eventId),
        );
    case "announcement:read":
      // Inbox rows belong to one user even when their announcement targets a college.
      return resource.userId === user.id;
    case "nudge:send":
      // collegeId must come from the persisted target, not a POC-supplied scope.
      return !!resource.collegeId && (admin || ownsCollege);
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
