"use strict";

import mongoose from "mongoose";
const { Schema } = mongoose;

const userPaymentTransction = new Schema(
  {
    studio_id: {
      type: Schema.Types.ObjectId,
      index: true,
    },
    user_id: {
      type: Schema.Types.ObjectId,
      index: true,
    },
    master_details_id: {
      type: Schema.Types.ObjectId,
      ref: "MasterDetail", // was "masterDetails" (never registered; populate threw MissingSchemaError)
      index: true,
    },
    currency: {
      type: String,
    },
    currency_type: {
      type: String,
    },
    sho_type: {
      type: Number, // 1 - Sho 2 - Sho Series
      index: true,
    },
    coins: {
      type: Number,
      index: true,
    },
    price: {
      type: Number,
      index: true,
    },
    payment_id: {
      type: Schema.Types.ObjectId,
      ref: "payments",
      index: true,
    },
    gud_transaction_id: {
      type: String,
      index: true,
    },
    day_exchange: {
      type: Number,
      index: true,
    },
    is_active: {
      type: Boolean,
      index: true,
    },
    is_expiry: {
      type: Boolean,
      index: true,
    },
    expiry_date: Date,
    expiry_time_play: Date,
    is_played: {
      type: Boolean,
      default: false,
    },
    access_period: {
      type: Schema.Types.ObjectId,
      // ref "accessPeriod" dropped: no such model (populate threw MissingSchemaError). Ids kept.
    },
    is_subscription: {
      type: Boolean,
      index: true,
    },
    subscription_id: {
      type: Schema.Types.ObjectId,
      ref: "subscription",
    },
    user_subscription_id: {
      type: Schema.Types.ObjectId,
      ref: "userSubscriptionTransction", // was "userSubscriptionTransctions" (registered name has no trailing s)
    },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);

export default mongoose.model("userPaymentTransction", userPaymentTransction);
