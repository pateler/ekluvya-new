// New model (F3). One row per reminder decision. The unique (user, profile, day) index is the
// "max 1 per day" guarantee, even with several worker processes.
import mongoose from "mongoose";

const { Schema } = mongoose;

const reminderLogSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    profile_id: { type: Schema.Types.ObjectId, ref: "profiles", default: null },
    day: { type: String, required: true }, // IST YYYY-MM-DD
    channel: { type: String, enum: ["whatsapp", "email", "in_app"], required: true },
    status: { type: String, enum: ["queued", "sent", "failed", "skipped"], default: "queued" },
    reason: { type: String },
    read_at: { type: Date }, // in-app reminders
  },
  {
    collection: "reminder_logs",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

reminderLogSchema.index({ user_id: 1, profile_id: 1, day: 1 }, { unique: true });
reminderLogSchema.index({ created_at: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

export default mongoose.models.ReminderLog || mongoose.model("ReminderLog", reminderLogSchema);
