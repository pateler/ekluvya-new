// Subject and chapter progress plus the mastery label. Thresholds: config/teacherRules.js masteryRules().
import { masteryRules } from "../../config/teacherRules.js";
import { mean, round } from "./scoreService.js";

/** ratio 0..1 -> "strong" | "developing" | "needs_work" | null (no evidence). */
export function masteryLabel(ratio, rules = masteryRules()) {
  if (ratio === null || ratio === undefined || Number.isNaN(ratio)) return null;
  return ratio >= rules.strong_from ? "strong" : ratio >= rules.developing_from ? "developing" : "needs_work";
}

/** Mastery ratio of a chapter: TopicMastery values first (0..1), else exam percentages (0..100); null without evidence. */
export function chapterMasteryRatio({ topics = [], examPercents = [] }) {
  if (topics.length) return mean(topics.map((t) => t.mastery));
  if (examPercents.length) return mean(examPercents) / 100;
  return null;
}

export const clampPercent = (n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));

/** chapters: [{ subject, percent }] -> [{ name, percent, chapters }] */
export function subjectProgress(chapters) {
  const by = new Map();
  for (const c of chapters) if (c.subject) by.set(c.subject, [...(by.get(c.subject) ?? []), c.percent]);
  return [...by].map(([name, list]) => ({ name, percent: round(mean(list)), chapters: list.length }));
}
