import { Schema, model, models } from "mongoose";

const lineSchema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    eventTitle: { type: String, required: true },
    registrationIds: [{ type: Schema.Types.ObjectId, ref: "Registration" }],
    teamId: { type: Schema.Types.ObjectId, ref: "Team" },
    amountPaise: { type: Number, required: true, min: 0 },
    basePaise: { type: Number, min: 0 },
    taxPaise: { type: Number, min: 0 },
    description: { type: String, required: true },
  },
  { _id: false },
);

const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    idempotencyKey: { type: String, required: true },
    requestFingerprint: { type: String, required: true },
    registrationIds: [{ type: Schema.Types.ObjectId, ref: "Registration" }],
    teamId: { type: Schema.Types.ObjectId, ref: "Team" },
    lines: { type: [lineSchema], required: true },
    totalPaise: { type: Number, required: true, min: 0 },
    basePaise: { type: Number, min: 0 },
    taxPaise: { type: Number, min: 0 },
    currency: { type: String, required: true, default: "INR" },
    status: {
      type: String,
      enum: [
        "created",
        "awaiting_payment",
        "paid",
        "failed",
        "expired",
        "cancelled",
        "partially_refunded",
        "refunded",
      ],
      required: true,
      index: true,
    },
    gateway: { type: String, enum: ["razorpay"], required: true },
    gatewayOrderId: String,
    receiptNo: String,
    expiresAt: Date,
    paidAt: Date,
    paymentMethodLabel: String,
    amountRefundedPaise: { type: Number, default: 0, min: 0 },
    amountRefundPendingPaise: { type: Number, default: 0, min: 0 },
    receiptEmailSentAt: Date,
    receiptEmailClaimedAt: Date,
    gatewayCreateClaimedAt: Date,
  },
  { timestamps: true },
);
schema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
schema.index({ gatewayOrderId: 1 }, { unique: true, sparse: true });
schema.index({ receiptNo: 1 }, { unique: true, sparse: true });
schema.index({ userId: 1, createdAt: -1 });
schema.index({ status: 1, createdAt: 1 });
export const Order = models.Order || model("Order", schema);
