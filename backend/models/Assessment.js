import mongoose from "mongoose";
import crypto from "crypto";

const answerSchema = new mongoose.Schema(
  {
    qi: { type: Number, required: true },
    question: { type: String, required: true },
    options: [{ type: String, required: true }],
    subject: { type: String, required: true },
    chapter: { type: String, required: true },
    difficulty: { type: String, required: true },
    selected: { type: Number, default: null },
    correct: { type: Number, required: true },
    isCorrect: { type: Boolean, default: false },
    skipped: { type: Boolean, default: false },
    timeSec: { type: Number, default: 0 },
  },
  { _id: false },
);

const assessmentSchema = new mongoose.Schema({
  // ─── USER IDENTITY FIELDS ──────────────────────────────────────────────
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
  },
  // Store the user's username (from User collection) for quick lookup
  userUsername: {
    type: String,
    trim: true,
    default: null,
  },
  isRegisteredUser: {
    type: Boolean,
    default: false,
  },
  // PRIMARY UNIQUE KEY: for registered → user's username; for guests → hash(name+phone+email)
  uniqueUsername: {
    type: String,
    required: true,
    unique: true,
    index: true,
  },
  // Track assessment status to manage resumptions
  status: {
    type: String,
    enum: ["in_progress", "completed"],
    default: "in_progress",
  },
  // ─── END OF USER IDENTITY FIELDS ───────────────────────────────────────

  exam: {
    type: String,
    enum: ["JEE_MAINS", "JEE_ADVANCED", "NEET", "EAMCET_MPC", "FOUNDATION"],
    required: true,
  },
  userName: { type: String, required: true, trim: true },
  userClass: {
    type: String,
    enum: ["6", "7", "8", "9", "10", "11", "12"],
    default: function () {
      return this.exam === "FOUNDATION" ? "6" : "11";
    },
  },
  subjects: [{ type: String }],
  scorePct: { type: Number, default: 0 },
  correct: { type: Number, default: 0 },
  wrong: { type: Number, default: 0 },
  skipped: { type: Number, default: 0 },
  avgTimeSec: { type: Number, default: 0 },
  level: { type: Number, default: 50 },
  durationSec: { type: Number, default: 0 },
  answers: [answerSchema],
  createdAt: { type: Date, default: Date.now },
  phone: { type: String, trim: true },
  email: { type: String, trim: true, lowercase: true },
  selectedChapters: [{ type: String }],
  assessmentType: {
    type: String,
    enum: ["diagnostic", "practice", "full_test"],
    default: "diagnostic",
  },
});

// ─── INDEXES ──────────────────────────────────────────────────────────────────
assessmentSchema.index({ createdAt: -1 });
assessmentSchema.index({ exam: 1, userName: 1 });
assessmentSchema.index({ exam: 1, userClass: 1 });
assessmentSchema.index({ uniqueUsername: 1, status: 1 });

// ─── VIRTUALS ─────────────────────────────────────────────────────────────────
assessmentSchema.virtual("examDisplayName").get(function () {
  return this.exam === "FOUNDATION" ? "Foundation" : this.exam;
});

// ─── PRE‑SAVE MIDDLEWARE (async) ────────────────────────────────────────────
assessmentSchema.pre("save", async function (next) {
  try {
    // 1. Set isRegisteredUser based on userId
    this.isRegisteredUser = !!this.userId;

    // 2. Ensure uniqueUsername is set
    if (!this.uniqueUsername) {
      if (this.isRegisteredUser && this.userId) {
        // Registered user: try to fetch username from User collection
        const User = mongoose.model("User");
        const user = await User.findById(this.userId).select("username").lean();
        if (user && user.username) {
          this.uniqueUsername = user.username;
          this.userUsername = user.username;
        } else {
          // Fallback (should not happen if username is mandatory for all users)
          this.uniqueUsername = this.userId.toString();
          this.userUsername = null;
        }
      } else {
        // Guest user: deterministic hash from name, phone, email
        const raw =
          `${this.userName || ""}|${this.phone || ""}|${this.email || ""}`.trim();
        if (!raw) {
          // Emergency fallback (never happens with proper validation)
          this.uniqueUsername = `guest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        } else {
          const hash = crypto.createHash("sha256").update(raw).digest("hex");
          this.uniqueUsername = `guest_${hash}`;
        }
        this.userUsername = null;
      }
    }

    // 3. Recalculate scorePct
    const totalAnswered = this.correct + this.wrong + this.skipped;
    if (totalAnswered > 0) {
      this.scorePct = Math.round((this.correct / totalAnswered) * 100);
    }

    // 4. Clamp level
    if (this.level < 0) this.level = 0;
    if (this.level > 100) this.level = 100;

    // 5. IIT Foundation specific validations
    if (this.exam === "FOUNDATION") {
      const validClasses = ["6", "7", "8", "9", "10"];
      if (!validClasses.includes(this.userClass)) {
        this.userClass = "6";
      }
    }

    next();
  } catch (err) {
    console.error("Pre-save middleware error:", err);
    next(err);
  }
});

// ─── POST‑SAVE HOOK ──────────────────────────────────────────────────────────
assessmentSchema.post("save", function (doc) {
  console.log(
    `[Assessment] Saved: ${doc.userName} (${doc.isRegisteredUser ? "registered" : "guest"}) - ${doc.exam}`,
  );
});

// ─── STATIC HELPER: find or create (upsert) by uniqueUsername ──────────────
assessmentSchema.statics.findOrCreateByUser = async function (
  userIdentity,
  additionalData = {},
) {
  const {
    userId,
    username,
    userName,
    phone,
    email,
    exam,
    userClass,
    subjects,
    selectedChapters,
  } = userIdentity;

  // Determine uniqueUsername
  let uniqueUsername;
  if (userId && username) {
    // Registered user: use provided username (must match User collection)
    uniqueUsername = username;
  } else if (userId) {
    // userId provided but no username → fetch it
    const User = mongoose.model("User");
    const user = await User.findById(userId).select("username").lean();
    if (user && user.username) {
      uniqueUsername = user.username;
    } else {
      uniqueUsername = userId.toString();
    }
  } else {
    // Guest: compute hash
    const raw = `${userName || ""}|${phone || ""}|${email || ""}`.trim();
    if (!raw) {
      uniqueUsername = `guest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    } else {
      const hash = crypto.createHash("sha256").update(raw).digest("hex");
      uniqueUsername = `guest_${hash}`;
    }
  }

  // Try to find existing assessment
  let assessment = await this.findOne({ uniqueUsername });
  if (assessment) {
    // Update metadata (but keep answers/scores unless you want to reset)
    assessment.userName = userName;
    assessment.phone = phone;
    assessment.email = email;
    assessment.userClass = userClass || assessment.userClass;
    assessment.subjects = subjects || assessment.subjects;
    assessment.selectedChapters =
      selectedChapters || assessment.selectedChapters;
    await assessment.save();
    return assessment;
  } else {
    // Create new
    const newAssessment = new this({
      userId: userId || null,
      userUsername: username || null,
      isRegisteredUser: !!userId,
      uniqueUsername,
      userName,
      phone,
      email,
      exam,
      userClass: userClass || (exam === "FOUNDATION" ? "6" : "11"),
      subjects: subjects || [],
      selectedChapters: selectedChapters || [],
      ...additionalData,
    });
    await newAssessment.save();
    return newAssessment;
  }
};

const Assessment = mongoose.model("Assessment", assessmentSchema);
export default Assessment;
