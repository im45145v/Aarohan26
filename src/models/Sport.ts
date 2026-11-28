import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    iconKey: { type: String, required: true },
    colorKey: { type: String, required: true },
  },
  { timestamps: true },
);

export const Sport = models.Sport || model("Sport", schema);
