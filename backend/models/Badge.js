// New model (F2). Badge catalogue. Seeded by scripts/seedBadges.js (written, not run).
// rule: what earns it; threshold: the number the rule must reach.
import mongoose from "mongoose";

const { Schema } = mongoose;

export const BADGE_RULES = ["streak_days", "videos_completed", "goals_met", "checks_correct", "xp"];

const badgeSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    title: { type: String, required: true },
    title_hi: { type: String },
    description: { type: String, default: "" },
    icon: { type: String, default: "" },
    rule: { type: String, enum: BADGE_RULES, required: true },
    threshold: { type: Number, required: true, min: 1 },
    xp_reward: { type: Number, default: 0 },
    is_active: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
  },
  {
    collection: "badges",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

badgeSchema.index({ is_active: 1, rule: 1, threshold: 1 });

export default mongoose.models.Badge || mongoose.model("Badge", badgeSchema);
