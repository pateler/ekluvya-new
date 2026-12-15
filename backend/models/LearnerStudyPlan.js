// new file. My Learning study planner (MY-LEARNING-API.md §3), a NEW collection: learner_study_plans.
// The old F13 StudyPlan (studyplans) and its routes are untouched. Content ids are OLD catalogue ids.
import mongoose from "mongoose";

const { Schema } = mongoose;

const ItemSchema = new Schema(
  {
    itemId: { type: String, required: true },
    type: { type: String, enum: ["video", "flashcards", "practice", "revision"], required: true },
    ref: { type: String, default: null },
    title: { type: String, default: "" },
    minutes: { type: Number, required: true },
    state: { type: String, enum: ["todo", "done"], default: "todo" },
    doneAt: { type: Date, default: null },
  },
  { _id: false },
);

const SessionSchema = new Schema(
  {
    sessionId: { type: String, required: true },
    kind: { type: String, enum: ["study", "revision"], default: "study" },
    chapterRef: { type: String, required: true },
    subjectRef: { type: String, default: null },
    chapterTitle: { type: String, default: "" }, // snapshot at planning time (the catalogue can be renamed later)
    chapterNumber: { type: Number, default: null },
    subjectTitle: { type: String, default: "" },
    minutes: { type: Number, required: true },
    items: { type: [ItemSchema], default: [] },
  },
  { _id: false },
);

const DaySchema = new Schema(
  {
    date: { type: String, required: true }, // IST YYYY-MM-DD
    revision: { type: Boolean, default: false },
    sessions: { type: [SessionSchema], default: [] },
  },
  { _id: false },
);

const learnerStudyPlanSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    profile_id: { type: Schema.Types.ObjectId, ref: "profiles", default: null },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    nameKey: { type: String }, // lower-cased name, unique per profile for saved plans
    saved: { type: Boolean, default: false },
    draftExpiresAt: { type: Date, default: null },
    status: { type: String, enum: ["active", "paused", "completed"], default: "active" },
    primary: { type: Boolean, default: false },
    examDate: { type: String, required: true },
    startDate: { type: String, required: true },
    hoursPerDay: { type: Number, required: true },
    studyDays: { type: [Number], default: [1, 2, 3, 4, 5, 6, 7] },
    scopeType: { type: String, enum: ["syllabus", "subjects", "chapters"], required: true },
    subjectRefs: { type: [String], default: [] },
    chapterRefs: { type: [String], default: [] },
    options: {
      startToday: { type: Boolean, default: false },
      prioritiseWeak: { type: Boolean, default: true },
      revisionDays: { type: Number, default: 2 },
      speedFactor: { type: Number, default: 1 },
    },
    courseRef: { type: String, required: true },
    classRef: { type: String, required: true },
    courseTitle: { type: String, default: "" },
    classTitle: { type: String, default: "" },
    schedule: { type: [DaySchema], default: [] },
    overflow: {
      type: [new Schema({ chapterRef: String, subjectTitle: String, number: Number, title: String }, { _id: false })],
      default: [],
    },
    scopeLabel: { type: String, default: "" },
    totals: {
      hoursAvailable: { type: Number, default: 0 },
      hoursNeeded: { type: Number, default: 0 },
      status: { type: String, default: "on_track" },
      chaptersChosen: { type: Number, default: 0 },
      revisionDays: { type: Number, default: 0 },
    },
    isSample: { type: Boolean },
  },
  { collection: "learner_study_plans", timestamps: { createdAt: "createdAt", updatedAt: "updatedAt" } },
);

learnerStudyPlanSchema.index({ user_id: 1, profile_id: 1, status: 1 });
// plans list (saved, primary first, newest) and the primary-plan lookup
learnerStudyPlanSchema.index({ user_id: 1, profile_id: 1, saved: 1, primary: -1, updatedAt: -1 });
learnerStudyPlanSchema.index(
  { user_id: 1, profile_id: 1, nameKey: 1 },
  { unique: true, partialFilterExpression: { saved: true } },
);
learnerStudyPlanSchema.index({ draftExpiresAt: 1 }, { expireAfterSeconds: 0, partialFilterExpression: { saved: false } });

export default mongoose.models.LearnerStudyPlan || mongoose.model("LearnerStudyPlan", learnerStudyPlanSchema);
