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
import { FestSettings } from "@/models/FestSettings";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { Registration } from "@/models/Registration";
import { Refund } from "@/models/Refund";
import { SeatHold } from "@/models/SeatHold";
import { Team } from "@/models/Team";
import { User } from "@/models/User";
import { sendReceiptEmail } from "@/server/email";
import { createCheckout } from "./checkout";
import { expireSeatHolds, processRazorpayWebhook, reconcilePendingOrders, refundOrder } from "./settlement";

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
      FestSettings.init(),
      User.init(),
      Registration.init(),
      Order.init(),
      Payment.init(),
      Refund.init(),
      SeatHold.init(),
    ]);
    await FestSettings.create({
      _id: "fest",
      name: "Payment test",
      timezone: "Asia/Kolkata",
      startDate: new Date("2026-12-25T00:00:00Z"),
      endDate: new Date("2026-12-27T00:00:00Z"),
      hostCollegeId: collegeId,
      gstRateBps: 1800,
    });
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
    expect(first.amountPaise).toBe(29_500);
    const order = await Order.findById(first.orderId).lean();
    expect(order).toMatchObject({ basePaise: 25_000, taxPaise: 4_500, totalPaise: 29_500 });
    expect(order?.lines[0]).toMatchObject({ basePaise: 25_000, taxPaise: 4_500, amountPaise: 29_500 });
    expect(gateway.createOrder).toHaveBeenCalledTimes(1);
    expect((await Event.findById(event._id).lean())?.heldCount).toBe(1);
  });

  it("fails closed before reserving seats when GST is unconfirmed", async () => {
    const event = await Event.create(newEvent());
    const user = await newUser(30);
    const registration = await Registration.create({
      userId: user._id,
      eventId: event._id,
      collegeId,
      status: "pending_payment",
    });
    await FestSettings.updateOne({ _id: "fest" }, { $unset: { gstRateBps: "" } });
    await expect(createCheckout(actor(user._id), {
      registrationId: String(registration._id),
      idempotencyKey: randomUUID(),
    })).rejects.toThrow("GST rate is not confirmed");
    expect(gateway.createOrder).not.toHaveBeenCalled();
    expect((await Event.findById(event._id).lean())?.heldCount).toBe(0);
    await FestSettings.updateOne({ _id: "fest" }, { $set: { gstRateBps: 1800 } });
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

  it("durably reserves a late-payment refund before sending the receipt", async () => {
    const event = await Event.create(newEvent());
    const user = await newUser(20);
    const registration = await Registration.create({
      userId: user._id, eventId: event._id, collegeId, status: "pending_payment",
    });
    const checkout = await createCheckout(actor(user._id), {
      registrationId: String(registration._id), idempotencyKey: randomUUID(),
    });
    await SeatHold.updateOne({ registrationId: registration._id }, { $set: { status: "released" } });
    await Event.updateOne({ _id: event._id }, { $set: { heldCount: 0, confirmedCount: 1 } });
    let reservationSeenBeforeReceipt = false;
    vi.mocked(sendReceiptEmail).mockImplementationOnce(async () => {
      reservationSeenBeforeReceipt = Boolean(await Refund.exists({ orderId: checkout.orderId, status: "pending" }));
    });
    await processRazorpayWebhook(`evt_${randomUUID()}`, {
      event: "payment.captured",
      payload: { payment: { entity: {
        id: `pay_${randomUUID()}`, order_id: checkout.gatewayOrderId!,
        amount: checkout.amountPaise, currency: "INR", status: "captured", captured: true,
      } } },
    });
    expect(reservationSeenBeforeReceipt).toBe(true);
    expect(await Refund.countDocuments({ orderId: checkout.orderId })).toBe(1);
    expect((await Order.findById(checkout.orderId).lean())?.amountRefundPendingPaise).toBe(checkout.amountPaise);
  });

  it("keeps an expired paid hold active if its refund reservation fails", async () => {
    const event = await Event.create(newEvent({ heldCount: 1 }));
    const user = await newUser(21);
    const order = await Order.create({
      userId: user._id, idempotencyKey: randomUUID(), requestFingerprint: "hold-refund-test",
      lines: [{ eventId: event._id, eventTitle: "Test", amountPaise: 25000, description: "Test" }],
      totalPaise: 25000, status: "paid", gateway: "razorpay",
    });
    await Payment.create({
      orderId: order._id, gatewayPaymentId: `pay_${randomUUID()}`, amountPaise: 25000,
      currency: "INR", status: "captured",
    });
    const hold = await SeatHold.create({
      eventId: event._id, count: 1, orderIds: [order._id], expiresAt: new Date(Date.now() - 60_000),
      status: "active",
    });
    const create = vi.spyOn(Refund, "create").mockRejectedValueOnce(new Error("Reservation unavailable"));
    try {
      await expect(expireSeatHolds()).rejects.toThrow("Reservation unavailable");
      expect((await SeatHold.findById(hold._id).lean())?.status).toBe("active");
      expect((await Order.findById(order._id).lean())?.amountRefundPendingPaise).toBe(0);
    } finally {
      create.mockRestore();
    }
    await expireSeatHolds();
    expect((await SeatHold.findById(hold._id).lean())?.status).toBe("released");
    expect(await Refund.countDocuments({ orderId: order._id })).toBe(1);
  });

  it("surfaces gateway failures during reconciliation without logging customer data", async () => {
    const user = await newUser(24);
    await Order.create({
      userId: user._id, idempotencyKey: randomUUID(), requestFingerprint: "reconcile-test",
      lines: [], totalPaise: 25000, status: "awaiting_payment", gateway: "razorpay",
      gatewayOrderId: `order_${randomUUID()}`, createdAt: new Date(Date.now() - 15 * 60_000),
    });
    gateway.fetchPaymentStatus.mockRejectedValueOnce(new Error("sensitive gateway response"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const result = await reconcilePendingOrders();
      expect(result.lookupErrors).toBe(1);
      expect(log).toHaveBeenCalledWith(expect.stringContaining('"event":"payment_reconciliation_incomplete"'));
      expect(JSON.stringify(log.mock.calls)).not.toContain("sensitive gateway response");
    } finally {
      log.mockRestore();
    }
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

  it("does not finalize a split-team refund without reserving the other members' refunds", async () => {
    const event = await Event.create(newEvent({ participation: "team", teamMin: 2, teamMax: 2 }));
    const [first, second] = await Promise.all([newUser(22), newUser(23)]);
    const team = await Team.create({
      eventId: event._id, collegeId, name: "Split test", captainId: first._id,
      inviteCode: randomUUID(), status: "submitted",
      members: [{ userId: first._id, status: "joined" }, { userId: second._id, status: "joined" }],
    });
    const registrations = await Registration.create([
      { userId: first._id, eventId: event._id, collegeId, teamId: team._id, status: "pending_payment", paidAt: new Date() },
      { userId: second._id, eventId: event._id, collegeId, teamId: team._id, status: "pending_payment", paidAt: new Date() },
    ]);
    const orders = await Order.create([first, second].map((user, index) => ({
      userId: user._id, teamId: team._id, idempotencyKey: randomUUID(), requestFingerprint: "split-test",
      registrationIds: [registrations[index]._id],
      lines: [{ eventId: event._id, eventTitle: "Test", amountPaise: 25000, description: "Test" }],
      totalPaise: 25000, status: "paid", gateway: "razorpay",
    })));
    const payments = await Payment.create(orders.map((order: { _id: mongoose.Types.ObjectId }) => ({
      orderId: order._id, gatewayPaymentId: `pay_${randomUUID()}`, amountPaise: 25000,
      currency: "INR", status: "captured",
    })));
    await refundOrder({
      orderId: String(orders[0]._id), reason: "Member refund", idempotencyKey: randomUUID(), actorId: String(first._id),
    });
    const original = await Refund.findOne({ orderId: orders[0]._id }).lean();
    const eventId = `evt_${randomUUID()}`;
    const payload = {
      event: "refund.processed",
      payload: { refund: { entity: {
        id: original!.gatewayRefundId!, payment_id: payments[0].gatewayPaymentId,
        amount: 25000, receipt: original!.gatewayReceipt,
      } } },
    };
    const create = vi.spyOn(Refund, "create").mockRejectedValueOnce(new Error("Reservation unavailable"));
    try {
      await expect(processRazorpayWebhook(eventId, payload)).rejects.toThrow("Reservation unavailable");
      expect((await Team.findById(team._id).lean())?.status).toBe("submitted");
      expect((await Refund.findById(original!._id).lean())?.status).toBe("pending");
    } finally {
      create.mockRestore();
    }
    await processRazorpayWebhook(eventId, payload);
    expect((await Team.findById(team._id).lean())?.status).toBe("cancelled");
    expect(await Refund.countDocuments({ orderId: orders[1]._id })).toBe(1);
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
