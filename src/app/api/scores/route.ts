import { NextResponse } from "next/server";
import { getFestWindow } from "@/lib/clock";
import { connectDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { nextDate, startOfZonedDay } from "@/lib/time";
import { demoVisibilityFilter } from "@/lib/demo-data";
import { Fixture } from "@/models/Fixture";
import { Result } from "@/models/Result";
import { FestSettings } from "@/models/FestSettings";
import { College } from "@/models/College";
import { Event } from "@/models/Event";
import { Sport } from "@/models/Sport";
import { Venue } from "@/models/Venue";
import { medalTally } from "@/lib/medals";
import { z } from "zod";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  await connectDb();
  const { searchParams } = new URL(request.url);
  const since = searchParams.get("since");
  if (since && !z.iso.datetime({ offset: true }).safeParse(since).success) {
    return NextResponse.json({ error: "Invalid since timestamp." }, { status: 400 });
  }
  const query = since ? { updatedAt: { $gt: new Date(since) } } : {};
  const fest = getFestWindow();
  const firstDay = startOfZonedDay(fest.startDate, fest.timeZone);
  const dayAfterLast = startOfZonedDay(nextDate(fest.endDate), fest.timeZone);
  const demoFilter = demoVisibilityFilter(getServerEnv().NEXT_PUBLIC_DEMO);
  const events = await Event.find({ status: { $in: ["open", "closed"] }, ...demoFilter })
    .select("title sportId")
    .lean();
  const eventIds = events.map((event) => event._id);
  const [fixtures, results, settings, colleges, venues, sports] = await Promise.all([
    Fixture.find({
      ...query,
      ...demoFilter,
      eventId: { $in: eventIds },
      "slot.start": { $gte: firstDay, $lt: dayAfterLast },
    })
      .select("eventId round matchNo slot sides status score winnerSide nextFixtureId updatedAt")
      .sort({ "slot.start": 1 })
      .lean(),
    Result.find({ eventId: { $in: eventIds } })
      .select("eventId placings.rank placings.collegeId")
      .lean(),
    FestSettings.findById("fest").lean(),
    College.find().lean(),
    Venue.find().select("slug name").lean(),
    Sport.find().select("name").lean(),
  ]);
  const tally = medalTally(
    results.map((row) => ({
      placings: row.placings.map((placing: { rank: number; collegeId: unknown }) => ({
        rank: placing.rank,
        collegeId: String(placing.collegeId),
      })),
    })),
    settings?.medalPoints ?? { gold: 3, silver: 2, bronze: 1 },
  );
  const collegeNames = Object.fromEntries(
    colleges.map((college) => [String(college._id), college.shortName ?? college.name]),
  );
  const eventNames = Object.fromEntries(events.map((event) => [String(event._id), event.title]));
  const venueSlugs = Object.fromEntries(venues.map((venue) => [String(venue._id), venue.slug]));
  const venueNames = Object.fromEntries(venues.map((venue) => [String(venue._id), venue.name]));
  const sportNames = Object.fromEntries(sports.map((sport) => [String(sport._id), sport.name]));
  const eventSports = Object.fromEntries(
    events.map((event) => [String(event._id), String(event.sportId)]),
  );
  return NextResponse.json(
    {
      fixtures,
      results,
      tally,
      collegeNames,
      eventNames,
      venueSlugs,
      venueNames,
      sportNames,
      eventSports,
      updatedAt: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
