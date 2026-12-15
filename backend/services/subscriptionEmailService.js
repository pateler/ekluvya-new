"use strict";

import crypto from "crypto";
import nodemailer from "nodemailer";
import Razorpay from "razorpay";
import EmailTemplate from "../models/EmailTemplate.js";
import EmailNotification, {
  NOTIFICATION_STATUS,
} from "../models/EmailNotification.js";
import Payment from "../models/Payment.js";
import PaymentOrder from "../models/PaymentOrder.js";
import Subscription from "../models/Subscription.js";
import UserSubscriptionTransaction from "../models/UserSubscriptionTransaction.js";
import User from "../models/User.js";
import {
  PAYMENT_STATUS,
  SUBSCRIPTION_PURCHASE_TYPE,
} from "../config/mapper.js";

export const TYPES = {
  SUCCESS: "subscription-success",
  FAILURE: "subscription-failure",
  EXPIRY_REMINDER: "subscription-expiry",
  EXPIRED: "subscription-expired",
};

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const REMINDER_DAYS_BEFORE_EXPIRY = 5;
export const REMINDER_MIN_REMAINING_MS = DAY;
export const FAILURE_EMAIL_DELAY_MS = 30 * MINUTE;

const PAYMENT_PENDING_RECHECK_MS = 15 * MINUTE;
const DELIVERY_DISABLED_RECHECK_MS = 15 * MINUTE;
const GATEWAY_TIMEOUT_MS = 15 * 1000;
const TEST_MODE_REDACTED = "[redacted in test mode]";
const MAX_LATENESS_MS = {
  [TYPES.SUCCESS]: 3 * DAY,
  [TYPES.FAILURE]: 3 * DAY,
  [TYPES.EXPIRED]: 7 * DAY,
};

const DISPLAY_TIMEZONE = "Asia/Kolkata";
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const DEFAULT_FROM = '"Ekluvya OTT" <ottadmin@ekluvya.guru>';
const SENDER_DOMAIN = "ekluvya.guru";
const ALLOWED_LINK_HOSTS = [
  "ekluvya.guru",
  "www.ekluvya.guru",
  "stg-ott.ekluvya.guru",
];
const MAX_TEST_RECIPIENTS = 10;
const DELIVERY_MODES = ["disabled", "test", "staging", "live"];
const LINK_PATHS = {
  [TYPES.SUCCESS]: "/",
  [TYPES.FAILURE]: "/subscription",
  [TYPES.EXPIRY_REMINDER]: "/subscription",
  [TYPES.EXPIRED]: "/subscription",
};

// Razorpay `payment.method` values -> display labels.
const PAYMENT_METHOD_LABELS = {
  card: "Card",
  upi: "UPI",
  netbanking: "Net Banking",
  wallet: "Wallet",
  emi: "EMI",
  cardless_emi: "Cardless EMI",
  paylater: "Pay Later",
  bank_transfer: "Bank Transfer",
};

const CURRENCY_SIGNS = { INR: "₹", USD: "$", EUR: "€", GBP: "£" };

export const SUPPORTED_PLACEHOLDERS = new Set([
  "USERNAME",
  "SUBSPLAN",
  "SUBSENDDATE",
  "TRANSACTIONID",
  "TRANSACTIONDATE",
  "MODE",
  "APPLIEDCOUPON",
  "DISCOUNTAMOUNT",
  "AMOUNT",
  "EMAILID",
  "PHONENO",
  "URL",
]);

const PLACEHOLDER_PATTERN = /#{2,3}([A-Z]+)##/g;

export class EmailPipelineError extends Error {
  constructor(category, message, retryable = false) {
    super(message);
    this.name = "EmailPipelineError";
    this.category = category;
    this.retryable = retryable;
  }
}

const overrides = { transport: null, razorpay: null };

export const __setTestOverrides = ({
  transport = null,
  razorpay = null,
} = {}) => {
  overrides.transport = transport;
  overrides.razorpay = razorpay;
};

export const isValidEmail = (value) =>
  typeof value === "string" &&
  value.length <= 254 &&
  /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/.test(
    value.trim(),
  );

const parseGoLive = (raw, errors) => {
  if (!raw) {
    errors.push("SUBSCRIPTION_EMAILS_GO_LIVE_AT is not set");
    return null;
  }
  // Require an explicit offset so the cut-over instant is unambiguous.
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(raw.trim())) {
    errors.push(
      "SUBSCRIPTION_EMAILS_GO_LIVE_AT must include a timezone offset",
    );
    return null;
  }
  const date = new Date(raw.trim());
  if (Number.isNaN(date.getTime())) {
    errors.push("SUBSCRIPTION_EMAILS_GO_LIVE_AT is not a valid date");
    return null;
  }
  return date;
};

const parseLinkBase = (raw, errors) => {
  if (!raw) {
    errors.push("EMAIL_LINK_BASE_URL is not set");
    return null;
  }
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    errors.push("EMAIL_LINK_BASE_URL is not a valid URL");
    return null;
  }
  if (url.protocol !== "https:" || !ALLOWED_LINK_HOSTS.includes(url.hostname)) {
    errors.push(
      "EMAIL_LINK_BASE_URL must be https on an approved Ekluvya host",
    );
    return null;
  }
  return url.origin;
};

const parseTestRecipients = (errors) => {
  const listRaw = (process.env.EMAIL_TEST_RECIPIENTS || "").trim();
  const legacyRaw = (process.env.EMAIL_TEST_RECIPIENT || "").trim();
  if (listRaw && legacyRaw) {
    errors.push(
      "set only EMAIL_TEST_RECIPIENTS, not EMAIL_TEST_RECIPIENT as well",
    );
    return null;
  }
  const entries = listRaw
    ? listRaw
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean)
    : legacyRaw
      ? [legacyRaw]
      : [];
  const bad = entries.findIndex((entry) => !isValidEmail(entry));
  if (bad !== -1) {
    errors.push(`test recipient entry ${bad + 1} is not a valid email address`);
    return null;
  }
  // First spelling wins; later case-insensitive duplicates are dropped.
  const seen = new Set();
  const unique = entries.filter((entry) => {
    const key = entry.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (unique.length > MAX_TEST_RECIPIENTS) {
    errors.push(`at most ${MAX_TEST_RECIPIENTS} test recipients are allowed`);
    return null;
  }
  return unique;
};

const subjectPrefixFor = () => "";

export const getDeliveryConfig = () => {
  const errors = [];
  const rawMode = (process.env.SUBSCRIPTION_EMAIL_DELIVERY_MODE || "")
    .trim()
    .toLowerCase();
  let mode = DELIVERY_MODES.includes(rawMode) ? rawMode : "disabled";

  if (!rawMode) errors.push("SUBSCRIPTION_EMAIL_DELIVERY_MODE is not set");
  else if (mode !== rawMode)
    errors.push(
      `SUBSCRIPTION_EMAIL_DELIVERY_MODE "${rawMode}" is not recognised`,
    );

  if (process.env.ENABLE_EMAIL_NOTIFICATIONS === "false") {
    errors.push("ENABLE_EMAIL_NOTIFICATIONS is false");
    mode = "disabled";
  }

  const testConfigured = !!(
    (process.env.EMAIL_TEST_RECIPIENTS || "").trim() ||
    (process.env.EMAIL_TEST_RECIPIENT || "").trim()
  );
  const testRecipients = mode === "test" ? parseTestRecipients(errors) : null;
  if (mode === "test" && !testRecipients?.length) {
    errors.push(
      "test mode requires at least one valid EMAIL_TEST_RECIPIENTS address",
    );
    mode = "disabled";
  }
  // "live" and "staging" both deliver to real recipients; test addresses
  // must not be configured in those modes.
  if ((mode === "live" || mode === "staging") && testConfigured) {
    errors.push(`test recipients must not be set in ${mode} mode`);
    mode = "disabled";
  }
  // "staging" mode is only meaningful outside production.
  if (mode === "staging" && process.env.NODE_ENV === "production") {
    errors.push("staging mode must not run with NODE_ENV=production");
    mode = "disabled";
  }

  if (
    mode !== "disabled" &&
    (!process.env.EMAIL_HOST ||
      !process.env.EMAIL_USER ||
      !process.env.EMAIL_PASS)
  ) {
    errors.push("EMAIL_HOST, EMAIL_USER and EMAIL_PASS are required");
    mode = "disabled";
  }

  const linkBaseUrl = parseLinkBase(process.env.EMAIL_LINK_BASE_URL, errors);
  if (!linkBaseUrl) mode = "disabled";

  const goLiveAt = parseGoLive(
    process.env.SUBSCRIPTION_EMAILS_GO_LIVE_AT,
    errors,
  );

  // Prefer the dedicated subscription sender; fall back to the shared
  // EMAIL_FROM so we don't silently use DEFAULT_FROM when the operator
  // has already configured a sender.
  const from =
    (process.env.SUBSCRIPTION_EMAIL_FROM || "").trim() ||
    (process.env.EMAIL_FROM || "").trim() ||
    DEFAULT_FROM;
  const fromAddress = (from.match(/<([^<>]+)>\s*$/)?.[1] || from)
    .trim()
    .toLowerCase();
  if (
    !isValidEmail(fromAddress) ||
    !fromAddress.endsWith(`@${SENDER_DOMAIN}`)
  ) {
    errors.push(`SUBSCRIPTION_EMAIL_FROM must be an @${SENDER_DOMAIN} address`);
    mode = "disabled";
  }

  return {
    mode,
    errors,
    testRecipients: mode === "test" ? testRecipients : null,
    from,
    linkBaseUrl,
    goLiveAt,
  };
};

let transport = null;
const getTransport = () => {
  if (overrides.transport) return overrides.transport;
  if (!transport) {
    const secure = process.env.EMAIL_SECURE === "true";
    const timeout = parseInt(process.env.EMAIL_TIMEOUT, 10) || 10000;
    transport = nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: parseInt(process.env.EMAIL_PORT, 10) || (secure ? 465 : 587),
      secure,
      requireTLS: !secure,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
      connectionTimeout: timeout,
      greetingTimeout: timeout,
      socketTimeout: timeout * 3,
    });
  }
  return transport;
};

let razorpay = null;
const getRazorpay = () => {
  if (overrides.razorpay) return overrides.razorpay;
  if (
    !razorpay &&
    process.env.RAZORPAY_KEY_ID &&
    process.env.RAZORPAY_KEY_SECRET
  ) {
    razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
  }
  if (!razorpay) {
    throw new EmailPipelineError(
      "config",
      "Razorpay credentials are not configured",
      true,
    );
  }
  return razorpay;
};

const isGatewayClientError = (err) =>
  Number(err?.statusCode) >= 400 && Number(err?.statusCode) < 500;

const withGatewayTimeout = (promise, label) => {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Razorpay ${label} timed out`);
      err.code = "ETIMEDOUT";
      reject(err);
    }, GATEWAY_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

const fetchGatewayPayment = async (gatewayPaymentId) => {
  try {
    const p = await withGatewayTimeout(
      getRazorpay().payments.fetch(gatewayPaymentId),
      "payment lookup",
    );
    return {
      status: p.status,
      amount: typeof p.amount === "number" ? p.amount / 100 : null,
      currency: p.currency || null,
      method: p.method || null,
      createdAt: p.created_at ? new Date(p.created_at * 1000) : null,
    };
  } catch (err) {
    if (isGatewayClientError(err)) return null;
    throw err;
  }
};

export const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const istParts = (date) => {
  const parts = {};
  new Intl.DateTimeFormat("en-US", {
    timeZone: DISPLAY_TIMEZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .formatToParts(new Date(date))
    .forEach((p) => (parts[p.type] = p.value));
  return parts;
};

// "30 Sep 2026"
export const formatDateIST = (date) => {
  if (!date || Number.isNaN(new Date(date).getTime())) return null;
  const p = istParts(date);
  return `${Number(p.day)} ${MONTHS[Number(p.month) - 1]} ${p.year}`;
};

// "30 Sep 2026, 12:32 PM IST" - used for the "Order date & time" rows.
export const formatDateTimeIST = (date) => {
  const day = formatDateIST(date);
  if (!day) return null;
  const p = istParts(date);
  return `${day}, ${p.hour}:${p.minute} ${String(p.dayPeriod).toUpperCase()} IST`;
};

export const formatAmount = (amount, currency) => {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return null;
  const number = amount.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  const sign = CURRENCY_SIGNS[currency];
  return sign ? `${sign}${number}` : `${currency || ""} ${number}`.trim();
};

const methodLabel = (method) =>
  method ? PAYMENT_METHOD_LABELS[method] || "Other" : null;

export const renderTemplate = (content, values) => {
  const unresolved = new Set();
  const html = String(content).replace(PLACEHOLDER_PATTERN, (match, key) => {
    const value = values[key];
    if (
      !SUPPORTED_PLACEHOLDERS.has(key) ||
      value === undefined ||
      value === null ||
      value === ""
    ) {
      unresolved.add(key);
      return match;
    }
    return escapeHtml(value);
  });
  if (unresolved.size) {
    throw new EmailPipelineError(
      "template",
      `unresolved placeholders: ${[...unresolved].join(", ")}`,
    );
  }
  return html;
};

export const notificationKey = {
  success: (gatewayPaymentId) => `${TYPES.SUCCESS}:${gatewayPaymentId}`,
  failure: (gatewayOrderId) => `${TYPES.FAILURE}:${gatewayOrderId}`,
  expiryReminder: (userSubscriptionId, endDate) =>
    `${TYPES.EXPIRY_REMINDER}:${userSubscriptionId}:${new Date(endDate).getTime()}`,
  expired: (userSubscriptionId, endDate) =>
    `${TYPES.EXPIRED}:${userSubscriptionId}:${new Date(endDate).getTime()}`,
};

export const reminderDueAt = (endDate) =>
  new Date(new Date(endDate).getTime() - REMINDER_DAYS_BEFORE_EXPIRY * DAY);

export const enqueueNotification = async ({ idempotency_key, ...fields }) => {
  try {
    const result = await EmailNotification.updateOne(
      { idempotency_key },
      {
        $setOnInsert: {
          ...fields,
          status: NOTIFICATION_STATUS.PENDING,
          attempts: 0,
          next_attempt_at: fields.next_attempt_at || fields.scheduled_for,
        },
      },
      { upsert: true },
    );
    return { created: result.upsertedCount === 1 };
  } catch (err) {
    if (err?.code === 11000) return { created: false };
    throw err;
  }
};

export const enqueueSubscriptionSuccessEmail = ({
  userId,
  userSubscriptionId,
  paymentId,
  gatewayOrderId,
  gatewayPaymentId,
  scheduledFor = new Date(),
}) =>
  enqueueNotification({
    idempotency_key: notificationKey.success(gatewayPaymentId),
    type: TYPES.SUCCESS,
    user_id: userId,
    user_subscription_id: userSubscriptionId,
    payment_id: paymentId,
    gateway_order_id: gatewayOrderId,
    gateway_payment_id: gatewayPaymentId,
    scheduled_for: scheduledFor,
    next_attempt_at: new Date(),
  });

export const SUCCESS_RECONCILE_WINDOW_MS = 3 * DAY;

export const enqueueSubscriptionFailureEmail = ({
  userId,
  gatewayOrderId,
  gatewayPaymentId,
  amount,
  currency,
  method,
  gatewayCreatedAt,
}) => {
  const sendAt = new Date(Date.now() + FAILURE_EMAIL_DELAY_MS);
  return enqueueNotification({
    idempotency_key: notificationKey.failure(gatewayOrderId),
    type: TYPES.FAILURE,
    user_id: userId,
    gateway_order_id: gatewayOrderId,
    gateway_payment_id: gatewayPaymentId,
    context: { amount, currency, method, gateway_created_at: gatewayCreatedAt },
    scheduled_for: sendAt,
    next_attempt_at: sendAt,
  });
};

export const enqueueRenewalNotification = (type, ust) => {
  const endDate = new Date(ust.end_date);
  const isReminder = type === TYPES.EXPIRY_REMINDER;
  const scheduledFor = isReminder ? reminderDueAt(endDate) : endDate;
  return enqueueNotification({
    idempotency_key: isReminder
      ? notificationKey.expiryReminder(ust._id, endDate)
      : notificationKey.expired(ust._id, endDate),
    type,
    user_id: ust.user_id,
    user_subscription_id: ust._id,
    payment_id: ust.payment_id || null,
    expiry_cycle: endDate,
    scheduled_for: scheduledFor,
    next_attempt_at: new Date(),
  });
};

const isB2BUser = (user) => user?.user_type === "b2b" || !!user?.school_code;

const planName = (plan, ust) => {
  const name = plan?.name ?? ust?.name;
  if (typeof name === "string") return name;
  return name?.en || null;
};

const couponValues = (order, currency) => {
  if (!order?.couponCode)
    return { APPLIEDCOUPON: "N/A", DISCOUNTAMOUNT: "N/A" };
  return {
    APPLIEDCOUPON: order.couponCode,
    DISCOUNTAMOUNT:
      formatAmount(Number(order.discountAmount) || 0, currency) || "N/A",
  };
};

const buildLink = (config, type) =>
  new URL(LINK_PATHS[type], config.linkBaseUrl).toString();

export const evaluateRenewalEligibility = async (
  type,
  userSubscriptionId,
  { now = new Date(), expiryCycle = null, goLiveAt = null } = {},
) => {
  const ust =
    await UserSubscriptionTransaction.findById(userSubscriptionId).lean();
  if (!ust) return { reason: "subscription_missing" };
  if (!ust.end_date) return { reason: "no_end_date" };

  const end = new Date(ust.end_date);
  if (expiryCycle && end.getTime() !== new Date(expiryCycle).getTime()) {
    return { reason: "expiry_changed" };
  }
  if (ust.source === "manual") return { reason: "manual_subscription" };
  if (ust.in_app_purchase_id) return { reason: "in_app_purchase" };
  if (!goLiveAt) return { reason: "go_live_not_configured" };

  if (type === TYPES.EXPIRY_REMINDER) {
    if (now < reminderDueAt(end)) return { reason: "not_due" };
    if (end.getTime() - now.getTime() < REMINDER_MIN_REMAINING_MS) {
      return { reason: "too_close_to_expiry" };
    }
  } else if (type === TYPES.EXPIRED) {
    if (now < end) return { reason: "not_expired" };
    if (end < goLiveAt) return { reason: "expired_before_go_live" };
    if (now.getTime() - end.getTime() > MAX_LATENESS_MS[TYPES.EXPIRED]) {
      return { reason: "stale" };
    }
  } else {
    return { reason: "unsupported_type" };
  }

  const payment = ust.payment_id
    ? await Payment.findById(ust.payment_id).lean()
    : null;
  if (
    !payment ||
    payment.status !== PAYMENT_STATUS.SUCCESS ||
    !String(payment.payment_receipt || "").startsWith("pay_")
  ) {
    return { reason: "not_gateway_payment" };
  }

  const plan = ust.subscription_id
    ? await Subscription.findById(ust.subscription_id).lean()
    : null;
  if (plan?.category === SUBSCRIPTION_PURCHASE_TYPE.BULK)
    return { reason: "bulk_plan" };

  const user = await User.findById(ust.user_id).lean();
  if (!user) return { reason: "user_missing" };
  if (isB2BUser(user)) return { reason: "b2b_user" };
  if (!isValidEmail(user.email)) return { reason: "no_valid_email" };

  const newer = await UserSubscriptionTransaction.exists({
    user_id: ust.user_id,
    _id: { $ne: ust._id },
    end_date: { $gt: end },
  });
  if (newer) return { reason: "superseded" };

  return { eligible: true, ust, payment, plan, user };
};

const subscriptionValues = async ({ ust, payment, plan, user }) => {
  const gateway = await fetchGatewayPayment(payment.payment_receipt);
  const order = await PaymentOrder.findOne({
    orderId: payment.order_id,
  }).lean();
  const currency = gateway?.currency || payment.currency;
  return {
    SUBSPLAN: planName(plan, ust),
    SUBSENDDATE: formatDateIST(ust.end_date),
    TRANSACTIONID: payment.payment_receipt,
    // Only the gateway's own timestamp counts as verified transaction time.
    TRANSACTIONDATE: formatDateTimeIST(gateway?.createdAt) || "N/A",
    MODE: methodLabel(gateway?.method) || "N/A",
    ...couponValues(order, currency),
    AMOUNT: formatAmount(gateway?.amount, currency) || "N/A",
    EMAILID: user.email.trim(),
    PHONENO: user.phone || "N/A",
  };
};

const prepareSuccess = async (row) => {
  const ust = await UserSubscriptionTransaction.findById(
    row.user_subscription_id,
  ).lean();
  if (!ust)
    throw new EmailPipelineError("data", "subscription record not found");
  const payment = await Payment.findById(row.payment_id).lean();
  if (
    !payment ||
    payment.status !== PAYMENT_STATUS.SUCCESS ||
    payment.payment_receipt !== row.gateway_payment_id
  ) {
    return { skip: "payment_mismatch" };
  }
  const user = await User.findById(row.user_id).lean();
  if (!user) return { skip: "user_missing" };
  if (!isValidEmail(user.email)) return { skip: "no_valid_email" };
  const plan = ust.subscription_id
    ? await Subscription.findById(ust.subscription_id).lean()
    : null;
  return {
    recipient: user.email.trim(),
    values: await subscriptionValues({ ust, payment, plan, user }),
  };
};

const prepareFailure = async (row) => {
  const order = await PaymentOrder.findOne({
    orderId: row.gateway_order_id,
  }).lean();
  if (!order) return { skip: "order_unknown" };
  if (String(order.userId) !== String(row.user_id))
    return { skip: "order_user_mismatch" };
  if (order.status === "SUCCESS") return { skip: "order_paid" };
  if (order.status === "PROCESSING") {
    // A verify-payment request is activating this order right now.
    return {
      retry: "activation_in_progress",
      retryAfterMs: PAYMENT_PENDING_RECHECK_MS,
    };
  }

  const paid = await Payment.exists({
    order_id: row.gateway_order_id,
    status: PAYMENT_STATUS.SUCCESS,
  });
  if (paid) return { skip: "order_paid" };

  const rzp = getRazorpay();
  const gatewayOrder = await withGatewayTimeout(
    rzp.orders.fetch(row.gateway_order_id),
    "order lookup",
  );
  if (gatewayOrder?.status === "paid") return { skip: "order_paid" };

  const attempts =
    (
      await withGatewayTimeout(
        rzp.orders.fetchPayments(row.gateway_order_id),
        "order payments lookup",
      )
    )?.items || [];
  if (attempts.some((p) => p.status === "captured"))
    return { skip: "order_paid" };
  if (
    attempts.some((p) => p.status === "created" || p.status === "authorized")
  ) {
    return {
      retry: "payment_pending",
      retryAfterMs: PAYMENT_PENDING_RECHECK_MS,
    };
  }
  // Every attempt on the order has failed; report the most recent one.
  const failed = attempts
    .filter((p) => p.status === "failed")
    .sort((a, b) => (b.created_at || 0) - (a.created_at || 0))[0];
  if (!failed) return { skip: "payment_not_failed" };

  const user = await User.findById(row.user_id).lean();
  if (!user) return { skip: "user_missing" };
  if (!isValidEmail(user.email)) return { skip: "no_valid_email" };
  const plan = order.subscriptionId
    ? await Subscription.findById(order.subscriptionId).lean()
    : null;

  const fullName = [user.first_name, user.last_name]
    .map((part) => (part || "").trim())
    .filter(Boolean)
    .join(" ");

  return {
    recipient: user.email.trim(),
    values: {
      USERNAME: fullName || "there",
      SUBSPLAN: planName(plan, null),
      TRANSACTIONID: failed.id,
      TRANSACTIONDATE:
        formatDateTimeIST(new Date(failed.created_at * 1000)) || "N/A",
      MODE: methodLabel(failed.method) || "N/A",
      ...couponValues(order, failed.currency),
      AMOUNT: formatAmount(failed.amount / 100, failed.currency),
      EMAILID: user.email.trim(),
      PHONENO: user.phone || "N/A",
    },
  };
};

const prepareRenewal = async (row, config, now) => {
  const result = await evaluateRenewalEligibility(
    row.type,
    row.user_subscription_id,
    {
      now,
      expiryCycle: row.expiry_cycle,
      goLiveAt: config.goLiveAt,
    },
  );
  if (!result.eligible) return { skip: result.reason };
  return {
    recipient: result.user.email.trim(),
    values: await subscriptionValues(result),
  };
};

const loadTemplate = async (slug) => {
  const template = await EmailTemplate.findOne({ slug }).lean();
  if (!template) {
    throw new EmailPipelineError(
      "template",
      `template "${slug}" not found`,
      true,
    );
  }
  if (template.is_active !== true) {
    throw new EmailPipelineError(
      "template",
      `template "${slug}" is inactive`,
      true,
    );
  }
  if (!template.subject || !template.content) {
    throw new EmailPipelineError(
      "template",
      `template "${slug}" is incomplete`,
      true,
    );
  }
  return template;
};

// ─── Error classification ───────────────────────────────────────────────

const TRANSIENT_CODES = new Set([
  "ECONNECTION",
  "ETIMEDOUT",
  "ESOCKET",
  "EDNS",
  "ECONNRESET",
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPROTOCOL",
]);

const UNCERTAIN_SEND_CODES = new Set([
  "ETIMEDOUT",
  "ESOCKET",
  "ECONNECTION",
  "ECONNRESET",
]);

const isUncertainSendError = (err) =>
  UNCERTAIN_SEND_CODES.has(err?.code) && !Number(err?.responseCode);

const safeMessage = (message) =>
  String(message || "unknown error")
    .replace(/[^\s@<>]+@[^\s@<>]+/g, "<redacted>")
    .slice(0, 300);

export const classifyError = (err) => {
  const failed = (category, retryable) => ({
    status: "failed",
    category,
    retryable,
    message: safeMessage(err?.message || err?.error?.description),
  });

  if (err instanceof EmailPipelineError)
    return failed(err.category, err.retryable);

  const code = err?.code;
  const responseCode = Number(err?.responseCode) || 0;
  const response = String(err?.response || "");

  if (code === "EAUTH" || code === "ENOAUTH") return failed("config", true);

  if (code === "EENVELOPE" && !(responseCode >= 400 && responseCode < 500)) {
    return failed("invalid_recipient", false);
  }
  if (/4\.7\.0|5\.4\.5|rate limit|too many|daily .*limit/i.test(response)) {
    return failed("throttled", true);
  }
  if (responseCode >= 500) {
    return /5\.1\.\d|user unknown|does not exist|no such user|mailbox unavailable/i.test(
      response,
    )
      ? failed("invalid_recipient", false)
      : failed("rejected", false);
  }
  if (responseCode >= 400) return failed("transient", true);
  if (TRANSIENT_CODES.has(code)) return failed("transient", true);
  if (Number(err?.statusCode) === 429) return failed("throttled", true);
  if (isGatewayClientError(err)) return failed("data", false);
  return failed("transient", true);
};

// ─── Sending ────────────────────────────────────────────────────────────

const logOutcome = (row, outcome) => {
  console.log(
    JSON.stringify({
      event: "subscription_email",
      type: row.type,
      idempotency_key: row.idempotency_key,
      status: outcome.status,
      category: outcome.category,
      reason: outcome.reason,
      uncertain: outcome.uncertain || undefined,
      message: outcome.message,
    }),
  );
};

const messageIdFor = (row) =>
  `<${crypto.createHash("sha256").update(row.idempotency_key).digest("hex").slice(0, 32)}@ekluvya.guru>`;

export const processNotification = async (
  row,
  { now = new Date(), beforeSend = null } = {},
) => {
  const config = getDeliveryConfig();
  let outcome;

  if (config.mode === "disabled") {
    outcome = {
      status: "retry",
      category: "config",
      message: config.errors[0] || "delivery disabled",
      retryAfterMs: DELIVERY_DISABLED_RECHECK_MS,
    };
    logOutcome(row, outcome);
    return outcome;
  }

  try {
    const maxLateness = MAX_LATENESS_MS[row.type];
    if (
      maxLateness &&
      row.type !== TYPES.EXPIRED &&
      now.getTime() - new Date(row.scheduled_for).getTime() > maxLateness
    ) {
      outcome = { status: "skipped", reason: "stale" };
    } else {
      let prepared;
      if (row.type === TYPES.SUCCESS) prepared = await prepareSuccess(row);
      else if (row.type === TYPES.FAILURE) prepared = await prepareFailure(row);
      else if (row.type === TYPES.EXPIRY_REMINDER || row.type === TYPES.EXPIRED)
        prepared = await prepareRenewal(row, config, now);
      else
        throw new EmailPipelineError("data", `unsupported type "${row.type}"`);

      if (prepared.skip) {
        outcome = { status: "skipped", reason: prepared.skip };
      } else if (prepared.retry) {
        outcome = {
          status: "retry",
          category: "transient",
          message: prepared.retry,
          retryAfterMs: prepared.retryAfterMs,
        };
      } else {
        const testMode = config.mode === "test";
        const template = await loadTemplate(row.type);
        const html = renderTemplate(template.content, {
          ...prepared.values,
          ...(testMode
            ? {
                USERNAME: TEST_MODE_REDACTED,
                EMAILID: TEST_MODE_REDACTED,
                PHONENO: TEST_MODE_REDACTED,
              }
            : {}),
          URL: buildLink(config, row.type),
        });
        const subject = renderTemplate(template.subject, {});
        const recipients = testMode
          ? config.testRecipients
          : [prepared.recipient];
        if (!recipients?.length || !recipients.every(isValidEmail)) {
          throw new EmailPipelineError(
            "invalid_recipient",
            "recipient address is invalid",
          );
        }

        if (beforeSend && !(await beforeSend())) {
          outcome = {
            status: "retry",
            category: "transient",
            message: "lease no longer held before send",
            retryAfterMs: 0,
          };
          logOutcome(row, outcome);
          return outcome;
        }

        // Several testers get one BCC-only message so no one sees the others.
        const addressing =
          recipients.length === 1 ? { to: recipients[0] } : { bcc: recipients };

        let info;
        try {
          info = await getTransport().sendMail({
            from: config.from,
            ...addressing,
            subject,
            html,
            messageId: messageIdFor(row),
          });
        } catch (sendErr) {
          outcome = classifyError(sendErr);
          if (isUncertainSendError(sendErr)) {
            // Retried with the same Message-ID; may reach the customer twice.
            outcome.uncertain = true;
            outcome.message = `uncertain delivery: ${outcome.message}`;
          }
          logOutcome(row, outcome);
          return outcome;
        }

        const rejected = Array.isArray(info?.rejected)
          ? info.rejected.length
          : 0;
        const accepted = Array.isArray(info?.accepted)
          ? info.accepted.length
          : recipients.length - rejected;
        if (rejected && !accepted) {
          outcome = {
            status: "failed",
            category: "invalid_recipient",
            retryable: false,
            message: "recipient rejected by SMTP server",
          };
        } else {
          outcome = {
            status: "sent",
            providerMessageId: info?.messageId || null,
            reason: rejected ? `${rejected} recipient(s) rejected` : undefined,
          };
        }
      }
    }
  } catch (err) {
    outcome = classifyError(err);
  }

  logOutcome(row, outcome);
  return outcome;
};
