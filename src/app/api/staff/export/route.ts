import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { exportStaffCsv } from "@/server/staff";
import { badOrigin, queryObject, sameOrigin, staffJson } from "@/server/staff-route";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  try {
    const result = await exportStaffCsv(user, queryObject(new URL(request.url)));
    return new Response(result.csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${result.filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return staffJson(async () => {
      throw error;
    });
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  return NextResponse.json({ error: "Use the authenticated export URL." }, { status: 405 });
}
