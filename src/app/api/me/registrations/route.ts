import { NextResponse } from "next/server";
import { getPocCollegeIds } from "@/lib/authz";
import { currentUser } from "@/server/current-user";
import { Registration } from "@/models/Registration";
import { User } from "@/models/User";
import { connectDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  const headers = { "Cache-Control": "private, no-store" };
  if (!user) return NextResponse.json({ eventIds: [], collegeIds: [], registrationIds: [], teamIds: [] }, { headers });
  await connectDb();
  const [rows, profile] = await Promise.all([
    Registration.find({
      userId: user.id,
      status: { $in: ["draft", "pending_college_approval", "pending_payment", "confirmed"] },
    }).select("eventId teamId status").lean<{
      _id: { toString(): string };
      eventId: { toString(): string };
      teamId?: { toString(): string };
      status: string;
    }[]>(),
    User.findById(user.id).select("collegeId").lean<{ collegeId?: { toString(): string } }>(),
  ]);
  const pocCollegeIds = getPocCollegeIds(user);
  const confirmed = rows.filter((row) => row.status === "confirmed");
  return NextResponse.json({
    eventIds: [...new Set(rows.map((row) => String(row.eventId)))],
    collegeIds: pocCollegeIds.length ? pocCollegeIds : profile?.collegeId ? [String(profile.collegeId)] : [],
    registrationIds: confirmed.map((row) => String(row._id)),
    teamIds: [...new Set(confirmed.flatMap((row) => row.teamId ? [String(row.teamId)] : []))],
  }, { headers });
}
