import { NextResponse } from "next/server";
import { currentUser } from "@/server/current-user";
import { checkoutErrorStatus, createCheckout } from "@/server/payments/checkout";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in before checkout." }, { status: 401 });
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid checkout request." }, { status: 400 });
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
