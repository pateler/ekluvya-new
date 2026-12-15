// Teacher role AND the class (:classId = class key school~class~section) is assigned to them
// (TEACHER_ASSIGNMENT_MODE, services/teacherAssignmentService.js). Wrong role -> 403, otherwise one 404.
import mongoose from "mongoose";
import User from "../models/User.js";
import { ROLE, getUserRole } from "../lib/roles.js";
import { resolveTeacherClasses } from "../services/teacherAssignmentService.js";

export const requireTeacher = (req, res, next) => {
  if (!req.user) return res.status(401).json({ success: false, message: "Not authorized, user not found" });
  if (getUserRole(req.user) !== ROLE.TEACHER) return res.status(403).json({ success: false, message: "You do not have access to this area" });
  return next();
};

export const requireTeacherOfClass = async (req, res, next) => {
  try {
    const gate = requireTeacher(req, res, () => "ok");
    if (gate !== "ok") return gate;
    const classes = await resolveTeacherClasses(req.user._id);
    const selected = classes.find((c) => c.key === String(req.params.classId || ""));
    if (!selected) return res.status(404).json({ success: false, message: "Class not found" });
    req.teacherClass = selected;
    req.teacherClasses = classes;
    return next();
  } catch (error) {
    console.error("requireTeacherOfClass:", error);
    return res.status(500).json({ success: false, message: "Error checking access" });
  }
};

export const requireTeacherOfStudent = async (req, res, next) => {
  const deny = () => res.status(404).json({ success: false, message: "Student not found" });
  try {
    const gate = requireTeacher(req, res, () => "ok");
    if (gate !== "ok") return gate;
    const id = String(req.params.studentId || "");
    if (!mongoose.isValidObjectId(id)) return deny();
    const classes = await resolveTeacherClasses(req.user._id);
    const selected = classes.find((c) => c.studentIds.some((s) => String(s) === id));
    if (!selected) return deny();
    const student = await User.findById(id).select("first_name last_name name class section school_code is_archived role").lean();
    if (!student || student.is_archived === 1 || student.is_archived === true || getUserRole(student) !== ROLE.STUDENT) return deny();
    req.student = student;
    req.teacherClass = selected;
    req.teacherClasses = classes;
    return next();
  } catch (error) {
    console.error("requireTeacherOfStudent:", error);
    return res.status(500).json({ success: false, message: "Error checking access" });
  }
};
