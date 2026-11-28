import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/db";
import { Fixture } from "@/models/Fixture";
import { Event } from "@/models/Event";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const eventId = new URL(request.url).searchParams.get("eventId");
  if (eventId && !mongoose.Types.ObjectId.isValid(eventId)) {
    return NextResponse.json({ error: "Invalid event." }, { status: 400 });
  }
  await connectDb();
  const events = await Event.find({
    status: { $in: ["open", "closed"] },
    ...(eventId ? { _id: eventId } : {}),
  }).select("_id").lean<{ _id: mongoose.Types.ObjectId }[]>();
  const fixtures = await Fixture.find({ eventId: { $in: events.map((event) => event._id) } })
    .select("eventId round matchNo slot sides status score winnerSide nextFixtureId updatedAt")
    .sort({ "slot.start": 1, round: 1, matchNo: 1 }).lean();
  return NextResponse.json({ fixtures }, { headers: { "Cache-Control": "no-store" } });
}
