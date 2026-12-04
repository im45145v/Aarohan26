import { Schema, model, models } from "mongoose";

const roleSchema = new Schema(
  {
    role: {
      type: String,
      enum: ["participant", "volunteer", "event_manager", "college_poc", "admin"],
      required: true,
    },
    eventIds: [{ type: Schema.Types.ObjectId }],
    collegeId: { type: Schema.Types.ObjectId, ref: "College" },
    grantedBy: { type: Schema.Types.ObjectId, ref: "User" },
    grantedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: String,
    collegeId: { type: Schema.Types.ObjectId, ref: "College", index: true },
    programme: String,
    batch: String,
    phone: String,
    gender: { type: String, enum: ["male", "female", "other", "prefer not to say"] },
    rollNumber: String,
    tshirtSize: { type: String, enum: ["XS", "S", "M", "L", "XL", "XXL"] },
    emergencyContact: { name: String, phone: String, relation: String },
    idDocKey: { type: String, select: false },
    selectedEventIds: [{ type: Schema.Types.ObjectId, ref: "Event" }],
    roles: { type: [roleSchema], default: [] },
    consent: { terms: Boolean, privacy: Boolean, marketing: Boolean, at: Date },
    isDemo: { type: Boolean, default: false, index: true },
    deletedAt: Date,
  },
  { timestamps: true },
);
userSchema.index({ "roles.role": 1 });
userSchema.index({ "roles.collegeId": 1 });
export const User = models.User || model("User", userSchema);
