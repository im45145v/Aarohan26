import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const gateway = vi.hoisted(() => ({
  createOrder: vi.fn(),
  verifyClientResult: vi.fn(() => true),
  verifyWebhook: vi.fn(() => true),
  fetchPaymentStatus: vi.fn(async () => []),
  refund: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/payments/gateway", () => ({
  razorpayGateway: gateway,
  paymentMethodLabel: (method?: string) => (method === "upi" ? "UPI" : "Online payment"),
}));
vi.mock("@/server/email", () => ({
  sendReceiptEmail: vi.fn(async () => {}),
  sendTeamPaymentDeadlineNotice: vi.fn(async () => {}),
}));

import { connectDb } from "@/lib/db";
import { Event } from "@/models/Event";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { Registration } from "@/models/Registration";
import { Refund } from "@/models/Refund";
import { SeatHold } from "@/models/SeatHold";
import { User } from "@/models/User";
import { createCheckout } from "./checkout";
import { processRazorpayWebhook, refundOrder } from "./settlement";

const uri = process.env.MONGO_TEST_URI;
describe.runIf(Boolean(uri))("payments with MongoDB", () => {
  const database = `aarohan_payments_test_${randomUUID().replaceAll("-", "")}`;
  const collegeId = new mongoose.Types.ObjectId();
  let gatewaySequence = 0;
  const actor = (id: mongoose.Types.ObjectId) => ({ id: String(id), roles: [] });
  const newEvent = (overrides = {}) => ({
    sportId: new mongoose.Types.ObjectId(),
    title: "Test event",
    slug: randomUUID(),
    category: "mixed",
    participation: "solo",
    feePaise: 25000,
    feeUnit: "per_person",
    capacity: 1,
    confirmedCount: 0,
    heldCount: 0,
    regOpenAt: new Date(Date.now() - 60_000),
    regCloseAt: new Date(Date.now() + 60 * 60_000),
    status: "open",
    rules: "Test rules",
    ...overrides,
  });
  const newUser = (index: number) =>
    User.create({
      email: `payments-${randomUUID()}-${index}@example.test`,
      name: `Attendee ${index}`,
      collegeId,
    });

  beforeAll(async () => {
    vi.stubEnv("MONGODB_URI", uri!);
    vi.stubEnv("MONGODB_DB", database);
    vi.stubEnv("APP_URL", "http://localhost:3000");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
    vi.stubEnv("FEST_NAME", "Aarohan26");
    vi.stubEnv("FEST_TIMEZONE", "Asia/Kolkata");
    vi.stubEnv("FEST_START_DATE", "2026-12-01");
    vi.stubEnv("FEST_END_DATE", "2026-12-03");
    vi.stubEnv("NEXT_PUBLIC_RAZORPAY_KEY_ID", "rzp_test_public");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "test-only-key-secret");
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "test-only-webhook-secret");
    vi.stubEnv("SEAT_HOLD_MINUTES", "12");
    vi.stubEnv("APP_AWS_REGION", "ap-south-1");
    vi.stubEnv("SES_FROM_EMAIL", "Aarohan26 <no-reply@example.test>");
    gateway.createOrder.mockImplementation(async ({ amountPaise, receipt }) => ({
      id: `order_mock_${++gatewaySequence}`,
      amount: amountPaise,
      currency: "INR",
      status: "created",
      receipt,
    }));
    gateway.refund.mockImplementation(async ({ paymentId, amountPaise, receipt }) => ({
      id: `rfnd_mock_${randomUUID()}`,
      payment_id: paymentId,
      amount: amountPaise,
      receipt,
      status: "pending",
    }));
    await connectDb();
    await Promise.all([
      Event.init(),
      User.init(),
      Registration.init(),
      Order.init(),
      Payment.init(),
      Refund.init(),
      SeatHold.init(),
    ]);
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });
  beforeEach(() => {
    gateway.createOrder.mockClear();
    gateway.refund.mockClear();
  });

  it("reuses one local and gateway order for the same idempotency key", async () => {
    const event = await Event.create(newEvent({ capacity: 2 }));
    const user = await newUser(1);
    const registration = await Registration.create({
      userId: user._id,
      eventId: event._id,
      collegeId,
      status: "pending_payment",
    });
    const input = {
      registrationId: String(registration._id),
      idempotencyKey: randomUUID(),
    };
    const first = await createCheckout(actor(user._id), input);
    const retry = await createCheckout(actor(user._id), input);
    expect(retry.orderId).toBe(first.orderId);
    expect(retry.gatewayOrderId).toBe(first.gatewayOrderId);
    expect(gateway.createOrder).toHaveBeenCalledTimes(1);
    expect((await Event.findById(event._id).lean())?.heldCount).toBe(1);
  });

  it("does not oversell when two accounts race for the final place", async () => {
    const event = await Event.create(newEvent());
    const [one, two] = await Promise.all([newUser(2), newUser(3)]);
    const registrations = await Registration.insertMany([
      { userId: one._id, eventId: event._id, collegeId, status: "pending_payment" },
      { userId: two._id, eventId: event._id, collegeId, status: "pending_payment" },
    ]);
    const results = await Promise.allSettled(
      registrations.map((registration, index) =>
        createCheckout(actor(index === 0 ? one._id : two._id), {
          registrationId: String(registration._id),
          idempotencyKey: randomUUID(),
        }),
      ),
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect((await Event.findById(event._id).lean())?.heldCount).toBe(1);
  });

  it("dedupes webhook ids and lets capture advance beyond a failed attempt", async () => {
    const event = await Event.create(newEvent({ capacity: 2 }));
    const user = await newUser(4);
    const registration = await Registration.create({
      userId: user._id,
      eventId: event._id,
      collegeId,
      status: "pending_payment",
    });
    const checkout = await createCheckout(actor(user._id), {
      registrationId: String(registration._id),
      idempotencyKey: randomUUID(),
    });
    expect(checkout.gatewayOrderId).toBeDefined();
    const failed = {
      event: "payment.failed",
      payload: {
        payment: {
          entity: {
            id: "pay_test_out_of_order",
            order_id: checkout.gatewayOrderId!,
            amount: checkout.amountPaise,
            currency: "INR",
            status: "failed",
          },
        },
      },
    };
    await processRazorpayWebhook("evt_test_failed", failed);
    const captured = {
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_test_out_of_order",
            order_id: checkout.gatewayOrderId!,
            amount: checkout.amountPaise,
            currency: "INR",
            status: "captured",
            captured: true,
            method: "upi",
          },
        },
      },
    };
    await processRazorpayWebhook("evt_test_captured", captured);
    const repeated = await processRazorpayWebhook("evt_test_captured", captured);
    expect(repeated.duplicate).toBe(true);
    expect((await Registration.findById(registration._id).lean())?.status).toBe("confirmed");
    expect((await Event.findById(event._id).lean())?.confirmedCount).toBe(1);
    expect((await Event.findById(event._id).lean())?.heldCount).toBe(0);
    expect((await Order.findById(checkout.orderId).lean())?.status).toBe("paid");
    expect((await Payment.findOne({ orderId: checkout.orderId }).lean())?.status).toBe("captured");
  });

  it("uses the same refund idempotency key without submitting twice", async () => {
    const event = await Event.create(newEvent({ capacity: 2 }));
    const user = await newUser(5);
    const registration = await Registration.create({
      userId: user._id,
      eventId: event._id,
      collegeId,
      status: "confirmed",
    });
    const order = await Order.create({
      userId: user._id,
      idempotencyKey: randomUUID(),
      requestFingerprint: "test",
      registrationIds: [registration._id],
      lines: [
        {
          eventId: event._id,
          eventTitle: "Test event",
          registrationIds: [registration._id],
          amountPaise: 25000,
          description: "Test event",
        },
      ],
      totalPaise: 25000,
      currency: "INR",
      status: "paid",
      gateway: "razorpay",
      gatewayOrderId: `order_refund_${randomUUID()}`,
    });
    await Payment.create({
      orderId: order._id,
      gatewayPaymentId: `pay_refund_${randomUUID()}`,
      amountPaise: 25000,
      currency: "INR",
      status: "captured",
      capturedAt: new Date(),
    });
    const request = {
      orderId: String(order._id),
      amountPaise: 10000,
      reason: "Test refund request",
      idempotencyKey: randomUUID(),
      actorId: String(user._id),
    };
    const first = await refundOrder(request);
    const second = await refundOrder(request);
    expect(first.id).toBe(second.id);
    expect(gateway.refund).toHaveBeenCalledTimes(1);
  });

  it("releases refund reservations once and revokes tickets only on full refunds", async () => {
    const event = await Event.create(newEvent({ capacity: 2, confirmedCount: 1 }));
    const user = await newUser(6);
    const registration = await Registration.create({
      userId: user._id,
      eventId: event._id,
      collegeId,
      status: "confirmed",
      qrToken: "test-ticket-token",
      shortCode: "ABC-234",
    });
    const order = await Order.create({
      userId: user._id,
      idempotencyKey: randomUUID(),
      requestFingerprint: "refund-flow-test",
      registrationIds: [registration._id],
      lines: [
        {
          eventId: event._id,
          eventTitle: "Test event",
          registrationIds: [registration._id],
          amountPaise: 25000,
          description: "Test event",
        },
      ],
      totalPaise: 25000,
      currency: "INR",
      status: "paid",
      gateway: "razorpay",
      gatewayOrderId: `order_refund_flow_${randomUUID()}`,
    });
    const payment = await Payment.create({
      orderId: order._id,
      gatewayPaymentId: `pay_refund_flow_${randomUUID()}`,
      amountPaise: 25000,
      currency: "INR",
      status: "captured",
      capturedAt: new Date(),
    });

    await refundOrder({
      orderId: String(order._id),
      amountPaise: 8000,
      reason: "Partial refund",
      idempotencyKey: randomUUID(),
      actorId: String(user._id),
    });
    let refund = await Refund.findOne({ orderId: order._id }).lean();
    expect(refund?.gatewayReceipt).toBeTruthy();
    await processRazorpayWebhook("evt_partial_refund", {
      event: "refund.processed",
      payload: {
        refund: {
          entity: {
            id: refund!.gatewayRefundId!,
            payment_id: payment.gatewayPaymentId,
            amount: 8000,
            receipt: refund!.gatewayReceipt,
          },
        },
      },
    });
    expect((await Order.findById(order._id).lean())?.amountRefundPendingPaise).toBe(0);
    expect((await Order.findById(order._id).lean())?.amountRefundedPaise).toBe(8000);
    expect((await Registration.findById(registration._id).lean())?.status).toBe("confirmed");
    expect((await Event.findById(event._id).lean())?.confirmedCount).toBe(1);

    await processRazorpayWebhook("evt_late_refund_failed", {
      event: "refund.failed",
      payload: {
        refund: {
          entity: {
            id: refund!.gatewayRefundId!,
            payment_id: payment.gatewayPaymentId,
            amount: 8000,
            receipt: refund!.gatewayReceipt,
          },
        },
      },
    });
    expect((await Order.findById(order._id).lean())?.amountRefundPendingPaise).toBe(0);
    expect((await Order.findById(order._id).lean())?.status).toBe("partially_refunded");

    await refundOrder({
      orderId: String(order._id),
      amountPaise: 17000,
      reason: "Remaining balance refund",
      idempotencyKey: randomUUID(),
      actorId: String(user._id),
    });
    refund = await Refund.findOne({ orderId: order._id, amountPaise: 17000 }).lean();
    await processRazorpayWebhook("evt_full_refund", {
      event: "refund.processed",
      payload: {
        refund: {
          entity: {
            id: refund!.gatewayRefundId!,
            payment_id: payment.gatewayPaymentId,
            amount: 17000,
            receipt: refund!.gatewayReceipt,
          },
        },
      },
    });
    expect((await Order.findById(order._id).lean())?.status).toBe("refunded");
    expect((await Registration.findById(registration._id).lean())?.status).toBe("refunded");
    expect((await Registration.findById(registration._id).lean())?.qrToken).toBeUndefined();
    expect((await Event.findById(event._id).lean())?.confirmedCount).toBe(0);
  });

  it("releases a failed refund reservation without changing the order", async () => {
    const event = await Event.create(newEvent({ capacity: 2 }));
    const user = await newUser(7);
    const order = await Order.create({
      userId: user._id,
      idempotencyKey: randomUUID(),
      requestFingerprint: "failed-refund-test",
      registrationIds: [],
      lines: [
        {
          eventId: event._id,
          eventTitle: "Test event",
          registrationIds: [],
          amountPaise: 25000,
          description: "Test event",
        },
      ],
      totalPaise: 25000,
      currency: "INR",
      status: "paid",
      gateway: "razorpay",
      gatewayOrderId: `order_failed_refund_${randomUUID()}`,
    });
    const payment = await Payment.create({
      orderId: order._id,
      gatewayPaymentId: `pay_failed_refund_${randomUUID()}`,
      amountPaise: 25000,
      currency: "INR",
      status: "captured",
      capturedAt: new Date(),
    });
    await refundOrder({
      orderId: String(order._id),
      amountPaise: 10000,
      reason: "Failed refund test",
      idempotencyKey: randomUUID(),
      actorId: String(user._id),
    });
    const refund = await Refund.findOne({ orderId: order._id }).lean();
    await processRazorpayWebhook("evt_failed_refund", {
      event: "refund.failed",
      payload: {
        refund: {
          entity: {
            id: refund!.gatewayRefundId!,
            payment_id: payment.gatewayPaymentId,
            amount: 10000,
            receipt: refund!.gatewayReceipt,
          },
        },
      },
    });
    expect((await Order.findById(order._id).lean())?.amountRefundPendingPaise).toBe(0);
    expect((await Order.findById(order._id).lean())?.amountRefundedPaise ?? 0).toBe(0);
    expect((await Order.findById(order._id).lean())?.status).toBe("paid");
    expect((await Refund.findById(refund!._id).lean())?.status).toBe("failed");
  });
});
