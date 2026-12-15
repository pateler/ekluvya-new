"use strict";

import mongoose, { Schema } from "mongoose";

const couponUsage = new Schema(
  {
    coupon_id: {
      type: Schema.Types.ObjectId,
      ref: "coupons",
      index: true,
    },
    coupon_usage_limit: {
      type: Number,
      index: true,
    },
    no_of_used_coupon: {
      type: Number,
      index: true,
    },

    is_active: {
      type: Boolean,
      default: true,
    },
    is_archived: {
      type: Boolean,
      default: false,
    },
    creator_id: { type: Schema.Types.ObjectId },
    updator_id: { type: Schema.Types.ObjectId },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);

export default mongoose.model("couponUsage", couponUsage);
