import { Schema, model, models } from "mongoose";

const sideSchema = new Schema(
  {
    teamId: { type: Schema.Types.ObjectId, ref: "Team" },
    registrationId: { type: Schema.Types.ObjectId, ref: "Registration" },
    collegeId: { type: Schema.Types.ObjectId, ref: "College" },
    label: { type: String, required: true },
  },
  { _id: false },
);

const fixtureSchema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true, index: true },
    round: { type: Number, required: true, min: 1 },
    matchNo: { type: Number, required: true, min: 1 },
    slot: {
      start: Date,
      venueId: { type: Schema.Types.ObjectId, ref: "Venue" },
    },
    sides: { type: [sideSchema], validate: (value: unknown[]) => value.length <= 2 },
    status: {
      type: String,
      enum: ["scheduled", "live", "completed", "postponed", "cancelled"],
      default: "scheduled",
      index: true,
    },
    score: {
      sides: [{ type: Number, min: 0 }],
      detail: String,
    },
    winnerSide: { type: Number, enum: [0, 1] },
    nextFixtureId: { type: Schema.Types.ObjectId, ref: "Fixture" },
    isDemo: { type: Boolean, default: false, index: true },
  },
  { timestamps: true },
);
fixtureSchema.index({ eventId: 1, round: 1, matchNo: 1 }, { unique: true });
fixtureSchema.index({ "slot.start": 1 });
fixtureSchema.index({ "sides.collegeId": 1 });

export const Fixture = models.Fixture || model("Fixture", fixtureSchema);
