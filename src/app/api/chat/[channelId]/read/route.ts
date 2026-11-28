import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { markChatRead } from "@/server/messaging";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ channelId: string }> },
) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { channelId } = await params;
  if (!(await markChatRead(user, channelId))) return NextResponse.json({ error: "Channel not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
