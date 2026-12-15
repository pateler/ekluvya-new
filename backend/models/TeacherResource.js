// Files a teacher shares with a class (pdf/png/jpg/docx). The bytes live in object storage (services/resourceStorage.js).
import mongoose from "mongoose";
const { Schema } = mongoose;
const schema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, required: true },
    classKey: { type: String, required: true },
    chapterId: { type: Schema.Types.ObjectId, default: null },
    title: { type: String, required: true, maxlength: 150 },
    fileName: { type: String, required: true },
    mime: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    storageKey: { type: String, required: true },
    storageMode: { type: String, enum: ["mock", "local", "s3"], required: true },
    deletedAt: { type: Date, default: null },
  },
  { collection: "teacher_resources", timestamps: true },
);
schema.index({ ownerId: 1, deletedAt: 1, createdAt: -1 });
schema.index({ classKey: 1, deletedAt: 1 });
export default mongoose.models.TeacherResource || mongoose.model("TeacherResource", schema);
