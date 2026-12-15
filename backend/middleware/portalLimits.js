// Per-user rate limits for the parent and teacher APIs (answer 429 in the {success:false,message} envelope).
// Defaults: reads 120/min, writes 30/min, AI summary generation 6/hour, CSV 10/hour, link-by-code 5/10 min.
// Off under NODE_ENV=test unless PORTAL_LIMITS_ENFORCE=true; each limit can be lowered with PORTAL_LIMIT_<NAME>.
import { ipKeyGenerator, rateLimit } from "express-rate-limit";

const key = (req) => (req.user?._id ? `u:${req.user._id}` : ipKeyGenerator(req.ip || ""));
const skip = () => process.env.NODE_ENV === "test" && String(process.env.PORTAL_LIMITS_ENFORCE) !== "true";
const make = (name, windowMs, fallback, message) =>
  rateLimit({
    windowMs,
    limit: () => Number(process.env[`PORTAL_LIMIT_${name}`]) || fallback,
    skip,
    keyGenerator: (req) => `${name}:${key(req)}`,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message },
  });

export const portalRead = make("READ", 60_000, 120, "Too many requests. Please slow down.");
export const portalWrite = make("WRITE", 60_000, 30, "Too many requests. Please slow down.");
export const portalAi = make("AI", 3_600_000, 6, "You have refreshed the summary too many times. Please try again later.");
export const portalCsv = make("CSV", 3_600_000, 10, "Too many exports. Please try again later.");
export const portalLink = make("LINK", 600_000, 5, "Too many attempts. Please try again later.");
// new (My Learning planner): plan preview + create, 20/min per user.
export const portalPlan = make("PLAN", 60_000, 20, "Too many plan requests. Please wait a minute.");
