// The parent's weekly summary, built from the F14 digest and the dashboard figures.
// The wording starts as a template over real numbers. A live AI provider (production only) may rephrase it;
// the rephrasing is rejected if it adds any number or trips a safety check. The child's name is never sent.
import ParentAiSummary from "../models/ParentAiSummary.js";
import { istDay } from "../lib/istDay.js";
import { isProviderMock } from "../lib/providerMode.js";
import { isProductionDeploy } from "../lib/safety.js";
import { generateText } from "./aiProvider.js";
import { checkChildSafety, moderateText } from "./moderationService.js";
import { buildParentDashboard, mondayOf } from "./parentDashboardService.js";
import { buildWeeklyDigest } from "./weeklyDigestService.js";

const KEYS = ["week", "improved", "attention", "help"];

const duration = (minutes, hi) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return hi ? `${m} मिनट` : `${m} min`;
  return hi ? `${h} घंटे ${m} मिनट` : `${h} h ${m} min`;
};

export function templateSections({ digest, board }, lang) {
  const hi = lang === "hi";
  const say = (en, h) => (hi ? h : en);
  const name = "{child}";
  const days = digest.minutes_by_day.filter((d) => d.minutes > 0).length;
  const trend = board.results.trend.filter((t) => t.average !== null);
  const strong = board.performance.strengths.slice(0, 2).join(", ");
  const weak = board.performance.needs_revision.slice(0, 3).join(", ");
  const time = board.performance.study_time;
  const clock = (h) => `${h % 12 || 12} ${h % 24 < 12 ? "am" : "pm"}`;

  const week = say(
    `${name} studied on ${days} of the last 7 days: ${duration(digest.watch_minutes, hi)} in total, ${digest.videos_watched} videos watched and ${digest.videos_completed} finished.`,
    `${name} ने पिछले 7 दिनों में से ${days} दिन पढ़ाई की: कुल ${duration(digest.watch_minutes, hi)}, ${digest.videos_watched} वीडियो देखे और ${digest.videos_completed} पूरे किए।`,
  );
  const improved = [
    trend.length > 1 && trend.at(-1).average > trend[0].average
      ? say(`Average exam score rose from ${trend[0].average}% to ${trend.at(-1).average}%.`, `औसत परीक्षा अंक ${trend[0].average}% से बढ़कर ${trend.at(-1).average}% हुआ।`)
      : null,
    strong ? say(`Strongest so far: ${strong}.`, `अब तक सबसे मज़बूत: ${strong}।`) : null,
  ]
    .filter(Boolean)
    .join(" ");
  const attention = weak
    ? say(`Worth revising: ${weak}.`, `दोहराने लायक: ${weak}।`)
    : say("Nothing stands out as needing attention this week.", "इस सप्ताह किसी चीज़ पर विशेष ध्यान की ज़रूरत नहीं दिखती।");
  const help = [
    weak
      ? say(`Ask ${name} to explain one example from ${board.performance.needs_revision[0]} out loud.`, `${name} से ${board.performance.needs_revision[0]} का एक उदाहरण बोलकर समझाने को कहें।`)
      : say(`Ask ${name} what was learnt this week.`, `${name} से पूछें कि इस सप्ताह क्या सीखा।`),
    time ? say(`The usual study time is ${clock(time.from_hour)} to ${clock(time.to_hour)}.`, `पढ़ाई का सामान्य समय ${clock(time.from_hour)} से ${clock(time.to_hour)} है।`) : null,
  ]
    .filter(Boolean)
    .join(" ");

  return {
    week,
    improved: improved || say("No clear change yet compared with earlier weeks.", "पिछले सप्ताहों की तुलना में अभी कोई स्पष्ट बदलाव नहीं।"),
    attention,
    help,
  };
}

const numbersIn = (text) => String(text).match(/\d+/g) ?? [];

/** The model's JSON, or null unless it has the four sections, only known numbers and safe text. */
export function acceptRephrasing(raw, template) {
  let parsed;
  try {
    parsed = JSON.parse(String(raw).replace(/^[^{]*|[^}]*$/g, ""));
  } catch {
    return null;
  }
  const allowed = new Set(KEYS.flatMap((k) => numbersIn(template[k])));
  const ok = KEYS.every(
    (k) =>
      typeof parsed?.[k] === "string" &&
      parsed[k].trim() &&
      parsed[k].length <= 600 &&
      numbersIn(parsed[k]).every((n) => allowed.has(n)) &&
      checkChildSafety(parsed[k]).allowed &&
      moderateText(parsed[k]).status === "approved",
  );
  return ok ? Object.fromEntries(KEYS.map((k) => [k, parsed[k].trim()])) : null;
}

async function rephrase(template, lang) {
  if (!isProductionDeploy() || isProviderMock("ai")) return null;
  try {
    const { text } = await generateText({
      prompt: `Rewrite these four notes for a parent in warm, plain ${lang === "hi" ? "Hindi" : "English"}. Keep {child} as written. Do not add facts or numbers. Reply with JSON only, same keys.\n${JSON.stringify(template)}`,
    });
    return acceptRephrasing(text, template);
  } catch (error) {
    console.warn("[parent-summary] rephrase failed:", error.message);
    return null;
  }
}

/** { summary: {...} } or { summary: null } when there is no activity to summarise. */
export async function getParentSummary(student, lang = "en", now = new Date()) {
  const week = mondayOf(istDay(now));
  const filter = { student_id: student._id, week, language: lang };
  let cached = await ParentAiSummary.findOne(filter).lean();
  if (!cached) {
    const [digest, board] = await Promise.all([buildWeeklyDigest(student, now), buildParentDashboard(student, now)]);
    if (!digest.videos_watched && !digest.quick_checks_answered && !board.results.trend.at(-1).results) return { summary: null };
    const template = templateSections({ digest, board }, lang);
    const rewritten = await rephrase(template, lang);
    const name = student.first_name || (lang === "hi" ? "आपका बच्चा" : "Your child");
    const named = Object.fromEntries(KEYS.map((k) => [k, (rewritten ?? template)[k].replaceAll("{child}", name)]));
    const based_on = ["activity_7_days", ...(board.results.exams.length ? ["exam_results", "score_trend"] : []), ...(board.progress.chapters.length ? ["chapter_progress"] : [])];
    cached = await ParentAiSummary.findOneAndUpdate(
      filter,
      { $setOnInsert: { ...filter, sections: named, based_on, source: rewritten ? "ai" : "template", generated_at: now } },
      { upsert: true, returnDocument: "after", lean: true },
    );
  }
  return {
    summary: {
      week: cached.week,
      language: cached.language,
      sections: Object.fromEntries(KEYS.map((k) => [k, cached.sections[k]])),
      based_on: cached.based_on,
      generated_at: cached.generated_at,
    },
  };
}
