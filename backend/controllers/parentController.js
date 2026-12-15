// Parent dashboard. Routes must run sign-in and requireRole("parent") first, and
// requireStudentAccess("parent") before getChildProgress (middleware/rbac.js).
// A parent only ever sees children linked to them by an active parent link, which
// they create themselves with a code the child generated.
import StudentLink from "../models/StudentLink.js";
import User from "../models/User.js";
import { ROLE } from "../lib/roles.js";
import {
  MAX_CHILDREN_PER_PARENT,
  listStudentIdsFor,
  redeemCode,
  revokeLink,
  serializeLink,
} from "../services/studentLink.service.js";
import { getStudentDetail, getStudentsSummary } from "../services/studentProgress.service.js";
import { buildWeeklyDigest } from "../services/weeklyDigestService.js";
import ParentPreference from "../models/ParentPreference.js";
import { buildParentDashboard } from "../services/parentDashboardService.js";
import { getParentSummary } from "../services/parentSummaryService.js";

// Expected errors carry statusCode and a message safe to show; anything else is logged.
const sendError = (res, error, fallback) => {
  if (!error?.statusCode) console.error(`${fallback}:`, error);
  return res.status(error?.statusCode || 500).json({
    success: false,
    message: error?.statusCode ? error.message : fallback,
    ...(error?.details ? { details: error.details } : {}),
  });
};

// GET /api/parent/children
// Every linked child with summary numbers (at most MAX_CHILDREN_PER_PARENT, one page).
export const getChildren = async (req, res) => {
  try {
    const studentIds = await listStudentIdsFor({ linkedUserId: req.user._id, linkType: ROLE.PARENT });
    const data = await getStudentsSummary({ studentIds, page: 1, limit: MAX_CHILDREN_PER_PARENT });
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, "Unable to load your children");
  }
};

// GET /api/parent/children/:studentId?recent=
// req.student is set by requireStudentAccess("parent").
export const getChildProgress = async (req, res) => {
  try {
    const data = await getStudentDetail({ student: req.student, recentLimit: req.query.recent });
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, "Unable to load progress");
  }
};

// POST /api/parent/links   body: { code, relation? }
export const linkChild = async (req, res) => {
  try {
    const result = await redeemCode({
      parent: req.user,
      code: req.body?.code,
      relation: req.body?.relation,
    });
    return res.status(result.already_linked ? 200 : 201).json({
      success: true,
      message: result.already_linked
        ? "You are already linked to this child"
        : "Child linked successfully",
      data: result,
    });
  } catch (error) {
    return sendError(res, error, "Unable to link the child");
  }
};

// GET /api/parent/links
// The parent's active links, with each child's name, for managing them.
export const listLinks = async (req, res) => {
  try {
    const links = await StudentLink.find({
      linked_user_id: req.user._id,
      link_type: ROLE.PARENT,
      status: "active",
    })
      .sort({ created_at: 1 })
      .lean();
    const children = await User.find({ _id: { $in: links.map((l) => l.student_id) } })
      .select("first_name last_name")
      .lean();
    const names = new Map(children.map((c) => [String(c._id), c]));
    const data = links.map((link) => {
      const child = names.get(String(link.student_id));
      return {
        ...serializeLink(link),
        student_first_name: child?.first_name ?? null,
        student_last_name: child?.last_name ?? null,
      };
    });
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, "Unable to load links");
  }
};

// DELETE /api/parent/children/:studentId
// Removes the parent's own link to the child. requireStudentAccess("parent") has
// already checked the active link exists and set req.student.
export const unlinkChild = async (req, res) => {
  try {
    const existing = await StudentLink.findOne({
      student_id: req.student._id,
      linked_user_id: req.user._id,
      link_type: ROLE.PARENT,
      status: "active",
    })
      .select("_id")
      .lean();
    if (!existing) {
      return res.status(404).json({ success: false, message: "Student not found" });
    }
    const link = await revokeLink({
      actor: req.user,
      linkId: existing._id,
      reason: "Removed by parent",
    });
    return res.json({ success: true, message: "Child unlinked", data: link });
  } catch (error) {
    return sendError(res, error, "Unable to unlink the child");
  }
};

// F14 addition (nothing above changed).
// GET /api/parent/digest/:studentId — the child's last-7-days digest.
// req.student is set by requireStudentAccess("parent").
export const getWeeklyDigest = async (req, res) => {
  try {
    const data = await buildWeeklyDigest(req.student);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, "Unable to build the weekly digest");
  }
};

// Parent dashboard additions (nothing above changed).
// GET /api/parent/children/:studentId/dashboard — progress and results only.
export const getDashboard = async (req, res) => {
  try {
    return res.json({ success: true, data: await buildParentDashboard(req.student) });
  } catch (error) {
    return sendError(res, error, "Unable to load the dashboard");
  }
};

// GET /api/parent/children/:studentId/ai-summary?lang=en|hi
export const getSummary = async (req, res) => {
  try {
    return res.json({ success: true, data: await getParentSummary(req.student, req.query.lang === "hi" ? "hi" : "en") });
  } catch (error) {
    return sendError(res, error, "Unable to build the summary");
  }
};

const preferenceView = (doc) => ({
  digest_enabled: doc?.digest_enabled ?? true,
  digest_channel: doc?.digest_channel ?? "email",
  language: doc?.language ?? "en",
  quiet_hours: { start: doc?.quiet_hours?.start ?? "21:30", end: doc?.quiet_hours?.end ?? "07:30" },
  consents: (doc?.consents ?? []).map((c) => ({ student_id: String(c.student_id), granted: c.granted, at: c.at })),
});

// GET /api/parent/preferences
export const getPreferences = async (req, res) => {
  try {
    const doc = await ParentPreference.findOne({ user_id: req.user._id }).lean();
    return res.json({ success: true, data: preferenceView(doc) });
  } catch (error) {
    return sendError(res, error, "Unable to load your settings");
  }
};

// PUT /api/parent/preferences   body: { digest_enabled?, digest_channel?, language?, quiet_hours? }
export const updatePreferences = async (req, res) => {
  try {
    const { quiet_hours: quiet, digest_enabled, digest_channel, language } = req.body;
    const set = Object.fromEntries(
      Object.entries({ digest_enabled, digest_channel, language, "quiet_hours.start": quiet?.start, "quiet_hours.end": quiet?.end }).filter(([, v]) => v !== undefined),
    );
    // Keep the v2 channel list (/api/parent/v2/settings, weekly job) in step with the single dashboard channel.
    if (digest_channel) set.channels = [{ email: "email", whatsapp: "whatsapp", in_app: "inapp" }[digest_channel]];
    const doc = await ParentPreference.findOneAndUpdate(
      { user_id: req.user._id },
      { $set: set },
      { upsert: true, returnDocument: "after", lean: true },
    );
    return res.json({ success: true, data: preferenceView(doc) });
  } catch (error) {
    return sendError(res, error, "Unable to save your settings");
  }
};

// PUT /api/parent/children/:studentId/consent   body: { granted }
export const setConsent = async (req, res) => {
  try {
    const user_id = req.user._id;
    const entry = { student_id: req.student._id, granted: req.body.granted, at: new Date() };
    await ParentPreference.updateOne({ user_id }, { $pull: { consents: { student_id: entry.student_id } } }, { upsert: true });
    const doc = await ParentPreference.findOneAndUpdate({ user_id }, { $push: { consents: entry } }, { returnDocument: "after", lean: true });
    return res.json({ success: true, data: preferenceView(doc) });
  } catch (error) {
    return sendError(res, error, "Unable to record your consent");
  }
};
