// new file (F8). Doubts Q&A for old-site chapters / videos on the mirrored Doubt
// model (doubts): chapterId = old `chapters` id, lessonId = video id, contentType "episode",
// profileId = the asking profile. Answers and upvotes live on the doubt document (D4: no
// DoubtAnswer / DoubtVote models). Text passes services/moderationService.moderateText:
// rejected -> 422, pending (abuse / links) -> stored but only visible to its author until a moderator
// approves it. Authors are shown by first name only.
import mongoose from "mongoose";
import User from "../models/User.js";
import { Doubt } from "../models/Learning.js";
import { httpError } from "../lib/featureHandler.js";
import { moderateText } from "./moderationService.js";
import { getUserRole } from "../lib/roles.js";

const { ObjectId } = mongoose.Types;
const STAFF = new Set(["teacher", "admin"]);

const firstNames = async (ids) => {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map();
  const users = await User.find({ _id: { $in: unique } }).select("first_name name").lean();
  return new Map(users.map((u) => [String(u._id), (u.first_name || String(u.name || "").split(" ")[0] || "Learner").trim()]));
};

const view = (doubt, names, me) => ({
  id: String(doubt._id),
  chapter_id: String(doubt.chapterId),
  video_id: doubt.lessonId ? String(doubt.lessonId) : null,
  title: doubt.title,
  body: doubt.body,
  author_name: names.get(String(doubt.authorId)) || "Learner",
  is_mine: String(doubt.authorId) === String(me),
  moderation_status: doubt.moderationStatus,
  upvote_count: doubt.upvotes?.length || 0,
  upvoted: (doubt.upvotes || []).some((u) => String(u) === String(me)),
  answers: (doubt.answers || []).map((a) => ({
    id: String(a._id),
    body: a.body,
    author_name: names.get(String(a.authorId)) || "Learner",
    role: a.role,
    is_teacher_verified: Boolean(a.isTeacherVerified),
    created_at: a.createdAt,
  })),
  created_at: doubt.createdAt,
});

/** GET /api/doubts?chapter_id=&video_id= */
export async function listDoubts(owner, { chapterId, videoId, answerStatus, moderationStatus, skip, limit }) {
  const filter = {
    ...(chapterId ? { chapterId } : {}),
    ...(videoId ? { lessonId: videoId } : {}),
    ...(moderationStatus
      ? { moderationStatus }
      : { $or: [{ moderationStatus: "approved" }, { authorId: owner.user_id }] }),
    ...(answerStatus === "open" ? { "answers.isTeacherVerified": { $ne: true } } : {}),
    ...(answerStatus === "answered" ? { "answers.isTeacherVerified": true } : {}),
  };
  const [rows, total] = await Promise.all([
    Doubt.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Doubt.countDocuments(filter),
  ]);
  const names = await firstNames(rows.flatMap((d) => [d.authorId, ...(d.answers || []).map((a) => a.authorId)]));
  return { total, items: rows.map((d) => view(d, names, owner.user_id)) };
}

export async function createDoubt(owner, { chapter_id, video_id, title, body }) {
  const verdict = moderateText(`${title}\n${body}`);
  if (verdict.status === "rejected") throw httpError("This question can't be posted. Please keep it about your studies.");
  const doubt = await Doubt.create({
    chapterId: chapter_id,
    lessonId: video_id || undefined,
    contentType: "episode",
    authorId: owner.user_id,
    profileId: owner.profile_id || undefined,
    title,
    body,
    moderationStatus: verdict.status === "approved" ? "approved" : "pending",
    moderationReason: verdict.reason,
    upvoteCount: 0,
  });
  const names = await firstNames([doubt.authorId]);
  return view(doubt.toObject(), names, owner.user_id);
}

export async function answerDoubt(user, doubtId, body) {
  const role = getUserRole(user);
  const isStaff = STAFF.has(role);
  if (!isStaff && moderateText(body).status !== "approved") {
    throw httpError("This answer can't be posted. Please keep it about the question.");
  }
  const answer = {
    _id: new ObjectId(),
    authorId: user._id,
    role,
    body,
    isTeacherVerified: isStaff,
    upvotes: [],
    createdAt: new Date(),
    ...(isStaff ? { verifiedBy: user._id, verifiedAt: new Date() } : {}),
  };
  // Answers are only allowed on visible doubts (approved, or the author's own).
  const doubt = await Doubt.findOneAndUpdate(
    { _id: doubtId, $or: [{ moderationStatus: "approved" }, { authorId: user._id }] },
    { $push: { answers: answer } },
    { new: true },
  ).lean();
  if (!doubt) throw httpError("Doubt not found", 404);
  const names = await firstNames([doubt.authorId, ...doubt.answers.map((a) => a.authorId)]);
  return view(doubt, names, user._id);
}

/** Toggles the caller's upvote atomically. */
export async function toggleUpvote(userId, doubtId) {
  const uid = new ObjectId(String(userId));
  const visible = { _id: new ObjectId(String(doubtId)), moderationStatus: "approved" };
  const recount = { $set: { upvoteCount: { $size: "$upvotes" } } };
  let doubt = await Doubt.findOneAndUpdate(
    { ...visible, upvotes: uid },
    [{ $set: { upvotes: { $setDifference: ["$upvotes", [uid]] } } }, recount],
    { new: true, projection: { upvotes: 1 }, updatePipeline: true },
  ).lean();
  let upvoted = false;
  if (!doubt) {
    doubt = await Doubt.findOneAndUpdate(
      visible,
      [{ $set: { upvotes: { $setUnion: [{ $ifNull: ["$upvotes", []] }, [uid]] } } }, recount],
      { new: true, projection: { upvotes: 1 }, updatePipeline: true },
    ).lean();
    upvoted = true;
  }
  if (!doubt) throw httpError("Doubt not found", 404);
  return { upvoted, upvote_count: doubt.upvotes.length };
}

/** Teacher: mark one answer as verified. */
export async function verifyAnswer(teacherId, doubtId, answerId) {
  const result = await Doubt.updateOne(
    { _id: doubtId, "answers._id": answerId },
    {
      $set: {
        "answers.$.isTeacherVerified": true,
        "answers.$.verifiedBy": teacherId,
        "answers.$.verifiedAt": new Date(),
      },
    },
  );
  if (!result.matchedCount) throw httpError("Answer not found", 404);
  return { doubt_id: String(doubtId), answer_id: String(answerId), is_teacher_verified: true };
}

/** Admin: approve or flag a doubt. */
export async function moderateDoubt(adminId, doubtId, { status, reason }) {
  const result = await Doubt.updateOne(
    { _id: doubtId },
    { $set: { moderationStatus: status, moderationReason: reason || undefined, moderatedBy: adminId, moderatedAt: new Date() } },
  );
  if (!result.matchedCount) throw httpError("Doubt not found", 404);
  return { doubt_id: String(doubtId), moderation_status: status };
}
