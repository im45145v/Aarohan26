import { Schema, model, models } from "mongoose";

const audienceSchema = new Schema(
  {
    kind: { type: String, enum: ["all", "event", "college", "role", "poc"], required: true },
    eventIds: [{ type: Schema.Types.ObjectId, ref: "Event" }],
    collegeIds: [{ type: Schema.Types.ObjectId, ref: "College" }],
    roles: [{ type: String, enum: ["participant", "volunteer", "event_manager", "college_poc", "admin"] }],
  },
  { _id: false },
);
const schema = new Schema(
  {
    title: { type: String, required: true, maxlength: 120 },
    body: { type: String, required: true, maxlength: 2000 },
    link: { type: String, maxlength: 300 },
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    audience: { type: audienceSchema, required: true },
    publishAt: { type: Date, required: true, index: true },
    push: { type: Boolean, default: false },
    pinned: { type: Boolean, default: false },
    status: { type: String, enum: ["scheduled", "published"], default: "scheduled", index: true },
    publishedAt: Date,
  },
  { timestamps: true },
);
schema.index({ status: 1, publishAt: 1 });
export const Announcement = models.Announcement || model("Announcement", schema);
