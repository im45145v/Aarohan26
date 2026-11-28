import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/db";
import { Event } from "@/models/Event";
import { Sport } from "@/models/Sport";
import { Venue } from "@/models/Venue";

export const dynamic = "force-dynamic";

export async function GET() {
  await connectDb();
  const [events, sports, venues] = await Promise.all([
    Event.find({}, { updatedAt: 1 }).lean<{ updatedAt?: Date }[]>(),
    Sport.find({}, { updatedAt: 1 }).lean<{ updatedAt?: Date }[]>(),
    Venue.find({}, { updatedAt: 1 }).lean<{ updatedAt?: Date }[]>(),
  ]);
  const version = createHash("sha256")
    .update(JSON.stringify({ events, sports, venues }))
    .digest("hex")
    .slice(0, 16);
  return NextResponse.json({ version });
}
