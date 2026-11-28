import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { NudgeError, sendPocNudge } from "@/server/messaging";
import { badOrigin, sameOrigin } from "@/server/request-origin";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid nudge." }, { status: 400 });
  }
  try {
    await sendPocNudge(user, body);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof NudgeError)
      return NextResponse.json({ error: error.message }, {
        status: error.status,
        ...(error.status === 429 ? { headers: { "Retry-After": "21600" } } : {}),
      });
    return NextResponse.json({ error: "Nudge delivery is temporarily unavailable." }, { status: 500 });
  }
}
