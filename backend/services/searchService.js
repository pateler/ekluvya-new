// new file (F16). Search over old-site courses, chapters and videos.
// Default matching is a case-insensitive "contains" on titles with the user text regex-escaped and
// capped (lib/queryUtils.js). With SEARCH_USE_TEXT_INDEX=true, courses and chapters use the
// course_search_text / chapter_search_text indexes ($text, relevance order) instead; create those
// indexes first (autoIndex is off on the shared DB).
// shortcut: video titles are matched by regex only (MasterDetail has no text index); add an Atlas
// Search index if the catalogue grows past ~100k videos.
import Chapter from "../models/Chapter.js";
import Course from "../models/Course.js";
import MasterDetail from "../models/MasterDetail.js";
import { containsRegex } from "../lib/queryUtils.js";

const PUBLISHED = 3;
const useText = () => String(process.env.SEARCH_USE_TEXT_INDEX || "").toLowerCase() === "true";
const live = { is_active: { $nin: [0, false] }, is_archived: { $nin: [1, true] } };

async function find(Model, base, q, { skip, limit, select }) {
  if (useText() && Model !== MasterDetail) {
    const filter = { ...base, $text: { $search: q } };
    const [items, total] = await Promise.all([
      Model.find(filter, { score: { $meta: "textScore" } }).sort({ score: { $meta: "textScore" } }).skip(skip).limit(limit).select(select).lean(),
      Model.countDocuments(filter),
    ]);
    return { items, total };
  }
  const filter = { ...base, title: containsRegex(q) };
  const [items, total] = await Promise.all([
    Model.find(filter).sort({ title: 1 }).skip(skip).limit(limit).select(select).lean(),
    Model.countDocuments(filter),
  ]);
  return { items, total };
}

/**
 * @param {{ q: string, type?: "course"|"chapter"|"video", skip: number, limit: number }} params
 * Without `type`, returns the first page of each kind (limit applies per kind).
 */
export async function search({ q, type, skip = 0, limit = 10 }) {
  const opts = { skip, limit };
  const kinds = type ? [type] : ["course", "chapter", "video"];
  const out = {};
  await Promise.all(
    kinds.map(async (kind) => {
      if (kind === "course") {
        const { items, total } = await find(Course, live, q, { ...opts, select: "title slug description" });
        out.courses = { total, items: items.map((c) => ({ id: String(c._id), title: c.title, slug: c.slug })) };
      } else if (kind === "chapter") {
        const { items, total } = await find(Chapter, live, q, { ...opts, select: "title slug course_ids" });
        out.chapters = { total, items: items.map((c) => ({ id: String(c._id), title: c.title, slug: c.slug })) };
      } else {
        const base = { status: PUBLISHED, is_archived: { $nin: [1, true] } };
        const { items, total } = await find(MasterDetail, base, q, { ...opts, select: "title slug thumbnail_image chapter course" });
        out.videos = {
          total,
          items: items.map((v) => ({
            id: String(v._id),
            title: v.title,
            slug: v.slug,
            thumbnail_image: v.thumbnail_image || null,
            chapter_id: v.chapter ? String(v.chapter) : null,
            course_id: v.course ? String(v.course) : null,
          })),
        };
      }
    }),
  );
  return out;
}
