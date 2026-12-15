// new file (F1). Progress tracking & resume. Owner = signed-in user + profile
// (middleware/anyAuth.js learnerAuth); responses use the old sendRsp envelope.
import { handle } from "../lib/featureHandler.js";
import { pageMeta, pageParams } from "../lib/queryUtils.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import { getChapterProgress, getContinue, saveVideoProgress } from "../services/progressService.js";

export const saveVideo = handle(async (req) => ({
  message: "Progress saved",
  data: await saveVideoProgress(ownerFilter(req), req.params.videoId, {
    positionSec: req.body.position,
    durationSec: req.body.duration,
  }),
}));

export const chapterProgress = handle(async (req) => ({
  data: await getChapterProgress(ownerFilter(req), req.params.chapterId),
}));

export const continueWatching = handle(async (req) => {
  const paging = pageParams(req.query, { defaultLimit: 10 });
  const { items, total } = await getContinue(ownerFilter(req), paging);
  return { data: { items, pagination: pageMeta(paging, total) } };
});
