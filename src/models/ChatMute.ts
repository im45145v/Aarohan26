import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    channelId: { type: Schema.Types.ObjectId, ref: "ChatChannel", default: null },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    until: { type: Date, required: true },
    byUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);
schema.index({ userId: 1, channelId: 1, until: -1 });
export const ChatMute = models.ChatMute || model("ChatMute", schema);
