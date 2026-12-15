// Parent role AND an active parent link to :childId. Roles come from anyAuth/protect (req.user).
// Wrong role -> 403; anything else (bad id, no link, archived, not a student) -> the same 404, so existence is never revealed.
import mongoose from "mongoose";
import StudentLink from "../models/StudentLink.js";
import User from "../models/User.js";
import { ROLE, getUserRole } from "../lib/roles.js";

export const requireParent = (req, res, next) => {
  if (!req.user) return res.status(401).json({ success: false, message: "Not authorized, user not found" });
  if (getUserRole(req.user) !== ROLE.PARENT) return res.status(403).json({ success: false, message: "You do not have access to this area" });
  return next();
};

export const requireParentOfChild = async (req, res, next) => {
  const deny = () => res.status(404).json({ success: false, message: "Child not found" });
  try {
    const gate = requireParent(req, res, () => "ok");
    if (gate !== "ok") return gate;
    const childId = String(req.params.childId || "");
    if (!mongoose.isValidObjectId(childId)) return deny();
    const linked = await StudentLink.exists({ student_id: childId, linked_user_id: req.user._id, link_type: ROLE.PARENT, status: "active" });
    if (!linked) return deny();
    const child = await User.findById(childId).select("-password -temp_password -passwordResetToken -passwordResetExpires").lean();
    if (!child || child.is_archived === 1 || child.is_archived === true || getUserRole(child) !== ROLE.STUDENT) return deny();
    req.student = child;
    return next();
  } catch (error) {
    console.error("requireParentOfChild:", error);
    return res.status(500).json({ success: false, message: "Error checking access" });
  }
};
