import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    channelId: { type: Schema.Types.ObjectId, ref: "ChatChannel", required: true },
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    body: { type: String, required: true, maxlength: 1000 },
    announcementId: { type: Schema.Types.ObjectId, ref: "Announcement" },
    deletedAt: Date,
    deletedBy: { type: Schema.Types.ObjectId, ref: "User" },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: false },
);
schema.index({ channelId: 1, createdAt: -1 });
schema.index({ announcementId: 1 }, { unique: true, sparse: true });
export const ChatMessage = models.ChatMessage || model("ChatMessage", schema);
