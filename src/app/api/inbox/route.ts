import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { getNotificationUnreadCount, listNotifications } from "@/server/messaging";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in to view your inbox." }, { status: 401 });
  if (new URL(request.url).searchParams.get("count") === "1") {
    return NextResponse.json({ unread: await getNotificationUnreadCount(user.id) }, {
      headers: { "Cache-Control": "no-store, private" },
    });
  }
  return NextResponse.json({ notifications: await listNotifications(user.id) }, {
    headers: { "Cache-Control": "no-store, private" },
  });
}
