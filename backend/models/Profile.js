"use strict";
import mongoose from "mongoose";
const { Schema } = mongoose;

const Profiles = new Schema(
  {
    user_id: {
      type: Object,
      index: true,
    },
    first_name: {
      type: String,
      default: null,
    },
    last_name: {
      type: String,
      default: null,
    },
    username: {
      type: String,
      index: true,
    },
    is_pin_lock_enable: {
      type: Boolean,
      default: false,
    },
    PIN: {
      type: Number,
      default: null,
    },
    // added. New PINs are stored only as a bcrypt hash here (PIN is then null); old
    // plain PINs move here on their next successful check. See lib/secretHash.js (pinUpdate, checkPin).
    pin_hash: {
      type: String,
      select: false,
    },
    is_pin_verified: {
      type: Boolean,
      default: false,
    },
    is_pin_active: {
      type: Boolean,
      default: true,
    },
    profile_picture: {
      type: Array,
      default: [],
    },
    auto_play_next_episode: {
      type: Boolean,
      default: true,
    },
    auto_play_preview: {
      type: Boolean,
      default: true,
    },
    maturity_rating: {
      type: Number,
      default: 4, // 1 - All (suitable for all ages), 2-U/A 7+(suitable for ages 7+ & below), 3-U/A 13+(suitable for ages 13+ & below), 4-U/A 18+(suitable for ages 18+ & below)
    },
    is_active: {
      type: Number,
      default: 1,
    },
    is_archived: {
      type: Number,
      default: 0,
    },
    is_default_profile: {
      type: Number,
      default: 0,
    },
    mail_otp: {
      type: Number,
      default: 0,
    },
    // added. The profile e-mail OTP is stored here as a bcrypt hash (mail_otp stays 0).
    mail_otp_hash: {
      type: String,
      select: false,
    },
    no_of_otp: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);
export default mongoose.model("profiles", Profiles);
