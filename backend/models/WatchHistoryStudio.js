"use strict";

import mongoose from "mongoose";
const { Schema } = mongoose;

const watchHistoryStudio = new Schema(
  {
    studio_id: {
      type: Schema.Types.ObjectId,
      index: true,
    },
    sho_type: {
      type: String,
      index: true,
    },
    user_id: {
      type: Schema.Types.ObjectId,
      index: true,
    },
    profile_id: {
      type: Schema.Types.ObjectId,
      index: true,
    },
    media_id: {
      type: Schema.Types.ObjectId,
      index: true,
    },
    content_type: {
      type: Number,
      index: true,
    },
    watched_duration: {
      type: String,
    },
    thumbnail_image: {
      type: String,
    },
    channel_name: {
      type: String,
    },
    slug: {
      type: String,
    },
    channel_slug: {
      type: String,
    },
    profile_picture: {
      type: String,
    },
    video_duration: {
      type: String,
    },
    is_latest_watch: {
      type: Boolean,
      index: true,
      default: true,
    },
    creator_id: {
      type: Schema.Types.ObjectId,
    },
    updator_id: {
      type: Schema.Types.ObjectId,
    },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);
export default mongoose.model("watchHistoryStudio", watchHistoryStudio);
