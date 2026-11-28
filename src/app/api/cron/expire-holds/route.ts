import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/server/cron-auth";
import { expireSeatHolds } from "@/server/payments/settlement";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    return NextResponse.json(await expireSeatHolds());
  } catch {
    return NextResponse.json({ error: "Could not expire holds." }, { status: 500 });
  }
}
