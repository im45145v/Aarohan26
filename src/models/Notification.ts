import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    kind: {
      type: String,
      enum: ["announcement", "reminder", "nudge", "chat", "payment", "certificate"],
      required: true,
    },
    title: { type: String, required: true, maxlength: 120 },
    body: { type: String, required: true, maxlength: 2000 },
    link: { type: String, maxlength: 300 },
    readAt: Date,
    announcementId: { type: Schema.Types.ObjectId, ref: "Announcement" },
    dedupeKey: String,
    pinned: { type: Boolean, default: false },
  },
  { timestamps: true },
);
schema.index({ userId: 1, createdAt: -1 });
schema.index({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } });
export const Notification = models.Notification || model("Notification", schema);
