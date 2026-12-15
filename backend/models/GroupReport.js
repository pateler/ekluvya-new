// New model (My Learning B5). A student's moderation report about a study group or one of its members.
// Read by moderators only; the reported student is never told who reported them.
import mongoose from "mongoose";

const { Schema } = mongoose;

export const REPORT_REASONS = ["spam", "abuse", "unsafe", "other"];

const groupReportSchema = new Schema(
  {
    group_id: { type: Schema.Types.ObjectId, required: true },
    reporter_user_id: { type: Schema.Types.ObjectId, required: true },
    reporter_profile_id: { type: Schema.Types.ObjectId, default: null },
    reported_user_id: { type: Schema.Types.ObjectId, default: null }, // null = the group itself
    reason: { type: String, enum: REPORT_REASONS, required: true },
    note: { type: String, default: "", maxlength: 500 },
    status: { type: String, enum: ["open", "reviewed", "dismissed"], default: "open" },
  },
  { collection: "group_reports", timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

groupReportSchema.index({ status: 1, created_at: -1 });
groupReportSchema.index({ group_id: 1, reporter_user_id: 1, created_at: -1 });

export default mongoose.models.GroupReport || mongoose.model("GroupReport", groupReportSchema);
