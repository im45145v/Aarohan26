import { z } from "zod";
import { emailSchema, OtpRequestRateLimitError, requestOtp } from "@/server/otp";
import { badOrigin, sameOrigin } from "@/server/staff-route";

export const dynamic = "force-dynamic";
const schema = z.object({ email: emailSchema }).strict();

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
  const ip = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  try {
    await requestOtp(parsed.data.email, ip);
  } catch (error) {
    if (error instanceof OtpRequestRateLimitError) {
      return Response.json({ error: error.message }, { status: 429, headers: { "Retry-After": "3600" } });
    }
    console.warn("OTP delivery failed.");
    return Response.json({ error: "We couldn't send a code. Please try again later." }, { status: 503 });
  }
  return Response.json({ email: parsed.data.email }, { headers: { "Cache-Control": "no-store" } });
}
