// models/Bookmark.js
import mongoose from "mongoose";

const bookmarkSchema = new mongoose.Schema({
  user_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  master_details_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "MasterDetail",
  },
  episode_id: { type: mongoose.Schema.Types.ObjectId, ref: "shoSeriesEpisode" }, // was "SeriesEpisode" (never registered)
  season_id: { type: mongoose.Schema.Types.ObjectId },
  sho_type: { type: Number }, // 1: MasterDetail, 2: Episode
  is_watch_later: { type: Number, default: 1 },
  title: { type: String },
  slug: { type: String },
  episode_index: { type: Number },
  seriesSlug: { type: String },
  sho_id: { type: String },
  thumbnail_image: { type: String },
  thumbnail_images: { type: Object },
  new_thumbnail_images: { type: Object },
  thumbnail_list: { type: Array },
  title_image: { type: String },
  title_images: { type: Object },
  monetization: { type: Number },
  is_subscription: { type: Boolean },
  studio_id: { type: mongoose.Schema.Types.ObjectId },
  studio_name: { type: String },
  studio_slug: { type: String },
  is_active: { type: Boolean },
  is_published: { type: Boolean },
  is_archived: { type: Boolean },
  archived_on: { type: Date },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now },
  // optional fields added for F7 (My list). Old rows and old clients are unaffected.
  kind: { type: String, enum: ["video", "chapter", "note"] }, // missing = video (old rows)
  chapter_id: { type: mongoose.Schema.Types.ObjectId },
  note_id: { type: mongoose.Schema.Types.ObjectId },
  profile_id: { type: mongoose.Schema.Types.ObjectId },
});

bookmarkSchema.index({
  user_id: 1,
  master_details_id: 1,
  episode_id: 1,
  sho_type: 1,
});

export default mongoose.model("Bookmark", bookmarkSchema);
