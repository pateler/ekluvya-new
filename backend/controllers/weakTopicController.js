// new file (F11). Weak-topic detection.
import { handle } from "../lib/featureHandler.js";
import { pageMeta, pageParams } from "../lib/queryUtils.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import { getWeakTopics } from "../services/weakTopicService.js";

export const me = handle(async (req) => {
  const paging = pageParams(req.query);
  const { items, total, thresholds } = await getWeakTopics(ownerFilter(req), paging);
  return { data: { items, thresholds, pagination: pageMeta(paging, total) } };
});
