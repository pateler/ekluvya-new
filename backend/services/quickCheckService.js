// new file (F4). Quick checks inside / after old-site videos.
// Uses the mirrored QuickCheck model (quickchecks) with lessonId = the video id and
// contentType "episode"; attempts go to Attempt (attempts, mode "quick_check") with the F4
// extension fields, so no QuickCheckAttempt model is needed (D4).
// The answer key never leaves the server before an attempt.
import mongoose from "mongoose";
import { Attempt, QuickCheck } from "../models/Learning.js";
import { httpError } from "../lib/featureHandler.js";
import { recordActivity } from "./gamificationService.js";
import { resolveVideo } from "./progressService.js";
import { recordResults } from "./weakTopicService.js";

const PUBLIC_FIELDS = "lessonId contentType triggerType triggerSec prompt options chapterSlug topicTags";

const normalize = (value) => String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();

// Pure: is `selected` the right answer? Numbers compare numerically ("0.50" == "0.5").
export function gradeAnswer(correctAnswer, selected) {
  const a = normalize(correctAnswer);
  const b = normalize(selected);
  if (!a || !b) return false;
  const na = Number(a);
  const nb = Number(b);
  if (a !== "" && b !== "" && Number.isFinite(na) && Number.isFinite(nb)) {
    return Math.abs(na - nb) <= 1e-9 * Math.max(1, Math.abs(na));
  }
  return a === b;
}

export async function listForVideo(videoId) {
  return QuickCheck.find({ lessonId: videoId, isArchived: { $ne: true } })
    .select(PUBLIC_FIELDS)
    .sort({ triggerSec: 1 })
    .limit(50)
    .lean();
}

/**
 * POST /api/quick-checks/:id/attempt
 * @returns {Promise<{ is_correct, correct_answer, explanation, xp_awarded, first_correct }>}
 */
export async function submitAttempt(owner, quickCheckId, selected) {
  const qc = await QuickCheck.findOne({ _id: quickCheckId, isArchived: { $ne: true } }).lean();
  if (!qc) throw httpError("Quick check not found", 404);

  const isCorrect = gradeAnswer(qc.correctAnswer, selected);
  const ownerQuery = { userId: owner.user_id, profileId: owner.profile_id };
  const alreadyCorrect = isCorrect && (await Attempt.exists({ ...ownerQuery, quickCheckId: qc._id, score: 100 }));
  const topics = qc.topicTags?.length ? qc.topicTags : [qc.chapterSlug || "concept-check"];

  await Attempt.create({
    ...ownerQuery,
    mode: "quick_check",
    quickCheckId: qc._id,
    lessonId: qc.lessonId,
    contentType: qc.contentType || "lesson",
    chapterSlug: qc.chapterSlug,
    topicTags: qc.topicTags,
    answers: [{ questionId: String(qc._id), selected: String(selected), isCorrect }],
    score: isCorrect ? 100 : 0,
    weakTopics: isCorrect ? [] : topics,
  });

  const video = qc.contentType === "episode" ? await resolveVideo(qc.lessonId) : null;
  await recordResults(
    owner,
    topics.map((topic) => ({ topic, chapterId: video?.chapterId, isCorrect })),
  );
  const firstCorrect = isCorrect && !alreadyCorrect;
  const { stat } = await recordActivity(owner, { checksAnswered: 1, checksCorrect: firstCorrect ? 1 : 0 });

  return {
    is_correct: isCorrect,
    correct_answer: qc.correctAnswer,
    explanation: qc.explanation,
    first_correct: firstCorrect,
    xp: stat.xp,
  };
}

// Teacher / admin authoring ------------------------------------------------------------

export async function createQuickCheck(authorId, body) {
  const video = await resolveVideo(body.video_id);
  if (!video) throw httpError("Video not found", 404);
  const doc = await QuickCheck.create({
    lessonId: video.videoId,
    contentType: "episode",
    triggerType: body.trigger_type,
    triggerSec: body.trigger_sec,
    prompt: body.prompt,
    options: body.options,
    correctAnswer: body.correct_answer,
    explanation: body.explanation,
    chapterSlug: body.chapter_slug,
    topicTags: body.topic_tags,
    createdBy: authorId,
  });
  return doc.toObject();
}

export async function updateQuickCheck(authorId, id, body, ownerOnly = false) {
  const map = {
    trigger_type: "triggerType",
    trigger_sec: "triggerSec",
    prompt: "prompt",
    options: "options",
    correct_answer: "correctAnswer",
    explanation: "explanation",
    chapter_slug: "chapterSlug",
    topic_tags: "topicTags",
  };
  const $set = { updatedBy: authorId };
  for (const [from, to] of Object.entries(map)) if (body[from] !== undefined) $set[to] = body[from];
  const doc = await QuickCheck.findOneAndUpdate({ _id: id, isArchived: { $ne: true }, ...(ownerOnly ? { createdBy: authorId } : {}) }, { $set }, { new: true, runValidators: true }).lean();
  if (!doc) throw httpError("Quick check not found", 404);
  return doc;
}

// Archived, not deleted: past attempts keep pointing at it.
export async function archiveQuickCheck(authorId, id, ownerOnly = false) {
  const result = await QuickCheck.updateOne(
    { _id: new mongoose.Types.ObjectId(String(id)), isArchived: { $ne: true }, ...(ownerOnly ? { createdBy: authorId } : {}) },
    { $set: { isArchived: true, updatedBy: authorId } },
  );
  if (!result.matchedCount) throw httpError("Quick check not found", 404);
  return { id: String(id), archived: true };
}
