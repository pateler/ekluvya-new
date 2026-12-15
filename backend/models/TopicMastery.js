// New model (F11). Mastery per learner per topic, from quick checks, chapter quizzes and exams.
// topic is a normalised chapter key (lib/chapterFilters.js chapterKey) or a quick-check tag.
// mastery is an exponential moving average of correctness in [0, 1]; weak when < 0.6 with >= 3 attempts.
import mongoose from "mongoose";

const { Schema } = mongoose;

const topicMasterySchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    profile_id: { type: Schema.Types.ObjectId, ref: "profiles", default: null },
    topic: { type: String, required: true },
    subject: { type: String, default: "" },
    chapter_id: { type: Schema.Types.ObjectId },
    attempts: { type: Number, default: 0 },
    correct: { type: Number, default: 0 },
    mastery: { type: Number, default: 0, min: 0, max: 1 },
    last_attempt_at: { type: Date },
  },
  {
    collection: "topic_mastery",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

topicMasterySchema.index({ user_id: 1, profile_id: 1, topic: 1 }, { unique: true });
topicMasterySchema.index({ user_id: 1, profile_id: 1, mastery: 1 });

export default mongoose.models.TopicMastery || mongoose.model("TopicMastery", topicMasterySchema);
