// New model (F12, D7). Per-learner, per-feature, per-day AI usage, for per-plan metering.
// One row per (user, profile, feature, IST day); `count` is incremented atomically before a call is
// made, so concurrent requests cannot exceed the limit.
import mongoose from "mongoose";

const { Schema } = mongoose;

export const AI_FEATURES = ["tutor", "planner", "flashcards", "doubt_assist"];

const aiUsageSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    profile_id: { type: Schema.Types.ObjectId, ref: "profiles", default: null },
    feature: { type: String, enum: AI_FEATURES, required: true },
    day: { type: String, required: true }, // IST YYYY-MM-DD
    count: { type: Number, default: 0 },
    tokens_in: { type: Number, default: 0 },
    tokens_out: { type: Number, default: 0 },
    provider: { type: String },
    blocked: { type: Number, default: 0 }, // requests refused by moderation / child-safety
  },
  {
    collection: "ai_usage",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

aiUsageSchema.index({ user_id: 1, profile_id: 1, feature: 1, day: 1 }, { unique: true });
aiUsageSchema.index({ created_at: 1 }, { expireAfterSeconds: 400 * 24 * 60 * 60 });

export default mongoose.models.AiUsage || mongoose.model("AiUsage", aiUsageSchema);
