import { z } from "zod";
import { currentUser } from "@/server/current-user";
import { listCompTeams, StaffError } from "@/server/staff";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  const eventId = new URL(request.url).searchParams.get("eventId");
  try {
    const teams = await listCompTeams(user, eventId);
    return Response.json({ teams }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const status = error instanceof StaffError
      ? error.status
      : error instanceof z.ZodError
        ? 400
        : 500;
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not load comp teams." },
      { status },
    );
  }
}
