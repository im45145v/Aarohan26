import { NextResponse } from "next/server";
import { can } from "@/lib/authz";
import { currentUser } from "@/server/current-user";
import { getAdminFinance } from "@/server/staff";
import { staffJson } from "@/server/staff-route";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (!can(user, "finance:read"))
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  return staffJson(() => getAdminFinance(user));
}
