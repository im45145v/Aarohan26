import { Schema, model, models } from "mongoose";

const otpSchema = new Schema(
  {
    email: { type: String, required: true, unique: true },
    codeHash: { type: String, required: true, select: false },
    expiresAt: { type: Date, required: true, expires: 0 },
    attempts: { type: Number, default: 0 },
    usedAt: Date,
    sentAt: { type: Date, required: true },
    ip: String,
  },
  { timestamps: true },
);
export const OtpCode = models.OtpCode || model("OtpCode", otpSchema);
