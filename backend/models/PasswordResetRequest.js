// new file (audit phase 4). A teacher or parent asked for a password reset from the login page
// (POST /api/auth/staff-forgot). An admin resets the password from "Teacher and parent accounts", which closes
// the request. No PII: the account id (when the username matched a staff account) and a one-way IP hash.
import mongoose from "mongoose";
const { Schema } = mongoose;
const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    status: { type: String, enum: ["open", "done"], default: "open" },
    ipHash: { type: String, default: null },
    resolvedBy: { type: Schema.Types.ObjectId, default: null },
    resolvedAt: { type: Date, default: null },
  },
  { collection: "password_reset_requests", timestamps: true },
);
schema.index({ userId: 1, status: 1 });
schema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });
export default mongoose.models.PasswordResetRequest || mongoose.model("PasswordResetRequest", schema);
