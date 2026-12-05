import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    kind: { type: String, required: true },
    mapPoint: { x: { type: Number, min: 0, max: 100 }, y: { type: Number, min: 0, max: 100 } },
    notes: String,
    isDemo: { type: Boolean, default: false, index: true },
  },
  { timestamps: true },
);

export const Venue = models.Venue || model("Venue", schema);
