import { NextResponse } from "next/server";
import { connectDb } from "@/lib/db";
import { Fixture } from "@/models/Fixture";
import { Result } from "@/models/Result";
import { FestSettings } from "@/models/FestSettings";
import { College } from "@/models/College";
import { Event } from "@/models/Event";
import { medalTally } from "@/lib/medals";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  await connectDb();
  const { searchParams } = new URL(request.url);
  const since = searchParams.get("since");
  const query = since ? { updatedAt: { $gt: new Date(since) } } : {};
  const [fixtures, results, settings, colleges, events] = await Promise.all([
    Fixture.find(query).sort({ "slot.start": 1 }).lean(),
    Result.find(query).lean(),
    FestSettings.findById("fest").lean(),
    College.find().lean(),
    Event.find().select("title sportId").lean(),
  ]);
  const tally = medalTally(
    results.map((row) => ({ placings: row.placings })),
    settings?.medalPoints ?? { gold: 3, silver: 2, bronze: 1 },
  );
  const collegeNames = Object.fromEntries(colleges.map((college) => [String(college._id), college.shortName ?? college.name]));
  const eventNames = Object.fromEntries(events.map((event) => [String(event._id), event.title]));
  return NextResponse.json(
    { fixtures, results, tally, collegeNames, eventNames, updatedAt: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
