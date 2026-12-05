import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { z } from "zod";
import { getNow } from "@/lib/clock";
import { getPaymentsEnv } from "@/lib/env";
import { connectDb } from "@/lib/db";
import { AuditLog } from "@/models/AuditLog";
import { Counter } from "@/models/Counter";
import { Event } from "@/models/Event";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { Refund } from "@/models/Refund";
import { Registration } from "@/models/Registration";
import { SeatHold } from "@/models/SeatHold";
import { Team } from "@/models/Team";
import { User } from "@/models/User";
import { WebhookEvent as WebhookEventModel } from "@/models/WebhookEvent";
import {
  paymentMethodLabel,
  razorpayGateway,
  selectPaymentProvider,
  type RazorpayPayment,
  type RazorpayWebhook,
} from "@/server/payments/gateway";

function paymentProvider() {
  const env = getPaymentsEnv();
  return selectPaymentProvider(env.PAYMENT_PROVIDER, env.NODE_ENV, { razorpay: razorpayGateway });
}
import { afterCapturedPayment, afterFailedAttempt, afterRefund } from "@/server/payments/order-state";

type CaptureResult = { matched: boolean; needsAutomaticRefund?: boolean; orderId?: string };
const refundInputSchema = z.object({
  orderId: z.string().regex(/^[a-f\d]{24}$/i),
  amountPaise: z.number().int().positive().safe().optional(),
  reason: z.string().trim().min(3).max(500),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{10,64}$/),
  actorId: z.string().regex(/^[a-f\d]{24}$/i),
});

async function transaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    const outcome: { completed?: { value: T } } = {};
    await session.withTransaction(async () => {
      outcome.completed = { value: await work(session) };
    });
    if (!outcome.completed) throw new Error("Payment transaction did not complete.");
    return outcome.completed.value;
  } finally {
    await session.endSession();
  }
}

function ticketArtifacts() {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");
  return {
    qrToken: randomBytes(24).toString("base64url"),
    shortCode: `${code.slice(0, 3)}-${code.slice(3)}`,
  };
}

async function receiptNumber(session: ClientSession): Promise<string> {
  const prefix = process.env.FEST_RECEIPT_PREFIX || "A26";
  const counter = await Counter.findOneAndUpdate(
    { _id: `receipt:${prefix}` },
    { $inc: { sequence: 1 } },
    { upsert: true, new: true, session },
  );
  return `${prefix}-${String(counter.sequence).padStart(6, "0")}`;
}

function findHold(order: {
  teamId?: mongoose.Types.ObjectId;
  registrationIds: mongoose.Types.ObjectId[];
}) {
  return order.teamId
    ? SeatHold.findOne({ teamId: order.teamId })
    : SeatHold.findOne({ registrationId: order.registrationIds[0] });
}

async function takeLateSeat(
  order: {
    _id: mongoose.Types.ObjectId;
    teamId?: mongoose.Types.ObjectId;
    registrationIds: mongoose.Types.ObjectId[];
    lines: { eventId: mongoose.Types.ObjectId }[];
  },
  session: ClientSession,
): Promise<boolean> {
  const eventId = order.lines[0]?.eventId;
  if (!eventId) return false;
  const hold = await findHold(order).session(session).lean();
  if (hold?.status === "active" && hold.expiresAt > getNow()) return true;
  if (hold?.status === "active") {
    await Event.updateOne(
      { _id: hold.eventId, heldCount: { $gte: 1 } },
      { $inc: { heldCount: -1 } },
      { session },
    );
    await SeatHold.updateOne(
      { _id: hold._id, status: "active" },
      { $set: { status: "released" } },
      { session },
    );
  }
  const event = await Event.updateOne(
    {
      _id: eventId,
      $expr: {
        $lt: [
          {
            $add: [
              { $ifNull: ["$confirmedCount", 0] },
              { $ifNull: ["$heldCount", 0] },
            ],
          },
          "$capacity",
        ],
      },
    },
    { $inc: { heldCount: 1 } },
    { session },
  );
  if (!event.modifiedCount) return false;
  const env = getPaymentsEnv();
  const expiresAt = new Date(getNow().getTime() + (env.SEAT_HOLD_MINUTES ?? 12) * 60_000);
  const query = order.teamId ? { teamId: order.teamId } : { registrationId: order.registrationIds[0] };
  await SeatHold.findOneAndUpdate(
    query,
    {
      $set: { eventId, count: 1, expiresAt, status: "active" },
      $addToSet: { orderIds: order._id },
      $setOnInsert: { orderId: order._id },
    },
    { upsert: true, new: true, session },
  );
  await Order.updateOne({ _id: order._id }, { $set: { expiresAt } }, { session });
  return true;
}

export async function applyCapturedPayment(payment: RazorpayPayment): Promise<CaptureResult> {
  await connectDb();
  const result = await transaction((session) => applyCapturedInTransaction(payment, session));
  if (result.orderId) await deliverReceipt(result.orderId);
  if (result.needsAutomaticRefund && result.orderId) await createAutomaticRefund(result.orderId);
  return result;
}

export async function applyFailedPayment(payment: RazorpayPayment): Promise<boolean> {
  await connectDb();
  return transaction(async (session) => {
    const order = await Order.findOne({ gatewayOrderId: payment.order_id }).session(session).lean();
    if (!order) return false;
    const previous = await Payment.findOne({ gatewayPaymentId: payment.id }).session(session).lean();
    if (previous?.status === "captured") return true;
    await Payment.findOneAndUpdate(
      { gatewayPaymentId: payment.id },
      {
        $set: {
          orderId: order._id,
          amountPaise: payment.amount,
          currency: payment.currency,
          status: "failed",
        },
      },
      { upsert: true, new: true, session },
    );
    if (["created", "awaiting_payment", "failed"].includes(order.status)) {
      await Order.updateOne(
        { _id: order._id, status: { $in: ["created", "awaiting_payment", "failed"] } },
        { $set: { status: "failed" } },
        { session },
      );
    }
    return true;
  });
}

async function releaseCapacityForRefund(
  order: { teamId?: mongoose.Types.ObjectId; lines: { eventId: mongoose.Types.ObjectId }[] },
  registrations: { _id: mongoose.Types.ObjectId; status: string }[],
  session: ClientSession,
) {
  if (!registrations.some((registration) => registration.status === "confirmed")) return;
  if (!order.teamId) {
    await Event.updateOne(
      { _id: order.lines[0].eventId, confirmedCount: { $gte: 1 } },
      { $inc: { confirmedCount: -1 } },
      { session },
    );
    return;
  }
  const others = await Registration.countDocuments({
    teamId: order.teamId,
    status: "confirmed",
    _id: { $nin: registrations.map((registration) => registration._id) },
  }).session(session);
  if (others === 0) {
    await Event.updateOne(
      { _id: order.lines[0].eventId, confirmedCount: { $gte: 1 } },
      { $inc: { confirmedCount: -1 } },
      { session },
    );
    await Team.updateOne({ _id: order.teamId }, { $set: { status: "cancelled" } }, { session });
  }
}

export async function processRazorpayWebhook(
  eventId: string,
  event: RazorpayWebhook,
): Promise<{ duplicate: boolean; matched: boolean }> {
  await connectDb();
  await WebhookEventInit();
  let captureResult: CaptureResult | undefined;
  try {
    await transaction(async (session) => {
      await WebhookEventModel.create(
        [{ provider: "razorpay", eventId, type: event.event, receivedAt: getNow() }],
        { session },
      );
      switch (event.event) {
        case "payment.captured":
        case "order.paid": {
          const payment = event.payload?.payment?.entity;
          if (payment && (payment.status === "captured" || payment.captured))
            captureResult = await applyCapturedInTransaction(payment, session);
          break;
        }
        case "payment.failed": {
          const payment = event.payload?.payment?.entity;
          if (payment) await applyFailedInTransaction(payment, session);
          break;
        }
        case "refund.processed":
        case "refund.failed": {
          const refund = event.payload?.refund?.entity;
          if (refund) await applyRefundInTransaction(event.event, refund, session);
          break;
        }
        default:
          break;
      }
      await WebhookEventModel.updateOne(
        { provider: "razorpay", eventId },
        { $set: { processedAt: getNow() } },
        { session },
      );
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const prior = await WebhookEventModel.findOne({ provider: "razorpay", eventId }).lean();
      if (prior?.processedAt) return { duplicate: true, matched: true };
    }
    throw error;
  }

  const payment = event.payload?.payment?.entity;
  const gatewayOrderId =
    payment?.order_id ?? event.payload?.order?.entity?.id ?? undefined;
  if (gatewayOrderId) {
    const order = await Order.findOne({ gatewayOrderId }).select("_id").lean();
    if (order) await deliverReceipt(String(order._id));
  }
  if (captureResult?.needsAutomaticRefund && captureResult.orderId)
    await createAutomaticRefund(captureResult.orderId);
  if (event.event === "refund.processed") {
    const refundEntity = event.payload?.refund?.entity;
    if (refundEntity?.payment_id) {
      const sourcePayment = await Payment.findOne({
        gatewayPaymentId: refundEntity.payment_id,
      })
        .select("orderId")
        .lean();
      const sourceOrder = sourcePayment
        ? await Order.findById(sourcePayment.orderId).select("teamId").lean()
        : null;
      if (sourceOrder?.teamId)
        await refundPaidTeamOrders(String(sourceOrder.teamId), String(sourcePayment!.orderId));
    }
  }
  return { duplicate: false, matched: true };
}

// Keep webhook processing in one transaction; the exported functions are shared by reconciliation.
async function WebhookEventInit() {
  await WebhookEventModel.init();
}
function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

async function refundPaidTeamOrders(teamId: string, exceptOrderId: string) {
  const team = await Team.findById(teamId).select("status").lean();
  if (team?.status !== "cancelled") return;
  const otherPaidOrders = await Order.find({
    teamId,
    status: "paid",
    _id: { $ne: exceptOrderId },
  })
    .select("_id")
    .lean();
  for (const order of otherPaidOrders)
    await createAutomaticRefund(
      String(order._id),
      "The split-payment team was dissolved after a member refund.",
    );
}

async function applyCapturedInTransaction(
  payment: RazorpayPayment,
  session: ClientSession,
): Promise<CaptureResult> {
  const order = await Order.findOne({ gatewayOrderId: payment.order_id }).session(session).lean();
  if (!order) return { matched: false };
  if (order.currency !== payment.currency || order.totalPaise !== payment.amount)
    return { matched: false, orderId: String(order._id) };
  await Payment.findOneAndUpdate(
    { gatewayPaymentId: payment.id },
    {
      $set: {
        orderId: order._id,
        amountPaise: payment.amount,
        currency: payment.currency,
        methodLabel: paymentMethodLabel(payment.method),
        status: "captured",
        capturedAt: getNow(),
      },
    },
    { upsert: true, new: true, session },
  );
  if (afterCapturedPayment(order.status) === order.status)
    return { matched: true, orderId: String(order._id) };
  const registrations = await Registration.find({ _id: { $in: order.registrationIds } })
    .select("+qrToken")
    .session(session)
    .lean();
  if (
    registrations.length !== order.registrationIds.length ||
    registrations.some((registration) => registration.status !== "pending_payment")
  ) {
    const receiptNo = order.receiptNo ?? (await receiptNumber(session));
    await Order.updateOne(
      { _id: order._id },
      { $set: { status: "paid", paidAt: getNow(), receiptNo } },
      { session },
    );
    await reserveAutomaticRefund(String(order._id), session);
    return { matched: true, needsAutomaticRefund: true, orderId: String(order._id) };
  }
  let hold = await findHold(order).session(session).lean();
  let hasSeat = hold?.status === "active" && hold.expiresAt > getNow();
  if (!hasSeat) hasSeat = await takeLateSeat(order, session);
  if (!hasSeat) {
    const receiptNo = order.receiptNo ?? (await receiptNumber(session));
    await Order.updateOne(
      { _id: order._id },
      { $set: { status: "paid", paidAt: getNow(), receiptNo } },
      { session },
    );
    await reserveAutomaticRefund(String(order._id), session);
    return { matched: true, needsAutomaticRefund: true, orderId: String(order._id) };
  }
  hold = await findHold(order).session(session).lean();
  const splitTeam = Boolean(order.teamId && registrations.length === 1);
  if (splitTeam)
    await Registration.updateOne(
      { _id: registrations[0]._id, status: "pending_payment" },
      { $set: { paidAt: getNow(), orderId: order._id } },
      { session },
    );
  const receiptNo = order.receiptNo ?? (await receiptNumber(session));
  await Order.updateOne(
    { _id: order._id, status: { $nin: ["paid", "partially_refunded", "refunded"] } },
    {
      $set: {
        status: "paid",
        paidAt: getNow(),
        paymentMethodLabel: paymentMethodLabel(payment.method),
        receiptNo,
      },
    },
    { session },
  );
  if (splitTeam && order.teamId) {
    // Serialize split-payment finalization so concurrent last-member captures retry and
    // observe every member's paidAt before converting the single team hold.
    await Team.updateOne({ _id: order.teamId }, { $inc: { paymentRevision: 1 } }, { session });
    const members = await Registration.find({ teamId: order.teamId }).session(session).lean();
    if (members.length && members.every((member) => Boolean(member.paidAt))) {
      for (const member of members)
        if (member.status === "pending_payment")
          await Registration.updateOne(
            { _id: member._id, status: "pending_payment" },
            { $set: { status: "confirmed", ...ticketArtifacts() }, $unset: { paidAt: 1 } },
            { session },
          );
      await Event.updateOne(
        { _id: order.lines[0].eventId, heldCount: { $gte: 1 } },
        { $inc: { heldCount: -1, confirmedCount: 1 } },
        { session },
      );
      await SeatHold.updateOne({ _id: hold?._id, status: "active" }, { $set: { status: "converted" } }, { session });
      await Team.updateOne({ _id: order.teamId }, { $set: { status: "confirmed" } }, { session });
    }
  } else {
    for (const registration of registrations)
      if (registration.status === "pending_payment")
        await Registration.updateOne(
          { _id: registration._id, status: "pending_payment" },
          { $set: { status: "confirmed", ...ticketArtifacts() } },
          { session },
        );
    await Event.updateOne(
      { _id: order.lines[0].eventId, heldCount: { $gte: 1 } },
      { $inc: { heldCount: -1, confirmedCount: 1 } },
      { session },
    );
    await SeatHold.updateOne({ _id: hold?._id, status: "active" }, { $set: { status: "converted" } }, { session });
    if (order.teamId) await Team.updateOne({ _id: order.teamId }, { $set: { status: "confirmed" } }, { session });
  }
  return { matched: true, orderId: String(order._id) };
}

async function applyFailedInTransaction(payment: RazorpayPayment, session: ClientSession) {
  const order = await Order.findOne({ gatewayOrderId: payment.order_id }).session(session).lean();
  if (!order) return;
  const previous = await Payment.findOne({ gatewayPaymentId: payment.id }).session(session).lean();
  if (previous?.status === "captured") return;
  await Payment.findOneAndUpdate(
    { gatewayPaymentId: payment.id },
    {
      $set: {
        orderId: order._id,
        amountPaise: payment.amount,
        currency: payment.currency,
        status: "failed",
      },
    },
    { upsert: true, new: true, session },
  );
  const nextStatus = afterFailedAttempt(order.status);
  if (nextStatus !== order.status)
    await Order.updateOne(
      { _id: order._id, status: { $in: ["created", "awaiting_payment", "failed"] } },
      { $set: { status: nextStatus } },
      { session },
    );
}

async function applyRefundInTransaction(
  type: "refund.processed" | "refund.failed",
  entity: { id?: string; payment_id?: string; amount?: number; receipt?: string },
  session: ClientSession,
) {
  if (!entity.id) return;
  let refund = await Refund.findOne({ gatewayRefundId: entity.id }).session(session).lean();
  if (!refund && entity.payment_id) {
    const payment = await Payment.findOne({ gatewayPaymentId: entity.payment_id })
      .session(session)
      .lean();
    if (payment && entity.receipt)
      refund = await Refund.findOne({
        paymentId: payment._id,
        gatewayReceipt: entity.receipt,
        status: "pending",
      })
        .session(session)
        .lean();
    if (payment && !refund) {
      const candidates = await Refund.find({
        paymentId: payment._id,
        amountPaise: entity.amount,
        status: "pending",
      })
        .limit(2)
        .session(session)
        .lean();
      if (candidates.length === 1) refund = candidates[0];
    }
  }
  if (!refund || refund.status !== "pending") return;
  const targetStatus = type === "refund.processed" ? "processed" : "failed";
  const pendingReleased = await Order.updateOne(
    { _id: refund.orderId, amountRefundPendingPaise: { $gte: refund.amountPaise } },
    { $inc: { amountRefundPendingPaise: -refund.amountPaise } },
    { session },
  );
  if (!pendingReleased.modifiedCount)
    throw new Error("Refund reservation is missing; retry webhook processing.");
  const refundUpdated = await Refund.updateOne(
    { _id: refund._id, status: "pending" },
    {
      $set: {
        status: targetStatus,
        gatewayRefundId: entity.id,
        ...(targetStatus === "processed" ? { processedAt: getNow() } : {}),
      },
      $unset: { gatewayRequestClaimedAt: 1 },
    },
    { session },
  );
  if (!refundUpdated.modifiedCount) throw new Error("Refund state changed; retry webhook processing.");
  if (targetStatus === "failed") return;
  const order = await Order.findById(refund.orderId).session(session).lean();
  if (!order) return;
  const refunded = (order.amountRefundedPaise ?? 0) + refund.amountPaise;
  const status = afterRefund(refunded, order.totalPaise);
  const orderUpdated = await Order.updateOne(
    { _id: order._id, status: { $in: ["paid", "partially_refunded"] } },
    {
      $set: { amountRefundedPaise: refunded, status },
    },
    { session },
  );
  if (!orderUpdated.modifiedCount) throw new Error("Order refund state changed; retry webhook processing.");
  const registrations = await Registration.find({ _id: { $in: order.registrationIds } })
    .session(session)
    .lean();
  if (status === "refunded") {
    if (order.teamId && registrations.some((registration) => registration.status === "pending_payment")) {
      const cancelled = await Team.updateOne(
        { _id: order.teamId, status: "submitted" },
        { $set: { status: "cancelled" } },
        { session },
      );
      await Registration.updateMany(
        { teamId: order.teamId, status: "pending_payment" },
        { $set: { status: "cancelled" }, $unset: { qrToken: 1, shortCode: 1 } },
        { session },
      );
      if (cancelled.modifiedCount) {
        const otherOrders = await Order.find({
          teamId: order.teamId, status: "paid", _id: { $ne: order._id },
        }).select("_id").session(session).lean();
        for (const otherOrder of otherOrders) {
          await reserveAutomaticRefund(
            String(otherOrder._id), session,
            "The split-payment team was dissolved after a member refund.",
          );
        }
      }
    }
    await releaseCapacityForRefund(order, registrations, session);
    for (const registration of registrations) {
      await Registration.updateOne(
        { _id: registration._id, status: { $in: ["confirmed", "pending_payment", "cancelled"] } },
        {
          $set: {
            status: "refunded",
            ...(registration.qrToken
              ? { revokedQrHash: createHash("sha256").update(registration.qrToken).digest("hex") }
              : {}),
          },
          $unset: { qrToken: 1, shortCode: 1, paidAt: 1 },
        },
        { session },
      );
    }
    const hold = await findHold(order).session(session).lean();
    if (hold?.status === "active") {
      await Event.updateOne(
        { _id: hold.eventId, heldCount: { $gte: 1 } },
        { $inc: { heldCount: -1 } },
        { session },
      );
      await SeatHold.updateOne({ _id: hold._id }, { $set: { status: "released" } }, { session });
    }
  }
  await AuditLog.create(
    [
      {
        actorId: refund.requestedBy,
        action: "refund:processed",
        entityType: "Order",
        entityId: order._id,
        after: { refundId: refund._id, amountPaise: refund.amountPaise, orderStatus: status },
      },
    ],
    { session },
  );
}

export async function reconcilePayment(gatewayOrderId: string, payments: RazorpayPayment[]) {
  const captured = payments.find((payment) => payment.status === "captured" || payment.captured);
  if (captured) return applyCapturedPayment(captured);
  const failed = payments.find((payment) => payment.status === "failed");
  if (failed) await applyFailedPayment(failed);
  return { matched: payments.length > 0 };
}

export async function expireSeatHolds(): Promise<{ expired: number; refundsQueued: number }> {
  await connectDb();
  const now = getNow();
  const holds = await SeatHold.find({ status: "active", expiresAt: { $lte: now } })
    .select("_id eventId teamId orderIds")
    .lean();
  let expired = 0;
  let refundsQueued = 0;
  for (const candidate of holds) {
    const result = await transaction(async (session) => {
      const hold = await SeatHold.findOne({
        _id: candidate._id,
        status: "active",
        expiresAt: { $lte: now },
      })
        .session(session)
        .lean();
      if (!hold) return null;
      const event = await Event.findById(hold.eventId).session(session).lean();
      const orders = await Order.find({ _id: { $in: hold.orderIds ?? [] } })
        .session(session)
        .lean();
      const paidOrders = orders.filter((order) => order.status === "paid");
      for (const order of paidOrders) await reserveAutomaticRefund(String(order._id), session);
      if (hold.teamId) {
        const team = await Team.findById(hold.teamId).session(session).lean();
        const registrations = await Registration.find({ teamId: hold.teamId }).session(session).lean();
        const unpaid = registrations.filter((registration) => !registration.paidAt);
        const deadlinePassed = Boolean(event && event.regCloseAt <= now);
        if (paidOrders.length || deadlinePassed) {
          await Team.updateOne(
            { _id: hold.teamId },
            {
              $set: {
                status: "cancelled",
                ...(deadlinePassed
                  ? {
                      paymentDeadlineMissedAt: now,
                      unpaidMemberIds: unpaid.map((registration) => registration.userId),
                    }
                  : {}),
              },
            },
            { session },
          );
          await Registration.updateMany(
            { teamId: hold.teamId, status: "pending_payment", paidAt: { $exists: false } },
            { $set: { status: "cancelled" } },
            { session },
          );
        }
        await SeatHold.updateOne({ _id: hold._id, status: "active" }, { $set: { status: "released" } }, { session });
        await Event.updateOne(
          { _id: hold.eventId, heldCount: { $gte: 1 } },
          { $inc: { heldCount: -1 } },
          { session },
        );
        await Order.updateMany(
          { _id: { $in: hold.orderIds ?? [] }, status: { $in: ["created", "awaiting_payment", "failed"] } },
          { $set: { status: "expired" } },
          { session },
        );
        return {
          expired: true,
          paidOrderIds: paidOrders.map((order) => String(order._id)),
          notify:
            deadlinePassed && team
              ? { teamId: String(team._id), captainId: String(team.captainId), unpaidCount: unpaid.length }
              : undefined,
        };
      }
      await SeatHold.updateOne({ _id: hold._id, status: "active" }, { $set: { status: "released" } }, { session });
      await Event.updateOne(
        { _id: hold.eventId, heldCount: { $gte: 1 } },
        { $inc: { heldCount: -1 } },
        { session },
      );
      await Order.updateMany(
        { _id: { $in: hold.orderIds ?? [] }, status: { $in: ["created", "awaiting_payment", "failed"] } },
        { $set: { status: "expired" } },
        { session },
      );
      return { expired: true, paidOrderIds: paidOrders.map((order) => String(order._id)) };
    });
    if (!result?.expired) continue;
    expired++;
    for (const orderId of result.paidOrderIds) {
      await createAutomaticRefund(orderId);
      refundsQueued++;
    }
    if ("notify" in result && result.notify) {
      const [captain, team] = await Promise.all([
        User.findById(result.notify.captainId).select("name email").lean(),
        Team.findById(result.notify.teamId).select("name eventId").lean(),
      ]);
      const event = team ? await Event.findById(team.eventId).select("title").lean() : null;
      if (captain?.email && team && event) {
        const { sendTeamPaymentDeadlineNotice } = await import("@/server/email");
        await sendTeamPaymentDeadlineNotice({
          to: captain.email,
          captainName: captain.name ?? "Captain",
          teamName: team.name,
          eventTitle: event.title,
          unpaidCount: result.notify.unpaidCount,
        }).catch(() => undefined);
      }
    }
  }
  return { expired, refundsQueued };
}

export async function reconcilePendingOrders(): Promise<{
  checked: number;
  captured: number;
  failed: number;
  refundsRetried: number;
  missingRegistrations: number;
  lookupErrors: number;
  refundErrors: number;
}> {
  await connectDb();
  const cutoff = new Date(getNow().getTime() - 10 * 60_000);
  const pending = await Order.find({
    status: { $in: ["awaiting_payment", "failed"] },
    createdAt: { $lte: cutoff },
    gatewayOrderId: { $exists: true },
  })
    .select("_id gatewayOrderId registrationIds")
    .limit(100)
    .lean();
  let captured = 0;
  let failed = 0;
  let lookupErrors = 0;
  for (const order of pending) {
    try {
      const payments = await paymentProvider().fetchPaymentStatus(order.gatewayOrderId!);
      const capturedPayment = payments.find((payment) => payment.status === "captured" || payment.captured);
      if (capturedPayment) {
        await applyCapturedPayment(capturedPayment);
        captured++;
      } else {
        const failedPayment = payments.find((payment) => payment.status === "failed");
        if (failedPayment) {
          await applyFailedPayment(failedPayment);
          failed++;
        }
      }
    } catch {
      lookupErrors++;
    }
  }
  const paidWithoutRegistrations = await Order.aggregate([
    { $match: { status: { $in: ["paid", "partially_refunded", "refunded"] } } },
    {
      $lookup: {
        from: Registration.collection.name,
        localField: "registrationIds",
        foreignField: "_id",
        as: "registrations",
      },
    },
    { $match: { registrations: { $size: 0 } } },
    { $count: "count" },
  ]);
  const missingRegistrations = paidWithoutRegistrations[0]?.count ?? 0;
  const pendingRefunds = await Refund.find({
    status: "pending",
    gatewayRefundId: { $exists: false },
    $or: [
      { gatewayRequestClaimedAt: { $exists: false } },
      { gatewayRequestClaimedAt: { $lt: new Date(getNow().getTime() - 60_000) } },
    ],
  })
    .select("orderId amountPaise reason idempotencyKey requestedBy")
    .limit(50)
    .lean();
  let refundErrors = 0;
  for (const refund of pendingRefunds) {
    try {
      await refundOrder({
        orderId: String(refund.orderId),
        amountPaise: refund.amountPaise,
        reason: refund.reason,
        idempotencyKey: refund.idempotencyKey,
        actorId: String(refund.requestedBy),
      });
    } catch {
      refundErrors++;
    }
  }
  const unsent = await Order.find({
    status: { $in: ["paid", "partially_refunded", "refunded"] },
    receiptEmailSentAt: { $exists: false },
  })
    .select("_id")
    .limit(50)
    .lean();
  for (const order of unsent) await deliverReceipt(String(order._id));
  if (lookupErrors || refundErrors || missingRegistrations) {
    console.error(JSON.stringify({ event: "payment_reconciliation_incomplete", lookupErrors, refundErrors, missingRegistrations }));
  }
  return {
    checked: pending.length,
    captured,
    failed,
    refundsRetried: pendingRefunds.length,
    missingRegistrations,
    lookupErrors,
    refundErrors,
  };
}

async function createAutomaticRefund(
  orderId: string,
  reason = "Payment received after the seat hold expired; seat was unavailable.",
) {
  const payment = await Payment.findOne({ orderId, status: "captured" }).sort({ createdAt: -1 }).lean();
  if (!payment) return;
  const order = await Order.findById(orderId).select("userId").lean();
  if (!order) return;
  await refundOrder(
    {
      orderId,
      reason,
      idempotencyKey: `late-${String(payment._id).replaceAll("-", "")}`.slice(0, 64),
      actorId: String(order.userId),
      automatic: true,
    },
    true,
  ).catch(() => {
    console.error(JSON.stringify({ event: "automatic_refund_dispatch_failed" }));
  });
}

async function reserveAutomaticRefund(
  orderId: string,
  session: ClientSession,
  reason = "Payment received after the seat hold expired; seat was unavailable.",
) {
  const payment = await Payment.findOne({ orderId, status: "captured" })
    .sort({ createdAt: -1 }).session(session).lean();
  const order = await Order.findById(orderId).session(session).lean();
  if (!payment || !order) throw new Error("Captured payment for automatic refund is missing.");
  const remaining = order.totalPaise - (order.amountRefundedPaise ?? 0) - (order.amountRefundPendingPaise ?? 0);
  if (remaining <= 0) return;
  await reserveRefund({
    orderId,
    reason,
    idempotencyKey: `late-${String(payment._id).replaceAll("-", "")}`.slice(0, 64),
    actorId: String(order.userId),
  }, true, session);
}

async function reserveRefund(
  input: z.infer<typeof refundInputSchema>,
  internal: boolean,
  session: ClientSession,
) {
  const order = await Order.findById(input.orderId).session(session).lean();
  if (!order || !["paid", "partially_refunded"].includes(order.status))
    throw new Error("Only captured payments can be refunded.");
  const prior = await Refund.findOne({ idempotencyKey: input.idempotencyKey })
    .session(session)
    .lean();
  if (prior) {
    if (String(prior.orderId) !== String(order._id))
      throw new Error("This refund key was used for another order.");
    if (input.amountPaise !== undefined && prior.amountPaise !== input.amountPaise)
      throw new Error("This refund key was used for another request.");
    return { refundId: prior._id, amountPaise: prior.amountPaise, status: prior.status };
  }
  const payment = await Payment.findOne({ orderId: order._id, status: "captured" })
    .sort({ createdAt: 1 })
    .session(session)
    .lean();
  if (!payment) throw new Error("No captured payment is available for refund.");
  const remaining =
    order.totalPaise - (order.amountRefundedPaise ?? 0) - (order.amountRefundPendingPaise ?? 0);
  const amountPaise = input.amountPaise ?? remaining;
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 1 || amountPaise > remaining)
    throw new Error("Refund amount exceeds the captured, unrefunded balance.");
  const reserved = await Order.updateOne(
    {
      _id: order._id,
      status: { $in: ["paid", "partially_refunded"] },
      $expr: {
        $lte: [
          {
            $add: [
              { $ifNull: ["$amountRefundedPaise", 0] },
              { $ifNull: ["$amountRefundPendingPaise", 0] },
              amountPaise,
            ],
          },
          "$totalPaise",
        ],
      },
    },
    { $inc: { amountRefundPendingPaise: amountPaise } },
    { session },
  );
  if (!reserved.modifiedCount) throw new Error("Refund balance changed. Refresh and try again.");
  const [created] = await Refund.create(
    [
      {
        paymentId: payment._id,
        orderId: order._id,
        amountPaise,
        reason: input.reason,
        status: "pending",
        idempotencyKey: input.idempotencyKey,
        requestedBy: input.actorId,
        gatewayReceipt: `rf_${String(order._id).slice(-8)}_${randomBytes(8).toString("hex")}`,
      },
    ],
    { session },
  );
  await AuditLog.create(
    [
      {
        actorId: input.actorId,
        action: internal ? "refund:auto-requested" : "refund:requested",
        entityType: "Order",
        entityId: order._id,
        after: { refundId: created._id, amountPaise, reason: input.reason },
      },
    ],
    { session },
  );
  return { refundId: created._id, amountPaise, status: created.status };
}

export async function refundOrder(
  input: unknown,
  internal = false,
): Promise<{ id: string; status: string; amountPaise: number }> {
  const parsed = refundInputSchema.safeParse(input);
  if (!parsed.success) throw new Error("Invalid refund request.");
  await connectDb();
  const record = await transaction((session) => reserveRefund(parsed.data, internal, session));
  if (record.status === "processed" || record.status === "failed")
    return { id: String(record.refundId), status: record.status, amountPaise: record.amountPaise };

  const claimTime = new Date();
  const claimed = await Refund.findOneAndUpdate(
    {
      _id: record.refundId,
      status: "pending",
      gatewayRefundId: { $exists: false },
      $or: [
        { gatewayRequestClaimedAt: { $exists: false } },
        { gatewayRequestClaimedAt: { $lt: new Date(claimTime.getTime() - 60_000) } },
      ],
    },
    { $set: { gatewayRequestClaimedAt: claimTime } },
    { new: true },
  ).lean();
  if (!claimed)
    return { id: String(record.refundId), status: record.status, amountPaise: record.amountPaise };
  const payment = await Payment.findById(claimed.paymentId).lean();
  if (!payment) throw new Error("No captured payment is available for refund.");
  try {
    const gatewayRefund = await paymentProvider().refund({
      paymentId: payment.gatewayPaymentId,
      amountPaise: record.amountPaise,
      receipt: claimed.gatewayReceipt,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    const updated = await Refund.findOneAndUpdate(
      { _id: record.refundId },
      { $set: { gatewayRefundId: gatewayRefund.id }, $unset: { gatewayRequestClaimedAt: 1 } },
      { new: true },
    ).lean();
    if (gatewayRefund.status === "processed" || gatewayRefund.status === "failed") {
      await transaction((session) =>
        applyRefundInTransaction(
          gatewayRefund.status === "processed" ? "refund.processed" : "refund.failed",
          gatewayRefund,
          session,
        ),
      );
      if (gatewayRefund.status === "processed") {
        const order = await Order.findById(claimed.orderId).select("teamId").lean();
        if (order?.teamId)
          await refundPaidTeamOrders(String(order.teamId), String(claimed.orderId));
      }
    }
    return {
      id: String(record.refundId),
      status: updated?.status ?? record.status,
      amountPaise: record.amountPaise,
    };
  } catch (error) {
    await Refund.updateOne(
      { _id: record.refundId, gatewayRefundId: { $exists: false } },
      { $unset: { gatewayRequestClaimedAt: 1 } },
    );
    throw error;
  }
}

export async function deliverReceipt(orderId: string): Promise<void> {
  await connectDb();
  const claimed = await Order.findOneAndUpdate(
    {
      _id: orderId,
      status: { $in: ["paid", "partially_refunded", "refunded"] },
      receiptEmailSentAt: { $exists: false },
      $or: [
        { receiptEmailClaimedAt: { $exists: false } },
        { receiptEmailClaimedAt: { $lt: new Date(Date.now() - 5 * 60_000) } },
      ],
    },
    { $set: { receiptEmailClaimedAt: new Date() } },
    { new: true },
  )
    .select("userId receiptNo totalPaise lines paidAt status")
    .lean();
  if (!claimed) return;
  try {
    const [buyer, settings] = await Promise.all([
      User.findById(claimed.userId).select("email name").lean(),
      (await import("@/models/FestSettings"))
        .FestSettings.findById("fest")
        .select("name organiserName")
        .lean(),
    ]);
    if (!buyer?.email) throw new Error("Receipt recipient unavailable.");
    const env = getPaymentsEnv();
    const { sendReceiptEmail } = await import("@/server/email");
    await sendReceiptEmail({
      to: buyer.email,
      buyerName: buyer.name ?? "Attendee",
      organiserName: settings?.organiserName ?? settings?.name ?? process.env.FEST_NAME ?? "Aarohan26",
      receiptNo: claimed.receiptNo ?? "Pending receipt number",
      amountPaise: claimed.totalPaise,
      eventTitles: claimed.lines.map((line: { eventTitle: string }) => line.eventTitle),
      paidAt: claimed.paidAt,
      orderStatus: claimed.status,
      gstin: env.FEST_GSTIN,
    });
    await Order.updateOne({ _id: claimed._id }, { $set: { receiptEmailSentAt: new Date() }, $unset: { receiptEmailClaimedAt: 1 } });
  } catch {
    await Order.updateOne({ _id: claimed._id }, { $unset: { receiptEmailClaimedAt: 1 } });
  }
}

export function paymentStatusResponse(order: {
  status: string;
  expiresAt?: Date;
  receiptNo?: string;
  amountRefundedPaise?: number;
}) {
  return {
    status: order.status,
    expiresAt: order.expiresAt?.toISOString(),
    receiptNo: order.receiptNo,
    amountRefundedPaise: order.amountRefundedPaise ?? 0,
  };
}

export function parseRazorpayWebhook(rawBody: string): RazorpayWebhook | null {
  try {
    const parsed = z
      .object({
        event: z.string().min(1).max(100),
        payload: z.record(z.string(), z.unknown()).optional(),
      })
      .safeParse(JSON.parse(rawBody));
    return parsed.success ? (parsed.data as RazorpayWebhook) : null;
  } catch {
    return null;
  }
}

export async function reconcileGatewayOrder(gatewayOrderId: string) {
  const payments = await paymentProvider().fetchPaymentStatus(gatewayOrderId);
  return reconcilePayment(gatewayOrderId, payments);
}
