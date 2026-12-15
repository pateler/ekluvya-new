// Pure-rule tests: no database or network. Importing the services only defines mongoose models.
// Run: npm test   (node --test tests/)
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { isLegacySubscriptionActive } from "../services/entitlementService.js";
import { isCompleted, creditedMinutes } from "../services/progressService.js";
import { COMPLETION_RATIO } from "../services/studentProgress.service.js";
import { applyActivity, XP } from "../services/gamificationService.js";
import { gradeAnswer } from "../services/quickCheckService.js";
import { nextMastery, isWeak } from "../services/weakTopicService.js";
import { sm2, MAX_INTERVAL_DAYS } from "../lib/sm2.js";

const NOW = new Date("2026-12-10T06:00:00Z");
const LATER = "2026-12-31T00:00:00Z";
const EARLIER = "2026-12-01T00:00:00Z";

describe("entitlement", () => {
  test("legacy: needs an end_date on or after now", () => {
    assert.equal(isLegacySubscriptionActive({ end_date: LATER }, NOW), true);
    assert.equal(isLegacySubscriptionActive({ end_date: NOW }, NOW), true);
    assert.equal(isLegacySubscriptionActive({ end_date: EARLIER }, NOW), false);
    assert.equal(isLegacySubscriptionActive({}, NOW), false);
    assert.equal(isLegacySubscriptionActive(null, NOW), false);
  });
});

describe("progress", () => {
  test("completion at the shared ratio, never for unknown duration", () => {
    assert.equal(isCompleted(COMPLETION_RATIO * 600, 600), true);
    assert.equal(isCompleted(COMPLETION_RATIO * 600 - 1, 600), false);
    assert.equal(isCompleted(600, 0), false);
    assert.equal(isCompleted("590", 600), true);
  });

  test("credited minutes: forward only, capped per save", () => {
    assert.equal(creditedMinutes(0, 120), 2);
    assert.equal(creditedMinutes(300, 120), 0);
    assert.equal(creditedMinutes(null, 60), 1);
    assert.equal(creditedMinutes(0, 10 * 3600), 10);
  });

  test("activity: XP, streak continues on consecutive days, resets after a gap", () => {
    const day1 = applyActivity(null, { minutes: 5, videosCompleted: 1, checksAnswered: 2, checksCorrect: 1 }, "2026-12-09");
    assert.equal(day1.next.xp, 5 * XP.PER_MINUTE + XP.VIDEO_COMPLETED + XP.CHECK_CORRECT);
    assert.equal(day1.next.current_streak, 1);
    const day2 = applyActivity(day1.next, { minutes: 1 }, "2026-12-10");
    assert.equal(day2.next.current_streak, 2);
    assert.equal(day2.next.longest_streak, 2);
    const gap = applyActivity(day2.next, { minutes: 1 }, "2026-12-13");
    assert.equal(gap.next.current_streak, 1);
    assert.equal(gap.next.longest_streak, 2);
  });

  test("activity: no streak without real activity; goal bonus once per day; correct <= answered", () => {
    assert.equal(applyActivity(null, { minutes: 0 }, "2026-12-10").next.current_streak, 0);
    const met = applyActivity({ daily_goal_minutes: 10 }, { minutes: 10 }, "2026-12-10");
    assert.equal(met.goalJustMet, true);
    assert.equal(met.next.goals_met_total, 1);
    const again = applyActivity(met.next, { minutes: 10 }, "2026-12-10");
    assert.equal(again.goalJustMet, false);
    assert.equal(again.next.goals_met_total, 1);
    assert.equal(applyActivity(null, { checksAnswered: 1, checksCorrect: 5 }, "2026-12-10").next.checks_correct_total, 1);
  });

  test("weak topics: EMA mastery, weak only after enough attempts", () => {
    assert.equal(nextMastery(0, 0, true), 1);
    assert.equal(nextMastery(1, 1, false), 0.7);
    assert.equal(isWeak({ attempts: 2, mastery: 0 }), false);
    assert.equal(isWeak({ attempts: 3, mastery: 0.5 }), true);
    assert.equal(isWeak({ attempts: 3, mastery: 0.6 }), false);
  });
});

describe("quick-check grading", () => {
  test("case, spacing and numeric form are normalised", () => {
    assert.equal(gradeAnswer("Photosynthesis", "  photosynthesis "), true);
    assert.equal(gradeAnswer("Newton's  first law", "newton's first law"), true);
    assert.equal(gradeAnswer("0.5", "0.50"), true);
    assert.equal(gradeAnswer("12", "12.0"), true);
    assert.equal(gradeAnswer("0", "0"), true);
  });

  test("wrong, empty and missing answers are not correct", () => {
    assert.equal(gradeAnswer("B", "C"), false);
    assert.equal(gradeAnswer("0.5", "0.51"), false);
    assert.equal(gradeAnswer("A", ""), false);
    assert.equal(gradeAnswer("", ""), false);
    assert.equal(gradeAnswer(undefined, undefined), false);
  });
});

describe("SM-2", () => {
  test("first, second and third good reviews: 1, 6, then interval x ease", () => {
    const r1 = sm2({}, 4, NOW);
    assert.deepEqual([r1.repetitions, r1.intervalDays, r1.easeFactor], [1, 1, 2.5]);
    const r2 = sm2(r1, 4, NOW);
    assert.equal(r2.intervalDays, 6);
    const r3 = sm2(r2, 5, NOW);
    assert.equal(r3.intervalDays, Math.round(6 * 2.5));
    assert.equal(r3.easeFactor, 2.6);
    assert.equal(r3.nextReviewAt.getTime() - NOW.getTime(), r3.intervalDays * 86400000);
  });

  test("a lapse resets repetitions, counts the lapse, ease never below 1.3, interval capped", () => {
    const lapsed = sm2({ repetitions: 5, intervalDays: 40, easeFactor: 1.35, lapses: 0 }, 0, NOW);
    assert.deepEqual([lapsed.repetitions, lapsed.intervalDays, lapsed.lapses], [0, 1, 1]);
    assert.equal(lapsed.easeFactor, 1.3);
    assert.equal(sm2({ repetitions: 9, intervalDays: 300, easeFactor: 2.5 }, 5, NOW).intervalDays, MAX_INTERVAL_DAYS);
    assert.equal(sm2({}, 99, NOW).lastGrade, 5);
  });
});

