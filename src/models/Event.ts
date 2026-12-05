import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    sportId: { type: Schema.Types.ObjectId, ref: "Sport", required: true, index: true },
    title: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    category: { type: String, enum: ["M", "W", "open", "men", "women", "mixed"], required: true },
    participation: { type: String, enum: ["solo", "team"], required: true },
    format: {
      type: String,
      enum: ["team-roster", "team-boards", "team-rubbers", "individual-draw", "track-field"],
    },
    teamMin: Number,
    teamMax: Number,
    minWomen: Number,
    feePaise: { type: Number, required: true, min: 0 },
    feeUnit: { type: String, enum: ["per_person", "per_team"], required: true },
    teamPayment: { type: String, enum: ["captain", "split"], default: "captain" },
    capacity: { type: Number, required: true, min: 1 },
    confirmedCount: { type: Number, default: 0, min: 0 },
    heldCount: { type: Number, default: 0, min: 0 },
    regOpenAt: { type: Date, required: true },
    regCloseAt: { type: Date, required: true },
    collegeApproval: { type: Boolean, default: false },
    requiredProfileFields: [
      {
        type: String,
        enum: ["phone", "gender", "rollNumber", "emergencyContact", "tshirtSize", "idDoc"],
      },
    ],
    eligibility: {
      colleges: [{ type: Schema.Types.ObjectId, ref: "College" }],
      programmes: [String],
    },
    slots: [
      {
        start: { type: Date, required: true },
        end: { type: Date, required: true },
        venueId: { type: Schema.Types.ObjectId, ref: "Venue", required: true },
        label: String,
        _id: false,
      },
    ],
    description: { type: String, maxlength: 5000 },
    rules: { type: String, required: true },
    status: {
      type: String,
      enum: ["draft", "open", "closed", "archived"],
      default: "draft",
      index: true,
    },
    featured: { type: Boolean, default: false },
    isDemo: { type: Boolean, default: false, index: true },
  },
  { timestamps: true },
);
schema.index({ "slots.start": 1 });
export const Event = models.Event || model("Event", schema);
