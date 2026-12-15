import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import { uploadSuggestion } from "../middleware/uploadMiddleware.js";
import { submitSuggestion } from "../controllers/suggestionController.js";

const router = express.Router();

router.post(
  "/",
  protect,
  uploadSuggestion.single("image"), 
  submitSuggestion,
);

export default router; 
