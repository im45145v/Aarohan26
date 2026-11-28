import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    _id: { type: String, required: true },
    sequence: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);
export const Counter = models.Counter || model("Counter", schema);
