import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Studio from "../models/Studio.js";
import Master from "../models/MasterDetail.js";
import Episode from "../models/ShoSeriesEpisode.js";
import Watch from "../models/WatchDurationHistoryStudio.js";
import User from "../models/User.js";
import { getCourseUsageReport, durationSeconds, reportCsv } from "../services/courseUsageReport.service.js";
test("duration parsing and spreadsheet-safe CSV", () => {
  assert.equal(durationSeconds("01:29:13"), 5353);
  assert.equal(durationSeconds("15:47"), 947);
  assert.equal(durationSeconds("90.5"), 90.5);
  for (const value of [null, "", "bad", "1:99", -4, 0]) assert.equal(durationSeconds(value), null);
  assert.match(reportCsv([{ name: '=HYPERLINK("x")' }], ["name"]), /'=HYPERLINK/);
  assert.match(reportCsv([], ["userId"]), /userId/);
});

test("report scopes catalog, counts unique users/videos, retains zero-view videos and exports all users", async (t) => {
  const id = (n) => new mongoose.Types.ObjectId(n.toString(16).padStart(24, "0"));
  const chain = (rows) => ({ select: () => ({ lean: async () => rows }) });
  const providers = [{ _id: id(1), name: "Ekluvya" }];
  t.mock.method(Studio, "find", () => chain(providers));
  t.mock.method(Master.collection, "find", (match) => {
    assert.deepEqual(match.channels.$in.map(String), providers.map((provider) => String(provider._id)));
    assert.equal(String(match.course), "6821898abb3ce02722ed05b6");
    assert.equal(match.is_published, 1);
    return { toArray: async () => [{ _id: id(2), sho_type: 2 }, { _id: id(3), sho_type: 1, video_duration: "60" }, { _id: id(4), sho_type: 1 }] };
  });
  t.mock.method(Episode, "find", () => chain([{ _id: id(5), video_duration: "02:00" }]));
  t.mock.method(Watch, "aggregate", (pipeline) => {
    assert.equal(pipeline[0].$match.media_id.$in.length, 3);
    assert.equal(pipeline[2].$match.seconds.$gt, 0);
    return { allowDiskUse: async () => [
      { _id: { user: id(10), media: id(5) }, seconds: 35 },
      { _id: { user: id(10), media: id(3) }, seconds: 10 },
      { _id: { user: id(11), media: id(5) }, seconds: 20 },
    ] };
  });
  t.mock.method(User, "find", () => chain([{ _id: id(10), first_name: "Test" }]));
  t.mock.method(mongoose.connection, "collection", () => ({ findOne: async () => ({ title: "NEET Entrance" }) }));
  const report = await getCourseUsageReport({ limit: "1" });
  assert.equal(report.summary.totalVideos, 3);
  assert.equal(report.summary.totalVideoLengthSeconds, 180);
  assert.equal(report.summary.missingVideoDurations, 1);
  assert.equal(report.summary.videosWithViewers, 2);
  assert.equal(report.summary.videosWithZeroViewers, 1);
  assert.equal(report.summary.uniqueUsers, 2);
  assert.equal(report.summary.recordedWatchedTimeSeconds, 65);
  assert.equal(report.users.length, 1);
  assert.equal(report.users[0].distinctVideosWatched, 2);
  assert.equal(report.users[0].watchedVideosLengthSeconds, 180);
  assert.equal(report.summary.providerId, String(id(1)));
  // Duplicate provider identities are combined without duplicating catalog rows.
  providers.push({ _id: id(6), name: "EKLUVYA" });
  const exported = await getCourseUsageReport({ limit: "1", page: "2" }, true);
  assert.deepEqual(exported.summary.providerIds, [String(id(1)), String(id(6))]);
  assert.equal(exported.summary.providerId, null);
  assert.equal(exported.summary.totalVideos, 3);
  assert.equal(exported.summary.uniqueUsers, 2);
  assert.equal(exported.summary.recordedWatchedTimeSeconds, 65);
  assert.equal(exported.users.length, 2);
  assert.equal(exported.users[1].userDetailsAvailable, false);
  await assert.rejects(getCourseUsageReport({ courseId: "invalid" }), /ObjectId/);
  await assert.rejects(getCourseUsageReport({ from: "2026-01-01" }), /Historical/);
  await assert.rejects(getCourseUsageReport({ page: "-1" }), /positive integer/);
});

