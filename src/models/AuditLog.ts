import { Schema, model, models } from "mongoose";

const auditSchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: "User" },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: { type: Schema.Types.ObjectId, required: true },
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
    at: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
auditSchema.index({ entityType: 1, entityId: 1 });
auditSchema.index({ actorId: 1, at: 1 });
export const AuditLog = models.AuditLog || model("AuditLog", auditSchema);
