import mongoose from "mongoose";
import { z } from "zod";
import { can } from "@/lib/authz";
import { nextMatchPosition } from "@/lib/brackets";
import { connectDb } from "@/lib/db";
import { AuditLog } from "@/models/AuditLog";
import { Fixture } from "@/models/Fixture";
import { Registration } from "@/models/Registration";
import { Team } from "@/models/Team";
import { currentUser } from "@/server/current-user";
import { publishRealtime } from "@/server/messaging";
import { badOrigin, sameOrigin } from "@/server/staff-route";

export const dynamic = "force-dynamic";
const id = z.string().regex(/^[a-f\d]{24}$/i);
const position = z.object({ fixtureId: id, side: z.union([z.literal(0), z.literal(1)]) }).strict();
const schema = z.object({ eventId: id, first: position, second: position }).strict();

type Side = {
  teamId?: mongoose.Types.ObjectId;
  registrationId?: mongoose.Types.ObjectId;
  collegeId?: mongoose.Types.ObjectId;
  label: string;
};

function entrantId(side: Side | undefined) {
  return side?.teamId ? `team:${side.teamId}` : side?.registrationId ? `registration:${side.registrationId}` : null;
}

class SwapError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const actor = await currentUser();
  if (!actor) return Response.json({ error: "Sign in." }, { status: 401 });
  let input: unknown;
  try { input = await request.json(); } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return Response.json({ error: "Invalid side selection." }, { status: 400 });
  const { eventId, first, second } = parsed.data;
  if (!can(actor, "fixture:edit", { eventId })) return Response.json({ error: "Forbidden." }, { status: 403 });
  if (first.fixtureId.toLowerCase() === second.fixtureId.toLowerCase() && first.side === second.side) {
    return Response.json({ error: "Choose two different sides." }, { status: 400 });
  }
  await connectDb();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const fixtures = await Fixture.find({ eventId, _id: { $in: [first.fixtureId, second.fixtureId] } }).session(session);
      const firstFixture = fixtures.find((fixture) => String(fixture._id) === first.fixtureId.toLowerCase());
      const secondFixture = fixtures.find((fixture) => String(fixture._id) === second.fixtureId.toLowerCase());
      if (!firstFixture || !secondFixture) throw new SwapError("Fixture not found.", 404);
      const distinct = firstFixture !== secondFixture;
      if (firstFixture.round !== 1 || secondFixture.round !== 1 ||
          (distinct && (!firstFixture.nextFixtureId || !secondFixture.nextFixtureId))) {
        throw new SwapError("Swap entrants only in first-round elimination fixtures; round-robin sides can only be reversed within one fixture.", 409);
      }
      for (const fixture of fixtures) {
        const sides = fixture.sides as Side[];
        const automaticBye = fixture.status === "completed" && !fixture.score?.sides?.length &&
          sides.filter((side) => entrantId(side)).length === 1 &&
          Boolean(entrantId(sides[fixture.winnerSide]));
        if ((!["scheduled", "postponed"].includes(fixture.status) && !automaticBye) || fixture.score?.sides?.length) {
          throw new SwapError("Sides cannot be changed after a fixture has started.", 409);
        }
      }
      const firstSide = firstFixture.sides[first.side]?.toObject() as Side | undefined;
      const secondSide = secondFixture.sides[second.side]?.toObject() as Side | undefined;
      if (!entrantId(firstSide) || !entrantId(secondSide) || entrantId(firstSide) === entrantId(secondSide)) {
        throw new SwapError("Choose two different confirmed entrants.", 400);
      }
      for (const side of [firstSide!, secondSide!]) {
        const eligible = side.teamId
          ? await Team.exists({ _id: side.teamId, eventId, status: "confirmed" }).session(session)
          : await Registration.exists({ _id: side.registrationId, eventId, status: "confirmed" }).session(session);
        if (!eligible) throw new SwapError("Both entrants must still be confirmed.", 409);
      }
      const before = fixtures.map((fixture) => fixture.toObject());
      const parentIds = fixtures.filter((fixture) => fixture.status === "completed" && fixture.nextFixtureId)
        .map((fixture) => fixture.nextFixtureId);
      const parents = await Fixture.find({ eventId, _id: { $in: parentIds } }).session(session);
      for (const fixture of fixtures.filter((item) => item.status === "completed" && item.nextFixtureId)) {
        const parent = parents.find((item) => String(item._id) === String(fixture.nextFixtureId));
        const target = nextMatchPosition(fixture.matchNo).side;
        if (!parent || !["scheduled", "postponed"].includes(parent.status) ||
            parent.score?.sides?.length || entrantId(parent.sides[target]) !== entrantId(fixture.sides[fixture.winnerSide])) {
          throw new SwapError("An advanced bye cannot be changed after its next fixture has started.", 409);
        }
      }
      firstFixture.sides[first.side] = secondSide;
      secondFixture.sides[second.side] = firstSide;
      for (const fixture of fixtures.filter((item) => item.status === "completed" && item.nextFixtureId)) {
        const parent = parents.find((item) => String(item._id) === String(fixture.nextFixtureId))!;
        parent.sides[nextMatchPosition(fixture.matchNo).side] = fixture.sides[fixture.winnerSide];
      }
      for (const fixture of [...fixtures, ...parents]) await fixture.save({ session });
      await AuditLog.create([{ actorId: actor.id, action: "fixture.sides", entityType: "Event",
        entityId: eventId, before, after: fixtures.map((fixture) => fixture.toObject()) }], { session });
    });
  } catch (error) {
    if (error instanceof SwapError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  } finally {
    await session.endSession();
  }
  try {
    await Promise.all([
      publishRealtime("scores:live", "score.update", { eventId }),
      publishRealtime(`scores:event:${eventId}`, "score.update", { eventId }),
    ]);
  } catch {
    console.warn("Realtime fixture publication failed; clients must poll for updates.");
  }
  return Response.json({ ok: true });
}
