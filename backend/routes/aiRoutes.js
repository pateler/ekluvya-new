// Public AI features (new; the old site had none): /api/ai/doubt-solver (+ shared answers) and
// /api/ai/support/chat. Signed-in callers (old Bearer token or the cookie session) are metered on their
// plan through optionalAnyAuth; everyone else on a per-IP free limit. The tutor lives at /api/ai/tutor.
import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { ipKeyGenerator } from "express-rate-limit";
import { AIConversation } from "../models/AIConversation.js";
import { optionalAnyAuth } from "../middleware/anyAuth.js";
import { aiLimiter } from "../middleware/v1RateLimit.js";
import { validateBody } from "../middleware/v1Validate.js";
import { checkChildSafety, sanitizeModelOutput } from "../services/moderationService.js";
import { buildTutorPrompt, checkAndConsumeAIMeter, checkPromptSafety, getAIProvider, isAIFeatureEnabled } from "../services/aiFeatures.js";

const WHATSAPP_URL = "https://wa.me/917815997070";
const IMAGE_MAX_CHARS = Number(process.env.AI_IMAGE_MAX_CHARS) || 1_500_000;

const router = Router();
router.use(aiLimiter);

const learnerSafety = (text) => {
  const safety = checkPromptSafety(text);
  return safety.allowed ? checkChildSafety(text) : safety;
};

const doubtSolverSchema = z.object({
  question: z.string().min(3).max(1200),
  imageBase64: z.string().max(IMAGE_MAX_CHARS).optional(),
  language: z.enum(["en", "hi", "hinglish"]).default("en"),
  anonSessionId: z.string().max(120).default("anon_web"),
});

router.post("/doubt-solver", optionalAnyAuth, validateBody(doubtSolverSchema), async (req, res, next) => {
  try {
    if (!isAIFeatureEnabled("doubt_solver")) {
      res.status(503).json({ error: "AI Doubt Solver disabled" });
      return;
    }
    const { question, imageBase64, language } = req.body;
    const safety = learnerSafety(question);
    if (!safety.allowed) {
      res.status(400).json({ error: safety.refusalMessage, refused: true });
      return;
    }
    const userId = req.user?._id ? String(req.user._id) : undefined;
    const anonKey = `ip:${ipKeyGenerator(req.ip || "")}`;
    const meter = await checkAndConsumeAIMeter({ userId, anonSessionId: anonKey, feature: "doubt_solver" });
    if (!meter.allowed) {
      res.status(429).json({ error: `Daily free limit (${meter.limit}/day) reached.`, limitReached: true });
      return;
    }
    // shortcut: no syllabus retrieval (the v1 RAG indexed the new-site catalogue); answers carry no citations.
    const prompt = buildTutorPrompt({ question, language, contextChunks: [] });
    const aiResp = await getAIProvider().generateText({ prompt, imageBase64 });
    const answer = sanitizeModelOutput(aiResp.text);
    const shareSlug = `doubt-${crypto.randomBytes(4).toString("hex")}`;
    await AIConversation.create({
      userId,
      anonSessionId: userId ? undefined : anonKey,
      feature: "doubt_solver",
      messages: [
        { role: "user", content: question },
        { role: "assistant", content: answer },
      ],
      tokensUsed: aiResp.tokensUsed,
      shareSlug,
    });
    res.json({
      ok: true,
      answer,
      citations: [],
      shareSlug,
      shareUrl: `/doubt-solver/${shareSlug}`,
      remainingToday: Math.max(0, meter.limit - meter.usedToday - 1),
    });
  } catch (err) {
    next(err);
  }
});

router.get("/doubt-solver/shared/:shareSlug", async (req, res, next) => {
  try {
    const slug = String(req.params.shareSlug).slice(0, 80);
    const conv = await AIConversation.findOne({ shareSlug: slug, feature: "doubt_solver" }).lean();
    if (!conv) {
      res.status(404).json({ error: "Shared answer not found" });
      return;
    }
    res.json({ question: conv.messages?.[0]?.content || "", answer: conv.messages?.[1]?.content || "", shareSlug: conv.shareSlug });
  } catch (err) {
    next(err);
  }
});

router.post("/support/chat", validateBody(z.object({ message: z.string().min(2).max(500) })), (req, res) => {
  const safety = checkPromptSafety(req.body.message);
  if (!safety.allowed) {
    res.json({ reply: safety.refusalMessage, whatsappHandoffUrl: WHATSAPP_URL });
    return;
  }
  const q = req.body.message.toLowerCase();
  let reply = "Ekluvya has lessons from Nursery to Class 12, IIT-JEE and NEET. Need human help? Tap WhatsApp support below.";
  if (q.includes("price") || q.includes("plan") || q.includes("cost")) {
    reply = "See our plans on the Subscription page to compare durations and prices.";
  } else if (q.includes("refund") || q.includes("cancel")) {
    reply = "See /refund-and-cancellation-policy or message us on WhatsApp.";
  } else if (q.includes("offline") || q.includes("app")) {
    reply = "Yes! Download lessons inside the Ekluvya Android or iOS app to watch offline.";
  }
  res.json({ ok: true, reply, whatsappHandoffUrl: WHATSAPP_URL });
});

export default router;
