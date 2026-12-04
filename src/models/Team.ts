import { Schema, model, models } from "mongoose";

const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    collegeId: { type: Schema.Types.ObjectId, ref: "College", required: true },
    name: { type: String, required: true, trim: true },
    captainId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    inviteCode: { type: String, required: true, unique: true },
    members: [
      {
        userId: { type: Schema.Types.ObjectId, ref: "User" },
        email: String,
        status: {
          type: String,
          enum: ["invited", "joined", "removed", "declined"],
          required: true,
        },
        _id: false,
      },
    ],
    lockedAt: Date,
    sharePaise: { type: Number, min: 0 },
    paymentDeadlineMissedAt: Date,
    unpaidMemberIds: [{ type: Schema.Types.ObjectId, ref: "User" }],
    paymentRevision: { type: Number, default: 0 },
    collegeApproval: {
      status: {
        type: String,
        enum: ["not_required", "pending", "approved", "rejected"],
        default: "not_required",
      },
      byUserId: { type: Schema.Types.ObjectId, ref: "User" },
      at: Date,
      note: String,
    },
    status: {
      type: String,
      enum: ["draft", "submitted", "confirmed", "cancelled"],
      default: "draft",
    },
    isDemo: { type: Boolean, default: false, index: true },
  },
  { timestamps: true },
);
schema.index({ eventId: 1, name: 1 }, { unique: true });
schema.index({ eventId: 1 });
schema.index({ collegeId: 1 });
export const Team = models.Team || model("Team", schema);
