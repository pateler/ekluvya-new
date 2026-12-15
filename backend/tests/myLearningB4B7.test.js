// Pure helpers of My Learning B4–B7: badge fields + summary, minors / consent and display names, live timing and
// audience, report week maths.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { badgeSummary, withBadgeFields } from "../services/myLearning/badgeService.js";
import { consentRequired, displayName, isMinor, memberRef } from "../services/myLearning/groupsService.js";
import { forStudent, liveTiming } from "../services/myLearning/liveService.js";
import { dailyActivity, subjectPercents, weekBlock } from "../services/myLearning/reportsService.js";

const MIN = 60_000;

describe("badges", () => {
  test("fields: first steps, clamped percent, earned means 0 remaining", () => {
    assert.deepEqual(
      ["category", "remaining", "percent", "unit"].map((k) => withBadgeFields({ rule: "videos_completed", threshold: 1, progress: 0, earned: false })[k]),
      ["first_steps", 1, 0, "videos"],
    );
    const b = withBadgeFields({ rule: "streak_days", threshold: 7, progress: 9, earned: false });
    assert.deepEqual([b.category, b.remaining, b.percent], ["streaks", 0, 100]);
    assert.equal(withBadgeFields({ rule: "streak_days", threshold: 30, progress: 2, earned: true }).remaining, 0);
    assert.equal(withBadgeFields({ rule: "plan_sessions", threshold: 10, progress: 3 }).category, "planner");
  });

  test("summary: dead streak is 0, next skips badges already at 100%", () => {
    const list = [
      { code: "a", earned: true, percent: 100, remaining: 0 },
      { code: "b", earned: false, percent: 100, remaining: 0 },
      { code: "c", earned: false, percent: 40, remaining: 3 },
      { code: "d", earned: false, percent: 60, remaining: 8 },
    ];
    const s = badgeSummary(list, { current_streak: 5, longest_streak: 7, last_active_day: "2026-12-10" }, "2026-12-14");
    assert.deepEqual([s.earned, s.total, s.percent, s.currentStreak, s.longestStreak, s.next.code], [1, 4, 25, 0, 7, "d"]);
    assert.equal(badgeSummary([], null).next, null);
  });
});

describe("groups privacy", () => {
  const now = new Date("2026-12-14T00:00:00Z");
  test("minors: date of birth decides; no date of birth counts as a minor", () => {
    assert.equal(isMinor({ dob: "2010-01-01" }, now), true);
    assert.equal(isMinor({ dob: "2008-12-13" }, now), false);
    assert.equal(isMinor({ class: "12" }, now), true);
    assert.equal(isMinor({}, now), true);
    assert.equal(consentRequired({ dob: "2010-01-01", dpdp_consent: { given: true } }, now), false);
    assert.equal(consentRequired({ dob: "1990-01-01" }, now), false);
  });

  test("display names and member refs", () => {
    assert.equal(displayName({ first_name: "priya", last_name: "mehta" }), "priya M");
    assert.equal(displayName({ name: "Ravi Kumar Rao" }), "Ravi K");
    assert.equal(displayName({}), "Learner");
    const r = memberRef("g1", "u1");
    assert.match(r, /^[a-f\d]{20}$/);
    assert.notEqual(r, memberRef("g2", "u1"));
  });
});

describe("live", () => {
  const start = new Date("2026-12-14T10:00:00Z");
  const s = { scheduledAt: start, durationMin: 30 };
  test("join opens 10 minutes early and closes at the end", () => {
    const at = (m) => liveTiming(s, new Date(start.getTime() + m * MIN));
    assert.deepEqual([at(-11).joinOpen, at(-10).joinOpen, at(29).joinOpen, at(30).joinOpen], [false, true, true, false]);
    assert.deepEqual([at(-1).status, at(0).status, at(30).status], ["upcoming", "live", "ended"]);
  });
  test("audience: class and school", () => {
    const u = { class: "8", school_code: "S1" };
    assert.equal(forStudent({ className: "Class 8" }, u), true);
    assert.equal(forStudent({ className: "9" }, u), false);
    assert.equal(forStudent({ schoolCode: "S2" }, u), false);
    assert.equal(forStudent({}, u), true);
  });
});

describe("reports", () => {
  test("study_days win over watch rows for the same day; deltas vs. the previous 7 days", () => {
    const today = "2026-12-14";
    const at = (day) => new Date(`${day}T06:00:00Z`);
    const watch = [
      { updated_at: at("2026-12-14"), watched_duration: "600", video_duration: "600" },
      { updated_at: at("2026-12-13"), watched_duration: "120", video_duration: "600" },
      { updated_at: at("2026-12-05"), watched_duration: "00:30:00", video_duration: "00:30:00" },
      { updated_at: at("2026-11-01"), watched_duration: "600", video_duration: "600" },
    ];
    const days = dailyActivity(watch, [{ date: "2026-12-13", minutes: 25, videosFinished: 2 }], today);
    const w = weekBlock(days, today, { current_streak: 3, last_active_day: "2026-12-13" });
    assert.deepEqual([w.start, w.end, w.studyMinutes, w.videosCompleted, w.activeDays, w.currentStreak], ["2026-12-08", today, 35, 3, 2, 3]);
    assert.deepEqual(w.deltas, { studyMinutes: 5, videosCompleted: 2 });
  });

  test("subject percents average the chapters, syllabus order", () => {
    const rows = [
      { subjectRef: "s2", subjectTitle: "Science", subjectOrder: 2, percent: 50 },
      { subjectRef: "s1", subjectTitle: "Maths", subjectOrder: 1, percent: 100 },
      { subjectRef: "s1", subjectTitle: "Maths", subjectOrder: 1, percent: 0 },
    ];
    assert.deepEqual(subjectPercents(rows), [
      { subjectRef: "s1", subjectTitle: "Maths", percent: 50 },
      { subjectRef: "s2", subjectTitle: "Science", percent: 50 },
    ]);
  });
});
