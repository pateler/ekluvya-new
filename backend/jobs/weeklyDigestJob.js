// Weekly parent digest generation (v2): one WeeklyDigest per (child, ISO week, language), then an in-app notification
// and, only in a live production deploy, an e-mail. Gated: runs only when WORKERS_ENABLED=true AND DEPLOY_ENV=production
// (otherwise logs "workers disabled"); single-instance lock per week; batches; one retry with backoff; skips parents who
// disabled digests (global or per child) or revoked consent; defers during quiet hours (IST).
import StudentLink from "../models/StudentLink.js";
import User from "../models/User.js";
import ParentPreference from "../models/ParentPreference.js";
import WeeklyDigest from "../models/WeeklyDigest.js";
import { createWorkerLock } from "../lib/workerLock.js";
import { istDay, istTime } from "../lib/istDay.js";
import { isProviderMock } from "../lib/providerMode.js";
import { isProductionDeploy, workersEnabled } from "../lib/safety.js";
import { isInQuietHours } from "../services/reminderService.js";
import { buildParentDashboard } from "../services/parentDashboardService.js";
import { ensureDigest } from "../services/ai/digestService.js";
import { currentWeek, parentFacts } from "../services/portalFacts.js";
import { notify } from "../services/notificationInboxService.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function runWeeklyDigestJob({ now = new Date(), dryRun = false, force = false, batchSize = 100, backoffMs = 2000, provider } = {}) {
  if (!force && !workersEnabled()) {
    console.log("[weekly-digest-job] workers disabled");
    return { skipped: "workers_disabled" };
  }
  const week = currentWeek(now);
  const lock = createWorkerLock(`weeklyDigestV2:${week}`, 6 * 3600 * 1000);
  if (!dryRun && !(await lock.acquire())) return { skipped: "locked" };
  const stats = { week, scanned: 0, generated: 0, cached: 0, skipped_disabled: 0, deferred_quiet_hours: 0, failed: 0, delivered_inapp: 0, delivered_email: 0, delivered_mock: 0, dryRun };
  const cursor = StudentLink.find({ link_type: "parent", status: "active" }).select("student_id linked_user_id").sort({ _id: 1 }).lean().cursor({ batchSize });
  const prefs = new Map();
  for await (const link of cursor) {
    stats.scanned += 1;
    try {
      const pid = String(link.linked_user_id);
      if (!prefs.has(pid)) prefs.set(pid, (await ParentPreference.findOne({ user_id: link.linked_user_id }).lean()) ?? null);
      const pref = prefs.get(pid);
      const consent = pref?.consents?.find((c) => String(c.student_id) === String(link.student_id));
      const override = pref?.child_overrides?.find((c) => String(c.student_id) === String(link.student_id));
      if (pref?.digest_enabled === false || override?.digest_enabled === false || consent?.granted === false) { stats.skipped_disabled += 1; continue; }
      if (isInQuietHours(istTime(now), pref?.quiet_hours?.start ?? "21:30", pref?.quiet_hours?.end ?? "07:30")) { stats.deferred_quiet_hours += 1; continue; }
      if (dryRun) continue;
      const [parent, student] = await Promise.all([User.findById(link.linked_user_id).select("email first_name is_archived").lean(), User.findById(link.student_id).lean()]);
      if (!parent || parent.is_archived || !student || student.is_archived) continue;
      const language = pref?.language ?? "en";
      const run = () => ensureDigest({ kind: "parent_child", subjectId: student._id, week, language, loadFacts: async () => parentFacts(await buildParentDashboard(student, now)), basedOn: ["activity_7_days", "exam_results", "chapter_progress"], provider, now });
      let out = await run();
      if (out.failed) { await sleep(backoffMs); out = await run(); }
      if (out.failed) { stats.failed += 1; continue; }
      out.generated ? (stats.generated += 1) : (stats.cached += 1);
      // Deliver once per (digest, parent): the digest may have been generated earlier by a dashboard read.
      const claim = await WeeklyDigest.updateOne({ _id: out.digest._id, deliveredTo: { $ne: pid } }, { $addToSet: { deliveredTo: pid } });
      if (!claim.modifiedCount) continue;
      const channels = pref?.channels?.length ? pref.channels : [{ email: "email", whatsapp: "whatsapp", in_app: "inapp" }[pref?.digest_channel ?? "email"]];
      if (channels.includes("inapp")) { await notify(link.linked_user_id, { type: "digest_ready", params: { name: student.first_name ?? "", week }, link: "/parent" }); stats.delivered_inapp += 1; }
      if (channels.includes("email")) {
        if (isProductionDeploy() && !isProviderMock("email") && parent.email) {
          const { sendEmail } = await import("../services/sendEmail.js");
          await sendEmail({ email: parent.email, subject: `Ekluvya weekly update: ${student.first_name ?? "your child"}`, html: "<p>Your weekly summary is ready in the Ekluvya parent dashboard.</p>" });
          stats.delivered_email += 1;
        } else stats.delivered_mock += 1;
      }
      if (channels.includes("whatsapp")) stats.delivered_mock += 1; // WhatsApp goes through the existing mocked service only
    } catch (error) {
      stats.failed += 1;
      console.error("[weekly-digest-job] item failed:", error.message);
    }
  }
  if (!dryRun) await lock.release?.();
  return { ...stats, day: istDay(now) };
}
