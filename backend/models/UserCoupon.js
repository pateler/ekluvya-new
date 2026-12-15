"use strict";
import { currencies, currencyType } from "../config/currency.js";

import mongoose, { Schema } from "mongoose";

const userCoupon = new Schema(
  {
    coupon_id: {
      type: Schema.Types.ObjectId,
      ref: "coupons",
      index: true,
    },
    user_id: {
      type: Schema.Types.ObjectId,
      index: true,
    },
    coupon_data: {
      coupon_text: {
        type: String,
        index: true,
      },
      coupon_code: {
        type: String,
        index: true,
      },
      offer_type: {
        type: Number,
        index: true,
      },
      offer_percentage: {
        type: Number,
        index: true,
      },
      offer_value: [
        {
          currency_sign: {
            type: String,
          },
          currency: {
            type: String, // INR   or   USD
            enum: currencies,
          },
          currency_type: {
            type: Number, //  1 - INR, 2 - USD
            enum: currencyType,
          },
          amount: {
            type: Number,
          },
        },
      ],
      coupon_per_user: {
        type: Number,
        index: true,
      },
      coupon_usage_limit: {
        type: Number,
        index: true,
      },
    },
    status: {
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
    creator_id: String,
    updator_id: String,
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);

export default mongoose.model("userCoupon", userCoupon);
