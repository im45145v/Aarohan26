import { z } from "zod";
import {
  can,
  getEventManagerEventIds,
  getPocCollegeIds,
  isAdmin,
  type AuthzUser,
} from "@/lib/authz";

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const roleName = z.enum(["admin", "event_manager", "volunteer", "college_poc"]);
const optionalObjectId = z.preprocess(
  (value) => (value === "" ? undefined : value),
  objectId.optional(),
);

export const compRegistrationInput = z.object({
  eventId: objectId,
  email: z.string().trim().email().max(254),
  collegeId: optionalObjectId,
  teamId: optionalObjectId,
  reason: z.string().trim().min(5).max(500),
});

export const roleGrantInput = z
  .discriminatedUnion("operation", [
    z.object({
      operation: z.literal("grant"),
      userId: objectId,
      role: roleName,
      eventIds: z.array(objectId).max(100).optional(),
      collegeId: objectId.optional(),
    }),
    z.object({
      operation: z.literal("revoke"),
      userId: objectId,
      role: roleName,
      eventIds: z.array(objectId).max(100).optional(),
      collegeId: objectId.optional(),
    }),
  ])
  .superRefine((input, ctx) => {
    if (input.role === "event_manager" && !input.eventIds?.length)
      ctx.addIssue({ code: "custom", path: ["eventIds"], message: "Choose at least one event." });
    if (input.role === "event_manager" && input.collegeId)
      ctx.addIssue({ code: "custom", path: ["collegeId"], message: "Event managers cannot have a college scope." });
    if (input.role === "college_poc" && !input.collegeId)
      ctx.addIssue({ code: "custom", path: ["collegeId"], message: "Choose a college for a college POC." });
    if (input.role === "college_poc" && input.eventIds?.length)
      ctx.addIssue({ code: "custom", path: ["eventIds"], message: "College POCs cannot have an event scope." });
    if (input.role === "volunteer" && input.collegeId)
      ctx.addIssue({ code: "custom", path: ["collegeId"], message: "Volunteers cannot have a college scope." });
    if (input.role === "admin" && (input.collegeId || input.eventIds?.length))
      ctx.addIssue({ code: "custom", path: ["role"], message: "Admin grants do not have a scope." });
    if (input.eventIds && new Set(input.eventIds).size !== input.eventIds.length)
      ctx.addIssue({ code: "custom", path: ["eventIds"], message: "Remove duplicate event selections." });
  });

export const eventContentInput = z
  .object({
    description: z.string().trim().max(5000).optional(),
    rules: z.string().trim().min(1).max(10_000).optional(),
    closeRegistration: z.boolean().optional(),
  })
  .refine(
    (input) =>
      input.description !== undefined ||
      input.rules !== undefined ||
      input.closeRegistration === true,
    "Choose content to update or close registration.",
  )
  .strict();

export type RoleGrantInput = z.infer<typeof roleGrantInput>;

export function normaliseRoleScope(input: RoleGrantInput) {
  if (input.role === "event_manager")
    return { role: input.role, eventIds: [...new Set(input.eventIds ?? [])].sort() };
  if (input.role === "volunteer")
    return { role: input.role, eventIds: [...new Set(input.eventIds ?? [])].sort() };
  if (input.role === "college_poc")
    return { role: input.role, collegeId: input.collegeId! };
  return { role: input.role };
}

export function isSameGrant(a: Record<string, unknown>, b: Record<string, unknown>) {
  if (a.role !== b.role) return false;
  if (a.role === "college_poc") return String(a.collegeId ?? "") === String(b.collegeId ?? "");
  const aEvents = (Array.isArray(a.eventIds) ? a.eventIds : []).map(String).sort();
  const bEvents = (Array.isArray(b.eventIds) ? b.eventIds : []).map(String).sort();
  return aEvents.length === bEvents.length && aEvents.every((id, index) => id === bEvents[index]);
}

export function canRemoveAdmin(adminCount: number, role: string) {
  return role !== "admin" || adminCount > 1;
}

export type RegistrationScopeInput = {
  eventId?: string;
  collegeId?: string;
};

export function resolveRegistrationScope(
  user: AuthzUser,
  input: RegistrationScopeInput,
):
  | { ok: true; query: Record<string, unknown> }
  | { ok: false; message: string } {
  if (isAdmin(user)) {
    return {
      ok: true,
      query: {
        ...(input.eventId ? { eventId: input.eventId } : {}),
        ...(input.collegeId ? { collegeId: input.collegeId } : {}),
      },
    };
  }
  const pocCollegeIds = getPocCollegeIds(user);
  if (pocCollegeIds.length) {
    if (input.collegeId)
      return { ok: false, message: "College POC requests cannot choose a college." };
    if (!pocCollegeIds.some((collegeId) => can(user, "registration:list", { collegeId })))
      return { ok: false, message: "You cannot access this college." };
    return {
      ok: true,
      query: {
        collegeId:
          pocCollegeIds.length === 1 ? pocCollegeIds[0] : { $in: pocCollegeIds },
        ...(input.eventId ? { eventId: input.eventId } : {}),
      },
    };
  }
  const eventIds = getEventManagerEventIds(user);
  if (input.collegeId)
    return { ok: false, message: "Event managers cannot choose a college scope." };
  const scopedEvents = input.eventId ? [input.eventId] : eventIds;
  if (
    !scopedEvents.length ||
    !scopedEvents.every((eventId) =>
      can(user, "registration:list", { eventId }),
    )
  )
    return { ok: false, message: "You cannot access these registrations." };
  return {
    ok: true,
    query: {
      eventId: input.eventId ? input.eventId : { $in: eventIds },
    },
  };
}
