"use strict";

import os from "os";
import crypto from "crypto";
import EmailNotification, {
  NOTIFICATION_STATUS,
} from "../models/EmailNotification.js";
import UserSubscriptionTransaction from "../models/UserSubscriptionTransaction.js";
import Payment from "../models/Payment.js";
import PaymentOrder from "../models/PaymentOrder.js";
import { PAYMENT_STATUS } from "../config/mapper.js";
import { createWorkerLock } from "../lib/workerLock.js";

// rows are already claimed with leases (safe with several processes), but every
// process also re-scanned all subscriptions every 15 minutes. The scan now runs in one process only.
const scanLock = createWorkerLock("subscriptionNotificationScan", 20 * 60 * 1000);
import {
  TYPES,
  REMINDER_DAYS_BEFORE_EXPIRY,
  REMINDER_MIN_REMAINING_MS,
  SUCCESS_RECONCILE_WINDOW_MS,
  getDeliveryConfig,
  processNotification,
  evaluateRenewalEligibility,
  enqueueRenewalNotification,
  enqueueSubscriptionSuccessEmail,
  notificationKey,
} from "./subscriptionEmailService.js";
// removed `console.log(getDeliveryConfig())` at import: it printed test recipient e-mail
// addresses (PII). The start event below still logs the mode and config errors.
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const DISPATCH_INTERVAL_MS = MINUTE;
const SCAN_INTERVAL_MS = 15 * MINUTE;
const FIRST_SCAN_DELAY_MS = 30 * SECOND;
const DISPATCH_BATCH_SIZE = 20;
const SCAN_PAGE_SIZE = 200;
const LEASE_MS = 10 * MINUTE;
const MIN_LEASE_FOR_SEND_MS = 5 * MINUTE;
const MAX_ATTEMPTS = 5;
const BACKOFF_MS = [MINUTE, 5 * MINUTE, 15 * MINUTE, HOUR, 4 * HOUR];
const BACKOFF_JITTER = 0.2;
const EXPIRED_LOOKBACK_MS = 7 * DAY;
const CONFIG_LOG_INTERVAL_MS = HOUR;

const WORKER_ID = `${os.hostname()}:${process.pid}:${crypto
  .randomBytes(3)
  .toString("hex")}`;

const log = (event, fields = {}) =>
  console.log(JSON.stringify({ event, worker: WORKER_ID, ...fields }));

// Delay before retry number `attempt` (1-based), with +/-20% jitter.
export const backoffDelay = (attempt, random = Math.random) => {
  const base = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length) - 1] || BACKOFF_MS[0];
  return Math.round(base * (1 - BACKOFF_JITTER + random() * 2 * BACKOFF_JITTER));
};

const newLeaseToken = () => `${WORKER_ID}:${crypto.randomBytes(6).toString("hex")}`;

const claimNext = (now) =>
  EmailNotification.findOneAndUpdate(
    {
      $or: [
        {
          status: { $in: [NOTIFICATION_STATUS.PENDING, NOTIFICATION_STATUS.RETRY] },
          next_attempt_at: { $lte: now },
        },
        // A worker died mid-send; its lease has run out.
        { status: NOTIFICATION_STATUS.PROCESSING, locked_until: { $lt: now } },
      ],
    },
    {
      $set: {
        status: NOTIFICATION_STATUS.PROCESSING,
        locked_until: new Date(now.getTime() + LEASE_MS),
        lock_owner: newLeaseToken(),
      },
      $inc: { attempts: 1 },
    },
    { sort: { next_attempt_at: 1 }, returnDocument: "after" },
  ).lean();

// Only the worker that still holds the lease may record the outcome.
const recordOutcome = (row, now, outcome) => {
  const release = { locked_until: null, lock_owner: null };
  let update;

  if (outcome.status === "sent") {
    update = {
      $set: {
        ...release,
        status: NOTIFICATION_STATUS.SENT,
        sent_at: now,
        provider_message_id: outcome.providerMessageId,
        last_error_category: null,
        last_error_message: null,
      },
    };
  } else if (outcome.status === "skipped") {
    update = {
      $set: { ...release, status: NOTIFICATION_STATUS.SKIPPED, skip_reason: outcome.reason },
    };
  } else if (outcome.status === "retry") {
    // Not a delivery attempt (delivery disabled, payment still pending).
    update = {
      $set: {
        ...release,
        status: NOTIFICATION_STATUS.RETRY,
        next_attempt_at: new Date(now.getTime() + outcome.retryAfterMs),
        last_error_category: outcome.category,
        last_error_message: outcome.message,
      },
      $inc: { attempts: -1 },
    };
  } else {
    const retry = outcome.retryable && row.attempts < MAX_ATTEMPTS;
    update = {
      $set: {
        ...release,
        status: retry ? NOTIFICATION_STATUS.RETRY : NOTIFICATION_STATUS.FAILED,
        next_attempt_at: retry
          ? new Date(now.getTime() + backoffDelay(row.attempts))
          : row.next_attempt_at,
        last_error_category: outcome.category,
        last_error_message: outcome.message,
      },
    };
  }

  return EmailNotification.updateOne(
    { _id: row._id, status: NOTIFICATION_STATUS.PROCESSING, lock_owner: row.lock_owner },
    update,
  );
};

// True while this claim still holds the lease with enough time left to send.
const leaseStillHeld = async (row) =>
  !!(await EmailNotification.exists({
    _id: row._id,
    status: NOTIFICATION_STATUS.PROCESSING,
    lock_owner: row.lock_owner,
    locked_until: { $gt: new Date(Date.now() + MIN_LEASE_FOR_SEND_MS) },
  }));

const handleRow = async (row) => {
  let outcome;
  if (row.attempts > MAX_ATTEMPTS) {
    // Repeatedly reclaimed after lease expiry (e.g. the process keeps dying).
    outcome = {
      status: "failed",
      category: "transient",
      retryable: false,
      message: "attempts exhausted after expired leases",
    };
  } else {
    outcome = await processNotification(row, {
      now: new Date(),
      beforeSend: () => leaseStillHeld(row),
    });
  }
  if (outcome.uncertain) {
    // SMTP may have accepted the message; the retry can deliver a copy.
    log("subscription_email_uncertain_delivery", {
      idempotency_key: row.idempotency_key,
      attempts: row.attempts,
    });
  }
  const result = await recordOutcome(row, new Date(), outcome);
  if (result.modifiedCount !== 1) {
    log("subscription_email_lease_lost", { idempotency_key: row.idempotency_key });
  }
};

let lastConfigLog = 0;
const deliveryEnabled = (now) => {
  const config = getDeliveryConfig();
  if (config.mode === "disabled" && now.getTime() - lastConfigLog >= CONFIG_LOG_INTERVAL_MS) {
    lastConfigLog = now.getTime();
    log("subscription_email_delivery_disabled", { errors: config.errors });
  }
  return config;
};

let stopping = false;

export const runDispatchOnce = async () => {
  const config = deliveryEnabled(new Date());
  if (config.mode === "disabled") return { processed: 0 };

  let processed = 0;
  while (processed < DISPATCH_BATCH_SIZE && !stopping) {
    const row = await claimNext(new Date());
    if (!row) break;
    processed += 1;
    try {
      await handleRow(row);
    } catch (err) {
      // Database error while recording; the lease expires and the row is retried.
      log("subscription_email_dispatch_error", {
        idempotency_key: row.idempotency_key,
        message: String(err?.message || err).slice(0, 300),
      });
    }
  }
  return { processed };
};

const candidateFilter = (endDateRange) => ({
  end_date: endDateRange,
  source: { $ne: "manual" },
  $or: [
    { in_app_purchase_id: { $exists: false } },
    { in_app_purchase_id: null },
    { in_app_purchase_id: "" },
  ],
});

const scanRange = async (type, endDateRange, { goLiveAt }) => {
  let lastId = null;
  let created = 0;
  let checked = 0;

  while (!stopping) {
    const filter = candidateFilter(endDateRange);
    if (lastId) filter._id = { $gt: lastId };
    const page = await UserSubscriptionTransaction.find(filter, {
      _id: 1,
      user_id: 1,
      end_date: 1,
      payment_id: 1,
    })
      .sort({ _id: 1 })
      .limit(SCAN_PAGE_SIZE)
      .lean();
    if (!page.length) break;
    lastId = page[page.length - 1]._id;

    for (const ust of page) {
      if (stopping) break;
      checked += 1;
      const key =
        type === TYPES.EXPIRY_REMINDER
          ? notificationKey.expiryReminder(ust._id, ust.end_date)
          : notificationKey.expired(ust._id, ust.end_date);
      if (await EmailNotification.exists({ idempotency_key: key })) continue;

      const eligibility = await evaluateRenewalEligibility(type, ust._id, {
        now: new Date(),
        expiryCycle: ust.end_date,
        goLiveAt,
      });
      if (!eligibility.eligible) continue;

      const result = await enqueueRenewalNotification(type, ust);
      if (result.created) created += 1;
    }

    if (page.length < SCAN_PAGE_SIZE) break;
  }

  return { checked, created };
};

const reconcileSuccessNotifications = async ({ now, goLiveAt }) => {
  const from = new Date(
    Math.max(goLiveAt.getTime(), now.getTime() - SUCCESS_RECONCILE_WINDOW_MS),
  );
  let lastId = null;
  let checked = 0;
  let created = 0;

  while (!stopping) {
    const filter = {
      status: PAYMENT_STATUS.SUCCESS,
      payment_receipt: /^pay_/,
      created_at: { $gte: from },
    };
    if (lastId) filter._id = { $gt: lastId };
    const page = await Payment.find(filter, {
      _id: 1,
      user_id: 1,
      order_id: 1,
      payment_receipt: 1,
      created_at: 1,
    })
      .sort({ _id: 1 })
      .limit(SCAN_PAGE_SIZE)
      .lean();
    if (!page.length) break;
    lastId = page[page.length - 1]._id;

    for (const payment of page) {
      if (stopping) break;
      checked += 1;
      const key = notificationKey.success(payment.payment_receipt);
      if (await EmailNotification.exists({ idempotency_key: key })) continue;

      const order = await PaymentOrder.findOne({ orderId: payment.order_id }).lean();
      if (order?.status !== "SUCCESS" || order.paymentId !== payment.payment_receipt) continue;
      if (String(order.userId) !== String(payment.user_id)) continue;

      const ust = await UserSubscriptionTransaction.findOne(
        { payment_id: payment._id },
        { _id: 1 },
      ).lean();
      if (!ust) continue;

      const result = await enqueueSubscriptionSuccessEmail({
        userId: payment.user_id,
        userSubscriptionId: ust._id,
        paymentId: payment._id,
        gatewayOrderId: payment.order_id,
        gatewayPaymentId: payment.payment_receipt,
        scheduledFor: payment.created_at,
      });
      if (result.created) {
        created += 1;
        log("subscription_email_success_reconciled", { idempotency_key: key });
      }
    }

    if (page.length < SCAN_PAGE_SIZE) break;
  }

  return { checked, created };
};

export const runScanOnce = async ({ now = new Date() } = {}) => {
  const config = deliveryEnabled(now);
  if (config.mode === "disabled") return { skipped: "delivery_disabled" };
  if (!config.goLiveAt) {
    log("subscription_email_scan_skipped", { reason: "go_live_not_configured" });
    return { skipped: "go_live_not_configured" };
  }

  const reminders = await scanRange(
    TYPES.EXPIRY_REMINDER,
    {
      $gte: new Date(now.getTime() + REMINDER_MIN_REMAINING_MS),
      $lte: new Date(now.getTime() + REMINDER_DAYS_BEFORE_EXPIRY * DAY),
    },
    { goLiveAt: config.goLiveAt },
  );

  const expiredFrom = new Date(
    Math.max(config.goLiveAt.getTime(), now.getTime() - EXPIRED_LOOKBACK_MS),
  );
  const expired =
    expiredFrom < now
      ? await scanRange(
          TYPES.EXPIRED,
          { $gte: expiredFrom, $lt: now },
          { goLiveAt: config.goLiveAt },
        )
      : { checked: 0, created: 0 };

  const success = await reconcileSuccessNotifications({
    now,
    goLiveAt: config.goLiveAt,
  });

  log("subscription_email_scan", { reminders, expired, success });
  return { reminders, expired, success };
};

let started = false;
let dispatchTimer = null;
let scanTimer = null;
let firstScanTimer = null;
let activeDispatch = null;
let dispatchAgain = false;
let activeScan = null;

const dispatchLoop = () => {
  if (stopping) return Promise.resolve();
  if (activeDispatch) {
    dispatchAgain = true;
    return activeDispatch;
  }
  activeDispatch = (async () => {
    try {
      do {
        dispatchAgain = false;
        await runDispatchOnce();
      } while (dispatchAgain && !stopping);
    } catch (err) {
      log("subscription_email_dispatch_error", { message: String(err?.message || err).slice(0, 300) });
    } finally {
      activeDispatch = null;
    }
  })();
  return activeDispatch;
};

const scanLoop = () => {
  if (stopping || activeScan) return activeScan || Promise.resolve();
  activeScan = (async () => {
    try {
      if (await scanLock.acquire()) await runScanOnce();
      await dispatchLoop();
    } catch (err) {
      log("subscription_email_scan_error", { message: String(err?.message || err).slice(0, 300) });
    } finally {
      activeScan = null;
    }
  })();
  return activeScan;
};

export const triggerDispatch = () => {
  if (!started || stopping) return;
  setImmediate(() => {
    dispatchLoop();
  });
};

export const startSubscriptionNotificationWorker = () => {
  if (started) return;
  started = true;
  stopping = false;

  const config = getDeliveryConfig();
  log("subscription_email_worker_started", {
    mode: config.mode,
    go_live_at: config.goLiveAt ? config.goLiveAt.toISOString() : null,
    errors: config.errors,
  });

  dispatchTimer = setInterval(dispatchLoop, DISPATCH_INTERVAL_MS);
  scanTimer = setInterval(scanLoop, SCAN_INTERVAL_MS);
  firstScanTimer = setTimeout(scanLoop, FIRST_SCAN_DELAY_MS);
  // Timers must not keep the process alive on shutdown.
  dispatchTimer.unref();
  scanTimer.unref();
  firstScanTimer.unref();
};

export const stopSubscriptionNotificationWorker = async ({ timeoutMs = 20000 } = {}) => {
  stopping = true;
  clearInterval(dispatchTimer);
  clearInterval(scanTimer);
  clearTimeout(firstScanTimer);
  dispatchTimer = scanTimer = firstScanTimer = null;
  started = false;

  const inFlight = [activeDispatch, activeScan].filter(Boolean);
  if (!inFlight.length) return true;
  let timer;
  const idle = await Promise.race([
    Promise.all(inFlight).then(() => true),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    }),
  ]);
  clearTimeout(timer);
  log("subscription_email_worker_stopped", { idle });
  return idle;
};
