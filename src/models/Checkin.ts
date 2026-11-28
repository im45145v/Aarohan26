import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    registrationId: { type: Schema.Types.ObjectId, ref: "Registration", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    scannedAt: { type: Date, required: true },
    scannerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    gate: { type: String, required: true, maxlength: 80 },
    deviceId: { type: String, maxlength: 120 },
    method: { type: String, enum: ["qr", "manual"], required: true },
    syncedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
schema.index({ registrationId: 1, eventId: 1 }, { unique: true });
schema.index({ eventId: 1, scannedAt: 1 });
export const Checkin = models.Checkin || model("Checkin", schema);
