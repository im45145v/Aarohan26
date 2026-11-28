import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { can } from "@/lib/authz";
import { nextMatchPosition, singleEliminationBracket, roundRobin, type BracketSeed } from "@/lib/brackets";
import { connectDb } from "@/lib/db";
import { AuditLog } from "@/models/AuditLog";
import { Event } from "@/models/Event";
import { Fixture } from "@/models/Fixture";
import { Registration } from "@/models/Registration";
import { Team } from "@/models/Team";
import { User } from "@/models/User";
import { currentUser } from "@/server/current-user";
import { badOrigin, sameOrigin } from "@/server/staff-route";

export const dynamic = "force-dynamic";
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const schema = z.object({
  eventId: objectId,
  format: z.enum(["elimination", "round-robin"]),
  seedIds: z.array(objectId).min(2).max(128).refine(
    (ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length,
    "Entrants must be unique.",
  ),
}).strict();

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const actor = await currentUser();
  if (!actor) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  let input: unknown;
  try { input = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: "Invalid bracket request." }, { status: 400 });
  const { eventId, format, seedIds } = parsed.data;
  if (!can(actor, "fixture:edit", { eventId })) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  await connectDb();
  await Fixture.init();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const event = await Event.findById(eventId).session(session).lean<{ participation: "team" | "solo" }>();
      if (!event) throw new BracketError("Event not found.", 404);
      if (await Fixture.exists({ eventId }).session(session)) {
        throw new BracketError("Fixtures already exist for this event.", 409);
      }

      let eligible: BracketSeed[];
      if (event.participation === "team") {
        const teams = await Team.find({ eventId, status: "confirmed" }).session(session)
          .select("_id name collegeId").lean<{ _id: mongoose.Types.ObjectId; name: string; collegeId: mongoose.Types.ObjectId }[]>();
        eligible = teams.map((team) => ({ id: String(team._id), label: team.name, collegeId: String(team.collegeId) }));
      } else {
        const registrations = await Registration.find({ eventId, status: "confirmed" }).session(session)
          .select("_id userId collegeId").lean<{ _id: mongoose.Types.ObjectId; userId: mongoose.Types.ObjectId; collegeId: mongoose.Types.ObjectId }[]>();
        const users = await User.find({ _id: { $in: registrations.map((registration) => registration.userId) }, deletedAt: { $exists: false } })
          .session(session).select("_id name").lean<{ _id: mongoose.Types.ObjectId; name?: string }[]>();
        const names = new Map(users.map((user) => [String(user._id), user.name]));
        eligible = registrations.map((registration) => {
          const label = names.get(String(registration.userId));
          if (!label) throw new BracketError("Every confirmed participant must have an active name.", 409);
          return { id: String(registration._id), label, collegeId: String(registration.collegeId) };
        });
      }
      const byId = new Map(eligible.map((seed) => [seed.id, seed]));
      if (eligible.length !== seedIds.length || seedIds.some((id) => !byId.has(id.toLowerCase()))) {
        throw new BracketError("Seed order must include every confirmed entrant exactly once.", 400);
      }
      const seeds = seedIds.map((id) => byId.get(id.toLowerCase())!);
      const side = (seed: BracketSeed | null) => seed
        ? { [event.participation === "team" ? "teamId" : "registrationId"]: seed.id, collegeId: seed.collegeId, label: seed.label }
        : { label: "TBD" };

      if (format === "round-robin") {
        const matches = roundRobin(seeds).map((match, index) => ({
          eventId, round: 1, matchNo: index + 1, sides: match.sides.map(side),
        }));
        await Fixture.insertMany(matches, { session });
      } else {
        const bracket = singleEliminationBracket(seeds);
        const ids = bracket.map((round) => round.matches.map(() => new mongoose.Types.ObjectId()));
        const fixtures = bracket.flatMap((round, roundIndex) => round.matches.map((match, matchIndex) => {
          const sides = match.sides.map(side);
          const bye = roundIndex === 0 && match.sides.some((value) => value === null);
          return {
            _id: ids[roundIndex][matchIndex], eventId, round: round.round, matchNo: match.matchNo,
            sides, status: bye ? "completed" : "scheduled",
            ...(bye ? { winnerSide: match.sides[0] ? 0 : 1 } : {}),
            ...(ids[roundIndex + 1] ? { nextFixtureId: ids[roundIndex + 1][nextMatchPosition(match.matchNo).matchNo - 1] } : {}),
          };
        }));
        for (const match of bracket[0].matches) {
          const entrant = match.sides.find((value) => value !== null);
          if (entrant && match.sides.some((value) => value === null)) {
            const position = nextMatchPosition(match.matchNo);
            const target = fixtures.find((fixture) => String(fixture._id) === String(ids[1]?.[position.matchNo - 1]));
            if (target) target.sides[position.side] = side(entrant);
          }
        }
        await Fixture.insertMany(fixtures, { session });
      }
      await AuditLog.create([{ actorId: actor.id, action: "fixture.generate", entityType: "Event",
        entityId: eventId, after: { format, entrants: seeds.length } }], { session });
    });
  } catch (error) {
    if (error instanceof BracketError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
      return NextResponse.json({ error: "Fixtures already exist for this event." }, { status: 409 });
    }
    throw error;
  } finally {
    await session.endSession();
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}

class BracketError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
