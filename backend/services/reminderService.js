// new file (F3). Study reminders.
// Rules: off until the learner opts in; never inside quiet hours (IST); at most one per learner per
// IST day (unique reminder_logs index); skipped when today's goal is already met.
// Channels: in_app (stored in reminder_logs), email (services/sendEmail.js), whatsapp
// (services/aisensyService.js, only with recorded consent and AISENSY_REMINDER_CAMPAIGN set).
import LearnerStat from "../models/LearnerStat.js";
import Profile from "../models/Profile.js";
import ReminderLog from "../models/ReminderLog.js";
import ReminderPreference from "../models/ReminderPreference.js";
import User from "../models/User.js";
import { istDay, istTime } from "../lib/istDay.js";
import { sendEmail } from "./sendEmail.js";
import { sendWhatsAppMessage } from "./aisensyService.js";

const DEFAULTS = {
  enabled: false,
  channels: { whatsapp: false, email: false, in_app: true },
  preferred_time: "18:00",
  quiet_hours: { start: "21:30", end: "07:30" },
  timezone: "Asia/Kolkata",
};

// Pure: is HH:MM inside [start, end)? Handles windows that cross midnight (21:30 -> 07:30).
export function isInQuietHours(hhmm, start, end) {
  if (!start || !end || start === end) return false;
  return start < end ? hhmm >= start && hhmm < end : hhmm >= start || hhmm < end;
}

// Pure: should a reminder go out now for this preference?
export function isDue(pref, nowHHMM) {
  if (!pref?.enabled) return false;
  if (nowHHMM < (pref.preferred_time || DEFAULTS.preferred_time)) return false;
  const quiet = pref.quiet_hours || DEFAULTS.quiet_hours;
  return !isInQuietHours(nowHHMM, quiet.start, quiet.end);
}

const view = (pref) => ({
  enabled: pref?.enabled ?? DEFAULTS.enabled,
  channels: { ...DEFAULTS.channels, ...(pref?.channels || {}) },
  preferred_time: pref?.preferred_time || DEFAULTS.preferred_time,
  quiet_hours: { ...DEFAULTS.quiet_hours, ...(pref?.quiet_hours || {}) },
  timezone: pref?.timezone || DEFAULTS.timezone,
  consent_at: pref?.consent_at || null,
});

export async function getPreferences(owner) {
  return view(await ReminderPreference.findOne(owner).lean());
}

export async function updatePreferences(owner, body, consentSource) {
  const $set = { ...owner };
  if (body.enabled !== undefined) $set.enabled = body.enabled;
  if (body.preferred_time) $set.preferred_time = body.preferred_time;
  if (body.quiet_hours) {
    if (body.quiet_hours.start) $set["quiet_hours.start"] = body.quiet_hours.start;
    if (body.quiet_hours.end) $set["quiet_hours.end"] = body.quiet_hours.end;
  }
  for (const channel of ["whatsapp", "email", "in_app"]) {
    if (body.channels?.[channel] !== undefined) $set[`channels.${channel}`] = body.channels[channel];
  }
  // DPDP: record when and from where outbound channels were switched on.
  if (body.channels?.whatsapp || body.channels?.email) {
    $set.consent_at = new Date();
    $set.consent_source = consentSource;
  }
  const pref = await ReminderPreference.findOneAndUpdate(owner, { $set }, { upsert: true, new: true, runValidators: true }).lean();
  return view(pref);
}

async function deliver(pref) {
  const user = await User.findById(pref.user_id).select("first_name email mobile phone country_code").lean();
  if (!user) return { status: "skipped", reason: "user_missing" };
  const profile = pref.profile_id ? await Profile.findById(pref.profile_id).select("name profile_name").lean() : null;
  const name = profile?.name || profile?.profile_name || user.first_name || "there";

  if (pref.channels?.whatsapp && pref.consent_at && process.env.AISENSY_REMINDER_CAMPAIGN && (user.mobile || user.phone)) {
    const digits = String(user.mobile || user.phone).replace(/\D/g, "").slice(-10);
    await sendWhatsAppMessage({ phone: `91${digits}`, userName: name, source: "study-reminder" });
    return { status: "sent", channel: "whatsapp" };
  }
  if (pref.channels?.email && pref.consent_at && user.email) {
    await sendEmail({
      email: user.email,
      subject: "Your Ekluvya study time",
      html: `<p>Hi ${String(name).replace(/[<>&"]/g, "")},</p><p>A few minutes today keeps your streak going. Pick up where you left off on Ekluvya.</p>`,
    });
    return { status: "sent", channel: "email" };
  }
  return { status: "sent", channel: "in_app" };
}

/**
 * One scan: finds due preferences and sends at most one reminder per learner per IST day.
 * @returns {Promise<{ scanned: number, sent: number, skipped: number, failed: number }>}
 */
export async function runReminderScan(now = new Date(), { batchSize = 200 } = {}) {
  const day = istDay(now);
  const hhmm = istTime(now);
  const stats = { scanned: 0, sent: 0, skipped: 0, failed: 0 };

  const cursor = ReminderPreference.find({ enabled: true, preferred_time: { $lte: hhmm } }).lean().cursor({ batchSize });
  for await (const pref of cursor) {
    stats.scanned += 1;
    if (!isDue(pref, hhmm)) continue;
    const owner = { user_id: pref.user_id, profile_id: pref.profile_id };

    // Claim today's slot first: the unique index makes this the once-per-day guarantee.
    let log;
    try {
      log = await ReminderLog.create({ ...owner, day, channel: "in_app", status: "queued" });
    } catch (error) {
      if (error?.code === 11000) continue; // already handled today
      throw error;
    }

    const stat = await LearnerStat.findOne(owner).select("today").lean();
    if (stat?.today?.day === day && stat.today.goal_met) {
      await ReminderLog.updateOne({ _id: log._id }, { $set: { status: "skipped", reason: "goal_met" } });
      stats.skipped += 1;
      continue;
    }

    try {
      const result = await deliver(pref);
      await ReminderLog.updateOne(
        { _id: log._id },
        { $set: { status: result.status, channel: result.channel || "in_app", reason: result.reason } },
      );
      stats[result.status === "sent" ? "sent" : "skipped"] += 1;
    } catch (error) {
      await ReminderLog.updateOne({ _id: log._id }, { $set: { status: "failed", reason: String(error.message).slice(0, 200) } });
      stats.failed += 1;
    }
  }
  return stats;
}

/** In-app reminders for the learner (newest first). */
export async function listInbox(owner, { skip = 0, limit = 20 } = {}) {
  const filter = { ...owner, channel: "in_app", status: "sent" };
  const [items, total] = await Promise.all([
    ReminderLog.find(filter).sort({ created_at: -1 }).skip(skip).limit(limit).lean(),
    ReminderLog.countDocuments(filter),
  ]);
  return {
    total,
    items: items.map((r) => ({ id: String(r._id), day: r.day, read: Boolean(r.read_at), created_at: r.created_at })),
  };
}

