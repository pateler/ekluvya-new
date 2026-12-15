// models/StreamCollection.js
import mongoose from "mongoose";

const streamCollectionSchema = new mongoose.Schema(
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
    type: {
      type: Number,
      default: 1,
    },
    row_count: {
      type: Number,
      default: 1,
    },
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
    collection: "streamcollections",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

streamCollectionSchema.index({ is_active: 1, is_archived: 1, order: 1 });

const StreamCollection = mongoose.model(
  "StreamCollection",
  streamCollectionSchema,
);
export default StreamCollection;
