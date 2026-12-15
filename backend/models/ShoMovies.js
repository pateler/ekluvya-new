"use strict";

import mongoose from "mongoose";
const { Schema } = mongoose;

const shoMovies = new Schema(
  {
    title: {
      type: String,
      index: true,
    },
    slug: {
      type: String,
      index: true,
    },
    description: {
      type: String,
    },
    thumbnail_image: {
      type: String,
    },
    thumbnail_images: {
      type: Object,
    },
    studio_id: {
      type: Schema.Types.ObjectId,
      index: true,
    },
    master_details_id: {
      type: Schema.Types.ObjectId,
      ref: "MasterDetail", // was "masterDetails" (never registered; populate threw MissingSchemaError)
      index: true,
    },
    video_url: {
      type: String,
    },
    video_duration: {
      type: String,
    },
    active_preset: {
      type: String,
    },
    subtitles: [
      {
        name: {
          type: String,
        },
        language: {
          type: String,
        },
        language_url: {
          type: String,
        },
      },
    ],
    audio_languages: [
      {
        name: {
          type: String,
        },
        size: {
          type: Number,
        },
        s3_job_status: {
          type: Number,
        },
        duration: {
          type: String,
        },
        language: {
          type: String,
        },
        language_url: {
          type: String,
        },
      },
    ],
    offline_download: [
      {
        resolution: {
          type: String,
        },
        video_url: {
          type: String,
        },
        size: {
          type: Number,
        },
        type: {
          type: Number,
        },
        name: {
          type: String,
        },
        bitrate: {
          type: Number,
        },
      },
    ],
    is_hls: {
      type: String,
    },
    pipeline_id: {
      type: String,
    },
    job_status: {
      type: Number,
    },
    upload_percentage: {
      type: Number,
    },
    is_transcoded: {
      type: Boolean,
      default: false,
    },
    s3_job_status: {
      type: Number,
      default: 0, // 0: PENDING   1: PROGRESS 2: COMPLETED
    },
    video_height: {
      type: String,
    },
    video_size: {
      type: String,
    },
    subtitle: {
      type: String,
    },
    job_id: {
      type: String,
    },
    view_count: {
      type: Number,
      default: 0,
    },
    uploadId: {
      type: String,
    },
    progress: {
      type: Number,
    },
    status: {
      type: String,
    },
    hls_playlist_url: {
      type: String,
    },
    is_active: {
      type: Boolean,
      index: true,
      default: false,
    },
    is_published: {
      type: Boolean,
      index: true,
      default: false,
    },
    creator_id: {
      type: Schema.Types.ObjectId,
    },
    updator_id: {
      type: Schema.Types.ObjectId,
    },
    is_archived: {
      type: Boolean,
      default: false,
    },
    archived_on: {
      type: Date,
    },
    watch_duration: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);

export default mongoose.model("shoMovies", shoMovies);
