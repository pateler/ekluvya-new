// Study plan engine (MY-LEARNING-API.md §3): pure, deterministic, one definition of items / sessions / counts.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { isoWeekday, planFixes, planSchedule, sessionDate } from "../services/planner/planEngine.js";

const TODAY = "2027-01-04"; // a Monday (IST)
const hex = (n) => n.toString(16).padStart(24, "0");
const chapter = (n, videoMins, extra = {}) => ({
  chapterRef: hex(n),
  subjectRef: hex(900),
  chapterTitle: `Chapter ${n}`,
  chapterNumber: n,
  subjectTitle: "Maths",
  order: n,
  videos: videoMins.map((m, i) => ({ ref: hex(n * 100 + i + 1), title: `C${n} V${i + 1}`, minutes: m })),
  ...extra,
});
const base = (over = {}) => ({
  chapters: [chapter(1, [20, 20]), chapter(2, [30]), chapter(3, [25, 25, 10])],
  examDate: "2027-01-18",
  studyDays: [1, 2, 3, 4, 5, 6, 7],
  hoursPerDay: 1,
  today: TODAY,
  options: { startToday: false, prioritiseWeak: true, revisionDays: 2, speedFactor: 1 },
  weak: {},
  ...over,
});
const allSessions = (r) => r.schedule.flatMap((d) => d.sessions);

describe("plan engine", () => {
  test("golden: exact days, session ids and items for a small plan", () => {
    const r = planSchedule(base());
    assert.equal(r.startDate, "2027-01-05"); // tomorrow by default
    assert.equal(r.lastStudyDate, "2027-01-17"); // the day before the exam
    assert.equal(r.daysLeft, 14);
    assert.equal(r.studyDaysAvailable, 13);
    assert.equal(r.revisionDays, 2);
    assert.deepEqual(
      r.schedule.map((d) => [d.date, d.revision, d.sessions.map((s) => `${s.sessionId}:${s.kind}:${s.items.map((i) => i.itemId.slice(0, 1) + i.minutes).join(",")}`)]),
      [
        ["2027-01-05", false, ["20270105-0:study:v20,v20,f10"]],
        ["2027-01-06", false, ["20270106-0:study:p15", "20270106-1:study:v30,f10"]],
        ["2027-01-07", false, ["20270107-0:study:p15", "20270107-1:study:v25"]],
        ["2027-01-08", false, ["20270108-0:study:v25,v10,f10,p15"]],
        ["2027-01-16", true, ["20270116-0:revision:r15", "20270116-1:revision:r15"]],
        ["2027-01-17", true, ["20270117-0:revision:r15"]],
      ],
    );
    assert.equal(r.status, "on_track");
    assert.deepEqual(planSchedule(base()), r, "same input, same output");
  });

  test("one source of truth: items = Σ(videos + 2) + revision items; scheduled + overflow = chosen", () => {
    const r = planSchedule(base());
    const study = allSessions(r).filter((s) => s.kind === "study");
    assert.equal(study.reduce((n, s) => n + s.items.length, 0), 2 + 2 + 1 + 2 + 3 + 2);
    assert.equal(r.itemsTotal, 12 + 3);
    assert.equal(r.sessionsTotal, allSessions(r).length);
    assert.equal(r.chaptersScheduled + r.chaptersOverflow, r.chaptersChosen);
    // a chapter spilling over a day boundary becomes two sessions, each one chapter on one day
    assert.equal(allSessions(r).filter((s) => s.chapterRef === hex(1) && s.kind === "study").length, 2);
    for (const s of allSessions(r)) assert.equal(sessionDate(s.sessionId), r.schedule.find((d) => d.sessions.includes(s)).date);
  });

  test("startToday, study days only, nothing on or after the exam day", () => {
    const r = planSchedule(base({ studyDays: [1, 3, 5], options: { startToday: true, revisionDays: 0 } }));
    assert.equal(r.startDate, TODAY);
    for (const d of r.schedule) {
      assert.ok([1, 3, 5].includes(isoWeekday(d.date)), d.date);
      assert.ok(d.date < "2027-01-18");
    }
    assert.equal(r.schedule[0].date, TODAY);
  });

  test("a video is never split; an oversized video takes an empty day on its own", () => {
    const r = planSchedule(base({ chapters: [chapter(1, [90, 20])], hoursPerDay: 1, options: { revisionDays: 0 } }));
    const first = r.schedule[0].sessions[0].items;
    assert.deepEqual(first.map((i) => i.minutes), [90]);
    assert.ok(allSessions(r).every((s) => s.items.every((i) => i.type !== "video" || [90, 20].includes(i.minutes))));
  });

  test("weak chapters first (mastery ascending) when prioritiseWeak, syllabus order otherwise", () => {
    const weak = { [hex(3)]: 0.2, [hex(2)]: 0.4 };
    const firstChapters = (r) => [...new Set(allSessions(r).filter((s) => s.kind === "study").map((s) => s.chapterRef))];
    assert.deepEqual(firstChapters(planSchedule(base({ weak }))), [hex(3), hex(2), hex(1)]);
    assert.deepEqual(firstChapters(planSchedule(base({ weak, options: { prioritiseWeak: false } }))), [hex(1), hex(2), hex(3)]);
  });

  test("speed factor divides video minutes only", () => {
    const r = planSchedule(base({ chapters: [chapter(1, [30])], options: { speedFactor: 1.5, revisionDays: 0 } }));
    const items = allSessions(r).flatMap((s) => s.items);
    assert.deepEqual(items.map((i) => [i.type, i.minutes]), [["video", 20], ["flashcards", 10], ["practice", 15]]);
    assert.equal(r.hoursNeeded, 0.8);
  });

  test("status: on_track ≥ 1.1x, tight ≥ 1x, not_enough below (and on any overflow)", () => {
    // need = 60 min a chapter (35 video + 25). 1 h/day.
    const one = (days) => planSchedule(base({ chapters: [chapter(1, [35])], examDate: "2027-01-05", hoursPerDay: days, options: { startToday: true, revisionDays: 0 } }));
    assert.equal(one(1).status, "tight"); // 60 available / 60 needed
    assert.equal(one(1.5).status, "on_track");
    assert.equal(one(0.5).status, "not_enough");
    assert.equal(one(0.5).chaptersOverflow, 1, "the video takes the only day; flashcards + practice do not fit");
  });

  test("overflow follows priority order, never exceeds chosen, and is excluded from items", () => {
    const chapters = Array.from({ length: 8 }, (_, i) => chapter(i + 1, [40, 40]));
    const r = planSchedule(base({ chapters, examDate: "2027-01-08", hoursPerDay: 1.5 }));
    assert.ok(r.chaptersOverflow > 0 && r.chaptersOverflow <= r.chaptersChosen);
    assert.deepEqual(r.overflowRefs, chapters.slice(r.chaptersScheduled).map((c) => c.chapterRef));
    assert.ok(!allSessions(r).some((s) => r.overflowRefs.includes(s.chapterRef)));
    assert.equal(r.status, "not_enough");
  });

  test("done items are skipped and reserved minutes shrink a day (re-planning from today)", () => {
    const doneKeys = new Set([`v-${hex(101)}`, `f-${hex(1)}`]);
    const r = planSchedule(base({ doneKeys, reserved: { "2027-01-05": 30 }, options: { revisionDays: 0 } }));
    const ids = allSessions(r).flatMap((s) => s.items.map((i) => i.itemId));
    assert.ok(!ids.includes(`v-${hex(101)}`) && !ids.includes(`f-${hex(1)}`));
    assert.equal(r.schedule[0].date, "2027-01-05");
    assert.equal(r.schedule[0].sessions.reduce((n, s) => n + s.minutes, 0), 20, "60 min day − 30 reserved: the 20 min video fits, practice moves on");
  });

  test("no study days or an exam tomorrow: nothing fits, never throws", () => {
    const r = planSchedule(base({ examDate: "2027-01-05" }));
    assert.equal(r.studyDaysAvailable, 0);
    assert.equal(r.chaptersScheduled, 0);
    assert.equal(r.chaptersOverflow, 3);
    assert.equal(r.status, "not_enough");
  });
});

describe("plan fixes", () => {
  const tightInput = () => base({ chapters: Array.from({ length: 6 }, (_, i) => chapter(i + 1, [30, 30])), examDate: "2027-01-08", hoursPerDay: 1.5 });

  test("on track: no fixes", () => {
    assert.deepEqual(planFixes(base()), []);
  });

  test("not enough: four fixes, each with the input change and its effect, and every effect is reachable", () => {
    const p = tightInput();
    const r = planSchedule(p);
    assert.equal(r.status, "not_enough");
    const fixes = planFixes(p, r);
    assert.deepEqual(fixes.map((f) => f.type), ["add_hour", "fewer_chapters", "move_exam", "watch_faster"]);
    for (const f of fixes) {
      if (!f.apply) continue;
      const { options: o, ...rest } = f.apply.speedFactor ? { options: { ...p.options, speedFactor: f.apply.speedFactor } } : f.apply;
      const chapters = f.apply.chapterRefs ? p.chapters.filter((c) => f.apply.chapterRefs.includes(c.chapterRef)) : p.chapters;
      const again = planSchedule({ ...p, ...rest, chapters, options: o || p.options });
      assert.equal(again.status, f.effect.status, f.type);
    }
    const move = fixes.find((f) => f.type === "move_exam");
    assert.ok(move.apply.examDate > p.examDate);
    assert.notEqual(move.effect.status, "not_enough");
    const fewer = fixes.find((f) => f.type === "fewer_chapters");
    assert.ok(fewer.apply.chapterRefs.length < p.chapters.length);
    assert.equal(fewer.effect.chaptersScheduled, fewer.apply.chapterRefs.length);
  });

  test("impossible fixes answer apply: null (8 h cap, 2x cap)", () => {
    const p = base({ chapters: Array.from({ length: 40 }, (_, i) => chapter(i + 1, [60, 60])), examDate: "2027-01-06", hoursPerDay: 8 });
    const fixes = planFixes(p);
    assert.equal(fixes.find((f) => f.type === "add_hour").apply, null);
    assert.equal(fixes.find((f) => f.type === "watch_faster").apply, null);
  });
});
