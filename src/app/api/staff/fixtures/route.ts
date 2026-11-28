import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { can } from "@/lib/authz";
import { connectDb } from "@/lib/db";
import { AuditLog } from "@/models/AuditLog";
import { Fixture } from "@/models/Fixture";
import { currentUser } from "@/server/current-user";
import { publishRealtime } from "@/server/messaging";

export const dynamic = "force-dynamic";

const inputSchema = z.object({
  eventId: z.string().regex(/^[a-f\d]{24}$/i),
  round: z.coerce.number().int().min(1),
  matchNo: z.coerce.number().int().min(1),
  status: z.enum(["scheduled", "live", "completed", "postponed"]).optional(),
  sides: z.array(z.object({
    teamId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    registrationId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    collegeId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    label: z.string().trim().min(1).max(120),
  })).max(2).optional(),
  scores: z.array(z.coerce.number().int().min(0)).max(2).optional(),
  winnerSide: z.union([z.literal(0), z.literal(1)]).optional(),
  start: z.coerce.date().optional(),
  venueId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

export async function GET(request: Request) {
  const user = await currentUser();
  const eventId = new URL(request.url).searchParams.get("eventId");
  if (!eventId || !mongoose.Types.ObjectId.isValid(eventId)) {
    return NextResponse.json({ error: "Valid eventId is required." }, { status: 400 });
  }
  if (!user || !can(user, "fixture:read", { eventId })) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  await connectDb();
  const fixtures = await Fixture.find({ eventId }).sort({ round: 1, matchNo: 1 }).lean();
  return NextResponse.json({ fixtures });
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  const parsed = inputSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid fixture." }, { status: 400 });
  const data = parsed.data;
  if (!can(user, "fixture:edit", { eventId: data.eventId }) && !can(user, "score:edit", { eventId: data.eventId })) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  await connectDb();
  const before = await Fixture.findOne({ eventId: data.eventId, round: data.round, matchNo: data.matchNo }).lean();
  const fixture = await Fixture.findOneAndUpdate(
    { eventId: data.eventId, round: data.round, matchNo: data.matchNo },
    {
      $set: {
        ...(data.status ? { status: data.status } : {}),
        ...(data.sides ? { sides: data.sides } : {}),
        ...(data.scores ? { "score.sides": data.scores } : {}),
        ...(data.winnerSide !== undefined ? { winnerSide: data.winnerSide } : {}),
        ...(data.start || data.venueId ? { slot: { start: data.start, venueId: data.venueId } } : {}),
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
  await AuditLog.create({
    actorId: user.id,
    action: data.status === "completed" ? "fixture.completed" : "fixture.updated",
    entityType: "Fixture",
    entityId: fixture._id,
    before,
    after: fixture,
  });
  try {
    await publishRealtime("scores:live", "score.update", fixture);
    await publishRealtime(`scores:event:${data.eventId}`, "score.update", fixture);
  } catch {
    // Database data remains authoritative; the poll fallback handles the outage.
  }
  return NextResponse.json({ fixture });
}
