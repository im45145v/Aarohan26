import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/server/cron-auth";
import { sendDueReminders } from "@/server/messaging";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    return NextResponse.json(await sendDueReminders());
  } catch {
    return NextResponse.json({ error: "Could not send reminders." }, { status: 500 });
  }
}
