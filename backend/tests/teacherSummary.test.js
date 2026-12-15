// Status rules and the validator that keeps the teacher analysis tied to the data.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { classify } from "../services/teacherDashboardService.js";
import { classAnalysis, studentSections, validateSections } from "../services/teacherSummaryService.js";

const rules = { excelling_from: 85, attention_below: 60, inactive_days: 3 };
const overview = {
  rules,
  student: { name: "Ananya S", days_away: 0, focus: { subject: "Maths" } },
  stats: { week_minutes: 300, prev_week_minutes: 300, active_days: 7, streak: 8 },
  subjects: [{ name: "Maths", average: 90 }, { name: "Physics", average: 74 }],
  // newest first: Maths fell 93 -> 86
  exams: [{ subject: "Maths", score: 86 }, { subject: "Physics", score: 75 }, { subject: "Maths", score: 93 }],
  revision: [{ title: "Friction" }],
};

describe("student status", () => {
  test("average and inactivity thresholds", () => {
    assert.equal(classify({ average: 91, daysAway: 0 }, rules), "excelling");
    assert.equal(classify({ average: 72, daysAway: 1 }, rules), "on_track");
    assert.equal(classify({ average: 59, daysAway: 0 }, rules), "attention");
    assert.equal(classify({ average: 95, daysAway: 3 }, rules), "attention");
    assert.equal(classify({ average: null, daysAway: null }, rules), "attention");
    assert.equal(classify({ average: null, daysAway: 0 }, rules), "on_track");
  });
});

describe("analysis grounding", () => {
  test("a score that slipped is listed under attention, never under improved", () => {
    for (const lang of ["en", "hi"]) {
      const s = studentSections(overview, lang);
      assert.match(s.attention, /93% .*86%/);
      assert.doesNotMatch(s.improved, /86|93/);
      assert.deepEqual(validateSections(s, s), []);
    }
  });

  test("rejects a fall under improved, invented numbers and invented names", () => {
    const source = studentSections(overview, "en");
    const bad = (patch) => validateSections({ ...source, ...patch }, source);
    assert.ok(bad({ improved: "Test scores slipped from 93% to 86%." }).includes("improved: describes a fall"));
    assert.ok(bad({ improved: "Maths went from 93% to 86%." }).includes("improved: describes a fall"));
    assert.ok(bad({ week: "Ananya S studied 9 hours." }).includes("week: number not in the data"));
    assert.ok(bad({ attention: "Rohan M needs help." }).includes("attention: name not in the data"));
    assert.ok(bad({ actions: "not a list" }).includes("actions: missing or malformed"));
  });

  test("class analysis is built from the rows only", () => {
    const student = (name, average, maths, days_away, status) => ({ id: name, name, average, subjects: [{ name: "Maths", average: maths }], days_away, status, focus: { subject: "Maths", minutes: 60 } });
    const a = classAnalysis({
      rules,
      subjects: ["Maths"],
      stats: { class_average: 68 },
      students: [student("Meera P", 91, 94, 0, "excelling"), student("Ishaan T", 47, 52, 9, "attention"), student("Rohan M", 54, 40, 6, "attention")],
    });
    assert.deepEqual(a.weak[0].students.map((s) => [s.name, s.score]), [["Rohan M", 40], ["Ishaan T", 52]]);
    assert.deepEqual(a.priority.map((p) => p.name), ["Ishaan T", "Rohan M"]);
    assert.deepEqual(a.mentors.map((m) => [m.name, m.score]), [["Meera P", 94]]);
    assert.ok(a.actions.length >= 3 && a.actions.length <= 5);
  });
});
