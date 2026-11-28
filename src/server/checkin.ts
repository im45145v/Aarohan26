import "server-only";

import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { can, type AuthzUser } from "@/lib/authz";
import { consumeRateLimit } from "@/lib/rate-limit";
import { connectDb } from "@/lib/db";
import { Checkin } from "@/models/Checkin";
import { College } from "@/models/College";
import { Event } from "@/models/Event";
import { Registration } from "@/models/Registration";
import { ScanAttempt } from "@/models/ScanAttempt";
import { Team } from "@/models/Team";
import { User } from "@/models/User";

const objectId = z.string().regex(/^[a-f\d]{24}$/i);

export class CheckinError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

const scanInput = z.object({
  clientScanId: z.string().uuid(),
  eventId: objectId,
  registrationId: objectId.optional(),
  ticketToken: z.string().regex(/^[A-Za-z0-9_-]{20,64}$/).optional(),
  shortCode: z.string().regex(/^[A-Za-z0-9]{3}-[A-Za-z0-9]{3}$/).optional(),
  gate: z.string().trim().min(1).max(80),
  method: z.enum(["qr", "manual"]),
  scannedAt: z.coerce.date(),
  deviceId: z.string().trim().max(120).optional(),
}).refine((value) => value.method === "qr" ? Boolean(value.ticketToken) : Boolean(value.shortCode));

type RegistrationRow = {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  eventId: mongoose.Types.ObjectId;
  collegeId: mongoose.Types.ObjectId;
  teamId?: mongoose.Types.ObjectId;
  status: string;
  qrToken?: string;
  revokedQrHash?: string;
  shortCode?: string;
  checkedInAt?: Date;
};

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function dateWithinWindow(date: Date, now = Date.now()) {
  return Math.abs(now - date.getTime()) <= 24 * 60 * 60_000;
}

async function assertCanScan(actor: AuthzUser, eventId: string) {
  if (!can(actor, "checkin:scan", { eventId }))
    throw new CheckinError("You cannot scan for this event.", 403);
}

export async function makeScanManifest(actor: AuthzUser, eventIdsInput: unknown) {
  const parsed = z.array(objectId).min(1).max(30).safeParse(eventIdsInput);
  if (!parsed.success) throw new CheckinError("Choose one or more valid events.", 400);
  const eventIds = [...new Set(parsed.data)];
  await Promise.all(eventIds.map((id) => assertCanScan(actor, id)));
  await connectDb();
  const [events, registrations] = await Promise.all([
    Event.find({ _id: { $in: eventIds } }).select("title").lean<{ _id: mongoose.Types.ObjectId; title: string }[]>(),
    Registration.find({
      eventId: { $in: eventIds },
      status: { $in: ["confirmed", "refunded", "cancelled"] },
    })
      .select("userId eventId collegeId teamId status shortCode checkedInAt +qrToken +revokedQrHash")
      .lean<RegistrationRow[]>(),
  ]);
  const allowedEvents = new Set(events.map((event) => String(event._id)));
  const validRegistrations = registrations.filter((row) => allowedEvents.has(String(row.eventId)));
  const [users, colleges, teams] = await Promise.all([
    User.find({ _id: { $in: validRegistrations.map((row) => row.userId) } }).select("name").lean<{ _id: mongoose.Types.ObjectId; name?: string }[]>(),
    College.find({ _id: { $in: validRegistrations.map((row) => row.collegeId) } }).select("shortName name").lean<{ _id: mongoose.Types.ObjectId; shortName?: string; name: string }[]>(),
    Team.find({ _id: { $in: validRegistrations.flatMap((row) => row.teamId ? [row.teamId] : []) } }).select("name").lean<{ _id: mongoose.Types.ObjectId; name: string }[]>(),
  ]);
  const eventNames = new Map(events.map((row) => [String(row._id), row.title]));
  const userNames = new Map(users.map((row) => [String(row._id), row.name || "Attendee"]));
  const collegeNames = new Map(colleges.map((row) => [String(row._id), row.shortName || row.name]));
  const teamNames = new Map(teams.map((row) => [String(row._id), row.name]));
  const entries = validRegistrations.flatMap((row) => {
    const eventId = String(row.eventId);
    const base = {
      registrationId: String(row._id),
      eventId,
      eventTitle: eventNames.get(eventId) || "Event",
      shortCode: row.shortCode || "",
      displayName: userNames.get(String(row.userId)) || "Attendee",
      college: collegeNames.get(String(row.collegeId)) || "College",
      teamName: row.teamId ? teamNames.get(String(row.teamId)) : undefined,
      status: row.status === "confirmed" ? "confirmed" as const : "void" as const,
      checkedInAt: row.checkedInAt?.toISOString(),
    };
    if (row.status === "confirmed" && row.qrToken) {
      return [{ ...base, tokenHash: hashToken(row.qrToken) }];
    }
    if (row.revokedQrHash) {
      return [{ ...base, tokenHash: row.revokedQrHash }];
    }
    return [];
  });
  const canonical = JSON.stringify(entries.map(({ registrationId, eventId, tokenHash, status }) => ({
    registrationId, eventId, tokenHash, status,
  })));
  const version = createHash("sha256").update(canonical).digest("hex").slice(0, 20);
  return {
    version,
    generatedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
    entries,
  };
}

async function saveScanAttempt(input: z.infer<typeof scanInput>, actorId: string, result: string, registrationId?: mongoose.Types.ObjectId) {
  try {
    await ScanAttempt.create({
      clientScanId: input.clientScanId,
      registrationId,
      eventId: input.eventId,
      scannerId: actorId,
      scannedAt: input.scannedAt,
      gate: input.gate,
      method: input.method,
      result,
    });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
}

async function resolveRegistration(input: z.infer<typeof scanInput>) {
  if (input.method === "manual") {
    return Registration.findOne({
      _id: input.registrationId,
      eventId: input.eventId,
      shortCode: input.shortCode?.toUpperCase(),
    }).select("+qrToken +revokedQrHash").lean<RegistrationRow>();
  }
  const tokenHash = hashToken(input.ticketToken!);
  return (
    await Registration.findOne({ qrToken: input.ticketToken })
      .select("+qrToken +revokedQrHash")
      .lean<RegistrationRow>()
  ) ?? Registration.findOne({ revokedQrHash: tokenHash })
    .select("+qrToken +revokedQrHash")
    .lean<RegistrationRow>();
}

async function commitConfirmedScan(
  scan: z.infer<typeof scanInput>,
  actorId: string,
  registration: RegistrationRow,
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const session = await mongoose.startSession();
    try {
      const outcome = await session.withTransaction(async () => {
        const existing = await ScanAttempt.findOne({ clientScanId: scan.clientScanId })
          .session(session).lean<{ result: string }>();
        if (existing) return { result: existing.result };

        const currentRegistration = await Registration.findOne({
          _id: registration._id,
          eventId: registration.eventId,
          status: "confirmed",
          qrToken: registration.qrToken,
        }).session(session).lean();
        let result: "accepted" | "duplicate" | "void" = "void";
        let previous: { scannedAt: Date; gate: string } | null = null;
        if (currentRegistration) {
          previous = await Checkin.findOne({
            registrationId: registration._id, eventId: registration.eventId,
          }).session(session).lean<{ scannedAt: Date; gate: string }>();
          const isEarlier = !previous || scan.scannedAt < previous.scannedAt;
          const updated = await Registration.updateOne(
            { _id: registration._id, status: "confirmed", qrToken: registration.qrToken },
            { $set: { checkedInAt: previous && !isEarlier ? previous.scannedAt : scan.scannedAt } },
            { session },
          );
          if (!updated.matchedCount) throw new Error("Registration changed during scan.");
          if (isEarlier) {
            await Checkin.updateOne(
              { registrationId: registration._id, eventId: registration.eventId },
              { $set: {
                scannedAt: scan.scannedAt, gate: scan.gate, scannerId: actorId,
                method: scan.method, deviceId: scan.deviceId,
              } },
              { upsert: true, session, runValidators: true },
            );
            result = "accepted";
          } else {
            result = "duplicate";
          }
        }
        await ScanAttempt.create([{
          clientScanId: scan.clientScanId, registrationId: registration._id,
          eventId: scan.eventId, scannerId: actorId, scannedAt: scan.scannedAt,
          gate: scan.gate, method: scan.method, result,
        }], { session });
        return { result, previous };
      });
      if (!outcome) throw new Error("Scan transaction did not complete.");
      return outcome;
    } catch (error) {
      if (!(error && typeof error === "object" && "code" in error && error.code === 11000) || attempt === 2) {
        throw error;
      }
    } finally {
      await session.endSession();
    }
  }
  throw new Error("Scan transaction retries exhausted.");
}

export async function syncScans(actor: AuthzUser, input: unknown) {
  const parsed = z.object({ scans: z.array(scanInput).min(1).max(100) }).safeParse(input);
  if (!parsed.success) throw new CheckinError("Invalid scan batch.", 400);
  await connectDb();
  await Promise.all([Checkin.init(), ScanAttempt.init()]);
  if (!await consumeRateLimit(`scan-sync:${actor.id}`, 30, 60_000))
    throw new CheckinError("Too many scan sync requests.", 429);
  const results = [];
  for (const scan of parsed.data.scans) {
    await assertCanScan(actor, scan.eventId);
    if (!dateWithinWindow(scan.scannedAt))
      throw new CheckinError("Scan time is outside the permitted sync window.", 400);
    const existing = await ScanAttempt.findOne({ clientScanId: scan.clientScanId }).lean<{ result: string; registrationId?: mongoose.Types.ObjectId }>();
    if (existing) {
      results.push({ clientScanId: scan.clientScanId, result: existing.result });
      continue;
    }
    const registration = await resolveRegistration(scan);
    if (!registration) {
      await saveScanAttempt(scan, actor.id, "unknown");
      results.push({ clientScanId: scan.clientScanId, result: "unknown" });
      continue;
    }
    if (String(registration.eventId) !== scan.eventId) {
      const canSeeActual = can(actor, "checkin:scan", { eventId: String(registration.eventId) });
      await saveScanAttempt(scan, actor.id, "wrong_event", registration._id);
      results.push({
        clientScanId: scan.clientScanId,
        result: "wrong_event",
        ...(canSeeActual ? await scanDisplay(registration) : {}),
      });
      continue;
    }
    if (registration.status !== "confirmed" || !registration.qrToken) {
      await saveScanAttempt(scan, actor.id, "void", registration._id);
      results.push({ clientScanId: scan.clientScanId, result: "void", ...(await scanDisplay(registration)) });
      continue;
    }
    const outcome = await commitConfirmedScan(scan, actor.id, registration);
    results.push({
      clientScanId: scan.clientScanId,
      result: outcome.result,
      ...(outcome.result === "duplicate" && outcome.previous ? {
        checkedInAt: outcome.previous.scannedAt.toISOString(), gate: outcome.previous.gate,
      } : {}),
      ...(await scanDisplay(registration)),
    });
  }
  return { results };
}

async function scanDisplay(registration: RegistrationRow) {
  const [user, event, team] = await Promise.all([
    User.findById(registration.userId).select("name").lean<{ name?: string }>(),
    Event.findById(registration.eventId).select("title").lean<{ title: string }>(),
    registration.teamId ? Team.findById(registration.teamId).select("name").lean<{ name: string }>() : null,
  ]);
  const teamProgress = registration.teamId
    ? await Registration.countDocuments({ teamId: registration.teamId, status: "confirmed", checkedInAt: { $exists: true } })
    : undefined;
  const teamTotal = registration.teamId
    ? await Registration.countDocuments({ teamId: registration.teamId, status: "confirmed" })
    : undefined;
  return {
    name: user?.name || "Attendee",
    event: event?.title || "Event",
    team: team?.name,
    ...(teamTotal !== undefined ? { teamProgress, teamTotal } : {}),
  };
}

export async function getOwnTickets(userId: string) {
  await connectDb();
  const rows = await Registration.find({ userId })
    .select("eventId teamId status shortCode checkedInAt orderId +qrToken")
    .sort({ createdAt: -1 })
    .lean<RegistrationRow[]>();
  const [events, teams] = await Promise.all([
    Event.find({ _id: { $in: rows.map((row) => row.eventId) } })
      .select("title slug slots sportId")
      .lean<{ _id: mongoose.Types.ObjectId; title: string; slug: string; slots: { start: Date; end: Date; venueId: mongoose.Types.ObjectId }[]; sportId: mongoose.Types.ObjectId }[]>(),
    Team.find({ _id: { $in: rows.flatMap((row) => row.teamId ? [row.teamId] : []) } }).select("name").lean<{ _id: mongoose.Types.ObjectId; name: string }[]>(),
  ]);
  const venues = await (await import("@/models/Venue")).Venue.find({ _id: { $in: events.flatMap((event) => event.slots.map((slot) => slot.venueId)) } }).select("name").lean<{ _id: mongoose.Types.ObjectId; name: string }[]>();
  const eventMap = new Map(events.map((row) => [String(row._id), row]));
  const teamMap = new Map(teams.map((row) => [String(row._id), row.name]));
  const venueMap = new Map(venues.map((row) => [String(row._id), row.name]));
  return rows.map((row) => {
    const event = eventMap.get(String(row.eventId));
    const slot = event?.slots[0];
    return {
      registrationId: String(row._id),
      title: event?.title || "Event",
      slug: event?.slug,
      slotStart: slot?.start.toISOString(),
      slotEnd: slot?.end.toISOString(),
      venue: slot ? venueMap.get(String(slot.venueId)) || "Venue" : "Venue",
      teamName: row.teamId ? teamMap.get(String(row.teamId)) : undefined,
      shortCode: row.shortCode || "",
      qrToken: row.status === "confirmed" ? row.qrToken : undefined,
      status: row.status === "confirmed" ? "confirmed" : row.status === "refunded" || row.status === "cancelled" ? "void" : row.status,
      checkedIn: Boolean(row.checkedInAt),
      checkedInAt: row.checkedInAt?.toISOString(),
      lastSyncedAt: new Date().toISOString(),
    };
  });
}

export async function findAllowedScanEvents(actor: AuthzUser) {
  await connectDb();
  const all = await Event.find({ status: { $ne: "archived" } }).select("_id title slots").sort({ title: 1 }).lean<{ _id: mongoose.Types.ObjectId; title: string; slots: { start: Date }[] }[]>();
  return all.filter((event) => can(actor, "checkin:scan", { eventId: String(event._id) }))
    .map((event) => ({ id: String(event._id), title: event.title }));
}
