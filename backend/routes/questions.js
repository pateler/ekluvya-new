import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  generate,
  next,
  status,
} from "../controllers/questionsController.js";

const router = Router();

// Each call spends on the LLM account, and these routes are open to guests.
// shortcut: in-memory counters are per process and reset on restart; switch to a
// shared store if the API runs on more than one instance.
const MINUTE = 60 * 1000;
const perIp = (windowMs, limit) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many requests. Please try again later.",
    },
  });
// A school lab shares one IP; the test page falls back to built-in questions on 429.
const nextPerIp = perIp(10 * MINUTE, 200);
const generatePerIp = perIp(60 * MINUTE, 20);
const statusPerIp = perIp(60 * MINUTE, 30);

router.post("/generate", generatePerIp, generate);

router.post("/next", nextPerIp, next);
router.get("/status", statusPerIp, status);

export default router;
