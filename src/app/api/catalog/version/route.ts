import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/db";
import { demoVisibilityFilter } from "@/lib/demo-data";
import { getServerEnv } from "@/lib/env";
import { Event } from "@/models/Event";
import { Sport } from "@/models/Sport";
import { Venue } from "@/models/Venue";

export const dynamic = "force-dynamic";

export async function GET() {
  await connectDb();
  const includeDemo = getServerEnv().NEXT_PUBLIC_DEMO;
  const [events, sports, venues] = await Promise.all([
    Event.find(demoVisibilityFilter(includeDemo), { updatedAt: 1 }).lean<{ updatedAt?: Date }[]>(),
    Sport.find({}, { updatedAt: 1 }).lean<{ updatedAt?: Date }[]>(),
    Venue.find({}, { updatedAt: 1 }).lean<{ updatedAt?: Date }[]>(),
  ]);
  const version = createHash("sha256")
    .update(JSON.stringify({ events, sports, venues, includeDemo }))
    .digest("hex")
    .slice(0, 16);
  return NextResponse.json({ version });
}
