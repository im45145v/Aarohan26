import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { createAnnouncement } from "@/server/messaging";
import { badOrigin, sameOrigin } from "@/server/request-origin";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  try {
    const body: unknown = await request.json();
    return NextResponse.json(await createAnnouncement(user, body, true), { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not test announcement." }, { status: 403 });
  }
}
