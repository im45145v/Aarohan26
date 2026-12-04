import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { getFestWindow } from "@/lib/clock";
import { connectDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { nextDate, startOfZonedDay } from "@/lib/time";
import { demoVisibilityFilter } from "@/lib/demo-data";
import { Fixture } from "@/models/Fixture";
import { Event } from "@/models/Event";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const eventId = new URL(request.url).searchParams.get("eventId");
  if (eventId && !mongoose.Types.ObjectId.isValid(eventId)) {
    return NextResponse.json({ error: "Invalid event." }, { status: 400 });
  }
  await connectDb();
  const fest = getFestWindow();
  const firstDay = startOfZonedDay(fest.startDate, fest.timeZone);
  const dayAfterLast = startOfZonedDay(nextDate(fest.endDate), fest.timeZone);
  const demoFilter = demoVisibilityFilter(getServerEnv().NEXT_PUBLIC_DEMO);
  const events = await Event.find({
    status: { $in: ["open", "closed"] },
    ...demoFilter,
    ...(eventId ? { _id: eventId } : {}),
  })
    .select("_id")
    .lean<{ _id: mongoose.Types.ObjectId }[]>();
  const fixtures = await Fixture.find({
    ...demoFilter,
    eventId: { $in: events.map((event) => event._id) },
    "slot.start": { $gte: firstDay, $lt: dayAfterLast },
  })
    .select("eventId round matchNo slot sides status score winnerSide nextFixtureId updatedAt")
    .sort({ "slot.start": 1, round: 1, matchNo: 1 })
    .lean();
  return NextResponse.json({ fixtures }, { headers: { "Cache-Control": "no-store" } });
}
