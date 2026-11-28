import { handlers } from "@/auth";
import { connectDb } from "@/lib/db";
import { consumeRateLimit } from "@/lib/rate-limit";
import type { NextRequest } from "next/server";

export const GET = handlers.GET;

export async function POST(request: NextRequest, { params }: { params: Promise<{ nextauth: string[] }> }) {
  const action = (await params).nextauth;
  if (action.length === 2 && action[0] === "callback" && action[1] === "credentials") {
    const ip = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
    await connectDb();
    if (!await consumeRateLimit(`otp-verify-http-ip:${ip}`, 100, 60 * 60_000)) {
      return Response.json(
        { url: new URL("/sign-in?error=RateLimited", request.url).toString() },
        { status: 429, headers: { "Retry-After": "3600", "Cache-Control": "no-store" } },
      );
    }
  }
  return handlers.POST(request);
}
