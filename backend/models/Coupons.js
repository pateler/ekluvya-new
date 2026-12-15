"use strict";

import mongoose, { Schema } from "mongoose";
import { currencies, currencyType } from "../config/currency.js";

const coupons = new Schema(
  {
    title: {
      type: Object,
      index: true,
    },
    description: {
      type: Object,
      index: true,
    },
    coupon_text: {
      type: String,
      unique: true,
      index: true,
    },
    coupon_code: {
      type: String,
      unique: true,
      index: true,
    },
    offer_type: {
      type: Number, // 1: flat 2: percentage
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
    is_valid_period: {
      type: Boolean,
      default: false,
    },
    validity_period: {
      start: {
        type: Date,
      },
      end: {
        type: Date,
      },
    },
    type: {
      type: Number, // 1: purchase 2: rent 3:subscription
      index: true,
    },
    master_details_id: [
      {
        type: Schema.Types.ObjectId,
        ref: "MasterDetail", // was "masterDetails" (never registered; populate threw MissingSchemaError)
        index: true,
      },
    ],
    subscription_id: [
      {
        type: Schema.Types.ObjectId,
        ref: "subscription",
        index: true,
      },
    ],
    is_global: {
      type: Boolean,
      default: false,
    },
    coupon_per_user: {
      type: Number,
      index: true,
    },
    coupon_usage_limit: {
      type: Number,
      index: true,
      default: 0,
    },
    domain_type: {
      type: Number, //0 all, web: 1,android: 2,ios:3
      index: true,
      default: 0,
    },
    status: {
      type: Boolean, //  Enabled-true  Disabled- false
      index: true,
      default: true,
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

export default mongoose.model("coupons", coupons);
