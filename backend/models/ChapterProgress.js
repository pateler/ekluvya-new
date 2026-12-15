// New model (F1). Per-chapter roll-up of a learner's video progress, for "resume" and chapter rings.
// One row per (user, profile, chapter). chapter_id is an old `chapters` id or a `catalog_chapters` id
// (content_type says which). Rebuilt by progressService on every progress write.
import mongoose from "mongoose";

const { Schema } = mongoose;

const chapterProgressSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    profile_id: { type: Schema.Types.ObjectId, ref: "profiles", default: null },
    chapter_id: { type: Schema.Types.ObjectId, required: true },
    content_type: { type: String, enum: ["lesson", "episode"], required: true },
    total_videos: { type: Number, default: 0 },
    completed_videos: { type: Number, default: 0 },
    percent_complete: { type: Number, default: 0 },
    last_video_id: { type: Schema.Types.ObjectId },
    last_position_sec: { type: Number, default: 0 },
    last_watched_at: { type: Date },
  },
  {
    collection: "chapter_progress",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

chapterProgressSchema.index({ user_id: 1, profile_id: 1, chapter_id: 1 }, { unique: true });
chapterProgressSchema.index({ user_id: 1, profile_id: 1, last_watched_at: -1 });

export default mongoose.models.ChapterProgress ||
  mongoose.model("ChapterProgress", chapterProgressSchema);
