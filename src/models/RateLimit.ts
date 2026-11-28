import { Schema, model, models } from "mongoose";
const schema = new Schema({
  _id: String,
  count: { type: Number, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
});
export const RateLimit = models.RateLimit || model("RateLimit", schema);
