import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    paymentId: { type: Schema.Types.ObjectId, ref: "Payment", required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    amountPaise: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, maxlength: 500 },
    status: { type: String, enum: ["pending", "processed", "failed"], required: true },
    gatewayRefundId: { type: String, unique: true, sparse: true },
    gatewayReceipt: { type: String, unique: true, sparse: true },
    idempotencyKey: { type: String, required: true, unique: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    processedAt: Date,
    gatewayRequestClaimedAt: Date,
  },
  { timestamps: true },
);
schema.index({ orderId: 1, status: 1 });
export const Refund = models.Refund || model("Refund", schema);
