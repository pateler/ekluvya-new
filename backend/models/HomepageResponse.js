// models/HomepageResponse.js
import mongoose from "mongoose";

const homepageResponseSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      default: "singleton",
    },
    data: [
      {
        type: mongoose.Schema.Types.Mixed,
      },
    ],
    nextPage: Number,
    totalPages: Number,
    recordsPerPage: Number,
    total: Number,
    updated_at: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: "homepage_responses",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

const HomepageResponse = mongoose.model(
  "HomepageResponse",
  homepageResponseSchema,
);
export default HomepageResponse;
