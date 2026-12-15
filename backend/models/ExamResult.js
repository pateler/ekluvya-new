import mongoose from "mongoose";

const examResultSchema = new mongoose.Schema(
  {
    // References
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    // Student Details (from user document)
    username: { type: String, default: "" },
    studentName: { type: String, required: true },
    studentEmail: { type: String, default: "" },
    studentPhone: { type: String, default: "" },

    // School Details (from user document)
    schoolCode: { type: String, default: "" },
    schoolName: { type: String, default: "" },
    schoolAddress: { type: String, default: "" },
    branch: { type: String, default: "" },

    // Class Details
    studentClass: { type: String, default: "" },
    section: { type: String, default: "" },
    examClass: { type: String, required: true },
    // Optional (added for the parent dashboard); older results have neither.
    subject: { type: String },
    chapter: { type: String },

    // Exam Details
    totalQuestions: { type: Number, required: true },
    attempted: { type: Number, required: true },
    unattempted: { type: Number, required: true },
    correct: { type: Number, required: true },
    wrong: { type: Number, required: true },
    percentage: { type: Number, required: true },
    score: { type: Number, required: true },

    // Metadata
    submittedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

examResultSchema.index({ userId: 1, submittedAt: -1 });

const ExamResult = mongoose.model("ExamResult", examResultSchema);
export default ExamResult;
