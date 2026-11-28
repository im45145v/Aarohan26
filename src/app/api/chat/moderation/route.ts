import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser } from "@/server/current-user";
import { moderateChat, reportChatMessage } from "@/server/messaging";
import { badOrigin, sameOrigin } from "@/server/request-origin";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const report = z.object({
    action: z.literal("report"),
    messageId: z.string(),
    reason: z.string(),
  }).safeParse(body);
  try {
    if (report.success) await reportChatMessage(user, report.data.messageId, report.data.reason);
    else await moderateChat(user, body);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not apply moderation." },
      { status: 403 },
    );
  }
}
