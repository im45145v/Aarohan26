import { NextResponse } from "next/server";
import { can } from "@/lib/authz";
import { currentUser } from "@/server/current-user";
import { changeStaffRole, listStaffUsers } from "@/server/staff";
import { badOrigin, queryObject, sameOrigin, staffJson } from "@/server/staff-route";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (!can(user, "role:assign"))
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  return staffJson(() => listStaffUsers(user, queryObject(new URL(request.url))));
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (!can(user, "role:assign"))
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  return staffJson(() => changeStaffRole(user, input));
}
