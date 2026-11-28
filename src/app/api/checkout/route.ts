import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { connectDb } from "@/lib/db";
import { consumeRateLimit } from "@/lib/rate-limit";
import { checkoutErrorStatus, createCheckout } from "@/server/payments/checkout";
import { badOrigin, sameOrigin } from "@/server/request-origin";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return badOrigin();
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in before checkout." }, { status: 401 });
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid checkout request." }, { status: 400 });
  }
  await connectDb();
  if (!await consumeRateLimit(`checkout:${user.id}`, 30, 60_000)) {
    return NextResponse.json(
      { error: "Too many checkout attempts. Try again shortly." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }
  try {
    return NextResponse.json(await createCheckout(user, input));
  } catch (error) {
    const status = checkoutErrorStatus(error);
    return NextResponse.json(
      { error: status === 500 ? "Checkout is temporarily unavailable. Try again shortly." : error instanceof Error ? error.message : "Checkout could not start." },
      { status },
    );
  }
}
