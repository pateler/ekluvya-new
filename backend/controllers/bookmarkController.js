// new file (F7). Bookmarks / My list.
import { handle } from "../lib/featureHandler.js";
import { pageMeta, pageParams } from "../lib/queryUtils.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import { listBookmarks, toggleBookmark } from "../services/bookmarkService.js";

export const list = handle(async (req) => {
  const paging = pageParams(req.query);
  const { items, total } = await listBookmarks(ownerFilter(req), { kind: req.query.kind, ...paging });
  return { data: { items, pagination: pageMeta(paging, total) } };
});

export const toggle = handle(async (req) => {
  const data = await toggleBookmark(ownerFilter(req), req.body);
  return { message: data.bookmarked ? "Added to My list" : "Removed from My list", data };
});
