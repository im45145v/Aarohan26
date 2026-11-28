import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { issueAblyToken } from "@/server/messaging";
import Ably from "ably";
import { getServerEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) {
    try {
      const key = getServerEnv().ABLY_API_KEY;
      if (!key) return NextResponse.json({ error: "Realtime is unavailable." }, { status: 503 });
      const tokenRequest = await new Ably.Rest({ key }).auth.createTokenRequest({
        clientId: "guest",
        capability: JSON.stringify({
          "scores:live": ["subscribe"],
          "scores:event:*": ["subscribe"],
        }),
        ttl: 30 * 60 * 1000,
      });
      return NextResponse.json(tokenRequest, { headers: { "Cache-Control": "no-store, private" } });
    } catch {
      return NextResponse.json({ error: "Realtime is unavailable." }, { status: 503 });
    }
  }
  try {
    return NextResponse.json(await issueAblyToken(user), {
      headers: { "Cache-Control": "no-store, private" },
    });
  } catch {
    return NextResponse.json({ error: "Realtime is unavailable." }, { status: 503 });
  }
}
