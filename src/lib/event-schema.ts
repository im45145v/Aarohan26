import { z } from "zod";
import { nextDate, startOfZonedDay } from "@/lib/time";

const id = z.string().regex(/^[a-f\d]{24}$/i);
export const eventSchema = z
  .object({
    sportId: id,
    title: z.string().trim().min(1),
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    category: z.enum(["M", "W", "open", "men", "women", "mixed"]),
    participation: z.enum(["solo", "team"]),
    format: z
      .enum(["team-roster", "team-boards", "team-rubbers", "individual-draw", "track-field"])
      .optional(),
    teamMin: z.number().int().min(2).optional(),
    teamMax: z.number().int().min(2).optional(),
    minWomen: z.number().int().min(0).optional(),
    feePaise: z.number().int().nonnegative().safe(),
    feeUnit: z.enum(["per_person", "per_team"]),
    teamPayment: z.enum(["captain", "split"]).optional(),
    capacity: z.number().int().positive().optional(),
    confirmedCount: z.number().int().nonnegative().default(0),
    heldCount: z.number().int().nonnegative().default(0),
    regOpenAt: z.date().optional(),
    regCloseAt: z.date().optional(),
    collegeApproval: z.boolean().default(false),
    requiredProfileFields: z
      .array(z.enum(["phone", "gender", "rollNumber", "emergencyContact", "tshirtSize", "idDoc"]))
      .default([]),
    eligibility: z
      .object({
        colleges: z.array(id).optional(),
        programmes: z.array(z.string().min(1)).optional(),
      })
      .default({}),
    slots: z.array(
      z.object({ start: z.date(), end: z.date(), venueId: id, label: z.string().optional() }),
    ),
    description: z.string().trim().max(5000).optional(),
    rules: z.string().trim().min(1),
    status: z.enum(["draft", "open", "closed", "archived"]),
    featured: z.boolean().default(false),
  })
  .superRefine((event, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (
      event.participation === "team" &&
      ((event.teamMin === undefined) !== (event.teamMax === undefined) ||
        (event.teamMin !== undefined &&
          event.teamMax !== undefined &&
          event.teamMin > event.teamMax))
    )
      issue(
        "teamMin",
        "Provide both team sizes and ensure the minimum does not exceed the maximum.",
      );
    if (
      event.participation === "solo" &&
      (event.teamMin !== undefined ||
        event.teamMax !== undefined ||
        event.minWomen !== undefined ||
        event.feeUnit === "per_team" ||
        event.teamPayment !== undefined)
    )
      issue("participation", "Solo events cannot have team configuration.");
    if (
      event.minWomen !== undefined &&
      (!["mixed", "open"].includes(event.category) ||
        event.teamMax === undefined ||
        event.minWomen > event.teamMax)
    )
      issue("minWomen", "Minimum women must fit a mixed team.");
    if ((event.regOpenAt === undefined) !== (event.regCloseAt === undefined))
      issue("regOpenAt", "Provide both registration dates or leave both unconfigured.");
    if (event.regOpenAt && event.regCloseAt && event.regCloseAt <= event.regOpenAt)
      issue("regCloseAt", "Registration must close after it opens.");
    if (event.capacity !== undefined && event.confirmedCount > event.capacity)
      issue("confirmedCount", "Confirmed registrations exceed capacity.");
    if (
      event.status === "open" &&
      (event.capacity === undefined || !event.regOpenAt || !event.regCloseAt)
    )
      issue("status", "Configure capacity and the complete registration window before opening.");
    if (event.slots.some((slot) => slot.end <= slot.start))
      issue("slots", "Each slot must end after it starts.");
  })
  .transform((event) =>
    event.participation === "team"
      ? { ...event, teamPayment: event.teamPayment ?? "captain" }
      : event,
  );

export function eventSchemaForFest(fest: { startDate: string; endDate: string; timeZone: string }) {
  const start = startOfZonedDay(fest.startDate, fest.timeZone);
  const end = startOfZonedDay(nextDate(fest.endDate), fest.timeZone);
  return eventSchema.superRefine((event, ctx) => {
    if (event.slots.some((slot) => slot.start < start || slot.end > end))
      ctx.addIssue({
        code: "custom",
        path: ["slots"],
        message: "Slots must fall within the fest dates.",
      });
  });
}
