// new file (F5). Flashcards & "Revise today".
import { handle } from "../lib/featureHandler.js";
import { pageMeta, pageParams } from "../lib/queryUtils.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import { generateForChapter, getToday, listTemplates, reviewCard, reviewTemplate } from "../services/flashcardService.js";

export const today = handle(async (req) => ({ data: await getToday(ownerFilter(req), { limit: Number(req.query.limit) || 20 }) }));

export const review = handle(async (req) => ({ message: "Review saved", data: await reviewCard(ownerFilter(req), req.params.id, req.body.grade) }));

export const generate = handle(async (req) => ({
  message: "Flashcards generated for review",
  data: await generateForChapter(req.user._id, req.params.chapterId, { count: req.body.count }),
}));

export const templates = handle(async (req) => {
  const paging = pageParams(req.query);
  const { items, total } = await listTemplates({ status: req.query.status, chapterSlug: req.query.chapter_slug, ...paging });
  return { data: { items, pagination: pageMeta(paging, total) } };
});

export const reviewTemplateStatus = handle(async (req) => ({
  message: "Template updated",
  data: await reviewTemplate(req.params.id, req.body.status),
}));
