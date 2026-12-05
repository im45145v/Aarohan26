import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { can } from "@/lib/authz";
import { canTransitionFixtureStatus } from "@/lib/fixture-status";
import { connectDb } from "@/lib/db";
import { formatEventDateTime } from "@/lib/time";
import { AuditLog } from "@/models/AuditLog";
import { Event } from "@/models/Event";
import { Fixture } from "@/models/Fixture";
import { Notification } from "@/models/Notification";
import { Registration } from "@/models/Registration";
import { Venue } from "@/models/Venue";
import { currentUser } from "@/server/current-user";
import { publishScoreUpdate } from "@/server/messaging";
import { badOrigin, sameOrigin } from "@/server/staff-route";

export const dynamic = "force-dynamic";
const id = z.string().regex(/^[a-f\d]{24}$/i);
const common = { eventId: id, fixtureId: id };
const inputSchema = z.discriminatedUnion("status", [
  z.object({ ...common, status: z.literal("scheduled"), start: z.iso.datetime({ offset: true }), venueId: id }).strict(),
  z.object({ ...common, status: z.literal("postponed") }).strict(),
  z.object({ ...common, status: z.literal("cancelled") }).strict(),
]);

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  let input: unknown;
  try { input = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: "Invalid fixture schedule." }, { status: 400 });
  const data = parsed.data;
  if (!can(user, "fixture:edit", { eventId: data.eventId })) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  await connectDb();
  await Notification.init();
  const session = await mongoose.startSession();
  const changeId = randomUUID();
  let changed = false;
  try {
    await session.withTransaction(async () => {
      changed = false;
      const fixture = await Fixture.findOne({ _id: data.fixtureId, eventId: data.eventId }).session(session);
      if (!fixture) throw new ScheduleError("Fixture not found.", 404);
      if (!canTransitionFixtureStatus(fixture.status, data.status))
        throw new ScheduleError("Invalid fixture status transition.", 409);
      if (fixture.status === data.status && data.status !== "scheduled") return;
      const event = await Event.findById(data.eventId).select("title slug").session(session)
        .lean<{ title: string; slug: string }>();
      if (!event) throw new ScheduleError("Event not found.", 404);
      let venueName: string | undefined;
      if (data.status === "scheduled") {
        const venue = await Venue.findById(data.venueId).select("name").session(session).lean<{ name: string }>();
        if (!venue) throw new ScheduleError("Venue not found.", 400);
        venueName = venue.name;
        if (fixture.status === "scheduled" &&
            fixture.slot?.start?.getTime() === new Date(data.start).getTime() &&
            String(fixture.slot?.venueId) === data.venueId.toLowerCase()) return;
      } else if (fixture.status === "postponed") return;

      const before = fixture.toObject();
      fixture.status = data.status;
      if (data.status === "scheduled") {
        fixture.set("slot", { start: new Date(data.start), venueId: data.venueId });
      }
      await fixture.save({ session });
      const sides = fixture.sides as { teamId?: mongoose.Types.ObjectId; registrationId?: mongoose.Types.ObjectId }[];
      const registrations = await Registration.find({
        eventId: data.eventId,
        status: "confirmed",
        $or: [
          { _id: { $in: sides.flatMap((side) => side.registrationId ? [side.registrationId] : []) } },
          { teamId: { $in: sides.flatMap((side) => side.teamId ? [side.teamId] : []) } },
        ],
      }).select("userId").session(session).lean<{ userId: mongoose.Types.ObjectId }[]>();
      const users = [...new Set(registrations.map((registration) => String(registration.userId)))];
      const body = data.status === "postponed"
        ? `Your ${event.title} fixture has been postponed.`
        : data.status === "cancelled"
          ? `Your ${event.title} fixture has been cancelled.`
          : `Your ${event.title} fixture is scheduled for ${formatEventDateTime(data.start)} at ${venueName}.`;
      if (users.length) await Notification.insertMany(users.map((userId) => ({
        userId, kind: "announcement", title: "Fixture schedule changed", body,
        link: `/events/${event.slug}`, dedupeKey: `fixture-schedule:${changeId}:${userId}`,
      })), { session });
      await AuditLog.create([{ actorId: user.id, action: "fixture.schedule", entityType: "Fixture",
        entityId: fixture._id, before, after: fixture.toObject() }], { session });
      changed = true;
    });
  } catch (error) {
    if (error instanceof ScheduleError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  } finally { await session.endSession(); }
  if (changed) {
    try {
      await Promise.all([
        publishScoreUpdate(data.eventId),
      ]);
    } catch {
      console.warn("Realtime fixture publication failed; clients must poll for updates.");
    }
  }
  return NextResponse.json({ changed });
}

class ScheduleError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
