import "server-only";
import { Types } from "mongoose";
import { getFestWindow } from "@/lib/clock";
import { getServerEnv } from "@/lib/env";
import { medalTally } from "@/lib/medals";
import { nextDate, startOfZonedDay } from "@/lib/time";
import { demoVisibilityFilter } from "@/lib/demo-data";
import { College } from "@/models/College";
import { Fixture } from "@/models/Fixture";
import { FestSettings } from "@/models/FestSettings";
import { Result } from "@/models/Result";

type FixtureRow = {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  status: string;
  slot?: { start?: Date };
  sides: { label: string }[];
  score?: { sides?: number[] };
};

export async function getHomeScores(
  phase: "teaser" | "pre" | "live" | "post",
  eventIds: string[],
  registrations: { id: string; status: string; team?: { id: string } }[],
) {
  if (phase === "teaser") return { fixtures: [], tally: [] };
  const confirmed = registrations.filter((registration) => registration.status === "confirmed");
  const ownRegistrations = confirmed.map((registration) => registration.id);
  const ownTeams = confirmed.flatMap((registration) =>
    registration.team ? [registration.team.id] : [],
  );
  const fest = getFestWindow();
  const firstDay = startOfZonedDay(fest.startDate, fest.timeZone);
  const dayAfterLast = startOfZonedDay(nextDate(fest.endDate), fest.timeZone);
  const demoFilter = demoVisibilityFilter(getServerEnv().NEXT_PUBLIC_DEMO);
  const query =
    phase === "pre"
      ? {
          status: { $in: ["scheduled", "postponed"] },
          $or: [
            { "sides.registrationId": { $in: ownRegistrations } },
            { "sides.teamId": { $in: ownTeams } },
          ],
        }
      : phase === "live"
        ? { status: "live" }
        : { status: "completed", "score.sides.0": { $exists: true } };
  const [fixtures, results, settings, colleges] = await Promise.all([
    Fixture.find({
      ...demoFilter,
      eventId: { $in: eventIds },
      "slot.start": { $gte: firstDay, $lt: dayAfterLast },
      ...query,
    })
      .select("eventId status slot.start sides.label score.sides")
      .sort(phase === "post" ? { updatedAt: -1 } : { "slot.start": 1 })
      .limit(5)
      .lean<FixtureRow[]>(),
    phase === "pre"
      ? []
      : Result.find({ eventId: { $in: eventIds } })
          .select("placings.rank placings.collegeId")
          .lean<{ placings: { rank: number; collegeId: Types.ObjectId }[] }[]>(),
    phase === "pre"
      ? null
      : FestSettings.findById("fest")
          .select("medalPoints")
          .lean<{ medalPoints?: { gold: number; silver: number; bronze: number } }>(),
    phase === "pre"
      ? []
      : College.find()
          .select("name shortName")
          .lean<{ _id: Types.ObjectId; name: string; shortName?: string }[]>(),
  ]);
  const names = new Map(
    colleges.map((college) => [String(college._id), college.shortName || college.name]),
  );
  const tally = medalTally(
    results.map((result) => ({
      placings: result.placings.map((placing) => ({
        rank: placing.rank,
        collegeId: String(placing.collegeId),
      })),
    })),
    settings?.medalPoints,
  )
    .slice(0, 3)
    .map((row) => ({
      ...row,
      name: names.get(row.collegeId) ?? "College",
    }));
  return {
    fixtures: fixtures.map((fixture) => ({
      id: String(fixture._id),
      eventId: String(fixture.eventId),
      status: fixture.status,
      start: fixture.slot?.start?.toISOString(),
      sides: fixture.sides.map((side) => side.label),
      scores: fixture.score?.sides ?? [],
    })),
    tally,
  };
}
