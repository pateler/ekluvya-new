// models/Class.js
import mongoose from "mongoose";

const classSchema = new mongoose.Schema(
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
    course_ids: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Course",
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
    collection: "classes",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

const Class = mongoose.model("Class", classSchema);
export default Class;
