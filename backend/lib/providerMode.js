// One switch for third-party providers (SMS, email/WhatsApp, payments, AI, CRM/ads).
// A provider is live only when BOTH hold: DEPLOY_ENV=production, and its mode is explicitly "live"
// (SMS_MODE / EMAIL_MODE / PAYMENT_MODE / AI_MODE / CRM_MODE, else PROVIDERS_MODE). Everything else
// is a mock, so a staging or developer machine with real keys in .env still reaches no real user.
import { isProductionDeploy } from "./safety.js";

export const PROVIDER_KINDS = ["sms", "email", "payment", "ai", "crm"];

let warnedLiveRazorpay = false;
export function providerMode(kind) {
  if (!isProductionDeploy()) {
    if (kind === "payment" && String(process.env.RAZORPAY_KEY_ID || "").startsWith("rzp_live") && !warnedLiveRazorpay) {
      warnedLiveRazorpay = true;
      console.warn("[providers] RAZORPAY_KEY_ID is a LIVE key outside production: payments forced to mock");
    }
    return "mock";
  }
  const specific = kind ? process.env[`${String(kind).toUpperCase()}_MODE`] : "";
  const value = String(specific || process.env.PROVIDERS_MODE || "").trim().toLowerCase();
  return value === "live" ? "live" : "mock";
}

export const isProviderMock = (kind) => providerMode(kind) === "mock";

/** True when any provider kind runs as a mock, so outbound calls must be fenced off. */
export const anyProviderMock = () => PROVIDER_KINDS.some(isProviderMock);
