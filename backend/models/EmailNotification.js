"use strict";

import mongoose from "mongoose";
const { Schema } = mongoose;

export const NOTIFICATION_TYPES = [
  "subscription-success",
  "subscription-failure",
  "subscription-expiry",
  "subscription-expired",
];

export const NOTIFICATION_STATUS = {
  PENDING: "pending",
  PROCESSING: "processing",
  RETRY: "retry",
  SENT: "sent",
  FAILED: "failed",
  SKIPPED: "skipped",
};

export const FAILURE_CATEGORIES = [
  "transient",
  "throttled",
  "config",
  "invalid_recipient",
  "template",
  "rejected",
  "data",
];

const emailNotificationSchema = new Schema(
  {
    idempotency_key: {
      type: String,
      required: true,
      unique: true,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    user_id: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    user_subscription_id: {
      type: Schema.Types.ObjectId,
      default: null,
    },
    payment_id: {
      type: Schema.Types.ObjectId,
      default: null,
    },
    gateway_order_id: {
      type: String,
      default: null,
    },
    gateway_payment_id: {
      type: String,
      default: null,
    },
    // Authoritative end_date this reminder/expired email belongs to.
    expiry_cycle: {
      type: Date,
      default: null,
    },
    // When the email was intended to go out (reminder point, expiry, etc.).
    scheduled_for: {
      type: Date,
      required: true,
    },
    // Facts about a failed payment attempt, which has no payments record.
    context: {
      amount: { type: Number },
      currency: { type: String },
      method: { type: String },
      gateway_created_at: { type: Date },
    },
    status: {
      type: String,
      enum: Object.values(NOTIFICATION_STATUS),
      default: NOTIFICATION_STATUS.PENDING,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    next_attempt_at: {
      type: Date,
      required: true,
    },
    locked_until: {
      type: Date,
      default: null,
    },
    lock_owner: {
      type: String,
      default: null,
    },
    last_error_category: {
      type: String,
      enum: [...FAILURE_CATEGORIES, null],
      default: null,
    },
    last_error_message: {
      type: String,
      default: null,
    },
    skip_reason: {
      type: String,
      default: null,
    },
    provider_message_id: {
      type: String,
      default: null,
    },
    sent_at: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);

// Worker claim query: due pending/retry rows and expired processing leases.
emailNotificationSchema.index({ status: 1, next_attempt_at: 1 });
emailNotificationSchema.index({ status: 1, locked_until: 1 });
emailNotificationSchema.index({ user_subscription_id: 1, type: 1 });

export default mongoose.model(
  "emailNotification",
  emailNotificationSchema,
  "emailnotifications",
);
