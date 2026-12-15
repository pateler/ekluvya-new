import mongoose from "mongoose";
import { Schema } from "mongoose";

const shoSeriesEpisodeSchema = new mongoose.Schema(
  {
    season_id: {
      type: Schema.Types.ObjectId,
      ref: "shoSeriesSeasons",
      index: true,
    },
    studio_id: {
      type: Schema.Types.ObjectId,
    },
    master_details_id: {
      type: Schema.Types.ObjectId,
      ref: "MasterDetail", // was "masterDetails" (never registered; populate threw MissingSchemaError)
      index: true,
    },
    title: {
      type: String,
      index: true,
      unique: true,
    },
    slug: {
      type: String,
      slug: ["title"],
      index: true,
      unique: true,
    },
    description: {
      type: String,
    },
    video_url: {
      type: String,
    },
    video_duration: {
      type: String,
    },
    thumbnail_image: {
      type: String,
    },
    thumbnail_images: {
      type: Object,
    },
    hls_playlist_url: {
      type: String,
    },
    video_height: {
      type: String,
    },
    job_id: {
      type: String,
    },
    video_size: {
      type: String,
    },
    is_hls: {
      type: String,
    },
    pipeline_id: {
      type: String,
    },
    s3_job_status: {
      type: Number,
      default: 0,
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
    monetization: {
      type: Number,
      index: true,
    },
    is_subscription: {
      type: Boolean,
      index: true,
      default: true,
    },
    view_count: {
      type: Number,
      default: 0,
    },
    is_active: {
      type: Boolean,
      index: true,
      default: true,
    },
    subtitle: {
      type: String,
    },
    creator_id: {
      type: Schema.Types.ObjectId,
    },
    updator_id: {
      type: Schema.Types.ObjectId,
    },
    active_preset: {
      type: String,
    },
    is_archived: {
      type: Boolean,
      default: false,
    },
    archived_on: {
      type: Date,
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
    uploadId: {
      type: String,
    },
    progress: {
      type: Number,
    },
    status: {
      type: String,
    },
    rank: {
      type: String,
      index: true,
    },
    is_published: {
      type: Boolean,
      index: true,
      default: false,
    },
    watch_duration: {
      type: Number,
      default: 0,
    },
    episode_index: {
      type: Number,
    },
    release_date: {
      type: Date,
    },
  },
  {
    timestamps: {
      collection: "shoseriesepisodes",
      timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    },
  },
);

const shoSeriesEpisode = mongoose.model(
  "shoSeriesEpisode",
  shoSeriesEpisodeSchema,
);
export default shoSeriesEpisode;
