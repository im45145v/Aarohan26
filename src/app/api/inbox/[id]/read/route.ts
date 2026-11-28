import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { markNotificationRead } from "@/server/messaging";
import { badOrigin, sameOrigin } from "@/server/request-origin";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { id } = await params;
  if (!(await markNotificationRead(user.id, id))) return NextResponse.json({ ok: true });
  return NextResponse.json({ ok: true });
}
