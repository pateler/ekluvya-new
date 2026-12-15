// new file (audit phase 4). Every admin action on a teacher/parent login account (create, reset password,
// disable, enable) and every staff password change. Ids only: never a password, username or phone.
import mongoose from "mongoose";
const { Schema } = mongoose;
const schema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, required: true },
    actorRole: { type: String, required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },
    targetRole: { type: String, required: true },
    action: { type: String, enum: ["create", "reset_password", "disable", "enable", "change_password"], required: true },
    links: { type: Number, default: 0 }, // students or classes linked by this action
    ipHash: { type: String, default: null },
    at: { type: Date, default: Date.now },
  },
  { collection: "staff_account_audits", versionKey: false },
);
schema.index({ targetId: 1, at: -1 });
schema.index({ actorId: 1, at: -1 });
export default mongoose.models.StaffAccountAudit || mongoose.model("StaffAccountAudit", schema);
