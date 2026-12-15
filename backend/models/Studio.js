"use strict";
import mongoose from "mongoose";
const { Schema } = mongoose;

const studioSchema = new mongoose.Schema(
  {
    id: {
      type: Number,
    },
    name: {
      type: String,
      unique: true,
    },
    slug: {
      type: String,
    },
    address: {
      type: String,
    },
    city: {
      type: String,
    },
    state: {
      type: String,
    },
    country: {
      type: String,
    },
    zipcode: {
      type: String,
    },
    owner_name: {
      type: String,
    },
    email: {
      type: String,
    },
    phone: {
      type: String,
    },
    country_code: {
      type: Number,
    },
    country_iso_code: {
      type: String,
    },
    website: {
      type: String,
    },
    facebook_url: {
      type: String,
    },
    twitter_url: {
      type: String,
    },
    instagram_url: {
      type: String,
    },
    linkedin_url: {
      type: String,
    },
    profile_picture: {
      type: String,
    },
    description: {
      type: String,
    },
    is_public: {
      type: Number, 
    },
    is_published: {
      type: Number,
    },
    status: {
      type: Number,
    },
    is_archived: {
      type: Number,
    },
    sho_type: {
      type: Number,
    },
    access_otp_token: {
      type: String,
    },
    expiry_at: {
      type: Date,
    },
    otp_hit_count: {
      type: Number,
      default: 0,
    },
    is_email_verified: {
      type: Number,
      default: 0,
    },
    is_phone_verified: {
      type: Number, 
      default: 0,
    },
    follow_count: {
      type: Number, 
    },
    share_count: {
      type: Number, 
    },
    fb_share: {
      type: Number, 
    },
    twitter_share: {
      type: Number, 
    },
    insta_share: {
      type: Number,
    },
    whatsapp_share: {
      type: Number,
    },
    pancard_image: {
      type: String,
    },
    pancard_name: {
      type: String,
    },
    pancard_type: {
      type: String,
    },
    aadharcard_image: {
      type: String,
    },
    aadharcard_name: {
      type: String,
    },
    aadharcard_type: {
      type: String,
    },
    gtin_number: {
      type: String,
    },
    account_number: {
      type: String,
    },
    ifsc_code: {
      type: String,
    },
    is_active: {
      type: Number, // 1 - Active, 0 - In Active
      default: 1,
    },
    streaming_duration: {
      type: Number,
    },
    is_blocked: {
      type: Number,
    },
    categories: {
      type: Array,
    },
  },
  {
    collection: "studios",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

const Studio = mongoose.model(
  "Studio",
  studioSchema,
);
export default Studio;
