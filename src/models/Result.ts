import { Schema, model, models } from "mongoose";

const resultSchema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true, unique: true },
    placings: [
      {
        rank: { type: Number, required: true, min: 1 },
        teamId: { type: Schema.Types.ObjectId, ref: "Team" },
        userId: { type: Schema.Types.ObjectId, ref: "User" },
        collegeId: { type: Schema.Types.ObjectId, ref: "College", required: true },
        _id: false,
      },
    ],
  },
  { timestamps: true },
);

export const Result = models.Result || model("Result", resultSchema);
