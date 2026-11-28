import { z } from "zod";
import { currentUser } from "@/server/current-user";
import { createCompRegistration, StaffError } from "@/server/staff";
import { badOrigin, sameOrigin } from "@/server/staff-route";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  try {
    return Response.json(await createCompRegistration(user, body), { status: 201 });
  } catch (error) {
    const status = error instanceof StaffError
      ? error.status
      : error instanceof z.ZodError
        ? 400
        : 500;
    return Response.json({ error: error instanceof Error ? error.message : "Could not comp-register participant." }, { status });
  }
}
