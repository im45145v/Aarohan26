import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    endpoint: { type: String, required: true, unique: true, select: false },
    keys: {
      p256dh: { type: String, required: true, select: false },
      auth: { type: String, required: true, select: false },
    },
    userAgent: { type: String, maxlength: 300 },
    announcementsEnabled: { type: Boolean, default: true },
    remindersEnabled: { type: Boolean, default: false },
  },
  { timestamps: true },
);
schema.index({ userId: 1, announcementsEnabled: 1 });
export const PushSubscription = models.PushSubscription || model("PushSubscription", schema);
