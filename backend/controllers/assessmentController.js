// controllers/assessmentController.js
import Assessment from "../models/Assessment.js";
import crypto from "crypto";
import mongoose from "mongoose";
import axios from "axios";

// A registered identity must be the signed-in caller; guests send no userId.
const registeredUniqueUsername = (req, userId) => {
  if (!req.authUser || String(req.authUser._id) !== String(userId)) return null;
  return req.authUser.username || String(req.authUser._id);
};

// ─── Save Assessment ──────────────────────────────────────────────────────────
const save = async (req, res, next) => {
  try {
    const {
      exam,
      userName,
      userClass,
      subjects,
      answers,
      level,
      durationSec,
      userId,
      userUsername,
      phone,
      email,
      selectedChapters,
      assessmentType = "diagnostic",
      status = "in_progress",
    } = req.body;

    console.log("=== SAVING ASSESSMENT ===");

    // --- Basic validation ---
    if (!exam || !userName || !answers || !Array.isArray(answers)) {
      return res.status(400).json({
        success: false,
        message: "exam, userName, and answers are required",
      });
    }

    // Updated exam enum to match new exams
    const validExams = [
      "JEE_MAINS",
      "JEE_ADVANCED",
      "NEET",
      "EAMCET_MPC",
      "FOUNDATION",
    ];
    if (!validExams.includes(exam)) {
      return res.status(400).json({
        success: false,
        message:
          "exam must be JEE_MAINS, JEE_ADVANCED, NEET, EAMCET_MPC, or FOUNDATION",
      });
    }

    // --- Compute stats ---
    const total = answers.length;
    const correctCount = answers.filter((a) => a.isCorrect).length;
    const skippedCount = answers.filter((a) => a.skipped).length;
    const wrongCount = total - correctCount - skippedCount;
    const scorePct = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const avgTimeSec =
      total > 0
        ? Math.round(
            answers.reduce((sum, a) => sum + (a.timeSec || 0), 0) / total,
          )
        : 0;

    // --- Determine uniqueUsername ---
    let uniqueUsername;
    if (userId) {
      uniqueUsername = registeredUniqueUsername(req, userId);
      if (!uniqueUsername) {
        return res.status(403).json({
          success: false,
          message: "Please sign in again to continue",
        });
      }
    } else {
      // Guest user: deterministic hash from name, phone, email
      const raw = `${userName || ""}|${phone || ""}|${email || ""}`.trim();
      if (!raw) {
        uniqueUsername = `guest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      } else {
        const hash = crypto.createHash("sha256").update(raw).digest("hex");
        uniqueUsername = `guest_${hash}`;
      }
    }

    // --- Upsert the assessment ---
    const assessment = await Assessment.findOneAndUpdate(
      { uniqueUsername },
      {
        $set: {
          userId: userId || null,
          userUsername: userId ? req.authUser.username || null : null,
          isRegisteredUser: !!userId,
          uniqueUsername,
          exam,
          userName: userName.trim(),
          userClass: userClass || (exam === "FOUNDATION" ? "6" : "11"),
          subjects: subjects || [],
          scorePct,
          correct: correctCount,
          wrong: wrongCount,
          skipped: skippedCount,
          avgTimeSec,
          level: level || 50,
          durationSec: durationSec || 0,
          answers,
          phone: phone || "",
          email: email || "",
          selectedChapters: selectedChapters || [],
          assessmentType,
          status,
        },
        $setOnInsert: { createdAt: new Date() },
      },
      {
        upsert: true,
        new: true,
        runValidators: true,
      },
    );

    // Return the uniqueUsername so the frontend can use it as externalStudentId
    return res.status(201).json({
      success: true,
      id: assessment._id,
      uniqueUsername: assessment.uniqueUsername,
      isNew:
        assessment.createdAt.getTime() ===
        assessment._id.getTimestamp().getTime(),
    });
  } catch (err) {
    next(err);
  }
};

// ─── Get in‑progress assessment ─────────────────────────────────────────────
const getInProgress = async (req, res, next) => {
  try {
    const { userId, userName, phone, email, exam } = req.body;

    // Compute uniqueUsername using the same logic as in save
    let uniqueUsername;
    if (userId) {
      uniqueUsername = registeredUniqueUsername(req, userId);
      if (!uniqueUsername) {
        return res.status(403).json({
          success: false,
          message: "Please sign in again to continue",
        });
      }
    } else {
      // Guest: hash of name+phone+email
      const raw = `${userName || ""}|${phone || ""}|${email || ""}`.trim();
      if (!raw) {
        return res
          .status(400)
          .json({ success: false, message: "Guest identity incomplete" });
      }
      const hash = crypto.createHash("sha256").update(raw).digest("hex");
      uniqueUsername = `guest_${hash}`;
    }

    // Find in-progress assessment (optionally filter by exam)
    const query = { uniqueUsername, status: "in_progress" };
    if (exam) query.exam = exam;
    const assessment = await Assessment.findOne(query).sort({ createdAt: -1 });

    if (!assessment) {
      return res
        .status(404)
        .json({ success: false, message: "No in-progress assessment found" });
    }

    return res.json({ success: true, data: assessment });
  } catch (err) {
    next(err);
  }
};

// ─── Get assessment by ID ────────────────────────────────────────────────────
const getById = async (req, res, next) => {
  try {
    const assessment = await Assessment.findById(req.params.id).select(
      "-phone -email",
    );
    if (!assessment) {
      return res.status(404).json({
        success: false,
        message: "Assessment not found",
      });
    }

    console.log("=== FETCHING ASSESSMENT ===");
    console.log("First answer from DB:", assessment.answers[0]);
    console.log("Options from DB:", assessment.answers[0]?.options);

    return res.json({ success: true, data: assessment });
  } catch (err) {
    next(err);
  }
};

// ─── Get assessments by user name ───────────────────────────────────────────
const getByUserName = async (req, res, next) => {
  try {
    const { userName } = req.params;
    const { exam, limit = 10 } = req.query;

    const query = { userName: userName.trim() };
    // Updated exam values (optional)
    const validExams = [
      "JEE_MAINS",
      "JEE_ADVANCED",
      "NEET",
      "EAMCET_MPC",
      "FOUNDATION",
    ];
    if (exam && validExams.includes(exam)) {
      query.exam = exam;
    }

    const assessments = await Assessment.find(query)
      .sort({ createdAt: -1 })
      .limit(parseInt(limit));

    return res.json({
      success: true,
      count: assessments.length,
      data: assessments,
    });
  } catch (err) {
    next(err);
  }
};

// ─── Get statistics (placeholder) ──────────────────────────────────────────
const getStats = async (req, res, next) => {
  try {
    const { exam } = req.params;
    const { startDate, endDate } = req.query;

    const validExams = [
      "JEE_MAINS",
      "JEE_ADVANCED",
      "NEET",
      "EAMCET_MPC",
      "FOUNDATION",
    ];
    if (!validExams.includes(exam)) {
      return res.status(400).json({
        success: false,
        message:
          "exam must be JEE_MAINS, JEE_ADVANCED, NEET, EAMCET_MPC, or FOUNDATION",
      });
    }

    // You can implement actual statistics logic here if needed
    const stats = {
      totalAssessments: await Assessment.countDocuments({ exam }),
      averageScore: await Assessment.aggregate([
        { $match: { exam } },
        { $group: { _id: null, avg: { $avg: "$scorePct" } } },
      ]),
    };

    return res.json({
      success: true,
      exam,
      stats,
    });
  } catch (err) {
    next(err);
  }
};

// ─── Sync student with Onesaz (NEW) ─────────────────────────────────────────
const syncStudentToOnesaz = async (req, res, next) => {
  try {
    const {
      externalStudentId,
      batchId,
      batchName,
      targetExamId,
      class: studentClass,
      displayName,
    } = req.body;

    // Validate required fields
    if (
      !externalStudentId ||
      !batchId ||
      !batchName ||
      !targetExamId ||
      !studentClass
    ) {
      return res.status(400).json({
        error:
          "Missing required fields: externalStudentId, batchId, batchName, targetExamId, class",
      });
    }

    // Only sync a student the caller owns: a guest record, or their own registered one.
    const owned = await Assessment.findOne({ uniqueUsername: externalStudentId })
      .select("userId")
      .lean();
    if (!owned) {
      return res
        .status(404)
        .json({ error: "Assessment not found. Please start again." });
    }
    if (owned.userId && String(owned.userId) !== String(req.authUser?._id)) {
      return res.status(403).json({ error: "Please sign in again to continue" });
    }

    // Onesaz credentials from environment
    const instituteId = process.env.ONESAZ_INSTITUTE_ID;
    const bearerSecret = process.env.ONESAZ_BEARER_SECRET;
    const webhookUrl = process.env.ONESAZ_WEBHOOK_URL;

    if (!instituteId || !bearerSecret || !webhookUrl) {
      console.error("Onesaz environment variables not set");
      return res.status(500).json({
        error: "Onesaz integration not configured on server",
      });
    }

    const payload = {
      instituteId,
      event: "student.created",
      externalStudentId,
      batchId,
      batchName,
      targetExamId,
      class: studentClass,
      displayName: displayName || "",
    };

    // Call Onesaz webhook
    const response = await axios.post(webhookUrl, payload, {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bearerSecret}`,
      },
    });

    // Return the Onesaz response (contains userId, studentId, etc.)
    return res.status(200).json(response.data);
  } catch (error) {
    console.error("Onesaz sync error:", error.response?.data || error.message);

    // Map Onesaz error codes to appropriate HTTP status
    const status = error.response?.status || 500;
    const message =
      error.response?.data?.error || "Failed to sync student with Onesaz";

    // For specific cases, we can include the code if available
    const code = error.response?.data?.code || null;
    return res.status(status).json({
      error: message,
      ...(code && { code }),
    });
  }
};

// ─── Export all functions ────────────────────────────────────────────────────
export default {
  save,
  getById,
  getByUserName,
  getStats,
  getInProgress,
  syncStudentToOnesaz,
};
