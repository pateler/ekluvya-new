"use strict";

import mongoose from "mongoose";
const { Schema } = mongoose;
import { currencies, currencyType } from "../config/currency.js";

const userSubscriptionTransction = new mongoose.Schema(
  {
    user_id: {
      type: Schema.Types.ObjectId,
      index: true,
    },
    subscription_id: {
      type: Schema.Types.ObjectId,
      ref: "subscription",
      index: true,
    },
    name: {
      type: Object,
      index: true,
    },
    subscription_data: {
      days: Number,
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
    },
    currency: {
      type: String,
      enum: currencies,
      index: true,
    },
    currency_type: {
      type: Number,
      enum: currencyType,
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
    start_date: Date,
    end_date: Date,
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
  { collection: "usersubscriptiontransactions" },
);

export default mongoose.model(
  "userSubscriptionTransction",
  userSubscriptionTransction,
);
