import { NextResponse } from "next/server";
import { can } from "@/lib/authz";
import { currentUser } from "@/server/current-user";
import { listAdminAudit } from "@/server/staff";
import { queryObject, staffJson } from "@/server/staff-route";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (!can(user, "audit:read"))
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  return staffJson(() => listAdminAudit(user, queryObject(new URL(request.url))));
}
