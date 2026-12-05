import { Schema, model, models } from "mongoose";

const festSettingsSchema = new Schema(
  {
    _id: { type: String, default: "fest" },
    name: { type: String, required: true },
    organiserName: String,
    timezone: { type: String, required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    hostCollegeId: { type: Schema.Types.ObjectId, ref: "College", required: true },
    medalPoints: {
      gold: { type: Number, default: 3 },
      silver: { type: Number, default: 2 },
      bronze: { type: Number, default: 1 },
    },
    gstRateBps: { type: Number, min: 1, max: 10_000 },
    chatDmsEnabled: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const FestSettings = models.FestSettings || model("FestSettings", festSettingsSchema);
