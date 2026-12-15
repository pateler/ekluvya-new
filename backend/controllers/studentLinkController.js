// The student's side of linking: see who is linked, create / cancel a parent link
// code, and remove a linked parent. Routes must run sign-in and
// requireRole("student") first.
import StudentLinkCode from "../models/StudentLinkCode.js";
import {
  generateCode,
  listLinksForStudent,
  revokeLink,
} from "../services/studentLink.service.js";

// Expected errors carry statusCode and a message safe to show; anything else is logged.
const sendError = (res, error, fallback) => {
  if (!error?.statusCode) console.error(`${fallback}:`, error);
  return res.status(error?.statusCode || 500).json({
    success: false,
    message: error?.statusCode ? error.message : fallback,
    ...(error?.details ? { details: error.details } : {}),
  });
};

// GET /api/student/links
// Active teachers and parents, names only.
export const getMyLinks = async (req, res) => {
  try {
    const data = await listLinksForStudent(req.user._id);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, "Unable to load your parents and teachers");
  }
};

// POST /api/student/link-codes
// A new parent link code, shown once. Earlier unused codes stop working.
export const createLinkCode = async (req, res) => {
  try {
    const data = await generateCode({ student: req.user });
    res.set("Cache-Control", "no-store");
    return res.status(201).json({
      success: true,
      message: "Share this code with your parent. It works once and expires in 24 hours.",
      data,
    });
  } catch (error) {
    return sendError(res, error, "Unable to create a code");
  }
};

// DELETE /api/student/link-codes
// Cancels the student's unused code(s). Succeeds even when there is none.
export const cancelLinkCode = async (req, res) => {
  try {
    const result = await StudentLinkCode.deleteMany({ student_id: req.user._id, used_at: null });
    return res.json({
      success: true,
      message: result.deletedCount ? "Code cancelled" : "No active code",
      data: { cancelled: result.deletedCount },
    });
  } catch (error) {
    return sendError(res, error, "Unable to cancel the code");
  }
};

// DELETE /api/student/links/:linkId
// Removes a linked parent. Teacher links cannot be removed by the student
// (revokeLink answers 404 for them, as for any link that is not the student's).
export const removeParentLink = async (req, res) => {
  try {
    const link = await revokeLink({
      actor: req.user,
      linkId: req.params.linkId,
      reason: "Removed by student",
    });
    return res.json({ success: true, message: "Parent removed", data: link });
  } catch (error) {
    return sendError(res, error, "Unable to remove the parent");
  }
};
