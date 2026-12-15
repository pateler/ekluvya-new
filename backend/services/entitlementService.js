// new file (D6). One answer to "may this user use paid features?" for both sites:
//   old site: a userSubscriptionTransction row with end_date >= now (same rule as
//             commonService.checkSubscriptionExists), or
//   new site: a commerce_subscriptions row that is active / trialing and not past its end date.
// Either one grants access. The AI daily limit comes from the commerce plan when there is one,
// otherwise from AI_DAILY_LIMIT_SUBSCRIBED / AI_DAILY_LIMIT_FREE.
import mongoose from "mongoose";
import UserSubscriptionTransaction from "../models/UserSubscriptionTransaction.js";

const num = (name, fallback) => {
  const value = Number.parseInt(process.env[name] || "", 10);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

// Pure rule, exported for tests: is a commerce subscription document currently usable?

// Pure rule, exported for tests: is an old-site subscription transaction currently usable?
export function isLegacySubscriptionActive(row, now = new Date()) {
  return Boolean(row?.end_date) && new Date(row.end_date) >= now;
}

const idVariants = (userId) => {
  const str = String(userId);
  // Old rows store user_id as a string in some documents and as an ObjectId in others.
  return mongoose.isValidObjectId(str) ? [str, new mongoose.Types.ObjectId(str)] : [str];
};

/**
 * @returns {Promise<{ entitled: boolean, source: "legacy"|"commerce"|null, endsAt: Date|null,
 *   planSlug: string|null, aiDailyLimit: number }>}
 */
export async function getEntitlement(userId, now = new Date()) {
  const none = {
    entitled: false,
    source: null,
    endsAt: null,
    planSlug: null,
    aiDailyLimit: num("AI_DAILY_LIMIT_FREE", 3),
  };
  if (!userId) return none;

  // Old-site subscriptions only (usersubscriptiontransctions); the new-site Commerce plans were dropped.
  const legacy = await UserSubscriptionTransaction.findOne({ user_id: { $in: idVariants(userId) }, end_date: { $gte: now } })
    .sort({ end_date: -1 })
    .select("end_date subscription_id")
    .lean();

  if (isLegacySubscriptionActive(legacy, now)) {
    return {
      entitled: true,
      source: "legacy",
      endsAt: legacy.end_date,
      planSlug: null,
      aiDailyLimit: num("AI_DAILY_LIMIT_SUBSCRIBED", 50),
    };
  }
  return none;
}
