// A teacher assigned to a class/section (optionally one subject). Additive to the old student_links rows.
import mongoose from "mongoose";
const { Schema } = mongoose;
const schema = new Schema(
  {
    teacherId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    schoolId: { type: String, required: true, trim: true }, // the users.school_code value
    classLevel: { type: String, required: true, trim: true },
    section: { type: String, default: "", trim: true },
    subjectId: { type: Schema.Types.ObjectId, default: null },
    subjectName: { type: String, default: null, trim: true },
    active: { type: Boolean, default: true },
    validFrom: { type: Date, default: null },
    validTo: { type: Date, default: null },
    isSample: { type: Boolean }, // dev:local sample rows only (frontend "Demo data" badge)
  },
  { collection: "teacher_assignments", timestamps: true },
);
schema.index({ teacherId: 1, active: 1 });
schema.index({ schoolId: 1, classLevel: 1, section: 1 });
export default mongoose.models.TeacherAssignment || mongoose.model("TeacherAssignment", schema);
