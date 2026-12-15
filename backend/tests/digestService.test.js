// Digest validator: ungrounded facts, misplaced sections, personal data, template fallback, provider failures.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { buildPayload, generateDigest, SECTION_KEYS, templateSections, validateSummary } from "../services/ai/digestService.js";

const facts = { week: "2026-W50", name: "Aarav", minutes: 200, prevMinutes: 260, videos: 5, prevVideos: 3, average: 86, prevAverage: 93, activeDays: 4, streak: 3, strengths: ["Algebra"], revision: ["Optics", "Mensuration"] };
const payload = buildPayload("parent_child", facts);
const good = {
  howTheWeekWent: "Aarav studied for 3 h 20 min and watched 5 videos. Test average: 86%.",
  whatImproved: "2 more videos than last week. Strong in Algebra.",
  needsAttention: "The test average is 7 points lower than last week. Needs revision: Optics and Mensuration.",
  howYouCanHelp: "Set aside a short practice session for Optics.",
};
const check = (patch, p = payload, kind = "parent_child") => validateSummary({ ...good, ...patch }, p, kind);

describe("validateSummary", () => {
  test("a grounded summary is accepted", () => assert.deepEqual(check({}), { ok: true, reasons: [] }));

  test("'Test scores slipped from 93% to 86%' is never accepted under What improved", () => {
    const v = check({ whatImproved: "Test scores slipped from 93% to 86%." });
    assert.equal(v.ok, false);
    assert.ok(v.reasons.includes("decline_under_improved"));
    assert.ok(v.reasons.includes("decrease_under_improved"));
    // even without a decline word, a falling pair is rejected
    assert.equal(check({ whatImproved: "Scores went from 93% to 86%." }).ok, false);
  });
  test("it is fine under Needs attention (grounded numbers)", () => assert.equal(check({ needsAttention: "Test scores slipped from 93% to 86%." }).ok, true));

  test("falls, lower trends and missed days under improved", () => {
    for (const text of ["Study time dropped.", "Fewer videos were watched.", "Aarav missed two days.", "Marks fell a little.", "Activity is lower."]) {
      assert.equal(check({ whatImproved: text }).ok, false, text);
    }
  });
  test("a rise claim that contradicts the data (average fell, study time fell)", () => {
    assert.ok(check({ whatImproved: "The test average improved this week." }).reasons.includes("rise_claim_contradicts_data"));
    assert.ok(check({ whatImproved: "Study time increased this week." }).reasons.includes("rise_claim_contradicts_data"));
    assert.equal(check({ whatImproved: "Watched more videos." }).ok, true);
  });
  test("revision topics under improved, strengths under needs attention", () => {
    assert.ok(check({ whatImproved: "Great work on Optics." }).reasons.includes("revision_topic_under_improved"));
    assert.ok(check({ needsAttention: "Algebra needs more practice." }).reasons.includes("strength_under_attention"));
  });
  test("numbers, percentages, names and dates not in the payload", () => {
    assert.ok(check({ howTheWeekWent: "Aarav scored 91% this week." }).reasons.some((r) => r.startsWith("ungrounded_number")));
    assert.ok(check({ howTheWeekWent: "Aarav watched 12 videos." }).reasons.some((r) => r.startsWith("ungrounded_number")));
    assert.ok(check({ howYouCanHelp: "Ask Rohan to help." }).reasons.some((r) => r.startsWith("ungrounded_name")));
    assert.ok(check({ howYouCanHelp: "Plan a test on 14 Dec." }).reasons.includes("ungrounded_date"));
    assert.ok(check({ howYouCanHelp: "Plan a test on December 14." }).reasons.includes("ungrounded_date"));
  });
  test("derived hours/minutes of a payload figure are allowed (200 min = 3 h 20 min)", () => assert.equal(check({ howTheWeekWent: "Aarav studied for 3 h 20 min." }).ok, true));
  test("personal data and unsafe text", () => {
    assert.ok(check({ howYouCanHelp: "Call us on 9876543210." }).reasons.includes("personal_data"));
    assert.ok(check({ howYouCanHelp: "Write to parent@example.com." }).reasons.includes("personal_data"));
    assert.ok(check({ howYouCanHelp: "See https://evil.test now." }).reasons.includes("personal_data"));
  });
  test("missing or empty sections, overlong text", () => {
    assert.equal(validateSummary({ ...good, howYouCanHelp: "" }, payload, "parent_child").ok, false);
    assert.equal(validateSummary({ ...good, whatImproved: undefined }, payload, "parent_child").ok, false);
    assert.equal(check({ howTheWeekWent: "x".repeat(900) }).ok, false);
    assert.equal(validateSummary(null, payload, "parent_child").ok, false);
  });
});

describe("templates always satisfy the validator", () => {
  const cases = [
    ["improving", { ...facts, prevMinutes: 100, prevAverage: 70 }],
    ["falling", facts],
    ["empty", { week: "2026-W50", name: "Aarav" }],
    ["single data point", { week: "2026-W50", name: "Aarav", average: 80 }],
    ["zero activity", { week: "2026-W50", name: "Aarav", minutes: 0, prevMinutes: 0, videos: 0, prevVideos: 0, activeDays: 0, streak: 0 }],
  ];
  for (const kind of Object.keys(SECTION_KEYS)) for (const [label, f] of cases) for (const lang of ["en", "hi"]) {
    test(`${kind} / ${label} / ${lang}`, () => {
      const p = buildPayload(kind, { ...f, students: 12, needsAttention: 2, activeToday: 9, mentors: ["Meera P"], priority: ["Rohan M", "Ishaan T"] });
      const t = templateSections(kind, p, lang);
      assert.deepEqual(validateSummary(t, p, kind), { ok: true, reasons: [] }, JSON.stringify(t));
    });
  }
});

describe("generateDigest", () => {
  const bad = JSON.stringify({ ...good, whatImproved: "Test scores slipped from 93% to 86%." });
  test("rejects, retries once, then accepts a good second answer", async () => {
    let calls = 0;
    const provider = { name: "fake", generate: async () => (++calls === 1 ? bad : JSON.stringify(good)) };
    const out = await generateDigest({ kind: "parent_child", payload, provider });
    assert.equal(calls, 2);
    assert.equal(out.source, "ai");
    assert.equal(out.sections.whatImproved, good.whatImproved);
  });
  test("two bad answers fall back to the deterministic template", async () => {
    let calls = 0;
    const provider = { name: "fake", generate: async () => { calls += 1; return bad; } };
    const out = await generateDigest({ kind: "parent_child", payload, provider });
    assert.equal(calls, 2);
    assert.equal(out.source, "template");
    assert.deepEqual(out.sections, templateSections("parent_child", payload, "en"));
    assert.equal(validateSummary(out.sections, payload, "parent_child").ok, true);
  });
  test("provider errors and non-JSON also fall back", async () => {
    for (const generate of [async () => { throw new Error("down"); }, async () => "not json at all"]) {
      const out = await generateDigest({ kind: "parent_child", payload, provider: { name: "fake", generate } });
      assert.equal(out.source, "template");
    }
  });
  test("the mock provider (dev/tests/staging) returns the template and never calls a model", async () => {
    const out = await generateDigest({ kind: "teacher_class", payload: buildPayload("teacher_class", { week: "2026-W50", name: "Class 8 A", students: 12, average: 72, prevAverage: 70 }) });
    assert.equal(out.provider, "mock");
    assert.equal(out.source, "template");
  });
});
