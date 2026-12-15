// My Learning chapter completion (pure). Includes the reference screens' 400% regression.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bestWatchByVideo, chapterCompletion, clampPercent, groupChapterRows, toSeconds } from "../services/myLearning/chapterCompletion.js";

const row = (media_id, watched, total = "600", updated_at = "2026-12-10T10:00:00Z") => ({ media_id, watched_duration: String(watched), video_duration: total, updated_at });

test("400% regression: four watch events of ONE video in a one-video chapter = 1 of 1, 100%", () => {
  const events = [row("v1", 600), row("v1", 600), row("v1", 590), row("v1", 600)];
  const r = chapterCompletion(["v1"], bestWatchByVideo(events));
  assert.deepEqual([r.videosDone, r.videosTotal, r.percent, r.state], [1, 1, 100, "completed"]);
});

test("'4 of 1 videos': watched videos that are no longer in the chapter do not count", () => {
  const events = [row("v1", 600), row("old1", 600), row("old2", 600), row("old3", 600)];
  const r = chapterCompletion(["v1"], bestWatchByVideo(events));
  assert.equal(r.videosDone, 1);
  assert.equal(r.videosTotal, 1);
  assert.ok(r.percent <= 100);
});

test("unique completed videos over the current chapter size; the percentage is never above 100", () => {
  const events = [row("a", 600), row("a", 600), row("b", 540), row("c", 100)];
  const r = chapterCompletion(["a", "b", "c", "d", "e", "f"], bestWatchByVideo(events));
  assert.deepEqual([r.videosDone, r.videosTotal, r.percent, r.state], [2, 6, 33, "in_progress"]);
});

test("90% rule, best position wins, HH:MM:SS durations and catalogue fallback", () => {
  assert.equal(chapterCompletion(["a"], bestWatchByVideo([row("a", 539)])).videosDone, 0);
  assert.equal(chapterCompletion(["a"], bestWatchByVideo([row("a", 100), row("a", 540), row("a", 200)])).videosDone, 1);
  assert.equal(chapterCompletion(["a"], bestWatchByVideo([row("a", 545, "00:10:00")])).videosDone, 1);
  const noDuration = bestWatchByVideo([{ media_id: "a", watched_duration: "560", video_duration: "" }], new Map([["a", 600]]));
  assert.equal(chapterCompletion(["a"], noDuration).videosDone, 1);
  // a position beyond the duration is clamped, never inflating anything
  assert.equal(bestWatchByVideo([row("a", 99999)]).get("a").positionSec, 600);
});

test("not started = 0%; an empty chapter is 0% and never NaN; duplicate ids in the chapter list count once", () => {
  const none = chapterCompletion(["a", "b"], bestWatchByVideo([]));
  assert.deepEqual([none.percent, none.state], [0, "not_started"]);
  const empty = chapterCompletion([], bestWatchByVideo([row("a", 600)]));
  assert.deepEqual([empty.videosDone, empty.videosTotal, empty.percent], [0, 0, 0]);
  assert.equal(chapterCompletion(["a", "a"], bestWatchByVideo([row("a", 600)])).videosTotal, 1);
  assert.equal(clampPercent(5, 2), 100);
  assert.equal(clampPercent(-1, 2), 0);
  assert.equal(toSeconds("junk"), 0);
});

test("grouping: filters by subject and state, sorts, totals cover every row", () => {
  const rows = [
    { chapterRef: "1", title: "A", subjectRef: "s1", subjectOrder: 1, number: 2, percent: 50, state: "in_progress", lastWatchedAt: "2026-12-01" },
    { chapterRef: "2", title: "B", subjectRef: "s1", subjectOrder: 1, number: 1, percent: 100, state: "completed", lastWatchedAt: "2026-12-05" },
    { chapterRef: "3", title: "C", subjectRef: "s2", subjectOrder: 2, number: 1, percent: 0, state: "not_started", lastWatchedAt: null },
  ];
  assert.deepEqual(groupChapterRows(rows).list.map((r) => r.chapterRef), ["2", "1", "3"]);
  assert.deepEqual(groupChapterRows(rows, { sort: "syllabus" }).list.map((r) => r.chapterRef), ["2", "1", "3"]);
  assert.deepEqual(groupChapterRows(rows, { sort: "progress" }).list.map((r) => r.chapterRef), ["2", "1", "3"]);
  assert.deepEqual(groupChapterRows(rows, { subject: "s1", state: "in_progress" }).list.map((r) => r.chapterRef), ["1"]);
  assert.deepEqual(groupChapterRows(rows).totals, { chapters: 3, completed: 1, inProgress: 1, notStarted: 1 });
});
