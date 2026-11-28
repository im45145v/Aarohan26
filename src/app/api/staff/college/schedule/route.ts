import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { listCollegeSchedule } from "@/server/staff";
import { staffJson } from "@/server/staff-route";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  return staffJson(() => listCollegeSchedule(user));
}
