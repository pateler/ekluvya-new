// Cache of the parent's weekly summary: one per child, week (IST Monday) and language.
import mongoose from "mongoose";

const { Schema } = mongoose;

const parentAiSummarySchema = new Schema(
  {
    student_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    week: { type: String, required: true },
    language: { type: String, enum: ["en", "hi"], required: true },
    sections: {
      week: String,
      improved: String,
      attention: String,
      help: String,
    },
    based_on: [{ type: String }],
    source: { type: String, enum: ["ai", "template"], required: true },
    generated_at: { type: Date, required: true },
  },
  { collection: "parent_ai_summaries" },
);
parentAiSummarySchema.index({ student_id: 1, week: 1, language: 1 }, { unique: true });

export default mongoose.models.ParentAiSummary || mongoose.model("ParentAiSummary", parentAiSummarySchema);
