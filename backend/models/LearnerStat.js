// New model (F2). Streak, daily goal and XP per learner (user + optional old-site profile).
// Days are counted in Asia/Kolkata (IST) as "YYYY-MM-DD" strings so a streak never breaks at UTC midnight.
import mongoose from "mongoose";

const { Schema } = mongoose;

const learnerStatSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    profile_id: { type: Schema.Types.ObjectId, ref: "profiles", default: null },
    xp: { type: Number, default: 0 },
    current_streak: { type: Number, default: 0 },
    longest_streak: { type: Number, default: 0 },
    last_active_day: { type: String }, // IST day of the last counted activity
    daily_goal_minutes: { type: Number, default: 20, min: 5, max: 240 },
    // MIGRATION-NOTE: optional (D4). My Learning daily goal in videos (config/myLearning.js GOAL_VIDEO_OPTIONS).
    daily_goal_videos: { type: Number },
    today: {
      day: { type: String },
      minutes: { type: Number, default: 0 },
      videos_completed: { type: Number, default: 0 },
      checks_answered: { type: Number, default: 0 },
      goal_met: { type: Boolean, default: false },
    },
    goals_met_total: { type: Number, default: 0 },
    videos_completed_total: { type: Number, default: 0 },
    checks_correct_total: { type: Number, default: 0 },
  },
  {
    collection: "learner_stats",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

learnerStatSchema.index({ user_id: 1, profile_id: 1 }, { unique: true });

export default mongoose.models.LearnerStat || mongoose.model("LearnerStat", learnerStatSchema);
