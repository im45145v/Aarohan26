import mongoose from "mongoose";
import { nextMatchPosition, singleEliminationBracket, type BracketSeed } from "../src/lib/brackets";
import { nextDate, startOfZonedDay } from "../src/lib/time";
import { College } from "../src/models/College";
import { Event } from "../src/models/Event";
import { Fixture } from "../src/models/Fixture";
import { Sport } from "../src/models/Sport";
import { Team } from "../src/models/Team";
import { User } from "../src/models/User";
import { Venue } from "../src/models/Venue";
import { eventSchemaForFest } from "../src/lib/event-schema";
import { demoCatalogUpsertFilter } from "./seed-catalog";

type Fest = { startDate: string; endDate: string; timeZone: string };

export function assertDemoTarget(uriString: string, database: string, nodeEnv: string) {
  let uri: URL;
  try {
    uri = new URL(uriString);
  } catch (error) {
    if (error instanceof TypeError) throw new Error("Invalid demo MongoDB URI.");
    throw error;
  }
  if (
    nodeEnv === "production" ||
    uri.protocol !== "mongodb:" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(uri.hostname) ||
    !database.endsWith("_demo")
  ) {
    throw new Error(
      "Demo seed requires a local MongoDB and a database name ending in _demo, outside production.",
    );
  }
}

export function demoBracket(seeds: BracketSeed[], eventId: string, venueId: string, fest: Fest) {
  const secondDay = nextDate(fest.startDate);
  const thirdDay = nextDate(secondDay);
  if (thirdDay > fest.endDate) throw new Error("The demo bracket requires a three-day fest.");

  const bracket = singleEliminationBracket(seeds);
  if (seeds.length !== 6) throw new Error("The demo bracket requires six teams.");
  const ids = bracket.map((round) => round.matches.map(() => new mongoose.Types.ObjectId()));
  const side = (seed: BracketSeed | null) =>
    seed ? { teamId: seed.id, collegeId: seed.collegeId, label: seed.label } : { label: "TBD" };
  const dates = [fest.startDate, secondDay, thirdDay];
  const fixtures = bracket.flatMap((round, roundIndex) =>
    round.matches.map((match, matchIndex) => {
      const bye = roundIndex === 0 && match.sides.some((value) => value === null);
      const start = new Date(
        startOfZonedDay(dates[roundIndex], fest.timeZone).getTime() +
          (9 + matchIndex * 2) * 3_600_000,
      );
      return {
        _id: ids[roundIndex][matchIndex],
        eventId,
        round: round.round,
        matchNo: match.matchNo,
        sides: match.sides.map(side),
        status: bye ? "completed" : "scheduled",
        ...(bye ? { winnerSide: match.sides[0] ? 0 : 1 } : {}),
        slot: bye ? undefined : { start, venueId },
        ...(ids[roundIndex + 1]
          ? { nextFixtureId: ids[roundIndex + 1][nextMatchPosition(match.matchNo).matchNo - 1] }
          : {}),
      };
    }),
  );
  for (const match of bracket[0].matches) {
    const entrant = match.sides.find((value) => value !== null);
    if (entrant && match.sides.some((value) => value === null)) {
      const position = nextMatchPosition(match.matchNo);
      const target = fixtures.find(
        (fixture) => String(fixture._id) === String(ids[1][position.matchNo - 1]),
      );
      if (!target) throw new Error("Demo bracket advancement target is missing.");
      target.sides[position.side] = side(entrant);
    }
  }
  return fixtures;
}

export async function seedDemoFixtures(fest: Fest) {
  if (nextDate(nextDate(fest.startDate)) > fest.endDate) {
    throw new Error("The demo bracket requires a three-day fest.");
  }
  const [sport, colleges] = await Promise.all([
    Sport.findOne({ slug: "cricket" }),
    College.find({
      slug: {
        $in: ["iim-ranchi", "iim-calcutta", "iim-bodh-gaya", "iim-sambalpur", "iim-shillong"],
      },
    }),
  ]);
  if (!sport || colleges.length !== 5) {
    throw new Error("Run the normal catalog seed in the demo database first.");
  }
  const venue = await Venue.findOneAndUpdate(
    { slug: "demo-ground" },
    {
      $setOnInsert: {
        name: "Demo Ground",
        slug: "demo-ground",
        kind: "ground",
        mapPoint: { x: 25, y: 30 },
        isDemo: true,
      },
    },
    { upsert: true, returnDocument: "after" },
  );
  const collegeBySlug = new Map(colleges.map((college) => [college.slug, college]));
  const firstDay = startOfZonedDay(fest.startDate, fest.timeZone);
  const eventData = eventSchemaForFest(fest).parse({
    sportId: String(sport._id),
    title: "Demo Bracket Event",
    slug: "demo-bracket-event",
    category: "M",
    participation: "team",
    format: "team-roster",
    teamMin: 11,
    teamMax: 15,
    feePaise: 0,
    feeUnit: "per_team",
    capacity: 6,
    confirmedCount: 6,
    regOpenAt: new Date(firstDay.getTime() - 60 * 86400_000),
    regCloseAt: new Date(firstDay.getTime() - 86400_000),
    slots: [
      {
        start: new Date(firstDay.getTime() + 9 * 3_600_000),
        end: new Date(firstDay.getTime() + 10 * 3_600_000),
        venueId: String(venue._id),
      },
    ],
    rules: "Example bracket only. This is not a real registration or competition.",
    status: "closed",
  });
  const existingEvent = await Event.findOne({ slug: eventData.slug })
    .select("isDemo")
    .lean<{ isDemo?: boolean }>();
  const filter = demoCatalogUpsertFilter(
    eventData.slug,
    existingEvent ? existingEvent.isDemo : null,
  );
  const event = await Event.findOneAndUpdate(
    filter,
    { $setOnInsert: { ...eventData, isDemo: true } },
    { upsert: true, returnDocument: "after" },
  );
  const existing = await Fixture.countDocuments({ eventId: event._id });
  if (existing) {
    if (existing !== 7)
      throw new Error("The demo bracket is incomplete; inspect it before retrying.");
    return;
  }
  const collegeSlugs = [
    "iim-ranchi",
    "iim-calcutta",
    "iim-bodh-gaya",
    "iim-sambalpur",
    "iim-shillong",
    "iim-ranchi",
  ];
  const seeds: BracketSeed[] = [];
  for (const [index, slug] of collegeSlugs.entries()) {
    const college = collegeBySlug.get(slug);
    if (!college) throw new Error(`Demo college ${slug} is missing.`);
    const name = `Demo ${college.shortName} ${index === 5 ? "B" : "A"}`;
    const user = await User.findOneAndUpdate(
      { email: `demo-captain-${index + 1}@example.invalid` },
      {
        $setOnInsert: {
          name: `Demo captain ${index + 1}`,
          collegeId: college._id,
          roles: [{ role: "participant" }],
          isDemo: true,
        },
      },
      { upsert: true, returnDocument: "after" },
    );
    const team = await Team.findOneAndUpdate(
      { eventId: event._id, name },
      {
        $setOnInsert: {
          eventId: event._id,
          collegeId: college._id,
          name,
          captainId: user._id,
          inviteCode: `DEMOFIX${index + 1}`,
          status: "confirmed",
          isDemo: true,
        },
      },
      { upsert: true, returnDocument: "after" },
    );
    seeds.push({ id: String(team._id), label: name, collegeId: String(college._id) });
  }
  await Fixture.insertMany(
    demoBracket(seeds, String(event._id), String(venue._id), fest).map((fixture) => ({
      ...fixture,
      isDemo: true,
    })),
  );
}
