import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    provider: { type: String, required: true },
    eventId: { type: String, required: true },
    type: { type: String, required: true },
    receivedAt: { type: Date, default: Date.now },
    processedAt: Date,
  },
  { timestamps: true },
);
schema.index({ provider: 1, eventId: 1 }, { unique: true });
export const WebhookEvent = models.WebhookEvent || model("WebhookEvent", schema);
