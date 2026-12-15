// models/HomepageConfig.js
import mongoose from "mongoose";

const homepageConfigSchema = new mongoose.Schema(
  {
    limit: {
      type: Number,
      default: 3,
    },
    inside_limit: {
      type: Number,
      default: 10,
    },
    updated_at: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: "homepage_configs",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

const HomepageConfig = mongoose.model("HomepageConfig", homepageConfigSchema);
export default HomepageConfig;
