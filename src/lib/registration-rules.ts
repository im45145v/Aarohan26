import { z } from "zod";
import { profileSchema } from "@/lib/profile";

export const registrationStatuses = [
  "draft",
  "pending_college_approval",
  "pending_payment",
  "confirmed",
  "cancelled",
] as const;
export type RegistrationStatus = (typeof registrationStatuses)[number];
export const idSchema = z.string().regex(/^[a-f\d]{24}$/i);
export const INVITE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const decisionSchema = z
  .object({
    decision: z.enum(["approve", "reject"]),
    note: z.string().trim().max(1000).optional(),
  })
  .refine((value) => value.decision !== "reject" || !!value.note, {
    path: ["note"],
    message: "A reason is required when rejecting.",
  });
export const inviteSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/);
export const teamNameSchema = z.string().trim().min(2).max(80);

export function canTransition(from: RegistrationStatus, to: RegistrationStatus): boolean {
  if (from === to) return true;
  if (to === "cancelled") return from !== "cancelled";
  if (from === "draft")
    return ["pending_college_approval", "pending_payment", "confirmed"].includes(to);
  if (from === "pending_college_approval") return ["pending_payment", "confirmed"].includes(to);
  return false;
}

export type EligibilityUser = {
  name?: string;
  collegeId?: { toString(): string } | string;
  programme?: string;
  gender?: string;
  phone?: string;
  rollNumber?: string;
  tshirtSize?: string;
  idDocKey?: string;
  emergencyContact?: { name?: string; phone?: string; relation?: string };
};
export type EligibilityEvent = {
  category: "M" | "W" | "open" | "men" | "women" | "mixed";
  status: string;
  regOpenAt: Date;
  regCloseAt: Date;
  capacity: number;
  confirmedCount: number;
  heldCount: number;
  requiredProfileFields: string[];
  eligibility?: { colleges?: { toString(): string }[]; programmes?: string[] };
};
export type EligibilityResult =
  { ok: true; missing: [] } | { ok: false; missing: string[]; reason: string };

export function checkEligibility(
  user: EligibilityUser,
  event: EligibilityEvent,
  now: Date,
  duplicate = false,
): EligibilityResult {
  if (duplicate)
    return { ok: false, missing: [], reason: "You already have a registration for this event." };
  if (event.status !== "open" || now < event.regOpenAt || now >= event.regCloseAt)
    return { ok: false, missing: [], reason: "Registration is not open for this event." };
  if (event.confirmedCount + event.heldCount >= event.capacity)
    return { ok: false, missing: [], reason: "This event is full." };
  const maleCategory = event.category === "M" || event.category === "men";
  const femaleCategory = event.category === "W" || event.category === "women";
  if (
    user.gender &&
    ((maleCategory && user.gender !== "male") || (femaleCategory && user.gender !== "female"))
  )
    return {
      ok: false,
      missing: [],
      reason: `This event is for ${maleCategory ? "men" : "women"}; other gender selections can enter open events.`,
    };
  if (
    user.collegeId &&
    event.eligibility?.colleges?.length &&
    !event.eligibility.colleges.some((id) => String(id) === String(user.collegeId))
  )
    return { ok: false, missing: [], reason: "Your college is not eligible for this event." };
  if (
    user.programme &&
    event.eligibility?.programmes?.length &&
    !event.eligibility.programmes.includes(user.programme)
  )
    return { ok: false, missing: [], reason: "Your programme is not eligible for this event." };
  const missing = new Set<string>();
  if (!profileSchema.shape.name.safeParse(user.name).success) missing.add("name");
  if (!user.collegeId) missing.add("college");
  if (!user.gender || !profileSchema.shape.gender.safeParse(user.gender).success) missing.add("gender");
  if (!user.phone || !profileSchema.shape.phone.safeParse(user.phone).success) missing.add("phone");
  const rollNumber = profileSchema.shape.rollNumber.safeParse(user.rollNumber);
  if (!rollNumber.success || !rollNumber.data) missing.add("rollNumber");
  for (const field of event.requiredProfileFields) {
    if (field === "idDoc") {
      if (!user.idDocKey) missing.add(field);
    } else if (field === "emergencyContact") {
      if (
        !user.emergencyContact?.name ||
        !user.emergencyContact.phone ||
        !user.emergencyContact.relation
      )
        missing.add(field);
    } else if (!user[field as keyof EligibilityUser]) missing.add(field);
  }
  if (event.eligibility?.programmes?.length && !user.programme) missing.add("programme");
  if (missing.size)
    return { ok: false, missing: [...missing], reason: "Complete the required profile details." };
  return { ok: true, missing: [] };
}
