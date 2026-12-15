// Who looked at which child/student record. No PII: ids, role, action and a one-way hash of the IP. TTL 180 days.
import mongoose from "mongoose";
const { Schema } = mongoose;
const schema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, required: true },
    role: { type: String, required: true },
    targetType: { type: String, enum: ["student", "class", "digest", "export"], required: true },
    targetId: { type: String, required: true },
    action: { type: String, required: true },
    at: { type: Date, default: Date.now },
    ipHash: { type: String, default: null },
  },
  { collection: "access_audits", versionKey: false },
);
schema.index({ at: 1 }, { expireAfterSeconds: 180 * 24 * 3600 });
schema.index({ actorId: 1, at: -1 });
schema.index({ targetType: 1, targetId: 1, at: -1 });
export default mongoose.models.AccessAudit || mongoose.model("AccessAudit", schema);
