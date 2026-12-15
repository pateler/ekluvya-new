// new file. GET /api/assessment/:id, /api/report/:id and /api/report/:id/stream
// were readable by anyone who knew (or guessed) an id; reports of registered users include their name,
// class and answers. Now:
//   - an assessment with a userId: only that signed-in user (or an admin) can read it; everyone else
//     gets the same 404 as a missing id, so ids cannot be probed.
//   - a guest assessment (no userId): still readable by id, as the old guest flow needs, unless
//     REPORT_GUEST_ACCESS=false.
// Use after optionalAuth (middleware/authMiddleware.js), which sets req.authUser.
import mongoose from "mongoose";
import Assessment from "../models/Assessment.js";
import { getUserRole, ROLE } from "../lib/roles.js";

const notFound = (res) =>
  res.status(404).json({ success: false, message: "Assessment not found" });

export const requireAssessmentAccess = async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    if (!mongoose.isValidObjectId(id)) return notFound(res);

    const owned = await Assessment.findById(id).select("userId").lean();
    if (!owned) return notFound(res);

    if (!owned.userId) {
      const guestAllowed =
        String(process.env.REPORT_GUEST_ACCESS || "true").toLowerCase() !== "false";
      return guestAllowed ? next() : notFound(res);
    }

    const viewer = req.authUser;
    if (!viewer) return notFound(res);
    if (String(viewer._id) === String(owned.userId) || getUserRole(viewer) === ROLE.ADMIN) {
      return next();
    }
    return notFound(res);
  } catch (error) {
    console.error("Assessment access check error:", error.message);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};
