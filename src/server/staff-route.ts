import { z } from "zod";
import { StaffError } from "@/server/staff";

export async function staffJson<T>(work: () => Promise<T>) {
  try {
    return Response.json(await work());
  } catch (error) {
    if (error instanceof StaffError)
      return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError)
      return Response.json(
        { error: error.issues[0]?.message ?? "Invalid request." },
        { status: 400 },
      );
    throw error;
  }
}

export function queryObject(url: URL) {
  return Object.fromEntries(url.searchParams.entries());
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}

export function badOrigin() {
  return Response.json({ error: "Invalid request origin." }, { status: 403 });
}
