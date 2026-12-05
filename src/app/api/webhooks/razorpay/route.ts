import { NextResponse } from "next/server";
import { razorpayGateway, selectPaymentProvider } from "@/server/payments/gateway";
import { getPaymentsEnv } from "@/lib/env";
import { parseRazorpayWebhook, processRazorpayWebhook } from "@/server/payments/settlement";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature") ?? "";
  const eventId = request.headers.get("x-razorpay-event-id") ?? "";
  if (!signature || !eventId || eventId.length > 200)
    return NextResponse.json({ error: "Invalid webhook." }, { status: 400 });
  try {
    const env = getPaymentsEnv();
    if (!selectPaymentProvider(env.PAYMENT_PROVIDER, env.NODE_ENV, { razorpay: razorpayGateway })
      .verifyWebhook(rawBody, signature))
      return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  } catch {
    return NextResponse.json({ error: "Webhook verification is unavailable." }, { status: 503 });
  }
  const event = parseRazorpayWebhook(rawBody);
  if (!event) return NextResponse.json({ error: "Invalid webhook payload." }, { status: 400 });
  try {
    await processRazorpayWebhook(eventId, event);
    return NextResponse.json({ received: true });
  } catch {
    // A non-2xx response lets Razorpay retry; never include webhook/payment data in logs.
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
