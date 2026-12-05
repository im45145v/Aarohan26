import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getPaymentsEnv } from "@/lib/env";

export type RazorpayPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  captured?: boolean;
  method?: string;
};

export type RazorpayWebhook = {
  event: string;
  payload?: {
    payment?: { entity?: RazorpayPayment & { error_code?: string } };
    order?: { entity?: { id?: string; amount?: number; currency?: string; status?: string } };
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
        amount?: number;
        status?: string;
        receipt?: string;
      };
    };
  };
};

export type RazorpayOrder = {
  id: string;
  amount: number;
  currency: string;
  status: string;
};
export type RazorpayRefund = {
  id: string;
  amount: number;
  payment_id: string;
  receipt?: string;
  status: "pending" | "processed" | "failed";
};

function hmacHex(message: string, secret: string): string {
  return createHmac("sha256", secret).update(message, "utf8").digest("hex");
}

export function constantTimeHexEqual(expectedHex: string, receivedHex: string): boolean {
  if (!/^[\da-f]{64}$/i.test(receivedHex) || !/^[\da-f]{64}$/i.test(expectedHex)) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const received = Buffer.from(receivedHex, "hex");
  return expected.length === received.length && timingSafeEqual(expected, received);
}

/** Razorpay Checkout success signature: HMAC-SHA256(order_id + "|" + payment_id). */
export function verifyCheckoutSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string,
): boolean {
  return constantTimeHexEqual(hmacHex(`${orderId}|${paymentId}`, secret), signature);
}

/** The signature must be calculated over the exact raw HTTP body bytes. */
export function verifyWebhookSignature(rawBody: string, signature: string, secret: string): boolean {
  return constantTimeHexEqual(hmacHex(rawBody, secret), signature);
}

async function razorpayRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const env = getPaymentsEnv();
  const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  if (!keyId) throw new Error("Razorpay key id is not configured.");
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Basic ${Buffer.from(`${keyId}:${env.RAZORPAY_KEY_SECRET}`).toString("base64")}`);
  headers.set("Content-Type", "application/json");
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });
  if (!response.ok) {
    // Never echo the gateway response: it may contain user or payment metadata.
    throw new Error(`Razorpay request failed (${response.status}).`);
  }
  return (await response.json()) as T;
}

export interface PaymentProvider {
  readonly id: "razorpay";
  createOrder(input: { amountPaise: number; receipt: string; localOrderId: string }): Promise<RazorpayOrder>;
  verifyClientResult(input: {
    orderId: string;
    paymentId: string;
    signature: string;
  }): boolean;
  verifyWebhook(rawBody: string, signature: string): boolean;
  fetchPaymentStatus(gatewayOrderId: string): Promise<RazorpayPayment[]>;
  refund(input: {
    paymentId: string;
    amountPaise: number;
    receipt: string;
    idempotencyKey: string;
  }): Promise<RazorpayRefund>;
}

export const razorpayGateway: PaymentProvider = {
  id: "razorpay",
  async createOrder({ amountPaise, receipt, localOrderId }) {
    return razorpayRequest<RazorpayOrder>("/orders", {
      method: "POST",
      body: JSON.stringify({
        amount: amountPaise,
        currency: "INR",
        receipt,
        notes: { local_order_id: localOrderId },
      }),
    });
  },
  verifyClientResult({ orderId, paymentId, signature }) {
    const env = getPaymentsEnv();
    return verifyCheckoutSignature(orderId, paymentId, signature, env.RAZORPAY_KEY_SECRET);
  },
  verifyWebhook(rawBody, signature) {
    const env = getPaymentsEnv();
    return verifyWebhookSignature(rawBody, signature, env.RAZORPAY_WEBHOOK_SECRET);
  },
  async fetchPaymentStatus(gatewayOrderId) {
    const result = await razorpayRequest<{ items?: RazorpayPayment[] }>(
      `/orders/${encodeURIComponent(gatewayOrderId)}/payments`,
      { method: "GET" },
    );
    return result.items ?? [];
  },
  async refund({ paymentId, amountPaise, receipt, idempotencyKey }) {
    return razorpayRequest<RazorpayRefund>(
      `/payments/${encodeURIComponent(paymentId)}/refund`,
      {
        method: "POST",
        headers: { "X-Refund-Idempotency": idempotencyKey },
        body: JSON.stringify({ amount: amountPaise, speed: "normal", receipt }),
      },
    );
  },
};

export function selectPaymentProvider(
  configured: string | undefined,
  nodeEnv: string,
  providers: Record<string, PaymentProvider>,
): PaymentProvider {
  if (!configured && nodeEnv === "production")
    throw new Error("PAYMENT_PROVIDER must be explicitly configured in production.");
  const providerId = configured ?? "razorpay";
  const provider = providers[providerId];
  if (!provider || (providerId === "stub" && nodeEnv === "production"))
    throw new Error(`Payment provider "${providerId}" is not available in this environment.`);
  return provider;
}

export function paymentMethodLabel(method: string | undefined): string {
  switch (method) {
    case "card":
      return "Card";
    case "upi":
      return "UPI";
    case "netbanking":
      return "Net banking";
    case "wallet":
      return "Wallet";
    case "emi":
      return "EMI";
    default:
      return "Online payment";
  }
}
