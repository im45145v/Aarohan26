import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    targetType: { type: String, enum: ["team", "registration"], required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },
    sentAt: { type: Date, required: true, default: Date.now },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    cooldownBucket: { type: Number, required: true },
  },
  { timestamps: true },
);
schema.index({ targetType: 1, targetId: 1, sentAt: -1 });
schema.index({ targetType: 1, targetId: 1, cooldownBucket: 1 }, { unique: true });
export const NudgeRecord = models.NudgeRecord || model("NudgeRecord", schema);
