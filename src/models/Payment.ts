import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    gatewayPaymentId: { type: String, required: true, unique: true },
    amountPaise: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: "INR" },
    methodLabel: String,
    status: { type: String, enum: ["failed", "captured"], required: true },
    capturedAt: Date,
  },
  { timestamps: true },
);
export const Payment = models.Payment || model("Payment", schema);
