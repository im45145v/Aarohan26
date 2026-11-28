import { currentUser } from "@/server/current-user";
import { badOrigin, sameOrigin } from "@/server/staff-route";
import { getAdminConfig, saveAdminConfig, StaffConfigError } from "@/server/staff-config";
import { z } from "zod";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  try {
    return Response.json(await getAdminConfig(user), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = error instanceof StaffConfigError ? error.status : 403;
    return Response.json({ error: error instanceof Error ? error.message : "Not allowed." }, { status });
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  try {
    return Response.json(await saveAdminConfig(user, body));
  } catch (error) {
    const status = error instanceof StaffConfigError
      ? error.status
      : error instanceof z.ZodError
        ? 400
        : 400;
    return Response.json({ error: error instanceof Error ? error.message : "Invalid configuration." }, { status });
  }
}
