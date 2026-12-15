// new file. Study planner service (MY-LEARNING-API.md §3) over the NEW learner_study_plans collection.
// Content comes from the OLD catalogue (read-only); every query is scoped to the owner { user_id, profile_id }.
import mongoose from "mongoose";
import LearnerStudyPlan from "../../models/LearnerStudyPlan.js";
import TopicMastery from "../../models/TopicMastery.js";
import { PLANNER, plannerLimits } from "../../config/planner.js";
import { sampleLabelsOn } from "../../config/myLearning.js";
import { httpError } from "../../lib/featureHandler.js";
import { istDay } from "../../lib/istDay.js";
import {
  activeClasses,
  activeCourses,
  activeSubjects,
  catalogDocs,
  chapterNumber,
  chapterVideos,
  classChapters,
  classCounts,
  courseLevels,
} from "../myLearning/catalog.js";
import { bestWatchByVideo } from "../myLearning/chapterCompletion.js";
import { ownerIds, watchRows } from "../myLearning/overviewService.js";
import { addDays, daysBetween, isoWeekday, planFixes, planSchedule, sessionDate, sessionIdFor } from "./planEngine.js";

const notFound = () => httpError("Plan not found", 404);
const isId = (v) => mongoose.isValidObjectId(String(v)) && /^[a-f\d]{24}$/i.test(String(v));

/** The videos a plan uses for a chapter: one teacher's (the first in listing order), so hours are not multiplied. */
const planVideos = (list = []) => {
  const first = list[0]?.providerId ?? null;
  return list.filter((v) => (v.providerId ?? null) === first);
};
const videoMin = (v) => (v.durationSec > 0 ? Math.max(1, Math.round(v.durationSec / 60)) : PLANNER.FALLBACK_VIDEO_MIN);

/* ------------------------------------------------------------------ options */

export async function getOptions({ level, courseRef, classRef, subjectRefs } = {}) {
  const courses = await activeCourses();
  const levels = await courseLevels(courses);
  const counts = await classCounts(courses.map((c) => c._id));
  const out = {
    levels: [
      { id: "school", title: "School" },
      { id: "college", title: "College" },
    ],
    courses: courses
      .map((c) => ({ courseRef: String(c._id), title: c.title, level: levels.get(String(c._id)) || "school", classCount: counts.get(String(c._id)) || 0 }))
      .filter((c) => c.classCount > 0 && (!level || c.level === level)),
    classes: [],
    subjects: [],
    chapters: [],
    limits: plannerLimits(),
  };
  if (!courseRef) return out;

  const classes = await activeClasses(courseRef);
  const allChapters = await classChapters(courseRef, classes.map((c) => c._id));
  const videos = await chapterVideos(allChapters.map((c) => c._id));
  const withVideos = (ch) => (videos.get(String(ch._id)) || []).length > 0;
  out.classes = classes.map((c) => ({
    classRef: String(c._id),
    title: c.title,
    order: c.order ?? 0,
    disabled: !allChapters.some((ch) => withVideos(ch) && (ch.class_ids || []).some((x) => String(x) === String(c._id))),
  }));
  if (!classRef) return out;

  const subjects = await activeSubjects(courseRef, classRef);
  const inClass = allChapters.filter((ch) => (ch.class_ids || []).some((x) => String(x) === String(classRef)));
  const subjectOf = (ch) => subjects.find((s) => (ch.subject_ids || []).some((x) => String(x) === String(s._id)));
  out.subjects = subjects
    .map((s) => ({ subjectRef: String(s._id), title: s.title, chapterCount: inClass.filter((ch) => withVideos(ch) && subjectOf(ch)?._id === s._id).length }))
    .filter((s) => s.chapterCount > 0);
  const wanted = subjectRefs?.length ? new Set(subjectRefs.map(String)) : null;
  const rows = [];
  subjects.forEach((s, si) => {
    if (wanted && !wanted.has(String(s._id))) return;
    for (const ch of inClass.filter((c) => subjectOf(c)?._id === s._id && withVideos(c)).sort(byChapter)) {
      const vids = planVideos(videos.get(String(ch._id)));
      const videoMinutes = vids.reduce((n, v) => n + videoMin(v), 0);
      rows.push({
        chapterRef: String(ch._id),
        subjectRef: String(s._id),
        subjectTitle: s.title,
        number: chapterNumber(ch),
        title: ch.title,
        videoCount: vids.length,
        minutes: { videos: videoMinutes, flashcards: PLANNER.FLASHCARD_MIN, practice: PLANNER.PRACTICE_MIN, total: videoMinutes + PLANNER.FLASHCARD_MIN + PLANNER.PRACTICE_MIN },
        _order: si,
      });
    }
  });
  out.chapters = rows.map(({ _order, ...r }) => r);
  return out;
}

const byChapter = (a, b) => (chapterNumber(a) ?? 9999) - (chapterNumber(b) ?? 9999) || String(a.title).localeCompare(String(b.title));

/* ------------------------------------------------------------------ engine input */

/** Resolve a PlanInput against the old catalogue: the chosen chapters with their videos, in syllabus order. */
async function resolveScope(input) {
  const { courses } = await catalogDocs({ courses: [input.courseRef] });
  const course = courses?.get?.(String(input.courseRef)) ?? null;
  const classes = await activeClasses(input.courseRef);
  const cls = classes.find((c) => String(c._id) === String(input.classRef));
  if (!course || !cls) throw httpError("courseRef/classRef: choose an available course and class", 422);

  const subjects = await activeSubjects(input.courseRef, input.classRef);
  let chosenSubjects = subjects;
  if (input.scopeType === "subjects") {
    const want = new Set(input.subjectRefs.map(String));
    chosenSubjects = subjects.filter((s) => want.has(String(s._id)));
    if (chosenSubjects.length !== want.size) throw httpError("subjectRefs: a subject is not part of this class", 422);
  }
  const chapterDocs = (await classChapters(input.courseRef, [input.classRef])).filter((ch) =>
    chosenSubjects.some((s) => (ch.subject_ids || []).some((x) => String(x) === String(s._id))),
  );
  let picked = chapterDocs;
  if (input.scopeType === "chapters") {
    const want = new Set(input.chapterRefs.map(String));
    picked = chapterDocs.filter((ch) => want.has(String(ch._id)));
    if (picked.length !== want.size) throw httpError("chapterRefs: a chapter is not part of this class", 422);
  }
  const videos = await chapterVideos(picked.map((c) => c._id));
  const chapters = [];
  chosenSubjects.forEach((s, si) => {
    for (const ch of picked.filter((c) => (c.subject_ids || []).some((x) => String(x) === String(s._id))).sort(byChapter)) {
      const vids = planVideos(videos.get(String(ch._id)));
      if (!vids.length) continue; // a chapter without videos has nothing to plan
      chapters.push({
        chapterRef: String(ch._id),
        subjectRef: String(s._id),
        chapterTitle: ch.title,
        chapterNumber: chapterNumber(ch),
        subjectTitle: s.title,
        order: si * 10_000 + (chapterNumber(ch) ?? 9_999),
        videos: vids.map((v) => ({ ref: v.ref, title: v.title, minutes: videoMin(v) })),
        flashcardMin: PLANNER.FLASHCARD_MIN,
        practiceMin: PLANNER.PRACTICE_MIN,
      });
    }
  });
  if (!chapters.length) throw httpError("No chapters with videos in this selection", 422);
  const scopeLabel =
    input.scopeType === "syllabus"
      ? "Full syllabus"
      : input.scopeType === "subjects"
        ? chosenSubjects.map((s) => s.title).join(", ")
        : `${chapters.length} chapters`;
  return { chapters, courseTitle: course.title || "", classTitle: cls.title || "", scopeLabel };
}

/** Weak chapters for this profile: TopicMastery below the F11 threshold with enough attempts (lowest mastery wins). */
async function weakChapters(owner, chapterRefs) {
  const rows = await TopicMastery.find({
    ...ownerIds(owner),
    chapter_id: { $in: chapterRefs.filter(isId).map((id) => new mongoose.Types.ObjectId(id)) },
    attempts: { $gte: PLANNER.WEAK_MIN_ATTEMPTS },
    mastery: { $lt: PLANNER.WEAK_MASTERY },
  })
    .select("chapter_id mastery")
    .lean();
  const weak = {};
  for (const r of rows) {
    const k = String(r.chapter_id);
    weak[k] = Math.min(weak[k] ?? 1, r.mastery);
  }
  return weak;
}

const engineInput = async (owner, input, today) => {
  const scope = await resolveScope(input);
  const weak = await weakChapters(owner, scope.chapters.map((c) => c.chapterRef));
  return {
    scope,
    params: {
      chapters: scope.chapters,
      examDate: input.examDate,
      studyDays: input.studyDays,
      hoursPerDay: input.hoursPerDay,
      options: input.options,
      today,
      weak,
    },
  };
};

/* ------------------------------------------------------------------ preview */

export async function preview(owner, input) {
  const today = istDay();
  const { params } = await engineInput(owner, input, today);
  const r = planSchedule(params);
  return {
    daysLeft: r.daysLeft,
    studyDaysAvailable: r.studyDaysAvailable,
    revisionDays: r.revisionDays,
    hoursAvailable: r.hoursAvailable,
    hoursNeeded: r.hoursNeeded,
    chaptersChosen: r.chaptersChosen,
    chaptersScheduled: r.chaptersScheduled,
    chaptersOverflow: r.chaptersOverflow,
    itemsTotal: r.itemsTotal,
    sessionsTotal: r.sessionsTotal,
    status: r.status,
    startDate: r.startDate,
    lastStudyDate: r.lastStudyDate,
    fixes: planFixes(params, r),
  };
}

/* ------------------------------------------------------------------ plan documents */

const inputOf = (doc) => ({
  examDate: doc.examDate,
  hoursPerDay: doc.hoursPerDay,
  studyDays: [...doc.studyDays],
  courseRef: doc.courseRef,
  classRef: doc.classRef,
  scopeType: doc.scopeType,
  subjectRefs: [...(doc.subjectRefs || [])],
  chapterRefs: [...(doc.chapterRefs || [])],
  options: {
    startToday: !!doc.options?.startToday,
    prioritiseWeak: doc.options?.prioritiseWeak !== false,
    revisionDays: doc.options?.revisionDays ?? PLANNER.DEFAULT_REVISION_DAYS,
    speedFactor: doc.options?.speedFactor ?? 1,
  },
});

const overflowRows = (chapters, refs) =>
  refs.map((ref) => {
    const c = chapters.find((x) => x.chapterRef === ref);
    return { chapterRef: ref, subjectTitle: c?.subjectTitle || "", number: c?.chapterNumber ?? null, title: c?.chapterTitle || "" };
  });

const fieldsFrom = (input, scope, r) => ({
  examDate: input.examDate,
  startDate: r.startDate,
  hoursPerDay: input.hoursPerDay,
  studyDays: input.studyDays,
  scopeType: input.scopeType,
  subjectRefs: input.scopeType === "subjects" ? input.subjectRefs : [],
  chapterRefs: input.scopeType === "chapters" ? input.chapterRefs : [],
  options: input.options,
  courseRef: input.courseRef,
  classRef: input.classRef,
  courseTitle: scope.courseTitle,
  classTitle: scope.classTitle,
  scopeLabel: scope.scopeLabel,
  overflow: overflowRows(scope.chapters, r.overflowRefs),
  totals: { hoursAvailable: r.hoursAvailable, hoursNeeded: r.hoursNeeded, status: r.status, chaptersChosen: r.chaptersChosen, revisionDays: r.revisionDays },
});

const nameKey = (name) => String(name).trim().toLowerCase().replace(/\s+/g, " ");
const draftExpiry = () => new Date(Date.now() + PLANNER.DRAFT_TTL_DAYS * 86_400_000);

export async function createPlan(owner, input, name) {
  const today = istDay();
  const { scope, params } = await engineInput(owner, input, today);
  const r = planSchedule(params);
  const finalName = (name && name.trim()) || `${scope.classTitle ? `Class ${scope.classTitle} · ` : ""}exam ${input.examDate}`.slice(0, 60);
  const doc = await LearnerStudyPlan.create({
    ...ownerIds(owner),
    name: finalName,
    nameKey: nameKey(finalName),
    saved: false,
    draftExpiresAt: draftExpiry(),
    status: "active",
    primary: false,
    ...fieldsFrom(input, scope, r),
    schedule: r.schedule,
  });
  return planView(owner, doc, {});
}

const findOwned = async (owner, id) => {
  if (!isId(id)) throw notFound();
  const doc = await LearnerStudyPlan.findOne({ _id: id, ...ownerIds(owner) });
  if (!doc) throw notFound();
  return doc;
};

/** Video items done through the player (F1: best position ≥ 90%). */
async function watchedVideos(owner) {
  const best = bestWatchByVideo(await watchRows(ownerIds(owner)));
  const done = new Map();
  for (const [ref, w] of best) if (w.completed) done.set(ref, w.lastWatchedAt || w.updatedAt || null);
  return done;
}

/** The plan's days with item states resolved (stored state, or a video completed in the player). */
const resolvedDays = (doc, watched) =>
  (doc.schedule || []).map((d) => ({
    date: d.date,
    revision: !!d.revision,
    sessions: (d.sessions || []).map((s) => {
      const items = (s.items || []).map((it) => {
        const viaPlayer = it.state !== "done" && it.type === "video" && watched.has(String(it.ref));
        return {
          itemId: it.itemId,
          type: it.type,
          ref: it.ref ?? null,
          title: it.title || "",
          minutes: it.minutes,
          state: it.state === "done" || viaPlayer ? "done" : "todo",
          doneAt: it.doneAt || (viaPlayer ? watched.get(String(it.ref)) : null) || null,
        };
      });
      const itemsDone = items.filter((i) => i.state === "done").length;
      return {
        sessionId: s.sessionId,
        date: d.date,
        kind: s.kind,
        chapterRef: s.chapterRef,
        chapterTitle: s.chapterTitle || "",
        chapterNumber: s.chapterNumber ?? null,
        subjectRef: s.subjectRef ?? null,
        subjectTitle: s.subjectTitle || "",
        minutes: s.minutes,
        itemsDone,
        itemsTotal: items.length,
        done: items.length > 0 && itemsDone === items.length,
        items,
      };
    }),
  }));

const countsOf = (days) => {
  const sessions = days.flatMap((d) => d.sessions);
  const itemsTotal = sessions.reduce((n, s) => n + s.itemsTotal, 0);
  const itemsDone = sessions.reduce((n, s) => n + s.itemsDone, 0);
  return {
    itemsDone,
    itemsTotal,
    sessionsDone: sessions.filter((s) => s.done).length,
    sessionsTotal: sessions.length,
    percent: itemsTotal ? Math.round((itemsDone / itemsTotal) * 100) : 0,
  };
};

const summaryOf = (doc, days, today) => {
  const counts = countsOf(days);
  const chaptersChosen = doc.totals?.chaptersChosen ?? 0;
  let status = doc.status;
  if (status !== "paused" && counts.itemsTotal > 0 && counts.itemsDone === counts.itemsTotal) status = "completed";
  else if (status === "active" && doc.examDate <= today) status = "exam_passed";
  const out = {
    id: String(doc._id),
    name: doc.name,
    saved: !!doc.saved,
    status,
    primary: !!doc.primary,
    examDate: doc.examDate,
    daysLeft: Math.max(0, daysBetween(today, doc.examDate)),
    hoursPerDay: doc.hoursPerDay,
    studyDays: [...doc.studyDays],
    scopeType: doc.scopeType,
    scopeLabel: doc.scopeLabel || "",
    course: { courseRef: doc.courseRef, classRef: doc.classRef, courseTitle: doc.courseTitle || "", classTitle: doc.classTitle || "" },
    ...counts,
    chaptersChosen,
    chaptersOverflow: (doc.overflow || []).length,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
  if (doc.isSample && sampleLabelsOn()) out.isSample = true;
  return out;
};

const mondayOf = (day) => addDays(day, 1 - isoWeekday(day));

async function planView(owner, doc, { week } = {}) {
  const today = istDay();
  const days = resolvedDays(doc, await watchedVideos(owner));
  const byDate = new Map(days.map((d) => [d.date, d]));
  const studySet = new Set(doc.studyDays);
  const start = mondayOf(week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : today);
  const end = addDays(start, 6);
  const firstWeek = mondayOf(doc.startDate < today ? doc.startDate : today);
  const lastWeek = mondayOf(doc.examDate);
  const weekDays = [];
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(start, i);
    const d = byDate.get(date);
    const sessions = d?.sessions || [];
    weekDays.push({
      date,
      weekday: isoWeekday(date),
      rest: !studySet.has(isoWeekday(date)),
      revision: !!d?.revision,
      beforeStart: date < doc.startDate,
      afterExam: date > doc.examDate,
      minutes: sessions.reduce((n, s) => n + s.minutes, 0),
      minutesDone: sessions.reduce((n, s) => n + s.items.filter((it) => it.state === "done").reduce((m, it) => m + it.minutes, 0), 0),
      sessions,
    });
  }
  const todaySessions = byDate.get(today)?.sessions || [];
  const nextUp = days.filter((d) => d.date >= today).flatMap((d) => d.sessions).find((s) => !s.done) || null;
  const missedItems = days.filter((d) => d.date < today).flatMap((d) => d.sessions).reduce((n, s) => n + (s.itemsTotal - s.itemsDone), 0);
  return {
    ...summaryOf(doc, days, today),
    input: inputOf(doc),
    startDate: doc.startDate,
    totals: { hoursAvailable: doc.totals?.hoursAvailable ?? 0, hoursNeeded: doc.totals?.hoursNeeded ?? 0, status: doc.totals?.status || "on_track" },
    revisionDays: doc.totals?.revisionDays ?? 0,
    draftExpiresAt: doc.saved ? null : doc.draftExpiresAt,
    missedItems,
    today: { date: today, rest: !studySet.has(isoWeekday(today)) || today < doc.startDate || today >= doc.examDate, sessions: todaySessions, nextUp },
    week: { start, end, prev: start > firstWeek ? addDays(start, -7) : null, next: start < lastWeek ? addDays(start, 7) : null, days: weekDays },
    overflow: (doc.overflow || []).map((o) => ({ chapterRef: o.chapterRef, subjectTitle: o.subjectTitle || "", number: o.number ?? null, title: o.title || "" })),
  };
}

export async function getPlan(owner, id, week) {
  return planView(owner, await findOwned(owner, id), { week });
}

export async function listPlans(owner, { skip = 0, limit = 20 } = {}) {
  const filter = { ...ownerIds(owner), saved: true };
  const [docs, total] = await Promise.all([
    LearnerStudyPlan.find(filter).sort({ primary: -1, updatedAt: -1 }).skip(skip).limit(limit),
    LearnerStudyPlan.countDocuments(filter),
  ]);
  const watched = docs.length ? await watchedVideos(owner) : new Map();
  const today = istDay();
  return { items: docs.map((d) => summaryOf(d, resolvedDays(d, watched), today)), total };
}

/* ------------------------------------------------------------------ re-planning */

/**
 * Re-plan from today: done items (stored, or watched through the player) stay where they are; everything else
 * (future work and missed work) is scheduled again from today with the given input.
 */
async function replan(owner, doc, input) {
  const today = istDay();
  const watched = await watchedVideos(owner);
  const kept = new Map(); // date -> sessions with only their done items
  const doneKeys = new Set();
  for (const d of resolvedDays(doc, watched)) {
    for (const s of d.sessions) {
      const done = s.items.filter((i) => i.state === "done");
      if (!done.length) continue;
      for (const i of done) doneKeys.add(i.itemId);
      const list = kept.get(d.date) || [];
      list.push({
        sessionId: s.sessionId,
        kind: s.kind,
        chapterRef: s.chapterRef,
        subjectRef: s.subjectRef,
        chapterTitle: s.chapterTitle,
        chapterNumber: s.chapterNumber,
        subjectTitle: s.subjectTitle,
        minutes: done.reduce((n, i) => n + i.minutes, 0),
        items: done.map((i) => ({ ...i, doneAt: i.doneAt || new Date() })),
        revision: d.revision,
      });
      kept.set(d.date, list);
    }
  }
  const reserved = {};
  for (const [date, list] of kept) if (date >= today) reserved[date] = list.reduce((n, s) => n + s.minutes, 0);

  const { scope, params } = await engineInput(owner, input, today);
  const r = planSchedule({ ...params, startFrom: today, doneKeys, reserved });

  const dates = [...new Set([...kept.keys(), ...r.schedule.map((d) => d.date)])].sort();
  const schedule = dates.map((date) => {
    const old = kept.get(date) || [];
    const fresh = r.schedule.find((d) => d.date === date);
    const used = new Set(old.map((s) => s.sessionId));
    let k = 0;
    const nextId = () => {
      while (used.has(sessionIdFor(date, k))) k += 1;
      used.add(sessionIdFor(date, k));
      return sessionIdFor(date, k);
    };
    return {
      date,
      revision: !!fresh?.revision || old.some((s) => s.revision),
      sessions: [...old.map(({ revision: _r, ...s }) => s), ...(fresh?.sessions || []).map((s) => ({ ...s, sessionId: nextId() }))],
    };
  });
  Object.assign(doc, fieldsFrom(input, scope, r), { schedule, startDate: doc.startDate && doc.startDate < r.startDate ? doc.startDate : r.startDate });
  doc.markModified("schedule");
  return doc;
}

/* ------------------------------------------------------------------ writes */

const assertNameFree = async (owner, name, exceptId) => {
  const clash = await LearnerStudyPlan.exists({ ...ownerIds(owner), saved: true, nameKey: nameKey(name), ...(exceptId ? { _id: { $ne: exceptId } } : {}) });
  if (clash) throw httpError("You already have a plan with this name", 409);
};

const saveDoc = async (doc) => {
  try {
    await doc.save();
  } catch (error) {
    if (error?.code === 11000) throw httpError("You already have a plan with this name", 409);
    throw error;
  }
  return doc;
};

const ensurePrimary = async (owner) => {
  const filter = { ...ownerIds(owner), saved: true };
  if (await LearnerStudyPlan.exists({ ...filter, primary: true })) return;
  const latest = await LearnerStudyPlan.findOne(filter).sort({ updatedAt: -1 }).select("_id");
  if (latest) await LearnerStudyPlan.updateOne({ _id: latest._id }, { $set: { primary: true } });
};

export async function updatePlan(owner, id, { name, saved, input }) {
  const doc = await findOwned(owner, id);
  const willBeSaved = saved === true || doc.saved;
  if (name !== undefined) {
    if (willBeSaved) await assertNameFree(owner, name, doc._id);
    doc.name = name.trim();
    doc.nameKey = nameKey(name);
  } else if (saved === true && !doc.saved) await assertNameFree(owner, doc.name, doc._id);
  if (saved === true && !doc.saved) {
    doc.saved = true;
    doc.draftExpiresAt = null;
  }
  if (input) await replan(owner, doc, input);
  await saveDoc(doc);
  if (doc.saved) await ensurePrimary(owner);
  return planView(owner, await findOwned(owner, id), {});
}

export async function setPrimary(owner, id) {
  const doc = await findOwned(owner, id);
  if (!doc.saved) throw httpError("Save this plan first", 422);
  await LearnerStudyPlan.updateMany({ ...ownerIds(owner), primary: true, _id: { $ne: doc._id } }, { $set: { primary: false } });
  doc.primary = true;
  await doc.save();
  return planView(owner, doc, {});
}

export async function setPaused(owner, id, paused) {
  const doc = await findOwned(owner, id);
  const from = paused ? "active" : "paused";
  if (doc.status !== from) throw httpError(paused ? "Only an active plan can be paused" : "Only a paused plan can be resumed", 422);
  doc.status = paused ? "paused" : "active";
  await doc.save();
  return planView(owner, doc, {});
}

export async function duplicatePlan(owner, id) {
  const src = await findOwned(owner, id);
  const base = `${src.name}`.slice(0, 50);
  let name = `${base} (copy)`;
  for (let n = 2; await LearnerStudyPlan.exists({ ...ownerIds(owner), saved: true, nameKey: nameKey(name) }); n += 1) name = `${base} (copy ${n})`;
  const input = inputOf(src);
  const today = istDay();
  if (input.examDate <= today) throw httpError("examDate: the exam date of this plan has passed; edit the copy's date", 422);
  const { scope, params } = await engineInput(owner, input, today);
  const r = planSchedule(params);
  const doc = await LearnerStudyPlan.create({
    ...ownerIds(owner),
    name,
    nameKey: nameKey(name),
    saved: true,
    draftExpiresAt: null,
    status: "active",
    primary: false,
    ...fieldsFrom(input, scope, r),
    schedule: r.schedule,
  });
  await ensurePrimary(owner);
  return planView(owner, await findOwned(owner, doc._id), {});
}

export async function reschedulePlan(owner, id) {
  const doc = await findOwned(owner, id);
  const input = inputOf(doc);
  if (input.examDate <= istDay()) throw httpError("The exam date has passed; edit the plan to choose a new date", 422);
  await replan(owner, doc, input);
  await saveDoc(doc);
  return planView(owner, doc, {});
}

export async function deletePlan(owner, id) {
  const doc = await findOwned(owner, id);
  await LearnerStudyPlan.deleteOne({ _id: doc._id });
  if (doc.primary) await ensurePrimary(owner);
  return { id: String(doc._id), deleted: true };
}

/** Idempotent: an atomic update that only touches a "todo" item, so a second call keeps the first doneAt. */
export async function completeItem(owner, id, sessionId, itemId) {
  const doc = await findOwned(owner, id);
  const date = sessionDate(sessionId);
  const day = (doc.schedule || []).find((d) => d.date === date);
  const session = day?.sessions.find((s) => s.sessionId === sessionId);
  const item = session?.items.find((i) => i.itemId === itemId);
  if (!item) throw httpError("Item not found", 404);
  await LearnerStudyPlan.updateOne(
    { _id: doc._id, ...ownerIds(owner) },
    { $set: { "schedule.$[d].sessions.$[s].items.$[i].state": "done", "schedule.$[d].sessions.$[s].items.$[i].doneAt": new Date() } },
    { arrayFilters: [{ "d.date": date }, { "s.sessionId": sessionId }, { "i.itemId": itemId, "i.state": "todo" }] },
  );
  const fresh = await findOwned(owner, id);
  const days = resolvedDays(fresh, await watchedVideos(owner));
  const s = days.find((d) => d.date === date).sessions.find((x) => x.sessionId === sessionId);
  const counts = countsOf(days);
  if (fresh.status === "active" && counts.itemsTotal && counts.itemsDone === counts.itemsTotal) await LearnerStudyPlan.updateOne({ _id: fresh._id }, { $set: { status: "completed" } });
  return {
    item: s.items.find((i) => i.itemId === itemId),
    session: { sessionId, itemsDone: s.itemsDone, itemsTotal: s.itemsTotal, done: s.done },
    plan: counts,
  };
}

