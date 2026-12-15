// New model (F9). Opt-in to the leaderboard for old-site profiles. New-site users keep using
// users.leaderboardOptIn (/api/v1); this model covers (user, profile) pairs. Only the first name is
// ever shown (display_name is captured at opt-in and can be changed by the learner).
import mongoose from "mongoose";

const { Schema } = mongoose;

const leaderboardOptInSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    profile_id: { type: Schema.Types.ObjectId, ref: "profiles", default: null },
    opted_in: { type: Boolean, default: false },
    display_name: { type: String, default: "", maxlength: 30 },
    scope: { type: String, default: "global" }, // "global", class slug or school code
    opted_in_at: { type: Date },
  },
  {
    collection: "leaderboard_opt_ins",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

leaderboardOptInSchema.index({ user_id: 1, profile_id: 1 }, { unique: true });
leaderboardOptInSchema.index({ opted_in: 1, scope: 1 });

export default mongoose.models.LeaderboardOptIn ||
  mongoose.model("LeaderboardOptIn", leaderboardOptInSchema);
