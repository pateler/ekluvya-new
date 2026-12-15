// new file (F4). Quick checks.
import { handle } from "../lib/featureHandler.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import { getUserRole } from "../lib/roles.js";
import {
  archiveQuickCheck,
  createQuickCheck,
  listForVideo,
  submitAttempt,
  updateQuickCheck,
} from "../services/quickCheckService.js";

export const listByVideo = handle(async (req) => ({ data: { quick_checks: await listForVideo(req.params.videoId) } }));

export const attempt = handle(async (req) => ({
  message: "Answer recorded",
  data: await submitAttempt(ownerFilter(req), req.params.id, req.body.selected_answer),
}));

export const create = handle(async (req) => ({ message: "Quick check created", data: await createQuickCheck(req.user._id, req.body) }));

export const update = handle(async (req) => ({ message: "Quick check updated", data: await updateQuickCheck(req.user._id, req.params.id, req.body, getUserRole(req.user) === "teacher") }));

export const remove = handle(async (req) => ({ message: "Quick check archived", data: await archiveQuickCheck(req.user._id, req.params.id, getUserRole(req.user) === "teacher") }));
