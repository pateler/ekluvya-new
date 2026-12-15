// Parent API v2 (/api/parent/v2). Every handler: role + link checked by the router (requireParentOfChild), response
// filtered through the allow-list (lib/portalTemplates.js), child views audited (no PII).
import StudentLink from "../models/StudentLink.js";
import User from "../models/User.js";
import ParentPreference from "../models/ParentPreference.js";
import WeeklyDigest from "../models/WeeklyDigest.js";
import DigestReport from "../models/DigestReport.js";
import LearnerStat from "../models/LearnerStat.js";
import { ROLE } from "../lib/roles.js";
import { allowParent } from "../lib/portalTemplates.js";
import { audit } from "../services/accessAuditService.js";
import { redeemCode, revokeLink, listStudentIdsFor } from "../services/studentLink.service.js";
import { buildParentDashboard } from "../services/parentDashboardService.js";
import { ensureDigest, findDigest } from "../services/ai/digestService.js";
import { currentWeek, parentFacts } from "../services/portalFacts.js";
import { weekStart } from "../services/analytics/weekService.js";
import { heatmap } from "../services/analytics/heatmapService.js";
import { notify } from "../services/notificationInboxService.js";
import { digestConfig } from "../config/teacherRules.js";

export const handle = (fn) => async (req, res) => {
  try {
    const data = await fn(req, res);
    if (data !== undefined && data !== res && !res.headersSent) return res.json({ success: true, data }); // handlers that already replied return res
    return undefined;
  } catch (error) {
    if (!error?.statusCode) console.error("parent portal:", error);
    return res.status(error?.statusCode || 500).json({ success: false, message: error?.statusCode ? error.message : "Something went wrong" });
  }
};
const fail = (message, statusCode) => Object.assign(new Error(message), { statusCode });
const fullName = (u) => [u.first_name, u.last_name].filter(Boolean).join(" ") || u.name || "Student";
const paginate = (list, { page, limit }) => ({ rows: list.slice((page - 1) * limit, page * limit), total: list.length, page, limit });
const board = (req) => (req._board ??= buildParentDashboard(req.student));

// ------------------------------------------------------------ children

export const children = handle(async (req) => {
  const ids = await listStudentIdsFor({ linkedUserId: req.user._id, linkType: ROLE.PARENT });
  const [users, stats] = await Promise.all([
    User.find({ _id: { $in: ids } }).select("first_name last_name name class").lean(),
    LearnerStat.find({ user_id: { $in: ids } }).select("user_id last_active_day").lean(),
  ]);
  const last = new Map();
  for (const s of stats) if (s.last_active_day && s.last_active_day > (last.get(String(s.user_id)) ?? "")) last.set(String(s.user_id), s.last_active_day);
  const rows = await Promise.all(users.map(async (u) => ({
    id: String(u._id), name: fullName(u), class: u.class ?? null, track: (await buildParentDashboard(u)).child.track,
    avatar_initial: (u.first_name || u.name || "?")[0].toUpperCase(), last_active: last.get(String(u._id)) ?? null,
  })));
  return allowParent("children", { children: rows });
});

export const link = handle(async (req) => {
  const result = await redeemCode({ parent: req.user, code: req.body.code, relation: req.body.relation });
  const childId = result.student.id;
  // DPDP: the guardian's consent to see this child's data is recorded at link time.
  await ParentPreference.updateOne({ user_id: req.user._id }, { $pull: { consents: { student_id: childId } } }, { upsert: true });
  await ParentPreference.updateOne({ user_id: req.user._id }, { $push: { consents: { student_id: childId, granted: true, at: new Date() } } });
  if (!result.already_linked) await notify(req.user._id, { type: "child_linked", params: { name: result.student.first_name ?? "" }, link: "/parent" });
  return allowParent("link", { already_linked: Boolean(result.already_linked), child: { id: childId, name: [result.student.first_name, result.student.last_name].filter(Boolean).join(" ") } });
});

export const unlink = handle(async (req) => {
  const existing = await StudentLink.findOne({ student_id: req.student._id, linked_user_id: req.user._id, link_type: ROLE.PARENT, status: "active" }).select("_id").lean();
  if (!existing) throw fail("Child not found", 404);
  await revokeLink({ actor: req.user, linkId: existing._id, reason: "Removed by parent" });
  await notify(req.user._id, { type: "child_unlinked", params: { name: req.student.first_name ?? "" } });
  return allowParent("ok", { ok: true });
});

// ------------------------------------------------------------ child views

export const overview = handle(async (req) => {
  const b = await board(req);
  await audit(req, { targetType: "student", targetId: req.student._id, action: "parent_view_overview" });
  const o = b.overview;
  return allowParent("overview", { child: b.child, stats: o, delta: o.delta, weeks: o.weeks });
});

export const progress = handle(async (req) => {
  const b = await board(req);
  await audit(req, { targetType: "student", targetId: req.student._id, action: "parent_view_progress" });
  const { subject, sort, order, page, limit } = req.query;
  let chapters = b.progress.chapters.filter((c) => !subject || c.subject === subject);
  const dir = order === "desc" ? -1 : 1;
  const keys = { percent: (c) => c.percent, title: (c) => c.title.toLowerCase(), mastery: (c) => ({ needs_work: 0, developing: 1, strong: 2 })[c.mastery] ?? -1 };
  chapters = [...chapters].sort((a, c) => ((keys[sort](a) > keys[sort](c)) - (keys[sort](a) < keys[sort](c))) * dir || a.title.localeCompare(c.title));
  const p = paginate(chapters, { page, limit });
  return allowParent("progress", { subjects: b.progress.subjects, chapters: p.rows, filters: { subjects: b.progress.subjects.map((s) => s.name) }, page: p.page, limit: p.limit, total: p.total });
});

export const results = handle(async (req) => {
  const b = await board(req);
  await audit(req, { targetType: "student", targetId: req.student._id, action: "parent_view_results" });
  const { subject, from, to, page, limit } = req.query;
  const all = b.results.exams.filter((e) => (!subject || e.subject === subject) && (!from || e.day >= from) && (!to || e.day <= to));
  const p = paginate(all, { page, limit });
  return allowParent("results", { exams: p.rows, trend: b.results.trend, based_on: all.length, subjects: [...new Set(b.results.exams.map((e) => e.subject).filter(Boolean))], page: p.page, limit: p.limit, total: p.total });
});

export const performance = handle(async (req) => {
  const b = await board(req);
  await audit(req, { targetType: "student", targetId: req.student._id, action: "parent_view_performance" });
  const perf = b.performance;
  const today = perf.activity.at(-1)?.day;
  const map = Object.fromEntries(perf.activity.map((d) => [d.day, d.minutes]));
  return allowParent("performance", {
    strengths: perf.strengths, needs_revision: perf.needs_revision,
    comparison: perf.comparison.available ? perf.comparison : { ...perf.comparison, reason: "cohort_too_small" },
    study_time: perf.study_time, heatmap: today ? heatmap(map, today) : [], active_days: perf.active_days,
  });
});

// ------------------------------------------------------------ digest

const SNAKE = { howTheWeekWent: "how_the_week_went", whatImproved: "what_improved", needsAttention: "needs_attention", howYouCanHelp: "how_you_can_help" };
const digestView = (d) => ({
  week: d.week, language: d.language, status: d.status, sections: Object.fromEntries(Object.entries(d.sections ?? {}).map(([k, v]) => [SNAKE[k] ?? k, v])),
  based_on: d.basedOn ?? [], generated_at: d.generatedAt, source: d.source, disclaimer_key: "digest.disclaimer",
});
const loadFacts = (req) => async () => parentFacts(await board(req));
const basedOn = ["activity_7_days", "exam_results", "chapter_progress"];

async function optedOut(req) {
  const pref = await ParentPreference.findOne({ user_id: req.user._id }).lean();
  const consent = pref?.consents?.find((c) => String(c.student_id) === String(req.student._id));
  return consent?.granted === false;
}

export const digest = handle(async (req) => {
  const now = new Date();
  const week = req.query.week ?? currentWeek(now);
  const language = req.query.lang;
  if (week > currentWeek(now)) throw fail("That week has not happened yet", 422);
  if (await optedOut(req)) throw fail("Child not found", 404);
  await audit(req, { targetType: "digest", targetId: req.student._id, action: "parent_view_digest" });
  if (week !== currentWeek(now)) {
    const old = await findDigest("parent_child", req.student._id, week, language);
    return allowParent("digest", { digest: old ? digestView(old) : { week, language, status: "pending", sections: {}, based_on: [], generated_at: null, source: "template", disclaimer_key: "digest.disclaimer" } });
  }
  const out = await ensureDigest({ kind: "parent_child", subjectId: req.student._id, week, language, loadFacts: loadFacts(req), basedOn, now });
  return allowParent("digest", { digest: digestView(out.digest) });
});

export const regenerate = handle(async (req, res) => {
  const now = new Date();
  const week = currentWeek(now);
  if (req.body.week && req.body.week !== week) throw fail("Only the current week can be regenerated", 422);
  if (await optedOut(req)) throw fail("Child not found", 404);
  const out = await ensureDigest({ kind: "parent_child", subjectId: req.student._id, week, language: req.body.lang, loadFacts: loadFacts(req), basedOn, now, force: true });
  if (out.failed) return res.status(502).json({ success: false, message: "The summary could not be generated", data: allowParent("digest", { digest: digestView(out.digest), retry_after: out.retryAfter }) });
  if (out.cooldown) return res.status(429).json({ success: false, message: "Please wait before refreshing again", data: allowParent("digest", { digest: digestView(out.digest), retry_after: out.cooldown }) });
  await audit(req, { targetType: "digest", targetId: req.student._id, action: "parent_regenerate_digest" });
  return res.json({ success: true, data: allowParent("digest", { digest: digestView(out.digest) }) });
});

export const reportDigest = handle(async (req) => {
  const week = req.body.week ?? currentWeek();
  const found = await WeeklyDigest.findOne({ kind: "parent_child", subjectId: String(req.student._id), week, language: req.body.lang });
  if (!found) throw fail("Digest not found", 404);
  const created = await DigestReport.updateOne({ digestId: found._id, reporterId: req.user._id }, { $setOnInsert: { reason: req.body.reason } }, { upsert: true });
  if (created.upsertedCount) await WeeklyDigest.updateOne({ _id: found._id }, { $inc: { reportedCount: 1 } });
  return allowParent("ok", { ok: true });
});

// ------------------------------------------------------------ settings

const settingsView = (doc) => ({
  digest_enabled: doc?.digest_enabled ?? true,
  digest_channel: doc?.digest_channel ?? "email",
  channels: doc?.channels?.length ? doc.channels : [{ email: "email", whatsapp: "whatsapp", in_app: "inapp" }[doc?.digest_channel ?? "email"]],
  language: doc?.language ?? "en",
  quiet_hours: { start: doc?.quiet_hours?.start ?? "21:30", end: doc?.quiet_hours?.end ?? "07:30" },
  consents: (doc?.consents ?? []).map((c) => ({ student_id: String(c.student_id), granted: c.granted, at: c.at })),
  child_overrides: (doc?.child_overrides ?? []).map((c) => ({ student_id: String(c.student_id), digest_enabled: c.digest_enabled })),
});

export const getSettings = handle(async (req) => allowParent("settings", settingsView(await ParentPreference.findOne({ user_id: req.user._id }).lean())));

export const putSettings = handle(async (req) => {
  const b = req.body;
  const mine = new Set((await listStudentIdsFor({ linkedUserId: req.user._id, linkType: ROLE.PARENT })).map(String));
  for (const id of [...(b.consents ?? []), ...(b.child_overrides ?? [])].map((x) => x.student_id)) if (!mine.has(String(id))) throw fail("Child not found", 404);
  const set = {};
  if (b.digest_enabled !== undefined) set.digest_enabled = b.digest_enabled;
  if (b.language) set.language = b.language;
  if (b.quiet_hours?.start) set["quiet_hours.start"] = b.quiet_hours.start;
  if (b.quiet_hours?.end) set["quiet_hours.end"] = b.quiet_hours.end;
  if (b.channels) { set.channels = b.channels; set.digest_channel = b.channels[0] === "inapp" ? "in_app" : b.channels[0]; }
  if (b.child_overrides) set.child_overrides = b.child_overrides;
  let doc = await ParentPreference.findOneAndUpdate({ user_id: req.user._id }, { $set: set }, { upsert: true, returnDocument: "after", lean: true });
  for (const c of b.consents ?? []) {
    await ParentPreference.updateOne({ user_id: req.user._id }, { $pull: { consents: { student_id: c.student_id } } });
    doc = await ParentPreference.findOneAndUpdate({ user_id: req.user._id }, { $push: { consents: { student_id: c.student_id, granted: c.granted, at: new Date() } } }, { returnDocument: "after", lean: true });
  }
  return allowParent("settings", settingsView(doc));
});

export { digestConfig };
