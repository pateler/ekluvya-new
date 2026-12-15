// Per learner per IST day: minutes, videos finished, lessons (distinct videos), and an hour histogram.
// rollupDays() is pure; rebuildStudyDays() writes StudyDay rows (idempotent upsert by profileId+date) and refuses to
// run unless the database is local or this is a production deploy (never automatically on staging).
import mongoose from "mongoose";
import StudyDay from "../../models/StudyDay.js";
import { istDay } from "../../lib/istDay.js";
import { isProductionDeploy, mongoTarget } from "../../lib/safety.js";

export const COMPLETION_RATIO = 0.9;
/** Durations are stored as seconds or as "HH:MM:SS"/"MM:SS" strings in the old collections. */
export const toSeconds = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const text = String(v ?? "").trim();
  if (/^\d+(\.\d+)?$/.test(text)) return Number(text);
  if (/^\d+(:\d{1,2}){1,2}$/.test(text)) return text.split(":").reduce((acc, part) => acc * 60 + Number(part), 0);
  return 0;
};
const istHour = (d) => new Date(new Date(d).getTime() + 330 * 60000).getUTCHours();

/** rows: [{ media_id, watched_duration (s), video_duration (s), updated_at }] -> Map day -> { minutes, videosFinished, lessons, hours[24] } */
export function rollupDays(rows) {
  const best = new Map(); // one row per (day, video): the furthest position that day
  for (const r of rows) {
    if (!r.updated_at) continue;
    const day = istDay(r.updated_at);
    const key = `${day}|${r.media_id}`;
    const seconds = Number(r.watched_duration) > 0 ? Number(r.watched_duration) : 0;
    const prev = best.get(key);
    if (!prev || seconds > prev.seconds) best.set(key, { day, media: String(r.media_id), seconds, duration: Number(r.video_duration) || 0, hour: istHour(r.updated_at) });
  }
  const days = new Map();
  for (const b of best.values()) {
    const d = days.get(b.day) ?? { minutes: 0, videosFinished: 0, lessons: 0, hours: Array(24).fill(0) };
    d.minutes += b.seconds / 60;
    d.lessons += 1;
    if (b.duration && b.seconds >= b.duration * COMPLETION_RATIO) d.videosFinished += 1;
    d.hours[b.hour] += b.seconds / 60;
    days.set(b.day, d);
  }
  for (const d of days.values()) { d.minutes = Math.round(d.minutes); d.hours = d.hours.map((h) => Math.round(h)); }
  return days;
}

export async function rebuildStudyDays(profileId, from, to, { Watch } = {}) {
  if (!isProductionDeploy() && !mongoTarget().local) throw new Error("rebuildStudyDays refuses to run on a non-local database");
  const W = Watch ?? (await import("../../models/WatchDurationHistoryStudio.js")).default;
  const id = new mongoose.Types.ObjectId(String(profileId));
  const rows = await W.find({ user_id: id, updated_at: { $gte: new Date(`${from}T00:00:00+05:30`), $lt: new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86400000) } })
    .select("media_id watched_duration video_duration updated_at").lean();
  const days = rollupDays(rows.map((r) => ({ ...r, video_duration: toSeconds(r.video_duration) })));
  const ops = [...days].map(([date, d]) => ({ updateOne: { filter: { profileId: id, date }, update: { $set: { ...d } }, upsert: true } }));
  if (ops.length) await StudyDay.bulkWrite(ops);
  return { days: days.size };
}
