// Weekly "AI analysis" for a class and for one student. Every name and figure is computed from the
// dashboard payload; a live AI provider (production only) may only reword the sentences, never sees a
// name, and its text is rejected by validateSections() when it adds a number or name or puts a fall
// under "improved".
import TeacherAiSummary from "../models/TeacherAiSummary.js";
import { istDay } from "../lib/istDay.js";
import { isProviderMock } from "../lib/providerMode.js";
import { isProductionDeploy } from "../lib/safety.js";
import { generateText } from "./aiProvider.js";
import { checkChildSafety, moderateText } from "./moderationService.js";
import { mondayOf } from "./parentDashboardService.js";
import { buildClassOverview, buildStudentOverview, weakBelowScore } from "./teacherDashboardService.js";

const duration = (minutes, hi) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return hi ? `${m} मिनट` : `${m} min`;
  if (!m) return hi ? `${h} घंटे` : `${h} h`;
  return hi ? `${h} घंटे ${m} मिनट` : `${h} h ${m} min`;
};
const list = (names, hi) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} ${hi ? "और" : "and"} ${names.at(-1)}`);
const weakestOf = (student) => [...student.subjects].sort((a, b) => a.average - b.average)[0] ?? null;

// ---------------------------------------------------------------- validator

const numbersIn = (value) => String(value).match(/\d+(\.\d+)?/g) ?? [];
// "{s1}" placeholders stand for names; any other capitalised pair like "Rohan M" is a name too.
const namesIn = (value) => String(value).match(/\{s\d+\}|\b[A-Z][a-z]+ [A-Z]\b/g) ?? [];
const DECLINE = /\b(slip(ped|s)?|drop(ped|s)?|fell|fall(s|en|ing)?|declin(ed|es|e|ing)|decreas(ed|es|e|ing)|went down|worse|lower(ed)?)\b|गिर|घट|कम हु/i;

/**
 * `source` is the template (the only facts allowed). Returns the problems found ([] = acceptable).
 * Sections are strings or string arrays; the "improved" section may never describe a fall.
 */
export function validateSections(candidate, source) {
  const problems = [];
  const flat = (v) => (Array.isArray(v) ? v : [v]);
  const all = Object.values(source).flatMap(flat);
  const numbers = new Set(all.flatMap(numbersIn));
  const names = new Set(all.flatMap(namesIn));
  for (const key of Object.keys(source)) {
    const value = candidate?.[key];
    const items = flat(value);
    if (Array.isArray(source[key]) !== Array.isArray(value) || items.some((t) => typeof t !== "string" || !t.trim() || t.length > 600)) {
      problems.push(`${key}: missing or malformed`);
      continue;
    }
    for (const item of items) {
      if (numbersIn(item).some((n) => !numbers.has(n))) problems.push(`${key}: number not in the data`);
      if (namesIn(item).some((n) => !names.has(n))) problems.push(`${key}: name not in the data`);
      if (key === "improved") {
        const range = item.match(/(\d+(?:\.\d+)?)%?\s*(?:to|से)\s*(\d+(?:\.\d+)?)/);
        if (DECLINE.test(item) || (range && Number(range[2]) < Number(range[1]))) problems.push("improved: describes a fall");
      }
      if (!checkChildSafety(item).allowed || moderateText(item).status !== "approved") problems.push(`${key}: unsafe text`);
    }
  }
  return problems;
}

/** Live rewording (production only). Names are swapped for {sN} before the text leaves the server. */
async function reword(sections, names, lang) {
  if (!isProductionDeploy() || isProviderMock("ai")) return null;
  const ordered = [...names].sort((a, b) => b.length - a.length);
  const hide = (t) => ordered.reduce((out, n, i) => out.replaceAll(n, `{s${i + 1}}`), t);
  const show = (t) => ordered.reduce((out, n, i) => out.replaceAll(`{s${i + 1}}`, n), t);
  const map = (obj, fn) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, Array.isArray(v) ? v.map(fn) : fn(v)]));
  const masked = map(sections, hide);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const { text } = await generateText({
        prompt: `Rewrite these notes for a school teacher in clear, neutral ${lang === "hi" ? "Hindi" : "English"}. Keep placeholders like {s1} as written. Do not add facts, names or numbers. Reply with JSON only, same keys and array lengths.\n${JSON.stringify(masked)}`,
      });
      const parsed = JSON.parse(String(text).replace(/^[^{]*|[^}]*$/g, ""));
      if (!validateSections(parsed, masked).length) return map(Object.fromEntries(Object.keys(masked).map((k) => [k, parsed[k]])), show);
    } catch (error) {
      console.warn("[teacher-summary] rewording failed:", error.message);
      return null;
    }
  }
  return null;
}

// ---------------------------------------------------------------- templates

export function classAnalysis(overview, lang = "en") {
  const hi = lang === "hi";
  const say = (en, h) => (hi ? h : en);
  const threshold = weakBelowScore();
  const weak = overview.subjects
    .map((subject) => ({
      subject,
      students: overview.students
        .map((s) => ({ name: s.name, score: s.subjects.find((x) => x.name === subject)?.average }))
        .filter((s) => s.score !== undefined && s.score < threshold)
        .sort((a, b) => a.score - b.score),
    }))
    .filter((w) => w.students.length);
  const focusMap = new Map();
  for (const s of overview.students) {
    if (!s.focus) continue;
    const row = focusMap.get(s.focus.subject) ?? { subject: s.focus.subject, minutes: 0, students: [] };
    row.minutes += s.focus.minutes;
    row.students.push({ name: s.name, minutes: s.focus.minutes });
    focusMap.set(s.focus.subject, row);
  }
  const focus = [...focusMap.values()].sort((a, b) => b.students.length - a.students.length || b.minutes - a.minutes);
  const priority = overview.students
    .filter((s) => s.status === "attention")
    .sort((a, b) => (a.average ?? 101) - (b.average ?? 101) || (b.days_away ?? 999) - (a.days_away ?? 999))
    .slice(0, 5)
    .map((s) => ({ id: s.id, name: s.name, average: s.average, weakest: weakestOf(s), days_away: s.days_away }));
  const mentors = overview.students
    .filter((s) => s.status === "excelling")
    .map((s) => {
      const best = [...s.subjects].sort((a, b) => b.average - a.average)[0];
      return best ? { id: s.id, name: s.name, subject: best.name, score: best.average } : null;
    })
    .filter(Boolean)
    .slice(0, 3);

  const actions = weak.slice(0, 2).map((w) => {
    const who = list(w.students.slice(0, 3).map((s) => s.name), hi);
    return say(`Plan a short ${w.subject} revision session for ${who}.`, `${who} के लिए ${w.subject} का छोटा दोहराव सत्र रखें।`);
  });
  const away = priority.filter((p) => p.days_away >= overview.rules.inactive_days).slice(0, 3);
  if (away.length) {
    const who = list(away.map((p) => say(`${p.name} (${p.days_away} days)`, `${p.name} (${p.days_away} दिन)`)), hi);
    actions.push(say(`Check in with ${who}.`, `${who} से बात करें।`));
  }
  if (mentors.length) actions.push(say(`Ask ${mentors[0].name} to mentor a classmate in ${mentors[0].subject}.`, `${mentors[0].name} से किसी सहपाठी को ${mentors[0].subject} में मदद करने को कहें।`));
  if (actions.length < 3) actions.push(say("Share one practice test with the whole class this week.", "इस सप्ताह पूरी कक्षा को एक अभ्यास परीक्षा दें।"));
  if (actions.length < 3) actions.push(say("Review open doubts and verify the helpful answers.", "खुले प्रश्न देखें और सही उत्तरों को सत्यापित करें।"));

  return { threshold, class_average: overview.stats.class_average, weak, focus, priority, mentors, actions: actions.slice(0, 5) };
}

export function studentSections(overview, lang = "en") {
  const hi = lang === "hi";
  const say = (en, h) => (hi ? h : en);
  const { stats, subjects, student, exams, revision, rules } = overview;
  const name = student.name;
  const focus = student.focus?.subject;
  const week = say(
    `${name} studied ${duration(stats.week_minutes, false)} on ${stats.active_days} of the last 7 days${focus ? `, mostly ${focus}` : ""}.`,
    `${name} ने पिछले 7 दिनों में से ${stats.active_days} दिन कुल ${duration(stats.week_minutes, true)} पढ़ाई की${focus ? `, ज़्यादातर ${focus}` : ""}।`,
  );

  // Latest test against the one before it, per subject: a rise goes under "improved", a fall under "attention".
  const rises = [];
  const falls = [];
  const seen = new Map();
  for (const exam of exams) {
    if (!exam.subject) continue;
    const rows = seen.get(exam.subject) ?? [];
    rows.push(exam.score);
    seen.set(exam.subject, rows);
  }
  for (const [subject, [latest, before]] of seen) {
    if (before === undefined || latest === before) continue;
    if (latest > before) rises.push(say(`${subject} test score rose from ${before}% to ${latest}%.`, `${subject} की परीक्षा के अंक ${before}% से बढ़कर ${latest}% हुए।`));
    else falls.push(say(`${subject} test score slipped from ${before}% to ${latest}%.`, `${subject} की परीक्षा के अंक ${before}% से घटकर ${latest}% हुए।`));
  }
  if (stats.week_minutes > stats.prev_week_minutes && stats.prev_week_minutes > 0) {
    rises.push(say(`Study time went up from ${duration(stats.prev_week_minutes, false)} to ${duration(stats.week_minutes, false)}.`, `पढ़ाई का समय ${duration(stats.prev_week_minutes, true)} से बढ़कर ${duration(stats.week_minutes, true)} हुआ।`));
  } else if (stats.week_minutes < stats.prev_week_minutes) {
    falls.push(say(`Study time fell from ${duration(stats.prev_week_minutes, false)} to ${duration(stats.week_minutes, false)}.`, `पढ़ाई का समय ${duration(stats.prev_week_minutes, true)} से घटकर ${duration(stats.week_minutes, true)} हुआ।`));
  }

  const weakest = [...subjects].sort((a, b) => a.average - b.average)[0];
  const concerns = [...falls];
  if (student.days_away !== null && student.days_away >= rules.inactive_days) concerns.push(say(`No activity for ${student.days_away} days.`, `${student.days_away} दिनों से कोई गतिविधि नहीं।`));
  if (weakest && subjects.length > 1) concerns.push(say(`${weakest.name} at ${weakest.average}% is the weakest subject.`, `${weakest.name} ${weakest.average}% के साथ सबसे कमज़ोर विषय है।`));

  const actions = [];
  if (revision.length) actions.push(say(`Set a revision task on ${revision[0].title}.`, `${revision[0].title} पर दोहराव का काम दें।`));
  else if (weakest) actions.push(say(`Set one ${weakest.name} revision session this week.`, `इस सप्ताह ${weakest.name} का एक दोहराव सत्र रखें।`));
  if (student.days_away === null || student.days_away >= rules.inactive_days) actions.push(say(`Check in with ${name} about getting back to a routine.`, `${name} से नियमित पढ़ाई शुरू करने पर बात करें।`));
  else if (stats.streak > 1) actions.push(say(`Acknowledge the ${stats.streak}-day streak and set a small daily goal.`, `${stats.streak} दिन के सिलसिले की सराहना करें और छोटा दैनिक लक्ष्य दें।`));
  if (weakest && weakest.average < rules.attention_below) actions.push(say(`Pair ${name} with a classmate who is strong in ${weakest.name}.`, `${name} को ${weakest.name} में अच्छे किसी सहपाठी के साथ जोड़ें।`));
  if (actions.length < 2) actions.push(say(`Ask ${name} to explain one recent topic in class.`, `${name} से कक्षा में कोई हाल का विषय समझाने को कहें।`));

  return {
    week,
    improved: rises.join(" ") || say("No clear improvement to report yet.", "अभी बताने लायक कोई स्पष्ट सुधार नहीं।"),
    attention: concerns.join(" ") || say("Nothing stands out as needing attention this week.", "इस सप्ताह किसी बात पर विशेष ध्यान की ज़रूरत नहीं दिखती।"),
    actions: actions.slice(0, 4),
  };
}

// ---------------------------------------------------------------- cache

async function cached(scope_key, language, now, build) {
  const week = mondayOf(istDay(now));
  const filter = { scope_key, week, language };
  let doc = await TeacherAiSummary.findOne(filter).lean();
  if (!doc) {
    const made = await build();
    if (!made) return { summary: null };
    doc = await TeacherAiSummary.findOneAndUpdate(
      filter,
      { $setOnInsert: { ...filter, ...made, generated_at: now } },
      { upsert: true, returnDocument: "after", lean: true },
    );
  }
  return {
    summary: { ...doc.payload, week: doc.week, language: doc.language, based_on: doc.based_on, source: doc.source, generated_at: doc.generated_at },
  };
}

export const getClassSummary = (teacherId, selected, lang = "en", now = new Date()) =>
  cached(`class:${teacherId}:${selected.key}`, lang, now, async () => {
    const overview = await buildClassOverview(selected, now);
    if (!overview.students.some((s) => s.average !== null || s.week_minutes)) return null;
    const analysis = classAnalysis(overview, lang);
    const reworded = await reword({ actions: analysis.actions }, overview.students.map((s) => s.name), lang);
    return {
      payload: { ...analysis, ...(reworded ?? {}) },
      based_on: ["exam_results", "activity_7_days", "chapter_progress"],
      source: reworded ? "ai" : "template",
    };
  });

export const getStudentSummary = (student, selected, lang = "en", now = new Date()) =>
  cached(`student:${student._id}:${selected.key}`, lang, now, async () => {
    const overview = await buildStudentOverview(student, selected, now);
    if (!overview || (overview.stats.average === null && !overview.stats.week_minutes)) return null;
    const sections = studentSections(overview, lang);
    const reworded = await reword(sections, [overview.student.name], lang);
    return {
      payload: { name: overview.student.name, sections: reworded ?? sections },
      based_on: ["activity_7_days", ...(overview.exams.length ? ["exam_results"] : []), ...(overview.revision.length ? ["topic_mastery"] : [])],
      source: reworded ? "ai" : "template",
    };
  });
