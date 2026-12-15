// New model (F17). A learner's registration for a live doubt session (LiveSession, models/Learning.js).
// New-site registrations keep writing LiveSession.registeredUserIds (/api/v1); this model is the
// source of truth for /api/live and is unique per (session, user, profile).
import mongoose from "mongoose";

const { Schema } = mongoose;

const liveRegistrationSchema = new Schema(
  {
    session_id: { type: Schema.Types.ObjectId, ref: "LiveSession", required: true },
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    profile_id: { type: Schema.Types.ObjectId, ref: "profiles", default: null },
    status: { type: String, enum: ["registered", "cancelled", "attended"], default: "registered" },
    reminder_sent_at: { type: Date },
  },
  {
    collection: "live_registrations",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

liveRegistrationSchema.index({ session_id: 1, user_id: 1, profile_id: 1 }, { unique: true });
liveRegistrationSchema.index({ user_id: 1, profile_id: 1, created_at: -1 });
liveRegistrationSchema.index({ session_id: 1, status: 1 });

export default mongoose.models.LiveRegistration ||
  mongoose.model("LiveRegistration", liveRegistrationSchema);
