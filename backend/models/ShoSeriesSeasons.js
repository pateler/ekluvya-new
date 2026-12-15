"use strict";

import mongoose from "mongoose";
const { Schema } = mongoose;
const { ObjectId } = Schema.Types;

const shoSeriesSeasons = new Schema(
  {
    studio_id: {
      type: Schema.Types.ObjectId,
      index: true,
    },
    master_details_id: {
      type: Schema.Types.ObjectId,
      ref: "MasterDetail", // was "masterDetails" (never registered; populate threw MissingSchemaError)
      index: true,
    },
    sho_series_id: {
      type: Schema.Types.ObjectId,
      // ref "shoSeries" dropped: no such model or collection (populate threw). Ids kept.
    },
    title: {
      type: String,
    },
    season: {
      type: Number,
    },
    episodes: [
      {
        type: ObjectId,
        ref: "shoSeriesEpisode", // was "shoSeriesEpisodes" (the registered name is shoSeriesEpisode)
      },
    ],
    directed_by: {
      type: Array,
    },
    produced_by: {
      type: Array,
    },
    writing_credits: {
      type: Array,
    },
    music_by: {
      type: Array,
    },
    editing_by: {
      type: Array,
    },
    cinematography_by: {
      type: Array,
    },
    stars_leads: [
      {
        type: Array,
      },
    ],
    is_active: {
      type: Boolean,
      index: true,
      default: true,
    },
    is_archived: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);

export default mongoose.model("shoSeriesSeasons", shoSeriesSeasons);
