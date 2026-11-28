import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    clientScanId: { type: String, required: true, unique: true },
    registrationId: { type: Schema.Types.ObjectId, ref: "Registration" },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    scannerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    scannedAt: { type: Date, required: true },
    gate: { type: String, required: true, maxlength: 80 },
    method: { type: String, enum: ["qr", "manual"], required: true },
    result: { type: String, enum: ["accepted", "duplicate", "void", "wrong_event", "unknown"], required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: false },
);
schema.index({ eventId: 1, createdAt: -1 });
export const ScanAttempt = models.ScanAttempt || model("ScanAttempt", schema);
