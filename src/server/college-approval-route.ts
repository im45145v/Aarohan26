import { z } from "zod";
import { currentUser } from "@/server/current-user";
import { decideCollegeApproval, RegistrationError } from "@/server/registration";

export async function collegeApprovalRoute(
  request: Request,
  id: string,
  kind: "team" | "registration",
) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin)
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "Please sign in." }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  try {
    const result = await decideCollegeApproval(user, kind, id, body);
    return Response.json(result);
  } catch (error) {
    if (error instanceof RegistrationError)
      return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError)
      return Response.json(
        { error: error.issues[0]?.message ?? "Invalid request." },
        { status: 400 },
      );
    throw error;
  }
}
