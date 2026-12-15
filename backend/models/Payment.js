// backend/models/Payment.js
"use strict";

import mongoose, { Schema, model } from "mongoose";
import { currencies, currencyType } from "../config/currency.js";

const paymentSchema = new Schema(
  {
    user_id: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    address: {
      billing_address: {
        type: String,
      },
      billing_city: {
        type: String,
      },
      billing_state: {
        type: String,
      },
      billing_country: {
        type: String,
      },
      billing_pincode: {
        type: String,
      },
    },
    classification: {
      // PURCHASE: 1, RENT: 2, SUBSCRIPTION: 3
      type: Number,
      required: true,
    },
    transc_mode: {
      // CARD: 1, UPI: 2, Netbanking: 3, PayTMWallet: 4
      type: String,
      required: true,
    },
    transc_date: {
      type: Date,
      default: Date.now,
    },
    payment_receipt: {
      type: String,
      required: true,
    },
    gudsho_receipt: {
      type: String,
      required: true,
    },
    order_id: {
      type: String,
      required: true,
      unique: true,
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
      default: 0,
    },
    amount: {
      type: Number,
      default: 0,
    },
    status: {
      type: Number,
      default: 1, // 1: Pending, 2: Success, 3: Failed, 4: Refunded
    },
    payment_type: {
      type: Number,
      default: 1, // 1: Subscription, 2: One-time
    },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);

paymentSchema.pre("save", async function () {
  if (!this.transc_date) {
    this.transc_date = new Date();
  }
});

paymentSchema.index({ user_id: 1, transc_date: -1 });
paymentSchema.index({ status: 1 });

const Payment = model("payments", paymentSchema);
export default Payment;
