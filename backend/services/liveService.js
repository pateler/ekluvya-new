// new file (F17). Live doubt sessions on the mirrored LiveSession model
// (livesessions) with LiveRegistration (live_registrations) as the per-learner record.
// Registrations also $addToSet LiveSession.registeredUserIds so /api/v1 keeps seeing them.
// joinUrl is only returned to registered learners.
import LiveRegistration from "../models/LiveRegistration.js";
import { LiveSession } from "../models/Learning.js";
import { httpError } from "../lib/featureHandler.js";

const view = (s, registration) => ({
  id: String(s._id),
  title: s.title,
  description: s.description || "",
  chapter_slug: s.chapterSlug || null,
  faculty_name: s.facultyName,
  scheduled_at: s.scheduledAt,
  duration_min: s.durationMin,
  capacity: s.capacity ?? null,
  is_cancelled: Boolean(s.isCancelled),
  registered: Boolean(registration && registration.status !== "cancelled"),
  join_url: registration && registration.status !== "cancelled" && !s.isCancelled ? s.joinUrl : undefined,
});

const upcomingFilter = () => ({ isCancelled: { $ne: true }, scheduledAt: { $gte: new Date(Date.now() - 2 * 60 * 60 * 1000) } });

export async function listSessions(owner, { skip = 0, limit = 20 }) {
  const filter = upcomingFilter();
  const [items, total] = await Promise.all([
    LiveSession.find(filter).sort({ scheduledAt: 1 }).skip(skip).limit(limit).select("-registeredUserIds").lean(),
    LiveSession.countDocuments(filter),
  ]);
  const regs = await LiveRegistration.find({ ...owner, session_id: { $in: items.map((s) => s._id) } }).lean();
  const regMap = new Map(regs.map((r) => [String(r.session_id), r]));
  return { total, items: items.map((s) => view(s, regMap.get(String(s._id)))) };
}

export async function register(owner, sessionId) {
  const session = await LiveSession.findOne({ _id: sessionId, ...upcomingFilter() }).select("-registeredUserIds").lean();
  if (!session) throw httpError("Session not found", 404);
  if (session.capacity) {
    const taken = await LiveRegistration.countDocuments({ session_id: session._id, status: "registered" });
    if (taken >= session.capacity) throw httpError("This session is full", 409);
  }
  const registration = await LiveRegistration.findOneAndUpdate(
    { ...owner, session_id: session._id },
    { $set: { status: "registered" }, $setOnInsert: { ...owner, session_id: session._id } },
    { upsert: true, new: true },
  ).lean();
  await LiveSession.updateOne({ _id: session._id }, { $addToSet: { registeredUserIds: owner.user_id } });
  return view(session, registration);
}

export async function cancel(owner, sessionId) {
  const registration = await LiveRegistration.findOneAndUpdate(
    { ...owner, session_id: sessionId, status: "registered" },
    { $set: { status: "cancelled" } },
    { new: true },
  ).lean();
  if (!registration) throw httpError("Registration not found", 404);
  // Drop the v1 mirror only when no other profile of the account is still registered.
  if (!(await LiveRegistration.exists({ user_id: owner.user_id, session_id: sessionId, status: "registered" }))) {
    await LiveSession.updateOne({ _id: sessionId }, { $pull: { registeredUserIds: owner.user_id } });
  }
  return { session_id: String(sessionId), registered: false };
}

export async function mySessions(owner, { skip = 0, limit = 20 }) {
  const filter = { ...owner, status: "registered" };
  const [regs, total] = await Promise.all([
    LiveRegistration.find(filter).sort({ created_at: -1 }).skip(skip).limit(limit).lean(),
    LiveRegistration.countDocuments(filter),
  ]);
  const sessions = await LiveSession.find({ _id: { $in: regs.map((r) => r.session_id) } }).select("-registeredUserIds").lean();
  const byId = new Map(sessions.map((s) => [String(s._id), s]));
  return {
    total,
    items: regs.filter((r) => byId.has(String(r.session_id))).map((r) => view(byId.get(String(r.session_id)), r)),
  };
}

export async function createSession(authorId, body) {
  const session = await LiveSession.create({
    title: body.title,
    description: body.description,
    chapterSlug: body.chapter_slug,
    facultyName: body.faculty_name,
    scheduledAt: new Date(body.scheduled_at),
    durationMin: body.duration_min,
    joinUrl: body.join_url,
    capacity: body.capacity,
    createdBy: authorId,
  });
  return view(session.toObject(), null);
}

export async function cancelSession(sessionId, authorId) {
  const result = await LiveSession.updateOne({ _id: sessionId, ...(authorId ? { createdBy: authorId } : {}) }, { $set: { isCancelled: true } });
  if (!result.matchedCount) throw httpError("Session not found", 404);
  return { session_id: String(sessionId), is_cancelled: true };
}

// Live-session reminders (in-app "live_reminder"), produced only by the reminder worker, which starts only when
// WORKERS_ENABLED=true AND DEPLOY_ENV=production (server.js). Each session is claimed once (reminderSentAt), then
// every active registration is notified. Lead time: LIVE_REMINDER_LEAD_MIN (default 30).
export async function runLiveReminderScan(now = new Date()) {
  const { notify } = await import("./notificationInboxService.js");
  const lead = (Number(process.env.LIVE_REMINDER_LEAD_MIN) || 30) * 60 * 1000;
  const due = await LiveSession.find({ isCancelled: { $ne: true }, reminderSentAt: null, scheduledAt: { $gt: now, $lte: new Date(now.getTime() + lead) } })
    .select("_id title scheduledAt").limit(200).lean();
  let sessions = 0;
  let notified = 0;
  for (const s of due) {
    const claim = await LiveSession.updateOne({ _id: s._id, reminderSentAt: null }, { $set: { reminderSentAt: now } }, { strict: false });
    if (!claim.modifiedCount) continue; // another instance took it
    sessions += 1;
    const users = await LiveRegistration.distinct("user_id", { session_id: s._id, status: { $ne: "cancelled" } });
    for (const userId of users) {
      if (await notify(userId, { type: "live_reminder", params: { title: s.title, at: s.scheduledAt }, link: "/live" })) notified += 1;
    }
  }
  return { sessions, notified };
}
