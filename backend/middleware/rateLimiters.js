// new file. Per-IP rate limits for old /api/* auth, OTP and write routes and for the
// new feature routes. Answers 429 in the old sendRsp envelope so old clients can show `message`.
// Limits are per minute and can be tuned by env; RATE_LIMIT_DISABLED=true turns them off (tests).
import rateLimit, { ipKeyGenerator } from "express-rate-limit";

const num = (name, fallback) => {
  const value = Number.parseInt(process.env[name] || "", 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

const skip = () =>
  process.env.NODE_ENV === "test" ||
  String(process.env.RATE_LIMIT_DISABLED || "").toLowerCase() === "true";

const envelope = (message) => ({
  statusCode: 429,
  message,
  status: "error",
  response: {},
  error: true,
});

// Signed-in requests are counted per user, so users behind one school NAT do not share a bucket.
const userOrIp = (req) => (req.user?._id ? `u:${req.user._id}` : ipKeyGenerator(req.ip || ""));

const make = (limit, message, keyGenerator) =>
  rateLimit({
    windowMs: 60 * 1000,
    limit,
    skip,
    standardHeaders: true,
    legacyHeaders: false,
    message: envelope(message),
    ...(keyGenerator ? { keyGenerator } : {}),
  });

export const authLimiter = make(num("RATE_LIMIT_AUTH_PER_MIN", 20), "Too many attempts. Please try again in a minute.");
export const otpLimiter = make(num("RATE_LIMIT_OTP_PER_MIN", 5), "Too many OTP requests. Please wait 1 minute and try again.");
export const writeLimiter = make(num("RATE_LIMIT_WRITE_PER_MIN", 60), "Too many requests. Please slow down.", userOrIp);
export const aiFeatureLimiter = make(num("RATE_LIMIT_AI_PER_MIN", 20), "AI rate limit reached. Please slow down.", userOrIp);
// PIN / profile-OTP guesses: 4-digit secrets are brute-forceable without this.
const authUserOrIp = (req) => {
  const id = req.user?._id || req.authUser?._id || req.authUser?.id;
  return id ? `u:${id}` : ipKeyGenerator(req.ip || "");
};
export const pinLimiter = make(num("RATE_LIMIT_PIN_PER_MIN", 5), "Too many attempts. Please wait 1 minute and try again.", authUserOrIp);
// Flood guard for every non-GET /api request, per IP (server.js). Generous on purpose: a whole
// school can share one IP, and per-user limits (writeLimiter) do the fine-grained work.
export const globalWriteLimiter = make(num("RATE_LIMIT_GLOBAL_WRITE_PER_MIN", 600), "Too many requests. Please slow down.");
