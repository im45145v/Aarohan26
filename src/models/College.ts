import { Schema, model, models } from "mongoose";

const collegeSchema = new Schema(
  {
    name: { type: String, required: true },
    shortName: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    city: { type: String, required: true },
    logoPath: String,
    isHost: { type: Boolean, default: false },
    registrationEnabled: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const College = models.College || model("College", collegeSchema);
