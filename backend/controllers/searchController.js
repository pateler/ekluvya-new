// new file (F16). Search. "Continue watching" is GET /api/progress/continue (F1).
import { handle } from "../lib/featureHandler.js";
import { pageParams } from "../lib/queryUtils.js";
import { search } from "../services/searchService.js";

export const searchAll = handle(async (req) => {
  const { page, limit, skip } = pageParams(req.query, { defaultLimit: 10, maxLimit: 50 });
  const results = await search({ q: req.query.q, type: req.query.type, skip, limit });
  return { data: { q: req.query.q, page, limit, ...results } };
});
