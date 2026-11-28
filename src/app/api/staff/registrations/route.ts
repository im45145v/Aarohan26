import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { listStaffRegistrations } from "@/server/staff";
import { queryObject, staffJson } from "@/server/staff-route";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  return staffJson(() => listStaffRegistrations(user, queryObject(new URL(request.url))));
}
