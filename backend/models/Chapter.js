// models/Chapter.js
import mongoose from "mongoose";

const chapterSchema = new mongoose.Schema(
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
    order: {
      type: Number,
      default: 0,
    },
    description: {
      type: String,
      trim: true,
    },
    course_ids: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Course",
      },
    ],
    class_ids: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Class",
      },
    ],
    subject_ids: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Subject",
      },
    ],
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
    collection: "chapters",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

chapterSchema.index({ course_ids: 1, is_active: 1, is_archived: 1 });
// F16 search. Text index used when SEARCH_USE_TEXT_INDEX=true (create it first).
chapterSchema.index({ title: "text", description: "text" }, { name: "chapter_search_text", weights: { title: 5, description: 1 } });

const Chapter = mongoose.model("Chapter", chapterSchema);
export default Chapter;
