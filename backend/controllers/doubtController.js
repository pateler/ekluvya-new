// new file (F8). Doubts Q&A.
import { handle, httpError } from "../lib/featureHandler.js";
import { getUserRole } from "../lib/roles.js";
import { pageMeta, pageParams } from "../lib/queryUtils.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import {
  answerDoubt,
  createDoubt,
  listDoubts,
  moderateDoubt,
  toggleUpvote,
  verifyAnswer,
} from "../services/doubtService.js";

export const list = handle(async (req) => {
  const paging = pageParams(req.query);
  const role = getUserRole(req.user);
  const staff = role === "teacher" || role === "admin";
  if (!staff && !req.query.chapter_id && !req.query.video_id) throw httpError("chapter_id or video_id is required");
  const { items, total } = await listDoubts(ownerFilter(req), {
    chapterId: req.query.chapter_id,
    videoId: req.query.video_id,
    answerStatus: staff ? req.query.status : undefined,
    // Pending (unmoderated) doubts are visible to admins only.
    moderationStatus: role === "admin" ? req.query.moderation_status : undefined,
    ...paging,
  });
  return { data: { items, pagination: pageMeta(paging, total) } };
});

export const create = handle(async (req) => ({ message: "Question posted", data: await createDoubt(ownerFilter(req), req.body) }));

export const answer = handle(async (req) => ({ message: "Answer posted", data: await answerDoubt(req.user, req.params.id, req.body.body) }));

export const upvote = handle(async (req) => ({ data: await toggleUpvote(req.user._id, req.params.id) }));

export const verify = handle(async (req) => ({
  message: "Answer verified",
  data: await verifyAnswer(req.user._id, req.params.id, req.body.answer_id),
}));

export const moderate = handle(async (req) => ({ message: "Doubt moderated", data: await moderateDoubt(req.user._id, req.params.id, req.body) }));
