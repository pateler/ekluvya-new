// new file (F5). Smart revision flashcards with SM-2 (lib/sm2.js), on the mirrored
// Flashcard model (flashcards). Two kinds of rows:
//   template: no userId, chapterSlug = old chapter slug, approvalStatus pending_review | approved,
//             generatedBy ai | rules | teacher. Learners never see pending templates.
//   learner card: userId + profileId, templateId -> the template it was copied from, SM-2 state.
// A learner's deck is filled from approved templates of the chapters they have been watching.
import Chapter from "../models/Chapter.js";
import ChapterProgress from "../models/ChapterProgress.js";
import { Flashcard } from "../models/Learning.js";
import { httpError } from "../lib/featureHandler.js";
import { sm2 } from "../lib/sm2.js";
import { generateText } from "./aiProvider.js";

const DECK_FILL_LIMIT = 20;
const cardView = (c) => ({
  id: String(c._id),
  chapter_slug: c.chapterSlug,
  front: c.front,
  back: c.back,
  next_review_at: c.nextReviewAt,
  interval_days: c.intervalDays,
  repetitions: c.repetitions || 0,
});

const ownerQuery = (owner) => ({ userId: owner.user_id, profileId: owner.profile_id || null });

// Copies approved templates of recently watched chapters into the learner's deck (once each).
async function fillDeck(owner) {
  const recent = await ChapterProgress.find({ user_id: owner.user_id, profile_id: owner.profile_id, content_type: "episode" })
    .sort({ last_watched_at: -1 })
    .limit(5)
    .select("chapter_id")
    .lean();
  if (!recent.length) return 0;
  const chapters = await Chapter.find({ _id: { $in: recent.map((r) => r.chapter_id) } }).select("slug").lean();
  const templates = await Flashcard.find({
    userId: { $exists: false },
    approvalStatus: "approved",
    chapterSlug: { $in: chapters.map((c) => c.slug) },
  })
    .limit(DECK_FILL_LIMIT * 2)
    .lean();
  if (!templates.length) return 0;
  const have = new Set(
    (await Flashcard.find({ ...ownerQuery(owner), templateId: { $in: templates.map((t) => t._id) } }).select("templateId").lean()).map(
      (c) => String(c.templateId),
    ),
  );
  const fresh = templates.filter((t) => !have.has(String(t._id))).slice(0, DECK_FILL_LIMIT);
  if (!fresh.length) return 0;
  await Flashcard.insertMany(
    fresh.map((t) => ({
      ...ownerQuery(owner),
      chapterSlug: t.chapterSlug,
      front: t.front,
      back: t.back,
      sourceType: t.sourceType || "summary",
      templateId: t._id,
      nextReviewAt: new Date(),
      repetitions: 0,
      lapses: 0,
    })),
  );
  return fresh.length;
}

/** GET /api/flashcards/today: due cards, oldest first. */
export async function getToday(owner, { limit = 20 } = {}) {
  const due = { ...ownerQuery(owner), nextReviewAt: { $lte: new Date() } };
  let cards = await Flashcard.find(due).sort({ nextReviewAt: 1 }).limit(limit).lean();
  if (!cards.length && (await fillDeck(owner))) {
    cards = await Flashcard.find(due).sort({ nextReviewAt: 1 }).limit(limit).lean();
  }
  const [dueTotal, deckTotal] = await Promise.all([Flashcard.countDocuments(due), Flashcard.countDocuments(ownerQuery(owner))]);
  return { cards: cards.map(cardView), due_total: dueTotal, deck_total: deckTotal };
}

/** POST /api/flashcards/:id/review { grade 0-5 } */
export async function reviewCard(owner, cardId, grade) {
  const card = await Flashcard.findOne({ _id: cardId, ...ownerQuery(owner) });
  if (!card) throw httpError("Flashcard not found", 404);
  Object.assign(card, sm2(card, grade));
  await card.save();
  return cardView(card);
}

// Pure: parses a model reply into at most `max` { front, back } cards.
export function parseGeneratedCards(text, max = 10) {
  const raw = String(text || "");
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start < 0 || end <= start) return [];
  try {
    return JSON.parse(raw.slice(start, end + 1))
      .filter((c) => c && typeof c.front === "string" && typeof c.back === "string")
      .map((c) => ({ front: c.front.trim().slice(0, 300), back: c.back.trim().slice(0, 600) }))
      .filter((c) => c.front && c.back)
      .slice(0, max);
  } catch {
    return [];
  }
}

/** POST /api/flashcards/generate/:chapterId (admin): templates land as pending_review. */
export async function generateForChapter(adminId, chapterId, { count = 8 } = {}) {
  const chapter = await Chapter.findById(chapterId).select("title slug description").lean();
  if (!chapter) throw httpError("Chapter not found", 404);
  const prompt = [
    `Create ${count} revision flashcards for the Indian school chapter "${chapter.title}".`,
    chapter.description ? `Chapter description: ${String(chapter.description).slice(0, 1500)}` : "",
    'Reply with only a JSON array: [{"front": "question", "back": "short answer"}]. Keep each answer under 40 words.',
  ].join("\n");
  const out = await generateText({ prompt, maxTokens: 1200, json: true });
  const cards = parseGeneratedCards(out.text, count);
  if (!cards.length) throw httpError("The AI did not return usable cards. Try again.", 502);
  const docs = await Flashcard.insertMany(
    cards.map((c) => ({
      chapterSlug: chapter.slug,
      front: c.front,
      back: c.back,
      sourceType: "summary",
      approvalStatus: "pending_review",
      generatedBy: out.provider === "sandbox" ? "rules" : "ai",
    })),
  );
  return { chapter_id: String(chapter._id), created: docs.length, status: "pending_review", generated_by: adminId ? "admin" : "system" };
}

/** PUT /api/flashcards/templates/:id/review (admin): approve or reject a template. */
export async function reviewTemplate(id, status) {
  const doc = await Flashcard.findOneAndUpdate(
    { _id: id, userId: { $exists: false } },
    { $set: { approvalStatus: status } },
    { new: true },
  ).lean();
  if (!doc) throw httpError("Template not found", 404);
  return { id: String(doc._id), approval_status: doc.approvalStatus };
}

/** GET /api/flashcards/templates?status=&chapter_slug= (admin) */
export async function listTemplates({ status = "pending_review", chapterSlug, skip = 0, limit = 20 }) {
  const filter = { userId: { $exists: false }, approvalStatus: status, ...(chapterSlug ? { chapterSlug } : {}) };
  const [items, total] = await Promise.all([
    Flashcard.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Flashcard.countDocuments(filter),
  ]);
  return { total, items: items.map((c) => ({ ...cardView(c), approval_status: c.approvalStatus, generated_by: c.generatedBy })) };
}
