// new file (F11). Weak-topic detection.
// Sources:
//   - quick-check attempts (F4) -> topic_mastery rows, updated atomically per answer;
//   - completed old-site assessments (models/Assessment.js answers: subject, chapter, isCorrect),
//     read on demand for the user's last 20 assessments (they carry no profile id, so they count
//     for every profile of the account).
// ExamResult only stores totals (no per-topic data), so it cannot feed topics.
// mastery = exponential moving average of correctness (ALPHA); weak when attempts >= MIN_ATTEMPTS
// and mastery < WEAK_BELOW.
import mongoose from "mongoose";
import Assessment from "../models/Assessment.js";
import TopicMastery from "../models/TopicMastery.js";
import { chapterKey } from "../lib/chapterFilters.js";
import { chapterVideoIds } from "./progressService.js";

export const ALPHA = 0.3;
export const MIN_ATTEMPTS = 3;
export const WEAK_BELOW = 0.6;

// Pure: next mastery after one answer.
export const nextMastery = (prevMastery, prevAttempts, isCorrect) => {
  const x = isCorrect ? 1 : 0;
  return prevAttempts > 0 ? Number((prevMastery * (1 - ALPHA) + ALPHA * x).toFixed(4)) : x;
};

export const isWeak = ({ attempts, mastery }) => attempts >= MIN_ATTEMPTS && mastery < WEAK_BELOW;

const topicKey = (value) => chapterKey(String(value || "")) || String(value || "").trim().toLowerCase();

/**
 * Records answers for owner = { user_id, profile_id }.
 * results: [{ topic, subject?, chapterId?, isCorrect }]
 */
export async function recordResults(owner, results) {
  const ops = results
    .filter((r) => r.topic)
    .map((r) => {
      const x = r.isCorrect ? 1 : 0;
      const attempts = { $ifNull: ["$attempts", 0] };
      return {
        updateOne: {
          filter: { ...owner, topic: topicKey(r.topic) },
          upsert: true,
          // Pipeline update: the EMA is computed from the stored values in one atomic step.
          update: [
            {
              $set: {
                subject: r.subject ? String(r.subject) : { $ifNull: ["$subject", ""] },
                chapter_id: r.chapterId ? new mongoose.Types.ObjectId(String(r.chapterId)) : "$chapter_id",
                mastery: {
                  $cond: [
                    { $gt: [attempts, 0] },
                    { $round: [{ $add: [{ $multiply: [{ $ifNull: ["$mastery", 0] }, 1 - ALPHA] }, ALPHA * x] }, 4] },
                    x,
                  ],
                },
                attempts: { $add: [attempts, 1] },
                correct: { $add: [{ $ifNull: ["$correct", 0] }, x] },
                last_attempt_at: "$$NOW",
                created_at: { $ifNull: ["$created_at", "$$NOW"] },
                updated_at: "$$NOW",
              },
            },
          ],
        },
      };
    });
  if (ops.length) await TopicMastery.bulkWrite(ops, { ordered: false });
}

// Per-chapter accuracy from the user's recent completed assessments.
async function assessmentTopics(userId) {
  const rows = await Assessment.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(String(userId)), status: "completed" } },
    { $sort: { updatedAt: -1 } },
    { $limit: 20 },
    { $unwind: "$answers" },
    { $match: { "answers.skipped": { $ne: true } } },
    {
      $group: {
        _id: { subject: "$answers.subject", chapter: "$answers.chapter" },
        attempts: { $sum: 1 },
        correct: { $sum: { $cond: ["$answers.isCorrect", 1, 0] } },
      },
    },
  ]);
  return rows.map((r) => ({
    topic: topicKey(r._id.chapter),
    label: r._id.chapter,
    subject: r._id.subject || "",
    attempts: r.attempts,
    correct: r.correct,
    mastery: r.attempts ? Number((r.correct / r.attempts).toFixed(4)) : 0,
    source: "assessment",
  }));
}

/** GET /api/weak-topics/me */
export async function getWeakTopics(owner, { skip = 0, limit = 20 } = {}) {
  const [stored, fromAssessments] = await Promise.all([
    TopicMastery.find(owner).sort({ mastery: 1 }).limit(500).lean(),
    assessmentTopics(owner.user_id),
  ]);

  // Merge by topic: practice data (topic_mastery) and assessments are combined by attempts.
  const merged = new Map();
  for (const row of stored) {
    merged.set(row.topic, {
      topic: row.topic,
      label: row.topic,
      subject: row.subject || "",
      chapter_id: row.chapter_id ? String(row.chapter_id) : null,
      attempts: row.attempts,
      correct: row.correct,
      mastery: row.mastery,
      last_attempt_at: row.last_attempt_at || null,
      source: "practice",
    });
  }
  for (const row of fromAssessments) {
    const prev = merged.get(row.topic);
    if (!prev) {
      merged.set(row.topic, { ...row, chapter_id: null, last_attempt_at: null });
      continue;
    }
    const attempts = prev.attempts + row.attempts;
    merged.set(row.topic, {
      ...prev,
      label: row.label || prev.label,
      subject: prev.subject || row.subject,
      attempts,
      correct: prev.correct + row.correct,
      mastery: Number(((prev.mastery * prev.attempts + row.mastery * row.attempts) / attempts).toFixed(4)),
      source: "practice+assessment",
    });
  }

  const weak = [...merged.values()].filter(isWeak).sort((a, b) => a.mastery - b.mastery);
  const page = weak.slice(skip, skip + limit);

  // Suggest a video to re-watch for topics tied to a known chapter.
  for (const item of page) {
    item.mastery_percent = Math.round(item.mastery * 100);
    item.recommended_video_id = null;
    if (item.chapter_id) {
      const ids = await chapterVideoIds(item.chapter_id);
      item.recommended_video_id = ids[0] ? String(ids[0]) : null;
    }
  }
  return { total: weak.length, items: page, thresholds: { min_attempts: MIN_ATTEMPTS, weak_below: WEAK_BELOW } };
}
