// new file. Live classes for My Learning (MY-LEARNING-API.md §6). Reads the F17 LiveSession / LiveRegistration data;
// register and cancel stay on the F17 routes. Audience: a session with a schoolCode is shown only to students of
// that school; one with a className only to students of that class. joinUrl is sent only to registered students,
// from JOIN_EARLY_MIN before the start until the end.
import mongoose from "mongoose";
import LiveRegistration from "../../models/LiveRegistration.js";
import User from "../../models/User.js";
import { LiveSession } from "../../models/Learning.js";
import { LIVE_JOIN_EARLY_MIN, sampleLabelsOn } from "../../config/myLearning.js";

export const JOIN_EARLY_MIN = LIVE_JOIN_EARLY_MIN;
const MAX_SCAN = 500;
const MIN = 60_000;

const classKey = (v) => String(v ?? "").replace(/\D+/g, "") || String(v ?? "").trim().toLowerCase();

/** Pure: status and join window of one session at `now`. */
export function liveTiming(s, now = new Date()) {
  const start = new Date(s.scheduledAt).getTime();
  const end = start + (Number(s.durationMin) || 0) * MIN;
  const t = now.getTime();
  return {
    endsAt: new Date(end),
    status: t >= end ? "ended" : t >= start ? "live" : "upcoming",
    joinOpen: t >= start - JOIN_EARLY_MIN * MIN && t < end,
  };
}

/** Pure: true when the session is meant for this student. */
export function forStudent(s, user) {
  if (s.schoolCode && String(s.schoolCode) !== String(user?.school_code || "")) return false;
  if (s.className && classKey(s.className) !== classKey(user?.class)) return false;
  return true;
}

export function liveItem(s, registered, now = new Date()) {
  const { endsAt, status, joinOpen } = liveTiming(s, now);
  return {
    id: String(s._id),
    title: s.title,
    description: s.description || null,
    facultyName: s.facultyName || "",
    subject: s.subject || null,
    className: s.className || null,
    scheduledAt: s.scheduledAt,
    durationMin: s.durationMin,
    endsAt,
    registered,
    joinUrl: registered && joinOpen && !s.isCancelled && s.joinUrl ? s.joinUrl : null,
    status,
    ...(sampleLabelsOn() && s.isSample ? { isSample: true } : {}),
  };
}

export async function listLive(owner, { when = "upcoming", skip = 0, limit = 20 }, now = new Date()) {
  const user = await User.findById(owner.user_id).select("class school_code").lean();
  // Sessions last at most a few hours: anything that started in the last day may still be running.
  const recent = new Date(now.getTime() - 24 * 60 * MIN);
  const [ahead, past] = await Promise.all([
    LiveSession.find({ isCancelled: { $ne: true }, scheduledAt: { $gte: recent } }).sort({ scheduledAt: 1 }).limit(MAX_SCAN).select("-registeredUserIds").lean(),
    when === "past" ? LiveSession.find({ isCancelled: { $ne: true }, scheduledAt: { $lt: now } }).sort({ scheduledAt: -1 }).limit(MAX_SCAN).select("-registeredUserIds").lean() : [],
  ]);
  const mine = (list) => list.filter((s) => forStudent(s, user));
  const upcoming = mine(ahead).filter((s) => liveTiming(s, now).status !== "ended");
  const ended = mine(past).filter((s) => liveTiming(s, now).status === "ended");
  const list = when === "past" ? ended : upcoming;
  const page = list.slice(skip, skip + limit);
  const regs = page.length
    ? await LiveRegistration.find({ user_id: new mongoose.Types.ObjectId(String(owner.user_id)), profile_id: owner.profile_id ?? null, session_id: { $in: page.map((s) => s._id) }, status: { $ne: "cancelled" } }).select("session_id").lean()
    : [];
  const regSet = new Set(regs.map((r) => String(r.session_id)));
  return {
    items: page.map((s) => liveItem(s, regSet.has(String(s._id)), now)),
    total: list.length,
    counts: { upcoming: upcoming.length, liveNow: upcoming.filter((s) => liveTiming(s, now).status === "live").length },
  };
}
