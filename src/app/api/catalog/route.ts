import { NextResponse } from "next/server";
import { getFestWindow } from "@/lib/clock";
import { listEvents, listSports, listVenues } from "@/server/events";

export const dynamic = "force-dynamic";

export async function GET() {
  const [events, sports, venues] = await Promise.all([listEvents(), listSports(), listVenues()]);
  const fest = getFestWindow();
  return NextResponse.json({
    events,
    sports,
    venues,
    festSettings: {
      name: "Aarohan 3.0",
      timezone: fest.timeZone,
      startDate: fest.startDate,
      endDate: fest.endDate,
    },
  });
}
