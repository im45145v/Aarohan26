import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { CheckinError, syncScans } from "@/server/checkin";
import { badOrigin, sameOrigin } from "@/server/request-origin";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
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
      return NextResponse.json({ error: error.message }, {
        status: error.status,
        ...(error.status === 429 ? { headers: { "Retry-After": "60" } } : {}),
      });
    return NextResponse.json({ error: "Scan sync is temporarily unavailable." }, { status: 500 });
  }
}
