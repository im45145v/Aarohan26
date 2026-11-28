import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { CheckinError, syncScans } from "@/server/checkin";

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in to sync scans." }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid scan batch." }, { status: 400 });
  }
  try {
    return NextResponse.json(await syncScans(user, body));
  } catch (error) {
    if (error instanceof CheckinError)
      return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Scan sync is temporarily unavailable." }, { status: 500 });
  }
}
