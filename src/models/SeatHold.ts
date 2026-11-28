import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true, index: true },
    count: { type: Number, required: true, min: 1 },
    orderId: { type: Schema.Types.ObjectId, ref: "Order" },
    orderIds: [{ type: Schema.Types.ObjectId, ref: "Order" }],
    registrationId: { type: Schema.Types.ObjectId, ref: "Registration" },
    teamId: { type: Schema.Types.ObjectId, ref: "Team" },
    expiresAt: { type: Date, required: true, index: true },
    status: { type: String, enum: ["active", "converted", "released"], required: true },
  },
  { timestamps: true },
);
schema.index({ teamId: 1 }, { unique: true, sparse: true });
schema.index({ registrationId: 1 }, { unique: true, sparse: true });
schema.index({ status: 1, expiresAt: 1 });
export const SeatHold = models.SeatHold || model("SeatHold", schema);
