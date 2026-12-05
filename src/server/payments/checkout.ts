import "server-only";
import { createHash } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { z } from "zod";
import { getNow } from "@/lib/clock";
import { getPaymentsEnv } from "@/lib/env";
import { connectDb } from "@/lib/db";
import { calculatePrice, calculateTax } from "@/server/payments/pricing";
import { razorpayGateway, selectPaymentProvider } from "@/server/payments/gateway";
import { Event } from "@/models/Event";
import { Order } from "@/models/Order";
import { Registration } from "@/models/Registration";
import { SeatHold } from "@/models/SeatHold";
import { Team } from "@/models/Team";
import { FestSettings } from "@/models/FestSettings";
import type { AuthzUser } from "@/lib/authz";

const checkoutSchema = z
  .object({
    registrationId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    teamId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    idempotencyKey: z.string().uuid(),
  })
  .refine((value) => Boolean(value.registrationId) !== Boolean(value.teamId));

type CheckoutCommand = z.infer<typeof checkoutSchema>;
type CheckoutResult = {
  orderId: string;
  status: string;
  amountPaise: number;
  expiresAt?: string;
  gatewayOrderId?: string;
  keyId?: string;
  alreadyPaid?: boolean;
};

class CheckoutError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
  }
}

async function transaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    if (result === undefined) throw new Error("Checkout transaction did not complete.");
    return result;
  } finally {
    await session.endSession();
  }
}

function fingerprint(data: CheckoutCommand): string {
  const canonical = JSON.stringify({
    registrationId: data.registrationId ?? null,
    teamId: data.teamId ?? null,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

function shortReceiptId(orderId: string): string {
  return `a26_${orderId.replaceAll("-", "").slice(-32)}`;
}

async function expireOldHold(
  hold: { _id: mongoose.Types.ObjectId; eventId: mongoose.Types.ObjectId; orderIds?: mongoose.Types.ObjectId[] },
  session: ClientSession,
) {
  await Event.updateOne({ _id: hold.eventId, heldCount: { $gte: 1 } }, { $inc: { heldCount: -1 } }, { session });
  await SeatHold.updateOne({ _id: hold._id, status: "active" }, { $set: { status: "released" } }, { session });
  const orderIds = hold.orderIds ?? [];
  if (orderIds.length) {
    await Order.updateMany(
      { _id: { $in: orderIds }, status: { $in: ["created", "awaiting_payment", "failed"] } },
      { $set: { status: "expired" } },
      { session },
    );
  }
}

async function ensureCapacity(eventId: mongoose.Types.ObjectId, session: ClientSession) {
  const updated = await Event.updateOne(
    {
      _id: eventId,
      $expr: {
        $lte: [
          {
            $add: [
              { $ifNull: ["$confirmedCount", 0] },
              { $ifNull: ["$heldCount", 0] },
              1,
            ],
          },
          "$capacity",
        ],
      },
    },
    { $inc: { heldCount: 1 } },
    { session },
  );
  if (!updated.modifiedCount) throw new CheckoutError("This event is full.", 409);
}

async function createLocalOrder(
  actor: AuthzUser,
  data: CheckoutCommand,
): Promise<{ order: CheckoutResult; shouldCreateGatewayOrder: boolean }> {
  return transaction(async (session) => {
    const requestFingerprint = fingerprint(data);
    const existing = await Order.findOne({
      userId: actor.id,
      idempotencyKey: data.idempotencyKey,
    })
      .session(session)
      .lean();
    if (existing) {
      if (existing.requestFingerprint !== requestFingerprint)
        throw new CheckoutError("This checkout key was already used for a different selection.", 409);
      return {
        order: {
          orderId: String(existing._id),
          status: existing.status,
          amountPaise: existing.totalPaise,
          expiresAt: existing.expiresAt?.toISOString(),
          gatewayOrderId: existing.gatewayOrderId,
        },
        shouldCreateGatewayOrder: !existing.gatewayOrderId && existing.status === "created",
      };
    }

    let registrations: {
      _id: mongoose.Types.ObjectId;
      userId: mongoose.Types.ObjectId;
      eventId: mongoose.Types.ObjectId;
      teamId?: mongoose.Types.ObjectId;
      status: string;
      paidAt?: Date;
    }[];
    let team:
      | {
          _id: mongoose.Types.ObjectId;
          eventId: mongoose.Types.ObjectId;
          captainId: mongoose.Types.ObjectId;
          members: { userId?: mongoose.Types.ObjectId; status: string }[];
          status: string;
          lockedAt?: Date;
          sharePaise?: number;
        }
      | undefined;
    let eventId: mongoose.Types.ObjectId;

    if (data.teamId) {
      const loadedTeam = await Team.findById(data.teamId)
        .session(session)
        .lean<NonNullable<typeof team>>();
      if (!loadedTeam) throw new CheckoutError("Team not found.", 404);
      team = loadedTeam;
      if (loadedTeam.status !== "submitted" || !loadedTeam.lockedAt)
        throw new CheckoutError("Submit the team before checkout.", 409);
      eventId = loadedTeam.eventId;
      registrations = await Registration.find({ teamId: loadedTeam._id })
        .session(session)
        .lean<typeof registrations>();
      if (String(loadedTeam.captainId) !== actor.id)
        throw new CheckoutError("Only the team captain can pay for the team.", 403);
    } else {
      const registration = await Registration.findById(data.registrationId).session(session).lean();
      if (!registration || String(registration.userId) !== actor.id)
        throw new CheckoutError("Registration not found.", 404);
      eventId = registration.eventId;
      if (registration.teamId) {
        const loadedTeam = await Team.findById(registration.teamId)
          .session(session)
          .lean<NonNullable<typeof team>>();
        if (!loadedTeam || loadedTeam.status !== "submitted" || !loadedTeam.lockedAt)
          throw new CheckoutError("This team is not ready for payment.", 409);
        team = loadedTeam;
      }
      registrations = [registration] as typeof registrations;
    }

    const event = await Event.findById(eventId).session(session).lean();
    if (!event) throw new CheckoutError("Event not found.", 404);
    const festSettings = await FestSettings.findById("fest")
      .select("gstRateBps")
      .session(session)
      .lean<{ gstRateBps?: number }>();
    if (festSettings?.gstRateBps === undefined)
      throw new CheckoutError("Checkout is unavailable until the GST rate is confirmed.", 503);
    if (
      registrations.length === 0 ||
      registrations.some((registration) => registration.status !== "pending_payment")
    )
      throw new CheckoutError("This registration is not awaiting payment.", 409);
    if (registrations.some((registration) => Boolean(registration.paidAt)))
      throw new CheckoutError("Your payment was received. Do not pay again.", 409);
    if (registrations.some((registration) => String(registration.eventId) !== String(event._id)))
      throw new CheckoutError("The selection does not match the event.", 409);

    const paymentMode = event.teamPayment ?? "captain";
    if (team && paymentMode === "captain" && !data.teamId)
      throw new CheckoutError("The captain pays for this team from the team checkout.", 409);
    if (team && paymentMode === "split" && data.teamId)
      throw new CheckoutError("Each team member pays their own share.", 409);
    if (team && paymentMode === "split" && String(registrations[0].userId) !== actor.id)
      throw new CheckoutError("Pay only for your own team registration.", 403);

    const memberCount = team
      ? team.members.filter((member) => member.status === "joined" && member.userId).length
      : 1;
    if (team && paymentMode === "captain" && registrations.length !== memberCount)
      throw new CheckoutError("The team roster changed. Submit the team again.", 409);

    const basePaise = team
      ? calculatePrice(
          paymentMode === "split"
            ? {
                participation: "team",
                teamPayment: "split",
                feeUnit: event.feeUnit,
                sharePaise: team.sharePaise ?? 0,
              }
            : {
                participation: "team",
                teamPayment: "captain",
                feeUnit: event.feeUnit,
                feePaise: event.feePaise,
                memberCount,
              },
        )
      : calculatePrice({ participation: "solo", feePaise: event.feePaise });
    const taxPaise = calculateTax(basePaise, festSettings.gstRateBps);
    const amountPaise = basePaise + taxPaise;
    if (!Number.isSafeInteger(amountPaise))
      throw new CheckoutError("The calculated total exceeds the supported amount.", 400);
    if (amountPaise === 0) {
      // Free registrations should normally already have been confirmed by Step 4.
      throw new CheckoutError("This registration is free and does not need checkout.", 409);
    }

    const now = getNow();
    const holdQuery = team ? { teamId: team._id } : { registrationId: registrations[0]._id };
    const registrationIds = registrations.map((registration) => registration._id);
    const activeOrder = await Order.findOne({
      userId: actor.id,
      registrationIds: { $all: registrationIds, $size: registrationIds.length },
      status: { $in: ["created", "awaiting_payment", "failed"] },
      expiresAt: { $gt: now },
    })
      .sort({ createdAt: -1 })
      .session(session)
      .lean();
    if (activeOrder) {
      return {
        order: {
          orderId: String(activeOrder._id),
          status: activeOrder.status,
          amountPaise: activeOrder.totalPaise,
          expiresAt: activeOrder.expiresAt?.toISOString(),
          gatewayOrderId: activeOrder.gatewayOrderId,
        },
        shouldCreateGatewayOrder: !activeOrder.gatewayOrderId && activeOrder.status === "created",
      };
    }
    const hold = await SeatHold.findOne({
      ...holdQuery,
      status: "active",
      expiresAt: { $gt: now },
    })
      .session(session)
      .lean();
    if (
      !hold &&
      (event.status !== "open" ||
        !event.regOpenAt ||
        !event.regCloseAt ||
        event.regOpenAt > now ||
        event.regCloseAt <= now)
    )
      throw new CheckoutError("Registration is closed.", 409);
    if (!hold) {
      const staleHold = await SeatHold.findOne({ ...holdQuery, status: "active" })
        .session(session)
        .lean();
      if (staleHold) await expireOldHold(staleHold, session);
      await ensureCapacity(event._id, session);
    }

    const orderId = new mongoose.Types.ObjectId();
    const expiresAt = hold?.expiresAt ?? new Date(now.getTime() + (getPaymentsEnv().SEAT_HOLD_MINUTES ?? 12) * 60_000);
    const [order] = await Order.create(
      [
        {
          _id: orderId,
          userId: actor.id,
          idempotencyKey: data.idempotencyKey,
          requestFingerprint,
          registrationIds,
          ...(team ? { teamId: team._id } : {}),
          lines: [
            {
              eventId: event._id,
              eventTitle: event.title,
              registrationIds,
              ...(team ? { teamId: team._id } : {}),
              basePaise,
              taxPaise,
              amountPaise,
              description: team ? `${event.title} team entry` : event.title,
            },
          ],
          totalPaise: amountPaise,
          basePaise,
          taxPaise,
          currency: "INR",
          status: "created",
          gateway: "razorpay",
          expiresAt,
        },
      ],
      { session },
    );

    const sharedHold = await SeatHold.findOneAndUpdate(
      holdQuery,
      {
        $set: {
          eventId: event._id,
          count: 1,
          expiresAt,
          status: "active",
        },
        $setOnInsert: { orderId },
        $addToSet: { orderIds: orderId },
      },
      { new: true, upsert: true, session },
    );
    if (!sharedHold) throw new Error("Could not create seat hold.");
    await Registration.updateMany(
      { _id: { $in: registrationIds }, status: "pending_payment" },
      { $set: { orderId } },
      { session },
    );

    return {
      order: {
        orderId: String(order._id),
        status: order.status,
        amountPaise,
        expiresAt: expiresAt.toISOString(),
      },
      shouldCreateGatewayOrder: true,
    };
  });
}

export async function createCheckout(actor: AuthzUser, input: unknown): Promise<CheckoutResult> {
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) throw new CheckoutError("Choose a valid registration to pay for.");
  await connectDb();
  await Promise.all([Order.init(), SeatHold.init()]);
  const { order, shouldCreateGatewayOrder } = await createLocalOrder(actor, parsed.data);
  if (order.status === "paid" || order.status === "partially_refunded" || order.status === "refunded")
    return { ...order, alreadyPaid: true };
  if (!shouldCreateGatewayOrder && order.gatewayOrderId)
    return { ...order, keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID };
  if (order.status === "expired" || order.status === "cancelled")
    return { ...order, alreadyPaid: false };

  const now = getNow();
  const claim = await Order.findOneAndUpdate(
    {
      _id: order.orderId,
      gatewayOrderId: { $exists: false },
      status: { $in: ["created", "failed"] },
      $or: [
        { gatewayCreateClaimedAt: { $exists: false } },
        { gatewayCreateClaimedAt: { $lt: new Date(now.getTime() - 60_000) } },
      ],
    },
    { $set: { gatewayCreateClaimedAt: now } },
    { new: true },
  ).lean();
  if (!claim) {
    const latest = await Order.findById(order.orderId).lean();
    if (latest?.gatewayOrderId)
      return {
        ...order,
        status: latest.status,
        gatewayOrderId: latest.gatewayOrderId,
        keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
      };
    throw new CheckoutError("Checkout is being prepared. Try again in a moment.", 409);
  }

  const provider = selectPaymentProvider(
    getPaymentsEnv().PAYMENT_PROVIDER,
    getPaymentsEnv().NODE_ENV,
    { razorpay: razorpayGateway },
  );
  const created = await provider.createOrder({
    amountPaise: claim.totalPaise,
    receipt: shortReceiptId(String(claim._id)),
    localOrderId: String(claim._id),
  });
  if (created.amount !== claim.totalPaise || created.currency !== "INR")
    throw new Error("Razorpay returned an order with an unexpected amount.");
  const updated = await Order.findOneAndUpdate(
    { _id: claim._id, gatewayOrderId: { $exists: false } },
    {
      $set: {
        gatewayOrderId: created.id,
        status: "awaiting_payment",
        gatewayCreateClaimedAt: undefined,
      },
    },
    { new: true },
  ).lean();
  if (!updated?.gatewayOrderId) {
    const current = await Order.findById(claim._id).lean();
    if (!current?.gatewayOrderId) throw new Error("Could not persist the gateway order.");
    return {
      ...order,
      status: current.status,
      gatewayOrderId: current.gatewayOrderId,
      keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
    };
  }
  return {
    ...order,
    status: updated.status,
    gatewayOrderId: updated.gatewayOrderId,
    keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
  };
}

export function checkoutErrorStatus(error: unknown): number {
  return error instanceof CheckoutError ? error.status : 500;
}

export async function verifyCheckoutHint(
  actor: AuthzUser,
  orderId: string,
  input: unknown,
): Promise<boolean> {
  const parsed = z
    .object({
      razorpay_order_id: z.string().min(1).max(100),
      razorpay_payment_id: z.string().min(1).max(100),
      razorpay_signature: z.string().regex(/^[\da-f]{64}$/i),
    })
    .safeParse(input);
  if (!parsed.success) return false;
  const order = await Order.findOne({ _id: orderId, userId: actor.id }).lean();
  if (!order?.gatewayOrderId || parsed.data.razorpay_order_id !== order.gatewayOrderId) return false;
  return selectPaymentProvider(
    getPaymentsEnv().PAYMENT_PROVIDER,
    getPaymentsEnv().NODE_ENV,
    { razorpay: razorpayGateway },
  ).verifyClientResult({
    orderId: order.gatewayOrderId,
    paymentId: parsed.data.razorpay_payment_id,
    signature: parsed.data.razorpay_signature,
  });
}
