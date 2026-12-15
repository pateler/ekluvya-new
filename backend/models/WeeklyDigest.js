// Cached weekly AI/template summary for parents (kind parent_child) and teachers (teacher_class | teacher_student).
import mongoose from "mongoose";
const { Schema } = mongoose;
const schema = new Schema(
  {
    kind: { type: String, enum: ["parent_child", "teacher_class", "teacher_student"], required: true },
    subjectId: { type: String, required: true }, // child id, student id or class key
    week: { type: String, required: true }, // ISO week "YYYY-Www"
    language: { type: String, enum: ["en", "hi"], required: true },
    payload: { type: Schema.Types.Mixed, default: {} }, // the exact numbers/names the text may use
    sections: { type: Schema.Types.Mixed, default: {} },
    basedOn: [{ type: String }],
    status: { type: String, enum: ["pending", "ready", "failed"], default: "pending" },
    generatedAt: { type: Date, default: null },
    requestedAt: { type: Date, default: null },
    provider: { type: String, default: null },
    source: { type: String, enum: ["ai", "template"], default: "template" },
    promptVersion: { type: String, default: null },
    reportedCount: { type: Number, default: 0 },
    isSample: { type: Boolean }, // dev:local sample rows only (frontend "Demo data" badge)
    deliveredTo: [{ type: String }], // user ids already notified for this digest (deliver once, whoever generated it)
  },
  { collection: "weekly_digests", timestamps: true },
);
schema.index({ kind: 1, subjectId: 1, week: 1, language: 1 }, { unique: true });
export default mongoose.models.WeeklyDigest || mongoose.model("WeeklyDigest", schema);
