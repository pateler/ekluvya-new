// In-app notification inbox (header bell). Keys, not prose: the frontend translates titleKey/bodyKey. TTL 90 days.
import mongoose from "mongoose";
const { Schema } = mongoose;
const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, required: true },
    titleKey: { type: String, required: true },
    bodyKey: { type: String, required: true },
    params: { type: Schema.Types.Mixed, default: {} },
    link: { type: String, default: null },
    readAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: "inbox_notifications", versionKey: false },
);
schema.index({ userId: 1, readAt: 1, createdAt: -1 });
schema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });
export default mongoose.models.Notification || mongoose.model("Notification", schema);
