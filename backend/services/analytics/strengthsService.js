// Top topics and revision topics from TopicMastery rows ({ topic, subject, attempts, mastery 0..1 }) and exam results
// ({ subject, chapter, percent }). Needs MIN_ATTEMPTS attempts before a topic counts (same rule as weak topics).
import { masteryRules } from "../../config/teacherRules.js";
import { mean, round } from "./scoreService.js";

export const MIN_ATTEMPTS = 3;

export function strengthsAndRevision(topics, exams = [], { limit = 5 } = {}) {
  const { strong_from, developing_from } = masteryRules();
  const own = topics.filter((t) => t.attempts >= MIN_ATTEMPTS).map((t) => ({ title: t.topic, subject: t.subject || "", score: Math.round(t.mastery * 100) }));
  const byChapter = new Map();
  for (const e of exams) if (e.chapter) byChapter.set(e.chapter, { subject: e.subject || "", list: [...(byChapter.get(e.chapter)?.list ?? []), e.percent] });
  const fromExams = [...byChapter].map(([title, v]) => ({ title, subject: v.subject, score: round(mean(v.list)) }));
  const seen = new Set(own.map((t) => t.title));
  const all = [...own, ...fromExams.filter((t) => !seen.has(t.title))];
  return {
    strengths: all.filter((t) => t.score >= strong_from * 100).sort((a, b) => b.score - a.score).slice(0, limit),
    revision: all.filter((t) => t.score < developing_from * 100).sort((a, b) => a.score - b.score).slice(0, limit),
  };
}
