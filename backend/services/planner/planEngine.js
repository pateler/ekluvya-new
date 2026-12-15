// new file. Study plan engine (MY-LEARNING-API.md §3 "Engine"). PURE and deterministic: no I/O, no clock (the
// caller passes `today`), no randomness. Same input → same schedule, ids and numbers.
//
// Item keys double as item ids: v-<videoRef> · f-<chapterRef> (flashcards) · p-<chapterRef> (practice) ·
// r-<chapterRef> (revision). Session ids are "<YYYYMMDD>-<k>" (k = position in the day), so a session id also
// says which day (and week) it belongs to.
import { PLANNER } from "../../config/planner.js";

const DAY_MS = 86_400_000;
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
/** ISO weekday of a YYYY-MM-DD day: 1 = Monday … 7 = Sunday. */
export const isoWeekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
export const round1 = (n) => Math.round(n * 10) / 10;
export const sessionDate = (sessionId) => {
  const m = /^(\d{4})(\d{2})(\d{2})-\d{1,4}$/.exec(String(sessionId));
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};
export const sessionIdFor = (date, k) => `${date.replace(/-/g, "")}-${k}`;

const videoMinutes = (v, speed) => Math.max(1, Math.round((Number(v.minutes) || PLANNER.FALLBACK_VIDEO_MIN) / (speed || 1)));

/** Chapters in priority order: weak first (mastery ascending) when asked, then syllabus `order`, then input order. */
export function priorityOrder(chapters, { prioritiseWeak = true } = {}, weak = {}) {
  const isWeak = (c) => prioritiseWeak && Number.isFinite(weak[c.chapterRef]);
  return chapters
    .map((c, i) => ({ c, i }))
    .sort((a, b) => {
      const wa = isWeak(a.c);
      const wb = isWeak(b.c);
      if (wa !== wb) return wa ? -1 : 1;
      if (wa && wb && weak[a.c.chapterRef] !== weak[b.c.chapterRef]) return weak[a.c.chapterRef] - weak[b.c.chapterRef];
      return (a.c.order ?? 0) - (b.c.order ?? 0) || a.i - b.i;
    })
    .map((x) => x.c);
}

/** The work items of one chapter (videos in listing order, then flashcards, then practice). */
export function chapterItems(ch, speed = 1) {
  return [
    ...(ch.videos || []).map((v) => ({ itemId: `v-${v.ref}`, type: "video", ref: v.ref, title: v.title || "", minutes: videoMinutes(v, speed) })),
    { itemId: `f-${ch.chapterRef}`, type: "flashcards", ref: ch.chapterRef, title: ch.chapterTitle || "", minutes: ch.flashcardMin ?? PLANNER.FLASHCARD_MIN },
    { itemId: `p-${ch.chapterRef}`, type: "practice", ref: ch.chapterRef, title: ch.chapterTitle || "", minutes: ch.practiceMin ?? PLANNER.PRACTICE_MIN },
  ];
}

const sessionOf = (ch, kind, items) => ({
  sessionId: "",
  kind,
  chapterRef: ch.chapterRef,
  subjectRef: ch.subjectRef ?? null,
  chapterTitle: ch.chapterTitle || "",
  chapterNumber: Number.isFinite(ch.chapterNumber) ? ch.chapterNumber : null,
  subjectTitle: ch.subjectTitle || "",
  minutes: items.reduce((s, it) => s + it.minutes, 0),
  items: items.map((it) => ({ ...it, state: "todo", doneAt: null })),
});

const statusFor = (available, needed, overflow) => {
  if (overflow > 0) return "not_enough";
  if (needed <= 0 || available >= needed * PLANNER.ON_TRACK_MARGIN) return "on_track";
  if (available >= needed) return "tight";
  return "not_enough";
};

/**
 * Build a schedule.
 * @param {object} p
 *   chapters [{ chapterRef, subjectRef, chapterTitle, chapterNumber, subjectTitle, order, videos: [{ ref, title, minutes }], flashcardMin?, practiceMin? }]
 *   examDate, studyDays [1..7], hoursPerDay, today (IST YYYY-MM-DD),
 *   options { startToday, prioritiseWeak, revisionDays, speedFactor }, weak { chapterRef: mastery } (weak chapters only),
 *   startFrom? (overrides the start day, used when re-planning from today), doneKeys? (Set of item ids already done
 *   elsewhere: skipped), reserved? ({ date: minutes } already used on that day)
 */
export function planSchedule(p) {
  const options = { startToday: false, prioritiseWeak: true, revisionDays: PLANNER.DEFAULT_REVISION_DAYS, speedFactor: 1, ...(p.options || {}) };
  const speed = options.speedFactor || 1;
  const doneKeys = p.doneKeys || new Set();
  const reserved = p.reserved || {};
  const cap = Math.round(p.hoursPerDay * 60);
  const start = p.startFrom || (options.startToday ? p.today : addDays(p.today, 1));
  const end = addDays(p.examDate, -1);
  const studySet = new Set(p.studyDays);

  const study = [];
  for (let d = start; d <= end && study.length <= PLANNER.MAX_EXAM_DAYS + 1; d = addDays(d, 1)) if (studySet.has(isoWeekday(d))) study.push(d);
  const revCount = Math.min(Math.max(0, options.revisionDays | 0), Math.max(0, study.length - 1));
  const workDates = study.slice(0, study.length - revCount);
  const revisionDates = study.slice(study.length - revCount);

  const order = priorityOrder(p.chapters, options, p.weak || {});
  const used = workDates.map((d) => reserved[d] || 0);
  const byDate = new Map(); // date -> sessions[]
  const scheduled = [];
  const overflow = [];
  let neededMin = 0;
  let di = 0;
  let full = false;

  for (const ch of order) {
    const items = chapterItems(ch, speed).filter((it) => !doneKeys.has(it.itemId));
    neededMin += items.reduce((s, it) => s + it.minutes, 0);
    if (!items.length) {
      scheduled.push(ch); // everything already done
      continue;
    }
    if (full) {
      overflow.push(ch);
      continue;
    }
    const snapDi = di;
    const placed = [];
    let ok = true;
    for (const it of items) {
      // A video is never split: move on while the item does not fit a partly used day. An empty day takes any item.
      while (di < workDates.length && used[di] > 0 && used[di] + it.minutes > cap) di += 1;
      if (di >= workDates.length) {
        ok = false;
        break;
      }
      placed.push({ di, it });
      used[di] += it.minutes;
    }
    if (!ok) {
      for (const { di: at, it } of placed) used[at] -= it.minutes;
      di = snapDi;
      full = true; // priority order: once a chapter does not fit, the rest overflow too
      overflow.push(ch);
      continue;
    }
    scheduled.push(ch);
    let cur = null;
    for (const { di: at, it } of placed) {
      if (!cur || cur.at !== at) {
        cur = { at, items: [] };
        const list = byDate.get(workDates[at]) || [];
        list.push(cur);
        byDate.set(workDates[at], list);
        cur.ch = ch;
      }
      cur.items.push(it);
    }
  }

  // Revision: scheduled chapters spread round-robin over the revision days, one item each.
  const revisionByDate = new Map(revisionDates.map((d) => [d, []]));
  if (revisionDates.length) {
    scheduled.forEach((ch, j) => {
      if (!doneKeys.has(`r-${ch.chapterRef}`)) revisionByDate.get(revisionDates[j % revisionDates.length]).push(ch);
    });
  }

  const schedule = [];
  const allDates = [...new Set([...byDate.keys(), ...revisionDates])].sort();
  for (const date of allDates) {
    const sessions = [];
    for (const s of byDate.get(date) || []) sessions.push(sessionOf(s.ch, "study", s.items));
    const rev = revisionByDate.get(date) || [];
    if (rev.length) {
      const per = Math.max(PLANNER.REVISION_MIN_FLOOR, Math.min(PLANNER.REVISION_MIN, Math.floor((cap - (reserved[date] || 0)) / rev.length)));
      for (const ch of rev) sessions.push(sessionOf(ch, "revision", [{ itemId: `r-${ch.chapterRef}`, type: "revision", ref: ch.chapterRef, title: ch.chapterTitle || "", minutes: per }]));
    }
    sessions.forEach((s, k) => (s.sessionId = sessionIdFor(date, k)));
    schedule.push({ date, revision: revisionByDate.has(date), sessions });
  }

  const reservedMin = workDates.reduce((s, d) => s + (reserved[d] || 0), 0);
  const hoursAvailable = round1(Math.max(0, workDates.length * cap - reservedMin) / 60);
  const hoursNeeded = round1(neededMin / 60);
  const sessions = schedule.flatMap((d) => d.sessions);
  return {
    daysLeft: daysBetween(p.today, p.examDate),
    startDate: start,
    lastStudyDate: study.length ? study[study.length - 1] : null,
    studyDaysAvailable: study.length,
    revisionDays: revCount,
    hoursAvailable,
    hoursNeeded,
    chaptersChosen: p.chapters.length,
    chaptersScheduled: scheduled.length,
    chaptersOverflow: overflow.length,
    itemsTotal: sessions.reduce((s, x) => s + x.items.length, 0),
    sessionsTotal: sessions.length,
    status: statusFor(workDates.length * cap - reservedMin, neededMin, overflow.length),
    scheduledRefs: scheduled.map((c) => c.chapterRef),
    overflowRefs: overflow.map((c) => c.chapterRef),
    schedule,
  };
}

/** Largest k in [lo, hi] with ok(k) true, given ok is true up to some point and false after (monotone). */
const largestTrue = (lo, hi, ok) => {
  let best = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (ok(mid)) {
      best = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best;
};
/** Smallest k in [lo, hi] with ok(k) true (ok false before some point and true after). */
const smallestTrue = (lo, hi, ok) => {
  let best = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (ok(mid)) {
      best = mid;
      hi = mid - 1;
    } else lo = mid + 1;
  }
  return best;
};

/**
 * Fixes for a plan that is not on track (MY-LEARNING-API.md §3 preview). Each fix carries the exact input change
 * (`apply`, null when it cannot work) and the result of re-running the engine with it (`effect`), so the student
 * sees what a fix does before choosing it. Target: no overflow when the plan is "not_enough", "on_track" when "tight".
 */
export function planFixes(p, result = planSchedule(p)) {
  if (result.status === "on_track") return [];
  const good = (r) => (result.status === "tight" ? r.status === "on_track" : r.status !== "not_enough");
  const run = (patch) => planSchedule({ ...p, ...patch, options: { ...(p.options || {}), ...(patch.options || {}) } });
  const fixes = [];

  // 1. One more hour a day (capped at the maximum).
  if (p.hoursPerDay < PLANNER.MAX_HOURS) {
    const hoursPerDay = Math.min(PLANNER.MAX_HOURS, p.hoursPerDay + 1);
    const r = run({ hoursPerDay });
    fixes.push({ type: "add_hour", apply: { hoursPerDay }, effect: { chaptersScheduled: r.chaptersScheduled, chaptersChosen: r.chaptersChosen, status: r.status } });
  } else fixes.push({ type: "add_hour", apply: null, effect: null });

  // 2. Fewer chapters: the largest prefix, in priority order, that fits.
  const ordered = priorityOrder(p.chapters, p.options || {}, p.weak || {});
  const prefix = (k) => run({ chapters: ordered.slice(0, k) });
  const k = largestTrue(1, ordered.length - 1, (n) => good(prefix(n)));
  if (k) {
    const r = prefix(k);
    fixes.push({
      type: "fewer_chapters",
      apply: { scopeType: "chapters", chapterRefs: ordered.slice(0, k).map((c) => c.chapterRef) },
      effect: { chaptersScheduled: r.chaptersScheduled, chaptersChosen: r.chaptersChosen, status: r.status },
    });
  } else fixes.push({ type: "fewer_chapters", apply: null, effect: null });

  // 3. Move the exam: the earliest date (within the limit) where everything fits.
  const from = Math.max(1, result.daysLeft + 1);
  const atDay = (n) => run({ examDate: addDays(p.today, n) });
  const n = smallestTrue(from, PLANNER.MAX_EXAM_DAYS, (d) => good(atDay(d)));
  if (n) {
    const r = atDay(n);
    fixes.push({ type: "move_exam", apply: { examDate: addDays(p.today, n) }, effect: { daysLeft: r.daysLeft, status: r.status } });
  } else fixes.push({ type: "move_exam", apply: null, effect: null });

  // 4. Watch faster: the smallest playback speed (up to 2x) that fits.
  const current = p.options?.speedFactor || 1;
  const speed = PLANNER.SPEED_FACTORS.filter((f) => f > current).find((f) => good(run({ options: { speedFactor: f } })));
  if (speed) {
    const r = run({ options: { speedFactor: speed } });
    fixes.push({ type: "watch_faster", apply: { speedFactor: speed }, effect: { hoursNeeded: r.hoursNeeded, status: r.status, assumes: `videos at ${speed}x` } });
  } else fixes.push({ type: "watch_faster", apply: null, effect: null });

  return fixes;
}
