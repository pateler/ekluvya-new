// new file (F14). E-mails each linked parent a weekly digest per child on Sunday
// from WEEKLY_DIGEST_HOUR_IST (default 18) IST. One run per IST week across all processes
// (lib/workerLock.js, key weeklyDigest:<sunday>). Off unless WEEKLY_DIGEST_WORKER_ENABLED=true.
// shortcut: a crash mid-run skips the rest of that week's batch (the week's lock is held); add a
// per-link sent marker if digests must be guaranteed.
import StudentLink from "../models/StudentLink.js";
import User from "../models/User.js";
import { createWorkerLock } from "../lib/workerLock.js";
import { istDay, istTime } from "../lib/istDay.js";
import { sendEmail } from "./sendEmail.js";
import { buildWeeklyDigest } from "./weeklyDigestService.js";
import ParentPreference from "../models/ParentPreference.js";

const CHECK_MS = 15 * 60 * 1000;
let timer = null;
let active = null;

export const isWeeklyDigestEnabled = () =>
  String(process.env.WEEKLY_DIGEST_WORKER_ENABLED || "false").trim().toLowerCase() === "true";

const escapeHtml = (text) => String(text).replace(/[<>&"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export async function runWeeklyDigest(now = new Date()) {
  const stats = { parents: 0, sent: 0, failed: 0 };
  const cursor = StudentLink.find({ link_type: "parent", status: "active" }).select("student_id linked_user_id").lean().cursor({ batchSize: 200 });
  for await (const link of cursor) {
    try {
      const [parent, student] = await Promise.all([
        User.findById(link.linked_user_id).select("email first_name is_archived").lean(),
        User.findById(link.student_id).select("first_name last_name class section is_archived").lean(),
      ]);
      if (!parent?.email || parent.is_archived || !student || student.is_archived) continue;
      // A parent can switch the digest off or choose another channel in the dashboard settings.
      const pref = await ParentPreference.findOne({ user_id: link.linked_user_id }).select("digest_enabled digest_channel").lean();
      if (pref && (pref.digest_enabled === false || (pref.digest_channel && pref.digest_channel !== "email"))) continue;
      stats.parents += 1;
      const digest = await buildWeeklyDigest(student, now);
      await sendEmail({
        email: parent.email,
        subject: `Ekluvya weekly update: ${digest.student.name}`,
        html: `<p>Hi ${escapeHtml(parent.first_name || "there")},</p><p>${escapeHtml(digest.summary_text)}</p><p>See the full report in the Ekluvya parent dashboard.</p>`,
      });
      stats.sent += 1;
    } catch (error) {
      stats.failed += 1;
      console.error("[weekly-digest] send failed:", error.message);
    }
  }
  return stats;
}

const tick = () => {
  if (active) return active;
  active = (async () => {
    try {
      const now = new Date();
      const isSunday = new Date(`${istDay(now)}T00:00:00Z`).getUTCDay() === 0;
      const hour = Number(process.env.WEEKLY_DIGEST_HOUR_IST) || 18;
      if (!isSunday || Number(istTime(now).slice(0, 2)) < hour) return;
      const lock = createWorkerLock(`weeklyDigest:${istDay(now)}`, 7 * 24 * 60 * 60 * 1000);
      if (!(await lock.acquire())) return; // another process (or an earlier tick) has this week
      console.log("[weekly-digest] run", await runWeeklyDigest(now));
    } catch (error) {
      console.error("[weekly-digest] run failed:", error.message);
    } finally {
      active = null;
    }
  })();
  return active;
};

export const startWeeklyDigestWorker = () => {
  if (timer || !isWeeklyDigestEnabled()) return;
  timer = setInterval(tick, CHECK_MS);
  timer.unref();
  console.log("[weekly-digest] worker started");
};

export const stopWeeklyDigestWorker = async () => {
  clearInterval(timer);
  timer = null;
  if (active) await active;
};
