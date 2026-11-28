import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    channelId: { type: Schema.Types.ObjectId, ref: "ChatChannel", required: true },
    lastReadAt: { type: Date, required: true },
  },
  { timestamps: true },
);
schema.index({ userId: 1, channelId: 1 }, { unique: true });
export const ChatRead = models.ChatRead || model("ChatRead", schema);
