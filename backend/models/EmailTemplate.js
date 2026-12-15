"use strict";

import mongoose from "mongoose";

const emailTemplateSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      index: true,
    },
    slug: {
      type: String,
      index: true,
    },
    subject: {
      type: String,
    },
    content: {
      type: String,
    },
    is_active: {
      type: Boolean,
      default: true,
      index: true,
    },
    creator_id: {
      type: String,
    },
    updator_id: {
      type: String,
    },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);

export default mongoose.model("emailTemplate", emailTemplateSchema);
