// new file (F12). AI chapter tutor.
import { handle } from "../lib/featureHandler.js";
import { pageMeta, pageParams } from "../lib/queryUtils.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import { askTutor, listConversations } from "../services/aiTutorService.js";

export const ask = handle(async (req) => ({ data: await askTutor(ownerFilter(req), req.body) }));

export const history = handle(async (req) => {
  const paging = pageParams(req.query);
  const { items, total } = await listConversations(ownerFilter(req), paging);
  return { data: { items, pagination: pageMeta(paging, total) } };
});
