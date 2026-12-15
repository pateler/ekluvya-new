// New model (F15). Downloadable chapter notes (PDF) for a chapter of either catalogue.
// s3_key is the object key behind CloudFront; the file is served through a short-lived signed URL,
// never a public link. Free notes are readable by any signed-in learner; others need an active
// entitlement (services/entitlementService.js).
import mongoose from "mongoose";

const { Schema } = mongoose;

const chapterNoteSchema = new Schema(
  {
    chapter_id: { type: Schema.Types.ObjectId, required: true },
    content_type: { type: String, enum: ["lesson", "episode"], required: true },
    title: { type: String, required: true, trim: true },
    language: { type: String, default: "en" },
    s3_key: { type: String, required: true },
    file_size_bytes: { type: Number },
    page_count: { type: Number },
    is_free: { type: Boolean, default: false },
    is_active: { type: Boolean, default: true },
    is_archived: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
    download_count: { type: Number, default: 0 },
    created_by: { type: Schema.Types.ObjectId, ref: "User" },
  },
  {
    collection: "chapter_notes",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

chapterNoteSchema.index({ chapter_id: 1, is_active: 1, is_archived: 1, order: 1 });

export default mongoose.models.ChapterNote || mongoose.model("ChapterNote", chapterNoteSchema);
