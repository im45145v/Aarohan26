import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    targetType: { type: String, enum: ["event", "sport"], required: true },
    targetId: { type: String, required: true },
  },
  { timestamps: true },
);
schema.index({ userId: 1, targetType: 1, targetId: 1 }, { unique: true });
export const Star = models.Star || model("Star", schema);
