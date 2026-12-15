import mongoose from "mongoose";

const userDeviceSchema = new mongoose.Schema({
  user_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  profile_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Profile",
    default: null,
  },
  session_id: {
    type: String,
    default: null,
    index: true,
  },
  device_name: {
    type: String,
    default: "Unknown",
  },
  browser_name: {
    type: String,
    default: "Web",
  },
  access_token: {
    type: String,
    required: true,
    unique: true,
  },
  refresh_token: {
    type: String,
    required: true,
    unique: true,
  },
  login_type: {
    type: String,
    default: "web",
  },
  ip_address: {
    type: String,
  },
  device_id: {
    type: String,
    required: true,
  },
  last_active: {
    type: Date,
    default: Date.now,
  },
  logged_in_at: { type: Date, default: Date.now },
  logged_out_at: { type: Date },
  is_active: { type: Boolean, default: true },
  logout_reason: { type: String },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now },
});

// Indexes
userDeviceSchema.index({ user_id: 1, is_active: 1 });
userDeviceSchema.index({ device_id: 1, session_id: 1 });
userDeviceSchema.index({ user_id: 1, session_id: 1 }, { unique: true });
userDeviceSchema.index({ device_id: 1 });

export default mongoose.model("UserDevice", userDeviceSchema);
