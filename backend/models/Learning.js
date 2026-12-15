// new file. JS port of server/src/models/Learning.ts (new-site learning data). Same
// collections, fields and indexes as /server (collection names set explicitly to the Mongoose
// defaults /server gets), except LearnerBookmark -> `learner_bookmarks` (decision D2: the old Bookmark
// model keeps `bookmarks`; /server must rename too).
//
// Extensions (decision D4): ONLY optional fields, no new defaults on existing fields, so documents
// written by /server stay valid and /server keeps reading them. They serve the Phase 6 features for
// users of both sites:
//   - profileId: old-site multi-profile scope (null for new-site users).
//   - contentType: 'lesson' (catalog_lessons) or 'episode' (old shoseriesepisodes) where a record can
//     point at either catalogue.
//   - SM-2 and review fields on Flashcard; moderation/verification fields on Doubt and TeacherReview;
//     authoring fields on QuickCheck.
import mongoose from "mongoose";

const { Schema } = mongoose;
const ObjectId = Schema.Types.ObjectId;

const QuestionSchema = new Schema(
  {
    chapterSlug: { type: String, required: true, index: true },
    type: { type: String, enum: ["mcq", "numeric"], default: "mcq" },
    difficulty: { type: Number, min: 1, max: 5, default: 2 },
    prompt: { type: String, required: true },
    promptHi: { type: String },
    options: [{ type: String }],
    correctAnswer: { type: String, required: true },
    explanation: { type: String, required: true },
    tags: [{ type: String }],
    approvalStatus: { type: String, enum: ["draft", "published"], default: "published" },
  },
  { collection: "questions", timestamps: true },
);

const QuickCheckSchema = new Schema(
  {
    lessonId: { type: ObjectId, ref: "CatalogLesson", required: true, index: true },
    triggerType: { type: String, enum: ["timestamp", "end_of_video"], default: "end_of_video" },
    triggerSec: { type: Number, default: 0 },
    prompt: { type: String, required: true },
    options: [{ type: String }],
    correctAnswer: { type: String, required: true },
    explanation: { type: String, required: true },
    // Extensions (F4)
    contentType: { type: String, enum: ["lesson", "episode"] },
    chapterSlug: { type: String },
    topicTags: { type: [String], default: undefined },
    isArchived: { type: Boolean },
    createdBy: { type: ObjectId, ref: "User" },
    updatedBy: { type: ObjectId, ref: "User" },
  },
  { collection: "quickchecks", timestamps: true },
);

const ProgressSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true, index: true },
    lessonId: { type: ObjectId, ref: "CatalogLesson", required: true },
    courseId: { type: ObjectId, ref: "CatalogCourse", required: true },
    chapterId: { type: ObjectId, ref: "CatalogChapter", required: true },
    watchedSeconds: { type: Number, default: 0 },
    durationSec: { type: Number, required: true },
    percentWatched: { type: Number, default: 0 },
    completed: { type: Boolean, default: false },
    lastWatchedAt: { type: Date, default: Date.now },
    // Extensions (F1)
    profileId: { type: ObjectId, ref: "profiles" },
    contentType: { type: String, enum: ["lesson", "episode"] },
    lastPositionSec: { type: Number },
    completedAt: { type: Date },
  },
  { collection: "progresses", timestamps: true },
);
ProgressSchema.index({ userId: 1, lessonId: 1 }, { unique: true });
// F1/F16 "continue watching" (new): newest first per user.
ProgressSchema.index({ userId: 1, lastWatchedAt: -1 });

const AttemptSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true, index: true },
    mode: {
      type: String,
      enum: ["diagnostic", "adaptive", "chapter_quiz", "quick_check", "duel"],
      required: true,
    },
    chapterSlug: { type: String, index: true },
    topicTags: [{ type: String }],
    answers: [{ questionId: String, selected: String, isCorrect: Boolean }],
    score: { type: Number, required: true },
    weakTopics: [{ type: String }],
    masteryDelta: { type: Number, default: 0 },
    // Extensions (F4, F11)
    profileId: { type: ObjectId, ref: "profiles" },
    quickCheckId: { type: ObjectId, ref: "QuickCheck" },
    lessonId: { type: ObjectId },
    contentType: { type: String, enum: ["lesson", "episode"] },
  },
  { collection: "attempts", timestamps: true },
);
AttemptSchema.index({ userId: 1, mode: 1, createdAt: -1 });

const VideoNoteSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true, index: true },
    lessonId: { type: ObjectId, ref: "CatalogLesson", required: true, index: true },
    chapterId: { type: ObjectId, ref: "CatalogChapter", required: true },
    timestampSec: { type: Number, required: true },
    content: { type: String, required: true },
    isSharedToGroup: { type: Boolean, default: false },
    // Extensions (F6)
    profileId: { type: ObjectId, ref: "profiles" },
    contentType: { type: String, enum: ["lesson", "episode"] },
  },
  { collection: "videonotes", timestamps: true },
);

const LearnerBookmarkSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true, index: true },
    itemType: { type: String, enum: ["lesson", "note", "chapter"], required: true },
    itemId: { type: ObjectId, required: true },
  },
  { collection: "learner_bookmarks", timestamps: true },
);
LearnerBookmarkSchema.index({ userId: 1, itemType: 1, itemId: 1 }, { unique: true });

const DoubtSchema = new Schema(
  {
    chapterId: { type: ObjectId, ref: "CatalogChapter", required: true, index: true },
    lessonId: { type: ObjectId, ref: "CatalogLesson", index: true },
    authorId: { type: ObjectId, ref: "User", required: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    upvotes: [{ type: ObjectId, ref: "User" }],
    moderationStatus: {
      type: String,
      enum: ["pending", "approved", "flagged"],
      default: "approved",
      index: true,
    },
    answers: [
      {
        authorId: { type: ObjectId, ref: "User" },
        role: String,
        body: String,
        isTeacherVerified: { type: Boolean, default: false },
        upvotes: [{ type: ObjectId, ref: "User" }],
        createdAt: { type: Date, default: Date.now },
        // Extensions (F8)
        verifiedBy: { type: ObjectId, ref: "User" },
        verifiedAt: { type: Date },
      },
    ],
    // Extensions (F8): the answers and upvotes above hold Q&A, so no DoubtAnswer/DoubtVote models.
    contentType: { type: String, enum: ["lesson", "episode"] },
    profileId: { type: ObjectId, ref: "profiles" },
    moderationReason: { type: String },
    moderatedBy: { type: ObjectId, ref: "User" },
    moderatedAt: { type: Date },
    upvoteCount: { type: Number },
  },
  { collection: "doubts", timestamps: true },
);
DoubtSchema.index({ chapterId: 1, moderationStatus: 1, createdAt: -1 });

const TeacherReviewSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true },
    facultyId: { type: ObjectId, ref: "Faculty", required: true, index: true },
    courseId: { type: ObjectId, ref: "CatalogCourse", required: true, index: true },
    lessonId: { type: ObjectId, ref: "CatalogLesson" },
    rating: { type: Number, min: 1, max: 5, required: true },
    comment: { type: String },
    // Extension (F10)
    moderationStatus: { type: String, enum: ["pending", "approved", "flagged"] },
  },
  { collection: "teacherreviews", timestamps: true },
);

const FlashcardSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", index: true },
    chapterSlug: { type: String, required: true, index: true },
    front: { type: String, required: true },
    back: { type: String, required: true },
    sourceType: { type: String, enum: ["summary", "note", "wrong_attempt"], default: "summary" },
    nextReviewAt: { type: Date, default: Date.now, index: true },
    easeFactor: { type: Number, default: 2.5 },
    intervalDays: { type: Number, default: 1 },
    // Extensions (F5): SM-2 state and authoring. A card with no userId is a template card generated
    // for a chapter; approvalStatus 'pending_review' keeps it out of learners' decks until approved.
    profileId: { type: ObjectId, ref: "profiles" },
    repetitions: { type: Number },
    lapses: { type: Number },
    lastReviewedAt: { type: Date },
    lastGrade: { type: Number },
    approvalStatus: { type: String, enum: ["pending_review", "approved", "rejected"] },
    generatedBy: { type: String, enum: ["ai", "rules", "teacher"] },
    templateId: { type: ObjectId, ref: "Flashcard" },
  },
  { collection: "flashcards", timestamps: true },
);
FlashcardSchema.index({ userId: 1, profileId: 1, nextReviewAt: 1 });

const StudyGroupSchema = new Schema(
  {
    name: { type: String, required: true },
    classSlug: { type: String, required: true },
    inviteCode: { type: String, required: true, unique: true },
    memberIds: [{ type: ObjectId, ref: "User" }],
    sharedNoteIds: [{ type: ObjectId, ref: "VideoNote" }],
    // Extensions (F9)
    ownerId: { type: ObjectId, ref: "User" },
    maxMembers: { type: Number },
    isArchived: { type: Boolean },
  },
  { collection: "studygroups", timestamps: true },
);
StudyGroupSchema.index({ memberIds: 1 });

const FriendChallengeSchema = new Schema(
  {
    challengerId: { type: ObjectId, ref: "User", required: true },
    opponentId: { type: ObjectId, ref: "User" },
    chapterSlug: { type: String, required: true },
    challengerScore: { type: Number, default: 0 },
    opponentScore: { type: Number, default: 0 },
    status: { type: String, enum: ["pending", "active", "completed"], default: "pending" },
    // Extensions (F9)
    groupId: { type: ObjectId, ref: "StudyGroup" },
    winnerId: { type: ObjectId, ref: "User" },
    completedAt: { type: Date },
    expiresAt: { type: Date },
  },
  { collection: "friendchallenges", timestamps: true },
);
FriendChallengeSchema.index({ challengerId: 1, createdAt: -1 });
FriendChallengeSchema.index({ opponentId: 1, createdAt: -1 });

const LiveSessionSchema = new Schema(
  {
    title: { type: String, required: true },
    chapterSlug: { type: String, index: true },
    facultyName: { type: String, required: true },
    scheduledAt: { type: Date, required: true, index: true },
    durationMin: { type: Number, default: 45 },
    joinUrl: { type: String, required: true },
    registeredUserIds: [{ type: ObjectId, ref: "User" }],
    // Extensions (F17)
    capacity: { type: Number },
    isCancelled: { type: Boolean },
    createdBy: { type: ObjectId, ref: "User" },
    description: { type: String },
    // Teacher dashboard: which assigned class the session is for.
    schoolCode: { type: String },
    className: { type: String },
    section: { type: String },
    subject: { type: String },
    reminderSentAt: { type: Date, default: null }, // live_reminder produced (reminder worker only)
  },
  { collection: "livesessions", timestamps: true },
);

const StudyPlanSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true },
    // One plan per profile; null = the account's own plan. Unique with userId (index below).
    profileId: { type: ObjectId, default: null },
    examName: { type: String, required: true },
    examDate: { type: Date, required: true },
    hoursPerDay: { type: Number, default: 2 },
    weeklySchedule: [
      {
        day: String,
        chapterSlug: String,
        taskTitle: String,
        minutes: Number,
        completed: { type: Boolean, default: false },
      },
    ],
    // Extensions (F13)
    generatedBy: { type: String, enum: ["rules", "ai"] },
    weakTopics: { type: [String], default: undefined },
  },
  { collection: "studyplans", timestamps: true },
);

// replaces the unique index on userId alone (A11). On the shared DB drop `userId_1` first.
StudyPlanSchema.index({ userId: 1, profileId: 1 }, { unique: true });

const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

export const Question = model("Question", QuestionSchema);
export const QuickCheck = model("QuickCheck", QuickCheckSchema);
export const Progress = model("Progress", ProgressSchema);
export const Attempt = model("Attempt", AttemptSchema);
export const VideoNote = model("VideoNote", VideoNoteSchema);
export const LearnerBookmark = model("LearnerBookmark", LearnerBookmarkSchema);
export const Doubt = model("Doubt", DoubtSchema);
export const TeacherReview = model("TeacherReview", TeacherReviewSchema);
export const Flashcard = model("Flashcard", FlashcardSchema);
export const StudyGroup = model("StudyGroup", StudyGroupSchema);
export const FriendChallenge = model("FriendChallenge", FriendChallengeSchema);
export const LiveSession = model("LiveSession", LiveSessionSchema);
export const StudyPlan = model("StudyPlan", StudyPlanSchema);
