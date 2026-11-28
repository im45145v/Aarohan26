import { NextResponse } from "next/server";
import { can } from "@/lib/authz";
import { currentUser } from "@/server/current-user";
import { updateEventContent } from "@/server/staff";
import { badOrigin, sameOrigin, staffJson } from "@/server/staff-route";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { id } = await context.params;
  if (!can(user, "event:edit-content", { eventId: id }))
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  return staffJson(() => updateEventContent(user, id, input));
}
