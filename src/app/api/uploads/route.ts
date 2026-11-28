import { NextResponse } from "next/server";
import { z } from "zod";
import { can } from "@/lib/authz";
import { connectDb } from "@/lib/db";
import { consumeRateLimit } from "@/lib/rate-limit";
import { currentUser } from "@/server/current-user";
import { badOrigin, sameOrigin } from "@/server/staff-route";
import { createUpload } from "@/server/uploads";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user || !can(user, "profile:edit-own", { userId: user.id })) {
    return NextResponse.json({ error: "Sign in to upload." }, { status: 401 });
  }
  let input: unknown;
  try { input = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid upload request." }, { status: 400 });
  }
  await connectDb();
  if (!await consumeRateLimit(`upload-url:${user.id}`, 10, 60_000)) {
    return NextResponse.json({ error: "Too many upload attempts. Try again shortly." }, {
      status: 429, headers: { "Retry-After": "60" },
    });
  }
  try {
    return NextResponse.json(await createUpload(user, input), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid upload details." }, { status: 400 });
    }
    console.warn("Upload URL creation failed.");
    return NextResponse.json({ error: "Upload is temporarily unavailable." }, { status: 503 });
  }
}
