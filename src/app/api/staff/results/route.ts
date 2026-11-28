import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { can } from "@/lib/authz";
import { connectDb } from "@/lib/db";
import { AuditLog } from "@/models/AuditLog";
import { Event } from "@/models/Event";
import { Registration } from "@/models/Registration";
import { Result } from "@/models/Result";
import { Team } from "@/models/Team";
import { currentUser } from "@/server/current-user";
import { publishRealtime } from "@/server/messaging";
import { badOrigin, sameOrigin } from "@/server/staff-route";

export const dynamic = "force-dynamic";
const id = z.string().regex(/^[a-f\d]{24}$/i);
const schema = z.object({
  eventId: id,
  placings: z.array(z.object({
    rank: z.number().int().min(1).max(3),
    teamId: id.optional(), userId: id.optional(), collegeId: id,
  }).strict().refine((value) => Boolean(value.teamId) !== Boolean(value.userId)))
    .min(1).max(4),
}).strict().refine(({ placings }) =>
  [1, 2].every((rank) => placings.filter((placing) => placing.rank === rank).length <= 1) &&
  placings.filter((placing) => placing.rank === 3).length <= 2 &&
  new Set(placings.map((placing) => (placing.teamId ?? placing.userId)?.toLowerCase())).size === placings.length,
);

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  let input: unknown;
  try { input = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: "Invalid placings." }, { status: 400 });
  const { eventId, placings } = parsed.data;
  if (!can(user, "score:edit", { eventId })) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  await connectDb();
  await Result.init();
  const session = await mongoose.startSession();
  let saved: unknown;
  try {
    await session.withTransaction(async () => {
      const event = await Event.findById(eventId).session(session).select("participation").lean<{ participation: "solo" | "team" }>();
      if (!event) throw new ResultError("Event not found.", 404);
      for (const placing of placings) {
        if (event.participation === "team" && placing.teamId && !placing.userId) {
          if (!await Team.exists({ _id: placing.teamId, eventId, collegeId: placing.collegeId, status: "confirmed" }).session(session)) {
            throw new ResultError("Each team must be confirmed for this event and college.", 400);
          }
        } else if (event.participation === "solo" && placing.userId && !placing.teamId) {
          if (!await Registration.exists({ userId: placing.userId, eventId, collegeId: placing.collegeId, status: "confirmed" }).session(session)) {
            throw new ResultError("Each participant must be confirmed for this event and college.", 400);
          }
        } else {
          throw new ResultError("Placings must match the event participation type.", 400);
        }
      }
      const before = await Result.findOne({ eventId }).session(session).lean();
      const result = await Result.findOneAndUpdate(
        { eventId }, { $set: { placings } }, { upsert: true, new: true, runValidators: true, session },
      ).lean();
      await AuditLog.create([{ actorId: user.id, action: "result.updated", entityType: "Result",
        entityId: result._id, before, after: result }], { session });
      saved = result;
    });
  } catch (error) {
    if (error instanceof ResultError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  } finally { await session.endSession(); }
  try {
    await Promise.all([
      publishRealtime("scores:live", "score.update", { eventId }),
      publishRealtime(`scores:event:${eventId}`, "score.update", { eventId }),
    ]);
  } catch {
    console.warn("Realtime results publication failed; clients must poll for updates.");
  }
  return NextResponse.json({ result: saved });
}

class ResultError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
