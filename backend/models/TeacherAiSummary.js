// Cache of the teacher's weekly analysis: one per class (per teacher) or student, week (IST Monday) and language.
import mongoose from "mongoose";

const { Schema } = mongoose;

const teacherAiSummarySchema = new Schema(
  {
    scope_key: { type: String, required: true },
    week: { type: String, required: true },
    language: { type: String, enum: ["en", "hi"], required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    based_on: [{ type: String }],
    source: { type: String, enum: ["ai", "template"], required: true },
    generated_at: { type: Date, required: true },
  },
  { collection: "teacher_ai_summaries", minimize: false },
);
teacherAiSummarySchema.index({ scope_key: 1, week: 1, language: 1 }, { unique: true });

export default mongoose.models.TeacherAiSummary || mongoose.model("TeacherAiSummary", teacherAiSummarySchema);
