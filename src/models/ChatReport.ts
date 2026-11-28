import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    messageId: { type: Schema.Types.ObjectId, ref: "ChatMessage", required: true },
    reporterId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, required: true, maxlength: 300 },
    status: { type: String, enum: ["open", "reviewed"], default: "open", index: true },
  },
  { timestamps: true },
);
schema.index({ messageId: 1, reporterId: 1 }, { unique: true });
export const ChatReport = models.ChatReport || model("ChatReport", schema);
