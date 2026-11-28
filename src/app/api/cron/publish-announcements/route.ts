import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/server/cron-auth";
import { publishDueAnnouncements } from "@/server/messaging";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    return NextResponse.json(await publishDueAnnouncements());
  } catch {
    return NextResponse.json({ error: "Could not publish announcements." }, { status: 500 });
  }
}
