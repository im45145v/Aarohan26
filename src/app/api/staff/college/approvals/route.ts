import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { listCollegeApprovalQueue } from "@/server/staff";
import { staffJson } from "@/server/staff-route";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  return staffJson(() => listCollegeApprovalQueue(user));
}
