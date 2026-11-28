import { NextResponse } from "next/server";
import { getServerEnv } from "@/lib/env";
import { listEvents, listSports, listVenues } from "@/server/events";

export const dynamic = "force-dynamic";

export async function GET() {
  const [events, sports, venues] = await Promise.all([listEvents(), listSports(), listVenues()]);
  const env = getServerEnv();
  return NextResponse.json({
    events,
    sports,
    venues,
    festSettings: {
      name: env.FEST_NAME,
      timezone: env.FEST_TIMEZONE,
      startDate: env.FEST_START_DATE,
      endDate: env.FEST_END_DATE,
    },
  });
}
