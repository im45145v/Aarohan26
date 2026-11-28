import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { getOwnTickets } from "@/server/checkin";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in to sync tickets." }, { status: 401 });
  return NextResponse.json({ ownerId: user.id, tickets: await getOwnTickets(user.id), syncedAt: new Date().toISOString() }, {
    headers: { "Cache-Control": "no-store, private" },
  });
}
