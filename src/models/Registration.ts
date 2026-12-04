import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    collegeId: { type: Schema.Types.ObjectId, ref: "College", required: true },
    teamId: { type: Schema.Types.ObjectId, ref: "Team" },
    orderId: { type: Schema.Types.ObjectId, ref: "Order" },
    paidAt: Date,
    status: {
      type: String,
      enum: [
        "draft",
        "pending_college_approval",
        "pending_payment",
        "confirmed",
        "cancelled",
        "refunded",
      ],
      required: true,
    },
    answers: Schema.Types.Mixed,
    qrToken: { type: String, select: false },
    revokedQrHash: { type: String, select: false },
    shortCode: String,
    source: { type: String, enum: ["self", "comp"], default: "self" },
    checkedInAt: Date,
    isDemo: { type: Boolean, default: false, index: true },
  },
  { timestamps: true },
);
schema.index({ userId: 1, eventId: 1 }, { unique: true });
schema.index(
  { qrToken: 1 },
  { unique: true, partialFilterExpression: { qrToken: { $type: "string" } } },
);
schema.index(
  { shortCode: 1 },
  { unique: true, partialFilterExpression: { shortCode: { $type: "string" } } },
);
schema.index(
  { revokedQrHash: 1 },
  { partialFilterExpression: { revokedQrHash: { $type: "string" } } },
);
schema.index({ eventId: 1, status: 1 });
schema.index({ collegeId: 1, status: 1 });
schema.index({ orderId: 1 });
export const Registration = models.Registration || model("Registration", schema);
