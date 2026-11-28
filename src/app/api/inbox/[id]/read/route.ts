import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { markNotificationRead } from "@/server/messaging";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { id } = await params;
  if (!(await markNotificationRead(user.id, id))) return NextResponse.json({ ok: true });
  return NextResponse.json({ ok: true });
}
