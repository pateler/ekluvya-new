"use strict";

import { Schema, model } from "mongoose";
const { ObjectId } = Schema.Types;

const userPlanPayments = new Schema(
  {
    user_id: {
      type: Schema.Types.ObjectId,
      index: true,
    },
    currency: String,
    currency_type: {
      type: Number,
      index: true,
    },
    amount: { type: Number, index: true },
    coins: { type: Number, index: true },
    plan_id: {
      type: Schema.Types.ObjectId,
      ref: "plans",
    },
    coin_track: {
      //0-free, 1-purchased
      type: Number,
      index: true,
    },
    payment_id: {
      type: ObjectId,
      ref: "payments",
    },
    transc_date: Date,
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);

export default model("userPlanPayments", userPlanPayments);
