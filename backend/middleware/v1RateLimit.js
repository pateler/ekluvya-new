// new file. JS port of server/src/middleware/rateLimit.ts (/api/v1 contract §0).
import rateLimit from "express-rate-limit";

const skipInTest = () => process.env.NODE_ENV === "test";

export const otpLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 5,
  skip: skipInTest,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many OTP requests. Please wait 1 minute and try again." },
});

export const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  skip: skipInTest,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "AI rate limit reached. Please slow down." },
});
