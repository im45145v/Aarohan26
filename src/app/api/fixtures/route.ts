import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/db";
import { Fixture } from "@/models/Fixture";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const eventId = new URL(request.url).searchParams.get("eventId");
  await connectDb();
  const query = eventId && mongoose.Types.ObjectId.isValid(eventId) ? { eventId } : {};
  const fixtures = await Fixture.find(query).sort({ "slot.start": 1, round: 1, matchNo: 1 }).lean();
  return NextResponse.json({ fixtures }, { headers: { "Cache-Control": "no-store" } });
}
