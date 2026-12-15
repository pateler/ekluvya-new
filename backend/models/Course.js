// models/Course.js
import mongoose from "mongoose";
import { invalidateSitemapCache } from "../controllers/sitemapController.js";

const courseSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    title_localized: {
      type: Map,
      of: String,
      default: {},
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
    },
    order: {
      type: Number,
      default: 0,
    },
    profile_picture: {
      type: String,
      default: "",
    },
    streamcollection_ids: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "StreamCollection",
      },
    ],
    is_active: {
      type: Boolean,
      default: true,
    },
    is_archived: {
      type: Boolean,
      default: false,
    },
  },
  {
    collection: "courses",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

courseSchema.post('save', () => invalidateSitemapCache());
courseSchema.post('remove', () => invalidateSitemapCache());
courseSchema.pre('findOneAndUpdate', () => invalidateSitemapCache());
courseSchema.pre('updateMany', () => invalidateSitemapCache());
courseSchema.pre('updateOne', () => invalidateSitemapCache());
courseSchema.pre('findOneAndDelete', () => invalidateSitemapCache());
courseSchema.pre('deleteOne', () => invalidateSitemapCache());
courseSchema.pre('deleteMany', () => invalidateSitemapCache());
courseSchema.index({ is_active: 1, is_archived: 1, order: 1 });
courseSchema.index({ streamcollection_ids: 1, is_active: 1, is_archived: 1 });
// F16 search. Text index used when SEARCH_USE_TEXT_INDEX=true (create it first).
courseSchema.index({ title: "text", description: "text" }, { name: "course_search_text", weights: { title: 5, description: 1 } });

const Course = mongoose.model("Course", courseSchema);
export default Course;
