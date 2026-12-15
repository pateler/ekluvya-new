// Weekly digest for parents (per child) and teachers (per class / per student).
//   buildPayload(kind, facts)   pure: the only numbers and names the text may use
//   templateSections(...)       pure: deterministic text built from the payload (en/hi); always passes the validator
//   validateSummary(...)        pure: rejects text that (a) holds a number/percentage/name/date not in the payload,
//                               (b) puts a fall, lower trend or missed day under "What improved", (c) puts strengths
//                               under "Needs attention", (d) leaks personal data, (e) fails moderation/child safety
//   generateDigest(...)         provider (mock unless production + live) -> validate -> one retry -> template fallback
//   getDigest / requestRegenerate  cache per (kind, subjectId, week, language) in WeeklyDigest
import WeeklyDigest from "../../models/WeeklyDigest.js";
import { digestConfig } from "../../config/teacherRules.js";
import { isProviderMock } from "../../lib/providerMode.js";
import { isProductionDeploy } from "../../lib/safety.js";
import { generateText } from "../aiProvider.js";
import { checkChildSafety, moderateText } from "../moderationService.js";

export const KINDS = ["parent_child", "teacher_class", "teacher_student"];
export const SECTION_KEYS = { parent_child: ["howTheWeekWent", "whatImproved", "needsAttention", "howYouCanHelp"], teacher_class: ["howTheWeekWent", "whatImproved", "needsAttention", "suggestedActions"], teacher_student: ["howTheWeekWent", "whatImproved", "needsAttention", "suggestedActions"] };
const LAST = (kind) => SECTION_KEYS[kind][3];

// ------------------------------------------------------------------ payload

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const diff = (a, b) => (num(a) === null || num(b) === null ? null : a - b);

/** facts per kind -> payload. All fields optional; null means "no data". Names are first name (+ initial) only. */
export function buildPayload(kind, facts) {
  if (!KINDS.includes(kind)) throw new Error(`unknown digest kind ${kind}`);
  const base = {
    week: facts.week,
    name: facts.name ?? null,
    minutes: num(facts.minutes), prevMinutes: num(facts.prevMinutes),
    videos: num(facts.videos), prevVideos: num(facts.prevVideos),
    average: num(facts.average), prevAverage: num(facts.prevAverage),
    activeDays: num(facts.activeDays), streak: num(facts.streak),
    strengths: [...(facts.strengths ?? [])].slice(0, 5), revision: [...(facts.revision ?? [])].slice(0, 5),
  };
  base.delta = { minutes: diff(base.minutes, base.prevMinutes), videos: diff(base.videos, base.prevVideos), average: diff(base.average, base.prevAverage) };
  if (kind === "teacher_class") {
    Object.assign(base, { students: num(facts.students), needsAttention: num(facts.needsAttention), activeToday: num(facts.activeToday), mentors: [...(facts.mentors ?? [])].slice(0, 3), priority: [...(facts.priority ?? [])].slice(0, 5) });
  }
  return base;
}

// ------------------------------------------------------------------ template (deterministic)

const mins = (m, hi) => { const h = Math.floor(m / 60), r = m % 60; return h ? (r ? (hi ? `${h} घंटे ${r} मिनट` : `${h} h ${r} min`) : (hi ? `${h} घंटे` : `${h} h`)) : (hi ? `${r} मिनट` : `${r} min`); };
const join = (list, hi) => (list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} ${hi ? "और" : "and"} ${list.at(-1)}`);

export function templateSections(kind, p, language = "en") {
  const hi = language === "hi";
  const say = (en, h) => (hi ? h : en);
  const who = p.name ?? say("the student", "विद्यार्थी");
  const noData = p.minutes === null && p.videos === null && p.average === null;
  const week = [];
  if (kind === "teacher_class") {
    week.push(say(`${who}: ${p.students ?? 0} students; ${p.activeToday ?? 0} active today.`, `${who}: ${p.students ?? 0} विद्यार्थी; आज ${p.activeToday ?? 0} सक्रिय।`));
    if (p.average !== null) week.push(say(`Class average is ${p.average}%.`, `कक्षा का औसत ${p.average}% है।`));
  } else {
    if (noData) week.push(say(`There was no recorded activity for ${who} this week.`, `इस सप्ताह ${who} की कोई गतिविधि दर्ज नहीं हुई।`));
    else {
      if (p.minutes !== null) week.push(say(`${who} studied for ${mins(p.minutes, false)}${p.videos !== null ? ` and watched ${p.videos} video${p.videos === 1 ? "" : "s"}` : ""}.`, `${who} ने ${mins(p.minutes, true)} पढ़ाई की${p.videos !== null ? ` और ${p.videos} वीडियो देखे` : ""}।`));
      if (p.average !== null) week.push(say(`Test average: ${p.average}%.`, `परीक्षा औसत: ${p.average}%।`));
      if (p.activeDays !== null) week.push(say(`Active on ${p.activeDays} day${p.activeDays === 1 ? "" : "s"}.`, `${p.activeDays} दिन सक्रिय।`));
    }
  }
  const up = [];
  if (p.delta.minutes > 0) up.push(say(`Study time rose by ${mins(p.delta.minutes, false)} compared with last week.`, `पिछले सप्ताह से पढ़ाई का समय ${mins(p.delta.minutes, true)} बढ़ा।`));
  if (p.delta.average > 0) up.push(say(`The test average rose by ${p.delta.average} points.`, `परीक्षा औसत ${p.delta.average} अंक बढ़ा।`));
  if (p.delta.videos > 0) up.push(say(`${p.delta.videos} more video${p.delta.videos === 1 ? "" : "s"} than last week.`, `पिछले सप्ताह से ${p.delta.videos} वीडियो अधिक।`));
  if (p.strengths.length) up.push(say(`Strong in ${join(p.strengths, false)}.`, `${join(p.strengths, true)} में मजबूत।`));
  if (kind === "teacher_class" && p.mentors.length) up.push(say(`${join(p.mentors, false)} are doing very well.`, `${join(p.mentors, true)} बहुत अच्छा कर रहे हैं।`));
  const down = [];
  if (p.delta.average < 0) down.push(say(`The test average is ${Math.abs(p.delta.average)} points lower than last week.`, `परीक्षा औसत पिछले सप्ताह से ${Math.abs(p.delta.average)} अंक कम है।`));
  if (p.delta.minutes < 0) down.push(say(`Study time is ${mins(Math.abs(p.delta.minutes), false)} lower than last week.`, `पढ़ाई का समय पिछले सप्ताह से ${mins(Math.abs(p.delta.minutes), true)} कम है।`));
  if (p.revision.length) down.push(say(`Needs revision: ${join(p.revision, false)}.`, `दोहराव चाहिए: ${join(p.revision, true)}।`));
  if (kind === "teacher_class" && p.priority.length) down.push(say(`Check in first with ${join(p.priority, false)}.`, `पहले ${join(p.priority, true)} से बात करें।`));
  const last = kind === "parent_child"
    ? [say("Ask your child to explain one idea from this week.", "अपने बच्चे से इस सप्ताह का एक विचार समझाने को कहें।"), ...(p.revision.length ? [say(`Set aside a short practice session for ${p.revision[0]}.`, `${p.revision[0]} के लिए छोटा अभ्यास सत्र रखें।`)] : [])]
    : [...(p.revision.length ? [say(`Plan a short revision of ${p.revision[0]}.`, `${p.revision[0]} का छोटा दोहराव रखें।`)] : []), say("Share one practice test this week.", "इस सप्ताह एक अभ्यास परीक्षा दें।")];
  const [a, b, c] = SECTION_KEYS[kind].slice(0, 3);
  return {
    [a]: week.join(" "),
    [b]: up.join(" ") || say("Nothing new to highlight this week.", "इस सप्ताह कुछ नया उल्लेख करने को नहीं है।"),
    [c]: down.join(" ") || say("Nothing needs attention right now.", "अभी किसी बात पर ध्यान देने की ज़रूरत नहीं है।"),
    [LAST(kind)]: last.join(" "),
  };
}

// ------------------------------------------------------------------ validator

const DECLINE = /\b(slip(ped|s|ping)?|drop(ped|s|ping)?|fell|fall(s|en|ing)?|declin(ed|es|e|ing)|decreas(ed|es|e|ing)|went down|goes down|worse|worsen(ed)?|lower(ed)?|less|fewer|missed|skipp(ed|ing)|lost|regress(ed)?|behind|absent|inactive|no activity)\b|गिर|घट|कम|चूक|छूट/i;
const RISE = /\b(improv(ed|es|ing)|rose|rise[sn]?|increas(ed|es|ing)|up|higher|better|gain(ed)?|grew|grown)\b|बढ़|सुधार/i;
const MONTHS = /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|jun(e)?|jul(y)?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\b\.?\s*\d{1,2}|\d{1,2}\s*(st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/i;
const PII = /[\w.+-]+@[\w-]+\.[\w.]+|\b\d{10}\b|\+\d[\d\s-]{8,}|https?:\/\/|www\.|\b(address|phone|mobile|whatsapp|email|e-mail)\b/i;
const COMMON_CAPS = new Set("I A The This That These Those It Its His Her Their They He She We You Your Our My Study Test Tests Needs Need Nothing Strong Plan Share Ask Set Check Active Class Week Mon Tue Wed Thu Fri Sat Sun Monday Tuesday Wednesday Thursday Friday Saturday Sunday There No One Two Three In On At For And But Or Please Keep Try Encourage Review Revise Consider Help Maths Math Science English Hindi Physics Chemistry Biology".split(" "));

const numbersIn = (s) => (String(s).match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
const flatten = (v, out = []) => { if (v === null || v === undefined) return out; if (typeof v === "number") out.push(v, Math.abs(v), Math.floor(Math.abs(v) / 60), Math.abs(v) % 60); else if (typeof v === "string") { numbersIn(v).forEach((n) => out.push(n)); } else if (Array.isArray(v)) v.forEach((x) => flatten(x, out)); else if (typeof v === "object") Object.values(v).forEach((x) => flatten(x, out)); return out; };
const strings = (v, out = []) => { if (typeof v === "string") out.push(v); else if (Array.isArray(v)) v.forEach((x) => strings(x, out)); else if (v && typeof v === "object") Object.values(v).forEach((x) => strings(x, out)); return out; };
const sentences = (text) => String(text).split(/(?<=[.!?।])\s+/).filter(Boolean);

/** @returns {{ ok: boolean, reasons: string[] }} */
export function validateSummary(sections, payload, kind) {
  const reasons = [];
  const keys = SECTION_KEYS[kind];
  for (const k of keys) if (typeof sections?.[k] !== "string" || !sections[k].trim() || sections[k].length > 800) reasons.push(`missing_or_bad_section:${k}`);
  if (reasons.length) return { ok: false, reasons };

  const allowedNums = new Set(flatten(payload));
  const vocab = new Set(strings(payload).flatMap((s) => s.split(/[^\p{L}\p{N}']+/u)).filter(Boolean).map((w) => w.toLowerCase()));
  const [, improvedKey, attentionKey] = keys;
  const all = keys.map((k) => sections[k]).join("\n");

  // (a) numbers, dates, names not in the payload
  for (const n of numbersIn(all)) if (!allowedNums.has(n)) { reasons.push(`ungrounded_number:${n}`); break; }
  if (MONTHS.test(all) && !strings(payload).some((s) => MONTHS.test(s))) reasons.push("ungrounded_date");
  for (const s of sentences(all)) {
    const words = s.split(/\s+/);
    words.forEach((w, i) => {
      const clean = w.replace(/[^\p{L}']/gu, "");
      if (i === 0 || !/^\p{Lu}/u.test(clean) || clean.length < 2) return;
      if (COMMON_CAPS.has(clean) || vocab.has(clean.toLowerCase())) return;
      reasons.push(`ungrounded_name:${clean}`);
    });
  }

  // (b) nothing negative under "What improved"
  const improved = sections[improvedKey];
  if (DECLINE.test(improved)) reasons.push("decline_under_improved");
  for (const m of improved.matchAll(/(\d+(?:\.\d+)?)\s*%?\s*(?:to|->|→|से)\s*(\d+(?:\.\d+)?)/gi)) if (Number(m[2]) < Number(m[1])) reasons.push("decrease_under_improved");
  for (const s of sentences(improved)) {
    if (RISE.test(s) && /\b(average|score|marks|test)/i.test(s) && num(payload.delta?.average) !== null && payload.delta.average < 0) reasons.push("rise_claim_contradicts_data");
    if (RISE.test(s) && /\b(study|time|minutes|hours)/i.test(s) && num(payload.delta?.minutes) !== null && payload.delta.minutes < 0) reasons.push("rise_claim_contradicts_data");
  }
  for (const t of payload.revision ?? []) if (new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(improved)) reasons.push("revision_topic_under_improved");

  // (c) strengths are not "needs attention"
  const attention = sections[attentionKey];
  for (const t of [...(payload.strengths ?? []), ...(payload.mentors ?? [])]) if (new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(attention)) reasons.push("strength_under_attention");

  // (d) personal data, (e) moderation
  if (PII.test(all)) reasons.push("personal_data");
  if (!checkChildSafety(all).allowed || moderateText(all).status !== "approved") reasons.push("moderation");
  return { ok: reasons.length === 0, reasons: [...new Set(reasons)] };
}

// ------------------------------------------------------------------ provider

/** Mock provider: deterministic, returns the template as JSON. Used in dev, tests and on staging (T7). */
export const mockProvider = { name: "mock", generate: async ({ template }) => JSON.stringify(template) };
const liveProvider = {
  name: "live",
  generate: async ({ prompt }) => (await generateText({ prompt, json: true, maxTokens: 700 })).text,
};
export const defaultProvider = () => (isProductionDeploy() && !isProviderMock("ai") ? liveProvider : mockProvider);

const parseJson = (raw) => { try { return JSON.parse(String(raw).replace(/^[^{]*|[^}]*$/g, "")); } catch { return null; } };

/** The model only sees the payload (first names and figures), never ids or contact data. */
export const buildPrompt = (kind, payload, language, template, feedback = []) =>
  `Rewrite these notes as a short weekly summary in ${language === "hi" ? "Hindi" : "English"}. Use ONLY the facts and numbers in FACTS. ` +
  `Keep falls and missed days out of "${SECTION_KEYS[kind][1]}". Keep strengths out of "${SECTION_KEYS[kind][2]}". Reply with JSON, keys: ${SECTION_KEYS[kind].join(", ")}.` +
  `${feedback.length ? ` Previous attempt was rejected: ${feedback.join(", ")}.` : ""}\nFACTS: ${JSON.stringify(payload)}\nNOTES: ${JSON.stringify(template)}`;

/** @returns {{ sections, source: "ai"|"template", provider: string, attempts: number }} */
export async function generateDigest({ kind, payload, language = "en", provider = defaultProvider() }) {
  const template = templateSections(kind, payload, language);
  let feedback = [];
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const parsed = parseJson(await provider.generate({ prompt: buildPrompt(kind, payload, language, template, feedback), template, kind, payload, language }));
      const sections = parsed && Object.fromEntries(SECTION_KEYS[kind].map((k) => [k, typeof parsed[k] === "string" ? parsed[k].trim() : parsed?.[k]]));
      const verdict = validateSummary(sections, payload, kind);
      if (verdict.ok) return { sections, source: provider.name === "mock" ? "template" : "ai", provider: provider.name, attempts: attempt };
      feedback = verdict.reasons;
    } catch (error) {
      feedback = ["provider_error"];
      if (!error) break;
    }
  }
  return { sections: template, source: "template", provider: provider.name, attempts: 2 };
}

// ------------------------------------------------------------------ cache

const retryAfterSec = (doc, now) => Math.max(0, Math.ceil((doc.requestedAt.getTime() + digestConfig().regenerateCooldownMin * 60000 - now.getTime()) / 1000));

export const findDigest = (kind, subjectId, week, language) => WeeklyDigest.findOne({ kind, subjectId: String(subjectId), week, language }).lean();

/** Generates (or returns the cached) digest. `loadFacts` is only called on a cache miss. */
export async function ensureDigest({ kind, subjectId, week, language, loadFacts, basedOn = [], provider, now = new Date(), force = false }) {
  const filter = { kind, subjectId: String(subjectId), week, language };
  const cached = await WeeklyDigest.findOne(filter).lean();
  if (cached && cached.status === "ready" && !force) return { digest: cached, generated: false };
  if (cached && force && cached.requestedAt && retryAfterSec(cached, now) > 0) return { digest: cached, generated: false, cooldown: retryAfterSec(cached, now) };
  try {
    const payload = buildPayload(kind, { ...(await loadFacts()), week });
    const out = await generateDigest({ kind, payload, language, provider });
    const digest = await WeeklyDigest.findOneAndUpdate(
      filter,
      { $set: { payload, sections: out.sections, basedOn, status: "ready", generatedAt: now, requestedAt: now, provider: out.provider, source: out.source, promptVersion: digestConfig().promptVersion }, $setOnInsert: { reportedCount: 0 } },
      { upsert: true, returnDocument: "after", lean: true },
    );
    return { digest, generated: true };
  } catch (error) {
    console.error("[digest] generation failed:", error.message);
    const digest = await WeeklyDigest.findOneAndUpdate(filter, { $set: { status: "failed", requestedAt: now } }, { upsert: true, returnDocument: "after", lean: true });
    return { digest, generated: false, failed: true, retryAfter: digestConfig().regenerateCooldownMin * 60 };
  }
}
