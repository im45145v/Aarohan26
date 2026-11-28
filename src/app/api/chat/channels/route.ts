import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { getChannelsForUser } from "@/server/messaging";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in to view chat." }, { status: 401 });
  try {
    return NextResponse.json({ channels: await getChannelsForUser(user) }, {
      headers: { "Cache-Control": "no-store, private" },
    });
  } catch {
    return NextResponse.json({ error: "Chat is unavailable." }, { status: 503 });
  }
}
