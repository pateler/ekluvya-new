// Pure analytics services: golden fixtures, empty data, single point, IST boundaries, cohort rule.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../lib/istDay.js";
import { isoWeek, weekStart, mondayOf } from "../services/analytics/weekService.js";
import { delta, countDelta } from "../services/analytics/deltaService.js";
import { studentStatus } from "../services/analytics/statusService.js";
import { normalize, averageScore, weeklyTrend, lastTests } from "../services/analytics/scoreService.js";
import { masteryLabel, chapterMasteryRatio, subjectProgress } from "../services/analytics/progressService.js";
import { classStats, cohortComparison } from "../services/analytics/classStatsService.js";
import { usualStudyTime, hourHistogram } from "../services/analytics/usualStudyTimeService.js";
import { heatmap, activeDays } from "../services/analytics/heatmapService.js";
import { strengthsAndRevision } from "../services/analytics/strengthsService.js";
import { currentStreak, streakFromStat } from "../services/analytics/streakService.js";
import { rollupDays } from "../services/analytics/studyDayRollup.js";
import { pick, findForbidden } from "../lib/fieldAllowList.js";
import { allowParent, allowTeacher } from "../lib/portalTemplates.js";

describe("weeks (Mon-Sun, IST)", () => {
  test("monday and ISO week labels", () => {
    assert.equal(mondayOf("2026-12-13"), "2026-12-07"); // Sunday belongs to the week that started Monday
    assert.equal(mondayOf("2026-12-14"), "2026-12-14");
    assert.equal(isoWeek("2026-12-12"), "2026-W50");
    assert.equal(isoWeek("2027-01-01"), "2026-W53");
    assert.equal(isoWeek("2026-01-01"), "2026-W01");
  });
  test("weekStart round trips and rejects bad labels", () => {
    assert.equal(weekStart("2026-W50"), "2026-12-07");
    assert.equal(weekStart("2026-W53"), "2026-12-28");
    assert.equal(weekStart("2026-W54"), null);
    assert.equal(weekStart("nope"), null);
    assert.equal(weekStart("2025-W53"), null);
  });
});

describe("delta", () => {
  test("null when either side missing", () => {
    assert.equal(delta(null, 3), null);
    assert.equal(delta(5, undefined), null);
    assert.equal(delta(86, 93), -7);
    assert.equal(delta(1.25, 1, 1), 0.3);
    assert.equal(countDelta(0, 0), null);
    assert.equal(countDelta(3, 5), -2);
  });
});

describe("status", () => {
  const rules = { excelling_from: 85, attention_below: 60, inactive_days: 3, weekly_minutes_floor: 30, excelling_active_days: 1 };
  test("thresholds", () => {
    assert.equal(studentStatus({ average: 59, daysAway: 0, weekMinutes: 100 }, rules), "attention");
    assert.equal(studentStatus({ average: 90, daysAway: 3, weekMinutes: 100 }, rules), "attention");
    assert.equal(studentStatus({ average: 90, daysAway: 0, weekMinutes: 29 }, rules), "attention");
    assert.equal(studentStatus({ average: 85, daysAway: 1, weekMinutes: 30 }, rules), "excelling");
    assert.equal(studentStatus({ average: 85, daysAway: 2, weekMinutes: 100 }, rules), "on_track");
    assert.equal(studentStatus({ average: 60, daysAway: 2, weekMinutes: 30 }, rules), "on_track");
    assert.equal(studentStatus({ average: null, daysAway: null }, rules), "attention");
    assert.equal(studentStatus({ average: null, daysAway: 0 }, rules), "on_track");
  });
});

describe("scores", () => {
  test("normalize", () => {
    assert.equal(normalize({ percentage: 72.4 }), 72.4);
    assert.equal(normalize({ correct: 7, total: 10 }), 70);
    assert.equal(normalize({ correct: 0, total: 0 }), null);
    assert.equal(normalize({ percentage: 140 }), 100);
    assert.equal(normalize(null), null);
  });
  test("average: empty, single, many", () => {
    assert.equal(averageScore([]), null);
    assert.equal(averageScore([{ percentage: 80 }]), 80);
    assert.equal(averageScore([{ percentage: 80 }, { correct: 3, total: 4 }]), 78);
  });
  test("weekly trend has 4 buckets, empty weeks are null", () => {
    const t = weeklyTrend([{ day: "2026-12-08", percent: 90 }, { day: "2026-12-10", percent: 70 }], "2026-12-07", addDays);
    assert.equal(t.length, 4);
    assert.deepEqual(t.map((w) => w.average), [null, null, null, 80]);
    assert.equal(t[3].results, 2);
    assert.equal(t[3].weeks_ago, 0);
  });
  test("last N tests are oldest first", () => {
    const r = lastTests([{ day: "2026-12-03", percent: 50 }, { day: "2026-12-01", percent: 40 }, { day: "2026-12-05", percent: 60 }], 2);
    assert.deepEqual(r.map((x) => x.percent), [50, 60]);
  });
});

describe("progress and mastery", () => {
  test("labels use thresholds", () => {
    assert.equal(masteryLabel(0.75), "strong");
    assert.equal(masteryLabel(0.74), "developing");
    assert.equal(masteryLabel(0.6), "developing");
    assert.equal(masteryLabel(0.59), "needs_work");
    assert.equal(masteryLabel(null), null);
  });
  test("chapter ratio prefers topic mastery, falls back to exams", () => {
    assert.equal(chapterMasteryRatio({ topics: [{ mastery: 0.5 }, { mastery: 0.7 }], examPercents: [100] }), 0.6);
    assert.equal(chapterMasteryRatio({ topics: [], examPercents: [80, 60] }), 0.7);
    assert.equal(chapterMasteryRatio({}), null);
  });
  test("subject progress", () => {
    assert.deepEqual(subjectProgress([{ subject: "Maths", percent: 100 }, { subject: "Maths", percent: 50 }, { subject: "", percent: 9 }]), [{ name: "Maths", percent: 75, chapters: 2 }]);
    assert.deepEqual(subjectProgress([]), []);
  });
});

describe("class stats and the cohort rule", () => {
  test("stats", () => {
    const s = classStats([{ average: 80, status: "on_track", week_minutes: 100, last_active_day: "2026-12-12" }, { average: 50, status: "attention", week_minutes: 20, last_active_day: "2026-12-01" }], "2026-12-12");
    assert.deepEqual(s, { class_average: 65, active_today: 1, avg_week_minutes: 60, needs_attention: 1 });
    assert.deepEqual(classStats([], "2026-12-12"), { class_average: null, active_today: 0, avg_week_minutes: null, needs_attention: 0 });
  });
  test("fewer than 5 students: not available", () => {
    for (const n of [0, 1, 4]) assert.deepEqual(cohortComparison(70, Array(n).fill(60)), { available: false, reason: "cohort_too_small", min_cohort: 5 });
    assert.equal(cohortComparison(70, [60, 61, 62, 63, 64]).available, true);
    assert.equal(cohortComparison(70, [60, 61, 62, 63, null]).available, false);
    assert.equal(cohortComparison(null, [1, 2, 3, 4, 5]).available, false);
  });
});

describe("usual study time", () => {
  test("needs at least 3 sessions", () => {
    assert.equal(usualStudyTime(Array(24).fill(0)), null);
    const two = Array(24).fill(0); two[18] = 2;
    assert.equal(usualStudyTime(two), null);
  });
  test("modal two-hour window", () => {
    const h = Array(24).fill(0); h[18] = 4; h[19] = 3; h[7] = 2;
    assert.deepEqual(usualStudyTime(h), { from_hour: 18, to_hour: 20, share: 78 });
  });
  test("IST hour of a UTC instant (18:30 UTC = 00:00 IST next day)", () => {
    const h = hourHistogram([new Date("2026-12-12T18:30:00Z"), new Date("2026-12-12T12:29:00Z")]);
    assert.equal(h[0], 1);
    assert.equal(h[17], 1);
  });
});

describe("heatmap", () => {
  test("30 days, zero days level 0, quartile levels", () => {
    const m = { "2026-12-12": 10, "2026-12-11": 20, "2026-12-10": 30, "2026-12-09": 40, "2026-12-08": 50 };
    const h = heatmap(m, "2026-12-12");
    assert.equal(h.length, 30);
    assert.equal(h[0].day, "2026-11-13");
    assert.equal(h.at(-1).day, "2026-12-12");
    assert.equal(h[0].level, 0);
    assert.deepEqual(h.slice(-5).map((d) => d.level), [4, 3, 2, 1, 1]); // 50,40,30,20,10 min vs quartile cuts 20/30/40
    assert.equal(activeDays(h), 5);
    assert.equal(heatmap({}, "2026-12-12").every((d) => d.level === 0), true);
  });
});

describe("strengths and revision", () => {
  test("needs 3 attempts; exams add chapters", () => {
    const r = strengthsAndRevision(
      [{ topic: "Algebra", subject: "Maths", attempts: 5, mastery: 0.9 }, { topic: "Optics", subject: "Physics", attempts: 3, mastery: 0.4 }, { topic: "Sound", subject: "Physics", attempts: 2, mastery: 0.1 }],
      [{ chapter: "Mensuration", subject: "Maths", percent: 55 }, { chapter: "Algebra", subject: "Maths", percent: 20 }],
    );
    assert.deepEqual(r.strengths.map((t) => t.title), ["Algebra"]);
    assert.deepEqual(r.revision.map((t) => t.title), ["Optics", "Mensuration"]);
    assert.deepEqual(strengthsAndRevision([], []), { strengths: [], revision: [] });
  });
});

describe("streak", () => {
  test("consecutive days ending today or yesterday", () => {
    assert.equal(currentStreak(["2026-12-12", "2026-12-11", "2026-12-10", "2026-12-08"], "2026-12-12"), 3);
    assert.equal(currentStreak(["2026-12-11", "2026-12-10"], "2026-12-12"), 2);
    assert.equal(currentStreak(["2026-12-10"], "2026-12-12"), 0);
    assert.equal(currentStreak([], "2026-12-12"), 0);
  });
  test("same meaning as the header streak", () => {
    assert.equal(streakFromStat({ current_streak: 5, last_active_day: "2026-12-11" }, "2026-12-12"), 5);
    assert.equal(streakFromStat({ current_streak: 5, last_active_day: "2026-12-09" }, "2026-12-12"), 0);
    assert.equal(streakFromStat(null, "2026-12-12"), 0);
  });
});

describe("study day roll-up (IST boundaries)", () => {
  test("23:59 IST and 00:01 IST land on different days; one row per (day, video)", () => {
    const rows = [
      { media_id: "a", watched_duration: 600, video_duration: 600, updated_at: new Date("2026-12-12T18:29:00Z") }, // 23:59 IST on the 12th
      { media_id: "a", watched_duration: 300, video_duration: 600, updated_at: new Date("2026-12-12T10:00:00Z") }, // earlier same day, lower position: ignored
      { media_id: "b", watched_duration: 120, video_duration: 600, updated_at: new Date("2026-12-12T18:31:00Z") }, // 00:01 IST on the 13th
    ];
    const days = rollupDays(rows);
    assert.deepEqual([...days.keys()].sort(), ["2026-12-12", "2026-12-13"]);
    assert.equal(days.get("2026-12-12").minutes, 10);
    assert.equal(days.get("2026-12-12").videosFinished, 1);
    assert.equal(days.get("2026-12-13").minutes, 2);
    assert.equal(days.get("2026-12-13").hours[0], 2);
    assert.equal(rollupDays([]).size, 0);
    assert.equal(rollupDays([{ media_id: "x", watched_duration: 0, updated_at: new Date("2026-12-12T00:00:00Z") }]).get("2026-12-12").minutes, 0);
  });
});

describe("allow-list", () => {
  test("deny by default, forbidden keys dropped at any depth", () => {
    const out = pick({ a: 1, secret: 2, nested: { b: 1, phone: "9", email: "x@y.z", deep: [{ ok: 1, notes: "n" }] } }, { a: true, nested: { b: true, phone: true, deep: [{ ok: true, notes: true }] } });
    assert.deepEqual(out, { a: 1, nested: { b: 1, deep: [{ ok: 1 }] } });
    assert.deepEqual(findForbidden({ x: [{ phone: 1 }] }), [".x[0].phone"]);
  });
  test("maps and arrays; wrong shapes do not leak", () => {
    assert.deepEqual(pick({ m: { a: 1, email: "x" } }, { m: { "*": true } }), { m: { a: 1 } });
    assert.deepEqual(pick({ list: "nope" }, { list: [{ a: true }] }), { list: [] });
    assert.throws(() => allowParent("nope", {}));
  });
  test("teacher student detail never carries contact data or private text", () => {
    const leaked = { student: { id: "1", name: "Meera P", phone: "9000000000", email: "m@x.com", dob: "2012-01-01", address: "x", notes: ["n"], bookmarks: [1] }, notes: ["private"], bookmarks: [], tutor_chats: [], stats: { average: 80, payment: 1 }, comparison: { available: false, reason: "cohort_too_small", other_student_results: [1] } };
    const out = allowTeacher("studentDetail", leaked);
    assert.deepEqual(findForbidden(out), []);
    assert.deepEqual(Object.keys(out.student), ["id", "name"]);
    assert.equal("other_student_results" in out.comparison, false);
    assert.equal("notes" in out, false);
  });
  test("parent overview keeps only its fields", () => {
    const out = allowParent("overview", { child: { id: "1", name: "Aarav K", phone: "9", sample: true, school_code: "X" }, stats: { videos_watched: 1, hidden: 2 }, delta: {}, weeks: { current: { start: "d", days: [{ day: "d", minutes: 1, extra: 1 }] }, previous: { start: "d", days: [] } }, payment: {} });
    assert.deepEqual(out.child, { id: "1", name: "Aarav K", sample: true });
    assert.deepEqual(out.stats, { videos_watched: 1 });
    assert.deepEqual(out.weeks.current.days, [{ day: "d", minutes: 1 }]);
  });
});
