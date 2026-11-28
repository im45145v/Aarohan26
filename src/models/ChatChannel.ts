import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    kind: { type: String, enum: ["event", "team", "announcements", "poc", "dm"], required: true },
    name: { type: String, required: true, maxlength: 120 },
    eventId: { type: Schema.Types.ObjectId, ref: "Event" },
    teamId: { type: Schema.Types.ObjectId, ref: "Team" },
    memberIds: [{ type: Schema.Types.ObjectId, ref: "User" }],
    readOnlyForParticipants: { type: Boolean, default: false },
    ablyName: { type: String, required: true, unique: true },
  },
  { timestamps: true },
);
schema.index({ kind: 1, eventId: 1 });
schema.index({ kind: 1, teamId: 1 });
schema.index(
  { kind: 1 },
  { unique: true, partialFilterExpression: { kind: { $in: ["announcements", "poc"] } } },
);
export const ChatChannel = models.ChatChannel || model("ChatChannel", schema);
