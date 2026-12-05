import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import {
  selectPaymentProvider,
  verifyCheckoutSignature,
  verifyWebhookSignature,
  type PaymentProvider,
} from "./gateway";

describe("Razorpay HMAC verification", () => {
  const secret = "test-only-secret";

  it("verifies the Checkout order id and payment id signature", () => {
    const orderId = "order_test123";
    const paymentId = "pay_test456";
    const signature = createHmac("sha256", secret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");
    expect(verifyCheckoutSignature(orderId, paymentId, signature, secret)).toBe(true);
    expect(verifyCheckoutSignature(orderId, "pay_other", signature, secret)).toBe(false);
    expect(
      verifyCheckoutSignature(orderId, paymentId, `${signature.slice(0, -1)}0`, secret),
    ).toBe(false);
  });

  it("verifies the exact raw webhook bytes and rejects tampering", () => {
    const raw = '{"event":"payment.captured","payload":{"order":"é"}}';
    const signature = createHmac("sha256", secret).update(raw, "utf8").digest("hex");
    expect(verifyWebhookSignature(raw, signature, secret)).toBe(true);
    expect(verifyWebhookSignature(`${raw} `, signature, secret)).toBe(false);
    expect(verifyWebhookSignature(raw, "not-a-signature", secret)).toBe(false);
  });
});

describe("payment provider selection", () => {
  const provider = { id: "razorpay" } as PaymentProvider;

  it("defaults to Razorpay outside production and resolves explicit configuration", () => {
    expect(selectPaymentProvider(undefined, "development", { razorpay: provider })).toBe(provider);
    expect(selectPaymentProvider("razorpay", "production", { razorpay: provider })).toBe(provider);
  });

  it("fails closed when production has no supported provider", () => {
    expect(() => selectPaymentProvider(undefined, "production", { razorpay: provider })).toThrow(
      "PAYMENT_PROVIDER must be explicitly configured in production.",
    );
    expect(() => selectPaymentProvider("manual-upi", "production", { razorpay: provider })).toThrow(
      "is not available",
    );
    expect(() => selectPaymentProvider("stub", "production", { razorpay: provider })).toThrow(
      "is not available",
    );
  });
});
