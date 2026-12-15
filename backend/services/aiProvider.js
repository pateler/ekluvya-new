// new file (D7). AI entry point for the new features and the /api/v1 AI routes.
// The old Groq code paths (questionsController, lib/groqClient.js) are unchanged.
//   generateText  Gemini (GEMINI_API_KEY) first, Groq (GROQ_API_KEY) as fallback, sandbox text when
//                 neither is configured (same sandbox reply as /server).
//   embedText     Gemini embeddings, deterministic local vector otherwise (as /server).
//   consumeAiQuota / recordAiUsage / recordBlocked   per-plan daily metering in ai_usage.
//   runLearnerAi  safety check -> quota -> generate -> output check -> usage, in one call.
// The Gemini key is sent in the x-goog-api-key header, never in the URL, so it cannot reach logs.
import AiUsage, { AI_FEATURES } from "../models/AiUsage.js";
import { createGroqClient, getGroqModel, readGroqApiKey } from "../lib/groqClient.js";
import { istDay } from "../lib/istDay.js";
import { isProviderMock } from "../lib/providerMode.js";
import { getEntitlement } from "./entitlementService.js";
import { checkLearnerInput, sanitizeModelOutput } from "./moderationService.js";

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const geminiKey = () => (process.env.GEMINI_API_KEY || "").trim();
const geminiModel = () => (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
const SANDBOX_TEXT =
  "[Sandbox AI] Grounded syllabus response ready. Review the linked Ekluvya lesson timestamp below for the step-by-step explanation.";

export class AiQuotaError extends Error {
  constructor(limit) {
    super("Daily AI limit reached. Upgrade your plan or try again tomorrow.");
    this.name = "AiQuotaError";
    this.statusCode = 429;
    this.limit = limit;
  }
}

function deterministicEmbedding(text, dims = 16) {
  const vec = new Array(dims).fill(0);
  const lower = String(text).toLowerCase();
  for (let i = 0; i < lower.length; i++) vec[i % dims] += (lower.charCodeAt(i) % 97) / 100;
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map((v) => Number((v / norm).toFixed(4)));
}

async function geminiGenerate({ prompt, imageBase64, maxTokens, json }) {
  const parts = [{ text: prompt }];
  if (imageBase64) {
    parts.push({
      inlineData: { mimeType: "image/jpeg", data: imageBase64.replace(/^data:image\/\w+;base64,/, "") },
    });
  }
  const res = await fetch(`${GEMINI_BASE}/${geminiModel()}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey() },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        maxOutputTokens: maxTokens ?? 512,
        temperature: 0.3,
        ...(json ? { responseMimeType: "application/json" } : {}),
      },
    }),
    signal: AbortSignal.timeout(Number(process.env.AI_TIMEOUT_MS) || 20000),
  });
  if (!res.ok) throw new Error(`Gemini API failed (${res.status})`);
  const data = await res.json();
  return {
    text: data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "Unable to generate response.",
    tokensIn: data.usageMetadata?.promptTokenCount ?? 0,
    tokensOut: data.usageMetadata?.candidatesTokenCount ?? 0,
    provider: "gemini",
  };
}

async function groqGenerate({ prompt, maxTokens, json }) {
  const groq = createGroqClient();
  if (!groq) throw new Error("Groq is not configured");
  const response = await groq.chat.completions.create({
    model: getGroqModel(),
    messages: [{ role: "user", content: prompt }],
    max_tokens: maxTokens ?? 512,
    temperature: 0.3,
    ...(json ? { response_format: { type: "json_object" } } : {}),
  });
  return {
    text: response.choices?.[0]?.message?.content || "Unable to generate response.",
    tokensIn: response.usage?.prompt_tokens ?? 0,
    tokensOut: response.usage?.completion_tokens ?? 0,
    provider: "groq",
  };
}

/**
 * @param {{ prompt: string, imageBase64?: string, maxTokens?: number, json?: boolean }} opts
 * @returns {Promise<{ text: string, tokensIn: number, tokensOut: number, tokensUsed: number, provider: string }>}
 */
export async function generateText(opts) {
  const attempts = [];
  // AI_MODE=mock (the dev/test default) answers with the sandbox text.
  if (isProviderMock("ai")) return { text: SANDBOX_TEXT, tokensIn: 0, tokensOut: 42, tokensUsed: 42, provider: "sandbox" };
  if (geminiKey()) attempts.push(geminiGenerate);
  // Groq cannot read images, so it is only a fallback for text prompts.
  if (readGroqApiKey() && !opts.imageBase64) attempts.push(groqGenerate);

  let lastError;
  for (const attempt of attempts) {
    try {
      const out = await attempt(opts);
      return { ...out, tokensUsed: out.tokensIn + out.tokensOut };
    } catch (error) {
      lastError = error;
      console.warn(`[ai] ${attempt.name} failed: ${error.message}`);
    }
  }
  if (lastError) throw lastError;
  return { text: SANDBOX_TEXT, tokensIn: 0, tokensOut: 42, tokensUsed: 42, provider: "sandbox" };
}

export async function embedText(text) {
  if (!geminiKey() || isProviderMock("ai")) return deterministicEmbedding(text);
  try {
    const res = await fetch(`${GEMINI_BASE}/text-embedding-004:embedContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey() },
      body: JSON.stringify({ model: "models/text-embedding-004", content: { parts: [{ text }] } }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return deterministicEmbedding(text);
    const data = await res.json();
    return data.embedding?.values ?? deterministicEmbedding(text);
  } catch {
    return deterministicEmbedding(text);
  }
}

const usageKey = ({ userId, profileId, feature, day }) => ({
  user_id: userId,
  profile_id: profileId || null,
  feature,
  day: day || istDay(),
});

/**
 * Takes one unit of today's quota for (user, profile, feature), atomically.
 * The filter only matches while count < limit; at the limit the upsert collides with the unique
 * index (E11000), which means "no quota left".
 * @returns {Promise<{ used: number, limit: number, remaining: number }>}
 */
export async function consumeAiQuota({ userId, profileId, feature, limit }) {
  if (!AI_FEATURES.includes(feature)) throw new Error(`Unknown AI feature: ${feature}`);
  const dailyLimit = limit ?? (await getEntitlement(userId)).aiDailyLimit;
  if (dailyLimit <= 0) throw new AiQuotaError(dailyLimit);
  const key = usageKey({ userId, profileId, feature });
  try {
    const row = await AiUsage.findOneAndUpdate(
      { ...key, count: { $lt: dailyLimit } },
      { $inc: { count: 1 }, $setOnInsert: key },
      { upsert: true, new: true, projection: { count: 1 } },
    ).lean();
    return { used: row.count, limit: dailyLimit, remaining: Math.max(0, dailyLimit - row.count) };
  } catch (error) {
    if (error?.code === 11000) throw new AiQuotaError(dailyLimit);
    throw error;
  }
}

export const recordAiUsage = ({ userId, profileId, feature }, { tokensIn = 0, tokensOut = 0, provider }) =>
  AiUsage.updateOne(usageKey({ userId, profileId, feature }), {
    $inc: { tokens_in: tokensIn, tokens_out: tokensOut },
    $set: { provider },
  });

export const recordBlocked = ({ userId, profileId, feature }) =>
  AiUsage.updateOne(
    usageKey({ userId, profileId, feature }),
    { $inc: { blocked: 1 }, $setOnInsert: usageKey({ userId, profileId, feature }) },
    { upsert: true },
  ).catch(() => {}); // a duplicate-key race here only loses one counter tick

/**
 * Full learner pipeline. `checkText` is what the learner typed (checked for safety); `prompt` is
 * the full prompt sent to the model.
 * @returns {Promise<{ blocked: true, reason: string, message: string } |
 *   { blocked: false, text: string, provider: string, quota: { used: number, limit: number, remaining: number } }>}
 */
export async function runLearnerAi({ userId, profileId, feature, checkText, prompt, imageBase64, maxTokens, json }) {
  const ctx = { userId, profileId, feature };
  const safety = checkLearnerInput(checkText);
  if (!safety.allowed) {
    await recordBlocked(ctx);
    return { blocked: true, reason: safety.reason, message: safety.refusalMessage };
  }
  const quota = await consumeAiQuota(ctx);
  let out;
  try {
    out = await generateText({ prompt, imageBase64, maxTokens, json });
  } catch (error) {
    // A provider failure should not cost the learner a unit of quota.
    await AiUsage.updateOne(usageKey(ctx), { $inc: { count: -1 } }).catch(() => {});
    throw error;
  }
  await recordAiUsage(ctx, out);
  return { blocked: false, text: json ? out.text : sanitizeModelOutput(out.text), provider: out.provider, quota };
}
