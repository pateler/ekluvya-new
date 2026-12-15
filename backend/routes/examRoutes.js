import express from "express";
const router = express.Router();
import * as examController from "../controllers/examController.js";
import { protect } from "../middleware/authMiddleware.js";
import { studentOnly } from "../middleware/rbac.js";

router.get(
  "/:examType",
  protect,
  (req, res, next) => {
    // Validate exam type before passing to controller
    const validExamTypes = ["mains", "neet"];
    if (!validExamTypes.includes(req.params.examType)) {
      return res.status(400).json({
        statusCode: 400,
        message: `Invalid exam type. Supported types: ${validExamTypes.join(", ")}`,
        status: "error",
        error: true,
      });
    }
    next();
  },
  examController.getExamSSOUrl,
);

router.get("/questions/:className", examController.getExamQuestions);
router.post("/results", protect, studentOnly, examController.saveExamResult);

export default router;
