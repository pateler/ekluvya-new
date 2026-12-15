// models/Rating.js
import mongoose from "mongoose";
const { Schema } = mongoose;

/**
 * Maps onto the existing `ratings` collection.
 *
 * master_details_id is the id of the video that was played:
 *   - sho_type 2 (series): the episode id (some older rows hold the series' master id)
 *   - sho_type 1 (single video): the master id
 * This is the same id the player sends as media_id to /watch-history/progress.
 */
const ratingSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, required: true },
    profile_id: { type: Schema.Types.ObjectId },
    master_details_id: { type: Schema.Types.ObjectId, required: true },
    sho_type: { type: Number },
    rating_points: { type: Number, required: true, min: 1, max: 5 },
    feed_back: { type: String, default: "" },
    studio_id: { type: Schema.Types.ObjectId },
    is_active: { type: Boolean, default: true },
    is_archived: { type: Boolean, default: false },
    // optional fields added for F10 (teacher comparison). Old rows are unaffected.
    teacher_id: { type: Schema.Types.ObjectId }, // provider (Studio) of the rated video
    review: { type: String }, // moderated review text; feed_back keeps the old free text
    moderation_status: { type: String, enum: ["pending", "approved", "flagged"] },
  },
  {
    collection: "ratings",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

// The collection already has single-field indexes on user_id, profile_id,
// master_details_id, studio_id and rating_points. This adds the per-student lookup
// used when a rating is saved or read back. It is deliberately not unique: older
// rows may already contain duplicates, and a unique index build would fail on them.
ratingSchema.index({ user_id: 1, profile_id: 1, master_details_id: 1 });

export default mongoose.models.ratings ||
  mongoose.model("ratings", ratingSchema);
