// New model (F2). A badge earned by a learner. Unique per (user, profile, badge), so awarding is idempotent.
import mongoose from "mongoose";

const { Schema } = mongoose;

const userBadgeSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    profile_id: { type: Schema.Types.ObjectId, ref: "profiles", default: null },
    badge_code: { type: String, required: true },
    earned_at: { type: Date, default: Date.now },
  },
  {
    collection: "user_badges",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

userBadgeSchema.index({ user_id: 1, profile_id: 1, badge_code: 1 }, { unique: true });
userBadgeSchema.index({ user_id: 1, profile_id: 1, earned_at: -1 });

export default mongoose.models.UserBadge || mongoose.model("UserBadge", userBadgeSchema);
