// AI helpers for the public AI features (doubt solver, support bot): provider, prompt, feature flags and the
// daily meter. The old /api/v1 lesson-chunk retrieval (new-site catalogue) was dropped.
import { AIConversation } from "../models/AIConversation.js";
import { embedText, generateText } from "./aiProvider.js";
import { getEntitlement } from "./entitlementService.js";

export { checkPromptSafety } from "./moderationService.js";

export const getAIProvider = () => ({ name: "gemini", generateText, embedText });

export const PROMPT_VERSIONS = {
  tutor: "tutor-v1.0",
  doubtSolver: "doubt-solver-v1.0",
  courseFinder: "course-finder-v1.0",
  studyPlanner: "study-planner-v1.0",
  parentDigest: "parent-digest-v1.0",
  supportBot: "support-bot-v1.0",
  cmsDraft: "cms-draft-v1.0",
};

export function buildTutorPrompt({ question, language, contextChunks }) {
  const ctx = contextChunks
    .map((c, i) => `[${i + 1}] (${Math.floor(c.startSec / 60)}m${c.startSec % 60}s): ${c.text}`)
    .join("\n");

  return [
    `Prompt-Version: ${PROMPT_VERSIONS.tutor}`,
    `You are "Ask Ekluvya", a kind, Socratic Indian K-12 & JEE/NEET tutor.`,
    `Respond in ${language}. Stay strictly grounded in the syllabus context below and cite timestamps.`,
    `If the question is off-syllabus or unsafe, politely decline and guide back to studies.`,
    "",
    "Lesson Context:",
    ctx || "No transcript excerpt available.",
    "",
    `Student Question: ${question}`,
  ].join("\n");
}

export function isAIFeatureEnabled(feature) {
  const map = {
    course_finder: process.env.AI_COURSE_FINDER_ENABLED,
    doubt_solver: process.env.AI_DOUBT_SOLVER_ENABLED,
    tutor: process.env.AI_TUTOR_ENABLED,
    support: process.env.AI_SUPPORT_BOT_ENABLED,
  };
  return map[feature] !== "false";
}

export async function checkAndConsumeAIMeter({ userId, anonSessionId, feature }) {
  let limit = 3;
  if (userId) {
    const entitlement = await getEntitlement(userId);
    if (entitlement.entitled) limit = entitlement.aiDailyLimit;
  }

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const match = { feature, createdAt: { $gte: startOfDay } };
  if (userId) match.userId = userId;
  else match.anonSessionId = anonSessionId || "anon";

  const usedToday = await AIConversation.countDocuments(match);
  return { allowed: usedToday < limit, limit, usedToday };
}

