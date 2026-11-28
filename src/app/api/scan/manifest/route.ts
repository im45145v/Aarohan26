import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { CheckinError, makeScanManifest } from "@/server/checkin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in to download the scanner list." }, { status: 401 });
  const raw = new URL(request.url).searchParams.get("eventIds") || "";
  const eventIds = raw.split(",").filter(Boolean);
  try {
    const manifest = await makeScanManifest(user, eventIds);
    return NextResponse.json(manifest, { headers: { "Cache-Control": "no-store, private" } });
  } catch (error) {
    if (error instanceof CheckinError)
      return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Scanner list is temporarily unavailable." }, { status: 500 });
  }
}
