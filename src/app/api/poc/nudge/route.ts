import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { NudgeError, sendPocNudge } from "@/server/messaging";

export async function POST(request: Request) {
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
      return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Nudge delivery is temporarily unavailable." }, { status: 500 });
  }
}
