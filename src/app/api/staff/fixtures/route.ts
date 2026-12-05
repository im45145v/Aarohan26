import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { can } from "@/lib/authz";
import { canTransitionFixtureStatus } from "@/lib/fixture-status";
import { connectDb } from "@/lib/db";
import { nextMatchPosition } from "@/lib/brackets";
import { AuditLog } from "@/models/AuditLog";
import { Fixture } from "@/models/Fixture";
import { currentUser } from "@/server/current-user";
import { publishScoreUpdate } from "@/server/messaging";
import { badOrigin, sameOrigin } from "@/server/staff-route";

export const dynamic = "force-dynamic";
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const inputSchema = z.object({
  eventId: objectId,
  round: z.number().int().min(1),
  matchNo: z.number().int().min(1),
  status: z.enum(["scheduled", "live", "completed"]),
  scores: z.tuple([z.number().int().min(0), z.number().int().min(0)]),
  winnerSide: z.union([z.literal(0), z.literal(1)]).optional(),
}).strict().refine(
  (value) => value.status === "completed" ? value.winnerSide !== undefined : value.winnerSide === undefined,
  "Choose a winner only when completing a match.",
);

export async function GET(request: Request) {
  const user = await currentUser();
  const eventId = new URL(request.url).searchParams.get("eventId");
  if (!eventId || !objectId.safeParse(eventId).success) {
    return NextResponse.json({ error: "Valid eventId is required." }, { status: 400 });
  }
  if (!user || !can(user, "fixture:edit", { eventId })) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  await connectDb();
  const fixtures = await Fixture.find({ eventId }).sort({ round: 1, matchNo: 1 }).lean();
  return NextResponse.json({ fixtures }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  let input: unknown;
  try { input = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: "Invalid score update." }, { status: 400 });
  const data = parsed.data;
  if (!can(user, "score:edit", { eventId: data.eventId })) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  await connectDb();
  const session = await mongoose.startSession();
  let updated: unknown;
  try {
    await session.withTransaction(async () => {
      const fixture = await Fixture.findOne({ eventId: data.eventId, round: data.round, matchNo: data.matchNo }).session(session);
      if (!fixture) throw new ScoreError("Fixture not found.", 404);
      if (fixture.status === "completed") throw new ScoreError("A completed fixture cannot be edited.", 409);
      if (!canTransitionFixtureStatus(fixture.status, data.status))
        throw new ScoreError("Invalid fixture status transition.", 409);
      if (fixture.status === "postponed") throw new ScoreError("Reschedule a postponed fixture before entering a score.", 409);
      if (fixture.sides.length !== 2 || fixture.sides.some((side: { teamId?: unknown; registrationId?: unknown }) => !side.teamId && !side.registrationId)) {
        throw new ScoreError("Both competitors must be known before entering a score.", 409);
      }
      const before = fixture.toObject();
      fixture.status = data.status;
      fixture.set("score.sides", data.scores);
      if (data.winnerSide !== undefined) fixture.winnerSide = data.winnerSide;
      await fixture.save({ session });

      if (data.status === "completed" && fixture.nextFixtureId) {
        const index = nextMatchPosition(fixture.matchNo).side;
        const next = await Fixture.findOne({
          _id: fixture.nextFixtureId,
          eventId: data.eventId,
          status: "scheduled",
          [`sides.${index}.label`]: "TBD",
        }).session(session);
        if (!next) throw new ScoreError("The next fixture is no longer available for advancement.", 409);
        next.sides[index] = fixture.sides[data.winnerSide!];
        await next.save({ session });
      }
      updated = fixture.toObject();
      await AuditLog.create([{ actorId: user.id, action: "fixture.score", entityType: "Fixture",
        entityId: fixture._id, before, after: updated }], { session });
    });
  } catch (error) {
    if (error instanceof ScoreError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  } finally {
    await session.endSession();
  }
  try {
    await Promise.all([
      publishScoreUpdate(data.eventId),
    ]);
  } catch {
    console.warn("Realtime score publication failed; clients must poll for updates.");
  }
  return NextResponse.json({ fixture: updated });
}

class ScoreError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
