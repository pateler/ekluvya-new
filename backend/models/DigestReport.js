// A parent reporting a digest as wrong or inappropriate; read by moderators.
import mongoose from "mongoose";
const { Schema } = mongoose;
const schema = new Schema(
  {
    digestId: { type: Schema.Types.ObjectId, ref: "WeeklyDigest", required: true },
    reporterId: { type: Schema.Types.ObjectId, required: true },
    reason: { type: String, required: true, maxlength: 500 },
    status: { type: String, enum: ["open", "reviewed"], default: "open" },
  },
  { collection: "digest_reports", timestamps: true },
);
schema.index({ digestId: 1, reporterId: 1 }, { unique: true });
schema.index({ status: 1, createdAt: -1 });
export default mongoose.models.DigestReport || mongoose.model("DigestReport", schema);
