// Per profile per IST day roll-up. Rebuilt on demand by services/analytics/studyDayRollup.js (never automatically on staging).
import mongoose from "mongoose";
const { Schema } = mongoose;
const schema = new Schema(
  {
    profileId: { type: Schema.Types.ObjectId, required: true }, // the learner (users._id, or a profile id)
    date: { type: String, required: true }, // IST YYYY-MM-DD
    minutes: { type: Number, default: 0 },
    videosFinished: { type: Number, default: 0 },
    lessons: { type: Number, default: 0 },
    hours: { type: [Number], default: () => Array(24).fill(0) },
  },
  { collection: "study_days", timestamps: true },
);
schema.index({ profileId: 1, date: 1 }, { unique: true });
export default mongoose.models.StudyDay || mongoose.model("StudyDay", schema);
