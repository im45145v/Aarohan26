import { NextResponse } from "next/server";
import { z } from "zod";
import { can } from "@/lib/authz";
import { currentUser } from "@/server/current-user";
import { badOrigin, sameOrigin } from "@/server/staff-route";

export const dynamic = "force-dynamic";
const schema = z.object({ eventId: z.string().regex(/^[a-f\d]{24}$/i) }).strict();

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid event." }, { status: 400 });
  if (!can(user, "certificate:issue", { eventId: parsed.data.eventId })) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  return NextResponse.json(
    { error: "Certificate issuance is unavailable until eligibility and safe retries are implemented." },
    { status: 503 },
  );
}
