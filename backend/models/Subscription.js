"use strict";

import mongoose, { Schema } from "mongoose";
import { currencies, currencyType } from "../config/currency.js";

const subscription = new Schema(
  {
    name: {
      type: Object,
      index: true,
    },
    slug: {
      type: String,
      index: true,
    },
    prices: [
      {
        currency: {
          type: String, // INR   or   USD
          enum: currencies,
        },
        currency_type: {
          type: Number, //  1 - INR, 2 - USD
          enum: currencyType,
        },
        currency_sign: {
          type: String,
        },
        amount: {
          type: Number,
        },
        discounted_percentage: {
          type: Number,
        },
        discounted_price: {
          type: Number,
        },
        is_active: {
          type: Boolean,
          default: true,
        },
        is_archived: {
          type: Boolean,
          default: false,
        },
      },
    ],
    device_limit: {
      type: Number,
      default: 1,
    },
    is_superadmin: {
      type: Boolean,
      index: true,
      default: true,
    },
    description: {
      type: Object,
      index: true,
    },
    status: {
      type: Boolean, //  Enabled-true  Disabled- false
      index: true,
      default: true,
    },
    days: {
      type: Number,
      index: true,
    },
    rank: {
      type: String,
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
    studio_id: {
      type: Number,
      index: true,
    },
    banner_img: {
      type: String,
      index: true,
      default: "",
    },
    category: {
      type: Number,
      index: true,
    },
    in_app_purchase_id: {
      type: String,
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

const Subscription =
  mongoose.models.subscription || mongoose.model("subscription", subscription);

export default Subscription;
