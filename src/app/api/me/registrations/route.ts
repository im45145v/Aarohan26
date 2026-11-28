import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { Registration } from "@/models/Registration";
import { connectDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ eventIds: [] });
  await connectDb();
  const rows = await Registration.find({
    userId: user.id,
    status: { $in: ["draft", "pending_college_approval", "pending_payment", "confirmed"] },
  })
    .select("eventId")
    .lean<{ eventId: { toString(): string } }[]>();
  return NextResponse.json({
    eventIds: [...new Set(rows.map((row) => String(row.eventId)))],
  });
}
