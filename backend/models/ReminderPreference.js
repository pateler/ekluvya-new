// New model (F3). A learner's study-reminder settings. Default: everything off until the learner
// (or a parent) opts in; quiet hours 21:30–07:30 IST; at most one reminder per day (enforced by
// reminderService through ReminderLog).
import mongoose from "mongoose";

const { Schema } = mongoose;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const reminderPreferenceSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    profile_id: { type: Schema.Types.ObjectId, ref: "profiles", default: null },
    enabled: { type: Boolean, default: false },
    channels: {
      whatsapp: { type: Boolean, default: false },
      email: { type: Boolean, default: false },
      in_app: { type: Boolean, default: true },
    },
    preferred_time: { type: String, default: "18:00", match: HHMM }, // IST
    quiet_hours: {
      start: { type: String, default: "21:30", match: HHMM },
      end: { type: String, default: "07:30", match: HHMM },
    },
    timezone: { type: String, default: "Asia/Kolkata" },
    // Consent evidence (DPDP): when and how WhatsApp/email reminders were switched on.
    consent_at: { type: Date },
    consent_source: { type: String },
  },
  {
    collection: "reminder_preferences",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

reminderPreferenceSchema.index({ user_id: 1, profile_id: 1 }, { unique: true });
reminderPreferenceSchema.index({ enabled: 1, preferred_time: 1 });

export default mongoose.models.ReminderPreference ||
  mongoose.model("ReminderPreference", reminderPreferenceSchema);
