// Parent dashboard settings: weekly digest delivery and guardian consent per child. One document per parent.
import mongoose from "mongoose";

const { Schema } = mongoose;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const consentSchema = new Schema(
  {
    student_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    granted: { type: Boolean, required: true },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const parentPreferenceSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    digest_enabled: { type: Boolean, default: true },
    digest_channel: { type: String, enum: ["email", "whatsapp", "in_app"], default: "email" },
    language: { type: String, enum: ["en", "hi"], default: "en" },
    quiet_hours: {
      start: { type: String, default: "21:30", match: HHMM }, // IST
      end: { type: String, default: "07:30", match: HHMM },
    },
    consents: { type: [consentSchema], default: [] },
    // Added with the v2 settings: several channels at once, and a per-child switch.
    channels: { type: [String], enum: ["email", "whatsapp", "inapp"], default: undefined },
    child_overrides: {
      type: [new Schema({ student_id: { type: Schema.Types.ObjectId, required: true }, digest_enabled: { type: Boolean, required: true } }, { _id: false })],
      default: [],
    },
  },
  { collection: "parent_preferences", timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);
parentPreferenceSchema.index({ user_id: 1 }, { unique: true });

export default mongoose.models.ParentPreference || mongoose.model("ParentPreference", parentPreferenceSchema);
