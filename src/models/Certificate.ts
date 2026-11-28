import { Schema, model, models } from "mongoose";

const certificateSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    kind: { type: String, enum: ["participation", "winner"], required: true },
    rank: { type: Number, min: 1 },
    s3Key: { type: String, required: true },
    verifyCode: { type: String, required: true, unique: true },
    issuedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
certificateSchema.index({ userId: 1, eventId: 1, kind: 1 }, { unique: true });

export const Certificate = models.Certificate || model("Certificate", certificateSchema);
