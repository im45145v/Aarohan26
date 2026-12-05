import "server-only";

import mongoose from "mongoose";
import { z } from "zod";
import { can, type AuthzUser } from "@/lib/authz";
import { eventSchema } from "@/lib/event-schema";
import { connectDb } from "@/lib/db";
import { AuditLog } from "@/models/AuditLog";
import { College } from "@/models/College";
import { Event } from "@/models/Event";
import { FestSettings } from "@/models/FestSettings";
import { Sport } from "@/models/Sport";
import { Venue } from "@/models/Venue";

const id = z.string().regex(/^[a-f\d]{24}$/i);
const slug = z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const record = z.record(z.string(), z.unknown());
const mutationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("college"), id: id.optional(), data: record }),
  z.object({ kind: z.literal("sport"), id: id.optional(), data: record }),
  z.object({ kind: z.literal("venue"), id: id.optional(), data: record }),
  z.object({ kind: z.literal("event"), id: id.optional(), data: record }),
  z.object({ kind: z.literal("fest"), data: record }),
]);

export class StaffConfigError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
  }
}

function assertAdmin(actor: AuthzUser, action: "college:manage" | "event:edit-config") {
  if (!can(actor, action)) throw new StaffConfigError("Admin access required.", 403);
}

function date(value: unknown, label: string) {
  const parsed = z.coerce.date().safeParse(value);
  if (!parsed.success) throw new Error(`${label} must be a valid date.`);
  return parsed.data;
}

function optionalDate(value: unknown, label: string) {
  return value === undefined || value === null || value === "" ? undefined : date(value, label);
}

export async function getAdminConfig(actor: AuthzUser) {
  assertAdmin(actor, "event:edit-config");
  await connectDb();
  const [colleges, sports, venues, events, fest] = await Promise.all([
    College.find().sort({ name: 1 }).lean(),
    Sport.find().sort({ name: 1 }).lean(),
    Venue.find().sort({ name: 1 }).lean(),
    Event.find().sort({ title: 1 }).lean(),
    FestSettings.findById("fest").lean(),
  ]);
  return {
    colleges: colleges.map((row) => ({ ...row, _id: String(row._id) })),
    sports: sports.map((row) => ({ ...row, _id: String(row._id) })),
    venues: venues.map((row) => ({ ...row, _id: String(row._id) })),
    events: events.map((row) => ({ ...row, _id: String(row._id) })),
    fest: fest ? { ...fest, _id: "fest", hostCollegeId: String(fest.hostCollegeId) } : null,
  };
}

export async function saveAdminConfig(actor: AuthzUser, input: unknown) {
  const parsed = mutationSchema.safeParse(input);
  if (!parsed.success) throw new Error("Invalid configuration request.");
  assertAdmin(
    actor,
    parsed.data.kind === "college" ? "college:manage" : "event:edit-config",
  );
  await connectDb();

  const { kind, data } = parsed.data;
  const recordId = parsed.data.kind === "fest" ? undefined : parsed.data.id;
  const before = kind === "fest"
    ? await FestSettings.findById("fest").lean()
    : recordId
      ? await (kind === "college" ? College : kind === "sport" ? Sport : kind === "venue" ? Venue : Event).findById(recordId).lean()
      : null;
  if (recordId && !before) throw new StaffConfigError("Configuration record not found.", 404);

  let saved: { _id: mongoose.Types.ObjectId | string };
  let auditAfter: Record<string, unknown> = {};
  if (kind === "college") {
    const value = z.object({
      name: z.string().trim().min(1).max(120),
      shortName: z.string().trim().min(1).max(40),
      slug,
      city: z.string().trim().min(1).max(120),
      logoPath: z.string().trim().max(500).optional().or(z.literal("")),
      isHost: z.boolean().default(false),
      registrationEnabled: z.boolean().default(false),
    }).parse(data);
    auditAfter = value;
    saved = recordId
      ? await College.findByIdAndUpdate(recordId, value, { new: true, runValidators: true }).orFail()
      : await College.create(value);
  } else if (kind === "sport") {
    const value = z.object({
      name: z.string().trim().min(1).max(100),
      slug,
      iconKey: z.string().trim().min(1).max(60),
      colorKey: z.string().trim().min(1).max(60),
    }).parse(data);
    auditAfter = value;
    saved = recordId
      ? await Sport.findByIdAndUpdate(recordId, value, { new: true, runValidators: true }).orFail()
      : await Sport.create(value);
  } else if (kind === "venue") {
    const value = z.object({
      name: z.string().trim().min(1).max(120),
      slug,
      kind: z.string().trim().min(1).max(60),
      notes: z.string().trim().max(500).optional().or(z.literal("")),
      mapPoint: z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) }).optional(),
    }).parse(data);
    auditAfter = value;
    saved = recordId
      ? await Venue.findByIdAndUpdate(recordId, value, { new: true, runValidators: true }).orFail()
      : await Venue.create(value);
  } else if (kind === "event") {
    const existing = before as { confirmedCount?: number; heldCount?: number } | null;
    const raw = {
      ...data,
      regOpenAt: optionalDate(data.regOpenAt, "Registration open time"),
      regCloseAt: optionalDate(data.regCloseAt, "Registration close time"),
      confirmedCount: existing?.confirmedCount ?? 0,
      heldCount: existing?.heldCount ?? 0,
      slots: Array.isArray(data.slots)
        ? data.slots.map((slot) => {
            if (!slot || typeof slot !== "object") throw new Error("Each slot must be an object.");
            const value = slot as Record<string, unknown>;
            return {
              ...value,
              start: date(value.start, "Slot start"),
              end: date(value.end, "Slot end"),
            };
          })
        : data.slots,
    };
    const value = eventSchema.parse(raw);
    auditAfter = value;
    if (
      value.capacity !== undefined &&
      value.capacity < (existing?.confirmedCount ?? 0) + (existing?.heldCount ?? 0)
    )
      throw new Error("Capacity cannot be lower than confirmed registrations plus active holds.");
    saved = recordId
      ? await Event.findByIdAndUpdate(recordId, value, { new: true, runValidators: true }).orFail()
      : await Event.create(value);
  } else {
    const value = z.object({
      name: z.string().trim().min(1).max(120),
      organiserName: z.string().trim().max(160).optional(),
      timezone: z.string().refine((value) => {
        try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; } catch { return false; }
      }),
      startDate: z.coerce.date(),
      endDate: z.coerce.date(),
      hostCollegeId: id,
      medalPoints: z.object({
        gold: z.number().int().nonnegative(),
        silver: z.number().int().nonnegative(),
        bronze: z.number().int().nonnegative(),
      }).default({ gold: 3, silver: 2, bronze: 1 }),
      gstRateBps: z.number().int().min(1).max(10_000).optional(),
      chatDmsEnabled: z.boolean().default(false),
    }).refine((input) => input.endDate >= input.startDate, "Fest end date must not be before its start.")
      .parse(data);
    auditAfter = value;
    saved = await FestSettings.findByIdAndUpdate(
      "fest",
      value,
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).orFail();
  }

  const entityId = new mongoose.Types.ObjectId();
  await AuditLog.create({
    actorId: actor.id,
    action: `staff.config.${kind}.${recordId ? "update" : "create"}`,
    entityType: kind === "fest" ? "FestSettings" : kind,
    entityId,
    before: before ? { ...(before as Record<string, unknown>), id: String(before._id) } : undefined,
    after: { ...auditAfter, id: String(saved._id) },
  });
  return { id: String(saved._id) };
}
