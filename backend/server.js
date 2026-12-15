// Port of the old backend's server.js. Comments explain where it differs from the old site.
import "./lib/loadEnv.js";
// mask e-mails, phone numbers, JWTs and OTP-like values in all console output.
import { installLogRedaction } from "./lib/redactLogs.js";
installLogRedaction();

import express from "express";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import mongoose from "mongoose";
import cors from "cors";
import helmet from "helmet";
import session from "express-session";
import leadRoutes from "./routes/leadRoutes.js";
import enterpriseRoutes from "./routes/enterpriseRoutes.js";
import assessmentRoutes from "./routes/assessment.js";
import reportRoutes from "./routes/report.js";
import questionsRoutes from "./routes/questions.js";
import emailRoutes from "./routes/emailRoutes.js";
import courseRoutes from "./routes/courseRoutes.js";
import videoRoutes from "./routes/videoRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import profileRoutes from "./routes/profileRoutes.js";
import examRoutes from "./routes/examRoutes.js";
import cloudfrontRoutes from "./routes/cloudfrontRoutes.js";
import subscriptionRoutes from "./routes/subscriptionRoutes.js";
import couponRoutes from "./routes/couponRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import watchHistoryRoutes from "./routes/watchHistoryRoutes.js";
import ratingRoutes from "./routes/ratingRoutes.js";
import multiProfileRoutes from "./routes/multiProfileRoutes.js";
import schoolReportRoutes from "./routes/report.routes.js";
// Role-based dashboards (docs/role-based-access-plan.md)
import teacherRoutes from "./routes/teacherRoutes.js";
import parentRoutes from "./routes/parentRoutes.js";
import parentPortalRoutes from "./routes/parentPortalRoutes.js";
import teacherPortalV2Routes from "./routes/teacherPortalV2Routes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import adminDigestRoutes from "./routes/adminDigestRoutes.js";
// MIGRATION-NOTE (audit phase 4): teacher/parent username login + admin provisioning (additive routes).
import { staffAuthRouter, staffAccountRouter } from "./routes/staffAuthRoutes.js";
import { demoLoginProblem } from "./lib/staffDemo.js";
import schoolAdminRoutes from "./routes/schoolAdminRoutes.js";
import studentRoutes from "./routes/studentRoutes.js";
import passport from "passport";
// import jwt from "jsonwebtoken";
import "./lib/passport.js";
import cookieParser from "cookie-parser";
import { csrfOriginCheck } from "./middleware/csrf.js";
import Payment from "./models/Payment.js";
import UserPaymentTransaction from "./models/UserPaymentTransaction.js";
import UserSubscriptionTransaction from "./models/UserSubscriptionTransaction.js";
import PaymentOrder from "./models/PaymentOrder.js";
import Subscription from "./models/Subscription.js";
import Coupon from "./models/Coupons.js";
import { isAuth } from "./services/authService.js";
import { studentOnly } from "./middleware/rbac.js";
import { SUBSCRIPTION_PURCHASE_TYPE } from "./config/mapper.js";
import {
  enqueueSubscriptionSuccessEmail,
  enqueueSubscriptionFailureEmail,
} from "./services/subscriptionEmailService.js";
import {
  startSubscriptionNotificationWorker,
  stopSubscriptionNotificationWorker,
  triggerDispatch as triggerSubscriptionEmailDispatch,
} from "./services/subscriptionNotificationWorker.js";
import { razorpaySigningSecret, requireRazorpay } from "./lib/razorpayClient.js";
import { bootSummary, isProductionDeploy, mongoConnectOptions, mongoTarget, workersEnabled } from "./lib/safety.js";
import { PROVIDER_KINDS, isProviderMock, providerMode } from "./lib/providerMode.js";
import crypto from "crypto";
// import swfRoutes from "./routes/swfRoutes.js"
import sitemapRoutes from "./routes/sitemapRoutes.js";
import suggestionRoutes from "./routes/suggestionRoutes.js";
// new imports (central errors, body sanitiser, /api/v1 compat layer, F1–F17 routes, workers).
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { sanitizeBody } from "./middleware/sanitizeBody.js";
import { globalWriteLimiter } from "./middleware/rateLimiters.js";
import aiFeatureRoutes from "./routes/aiRoutes.js";
import progressRoutes from "./routes/progressRoutes.js";
import gamificationRoutes from "./routes/gamificationRoutes.js";
import quickCheckRoutes from "./routes/quickCheckRoutes.js";
import weakTopicRoutes from "./routes/weakTopicRoutes.js";
import doubtRoutes from "./routes/doubtRoutes.js";
import reminderRoutes from "./routes/reminderRoutes.js";
import flashcardRoutes from "./routes/flashcardRoutes.js";
import noteRoutes from "./routes/noteRoutes.js";
import bookmarkRoutes from "./routes/bookmarkRoutes.js";
import searchRoutes from "./routes/searchRoutes.js";
import chapterNoteRoutes from "./routes/chapterNoteRoutes.js";
import plannerRoutes from "./routes/plannerRoutes.js";
import learnerPlannerRoutes from "./routes/learnerPlannerRoutes.js"; // new: My Learning planner (before the F13 router)
import aiTutorRoutes from "./routes/aiTutorRoutes.js";
import { duelRouter, groupRouter, leaderboardRouter } from "./routes/socialRoutes.js";
import liveRoutes from "./routes/liveRoutes.js";
import myLearningRoutes from "./routes/myLearningRoutes.js";
import { startReminderWorker, stopReminderWorker } from "./services/reminderWorker.js";
import { startWeeklyDigestWorker, stopWeeklyDigestWorker } from "./services/weeklyDigestWorker.js";

// the Razorpay client comes from lib/razorpayClient.js (mock in dev/test, real SDK only
// with PAYMENT_MODE=live and keys); it used to be built here and threw at boot without RAZORPAY_KEY_ID.

const app = express();
app.set("trust proxy", 1);
app.use(
  // helmet defaults, except: no CSP (JSON API), images stay loadable cross-site,
  // COOP stays off (Google sign-in popups), HSTS only in production (served over https there).
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" }, // "cross-site" was never a valid value; helmet 9 rejects it
    crossOriginOpenerPolicy: false,
    hsts: process.env.NODE_ENV === "production" ? undefined : false,
  }),
);

// ========================================
// CORS CONFIGURATION
// ========================================

// origins come from env (FRONTEND_URL, PRODUCTION_URL, CORS_ORIGIN comma list).
// The old hard-coded staging / IP / localhost origins are only added outside production, or in
// production when CORS_ALLOW_LEGACY_ORIGINS=true.
const LEGACY_ORIGINS = [
  "https://stg-ott.ekluvya.guru",
  "http://3.108.123.196",
  "http://3.108.123.196:3000",
  "http://localhost:3000",
  "http://13.233.78.132",
  "http://13.233.78.132:31109",
  "http://localhost:5173", // frontend dev server (frontend/: npm run dev)
];
const allowLegacyOrigins =
  process.env.NODE_ENV !== "production" ||
  String(process.env.CORS_ALLOW_LEGACY_ORIGINS || "").toLowerCase() === "true";
const allowedOrigins = [
  ...new Set(
    [
      process.env.FRONTEND_URL,
      process.env.PRODUCTION_URL,
      ...String(process.env.CORS_ORIGIN || "").split(","),
      // ALLOWED_ORIGINS was documented in .env.example but never read.
      ...String(process.env.ALLOWED_ORIGINS || "").split(","),
      ...(allowLegacyOrigins ? LEGACY_ORIGINS : []),
    ]
      .map((o) => String(o || "").trim().replace(/\/+$/, ""))
      .filter(Boolean),
  ),
];

const corsOptions = {
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    console.log(`❌ CORS blocked origin: ${origin}`);
    callback(new Error(`Origin ${origin} not allowed by CORS`));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "X-Requested-With",
    "Cache-Control",
    "x-language-code",
    "X-Language-Code",
    "X-REQUEST-TYPE",
    "x-request-type",
    "Accept",
    "Origin",
    "User-Agent",
  ],
  exposedHeaders: ["Content-Length", "X-Requested-With", "x-language-code"],
  preflightContinue: false,
  optionsSuccessStatus: 204,
};

// Apply CORS middleware FIRST
app.use(cors(corsOptions));
app.use(cookieParser());
// Origin check for cookie-authenticated writes (middleware/csrf.js).
app.use(csrfOriginCheck(allowedOrigins));

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

app.use("/images", express.static(join(__dirname, "images")));
app.use("/images", express.static(join(__dirname, "public/images")));
app.use("/images", express.static(join(__dirname, "uploads")));
app.use("/images", express.static(join(__dirname, "uploads/images")));

app.use("/uploads", express.static(join(__dirname, "uploads")));

// app.use('/api/swf', swfRoutes);

// Custom middleware to ensure CORS headers
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const allowOrigin =
    typeof origin === "string" && allowedOrigins.includes(origin);

  if (allowOrigin) {
    res.header("Access-Control-Allow-Origin", origin);
    res.header("Access-Control-Allow-Credentials", "true");
    res.header(
      "Access-Control-Allow-Methods",
      "GET, POST, PUT, DELETE, OPTIONS, PATCH",
    );
    res.header(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Requested-With, Cache-Control, x-language-code, X-Language-Code, X-REQUEST-TYPE, x-request-type",
    );
  }

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  next();
});

// Translation middleware
app.use((req, res, next) => {
  const translations = {
    subscriptions_fetched: "Subscriptions fetched successfully",
    fetch_failed: "Failed to fetch data",
    subscription_title: "Subscription Plans",
    subscription_not_available: "Subscription not available",
    subscription_status_fetched: "Subscription status fetched successfully",
    subscription_not_found: "Subscription not found",
    currency_not_supported: "Currency not supported",
    coupon_valid: "Coupon is valid",
    something_went_wrong: "Something went wrong",
    data_fetched: "Data fetched successfully",
    invalid_coupon: "Invalid coupon code",
    coupon_usage_limit_reached: "Coupon usage limit reached",
    coupon_limit_for_user_reached: "You have already used this coupon",
    coupon_code_required: "Coupon code is required",
  };

  req.trans = (key) => {
    return translations[key] || key;
  };
  next();
});

// Body parsing middleware
// both Razorpay webhooks (old /api/webhook and the /api/v1 port) need raw bytes.
const WEBHOOK_PATHS = new Set(["/api/webhook"]);
app.use(
  express.json({
    // limit from JSON_BODY_LIMIT (default 2mb, for /api/v1 doubt-solver images);
    // raw bytes are also kept for the /api/v1 Razorpay webhook.
    limit: process.env.JSON_BODY_LIMIT || "2mb",
    // Razorpay signs the exact bytes it sent; keep them for the webhook.
    verify: (req, res, buf) => {
      if (WEBHOOK_PATHS.has(req.originalUrl.split("?")[0])) req.rawBody = buf;
    },
  }),
);
app.use(express.urlencoded({ extended: true, limit: process.env.JSON_BODY_LIMIT || "2mb" }));
// strip "$"-prefixed keys from bodies (NoSQL operator injection guard).
app.use(sanitizeBody);

// Session middleware
const sessionConfig = {
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex"),
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: "auto",
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000,
    sameSite: "lax",
  },
};

app.use(session(sessionConfig));
app.use(passport.initialize());
app.use(passport.session());

// Request logging middleware
app.use((req, res, next) => {
  console.log(`${req.method} ${req.path}`);
  next();
});

// per-IP flood guard on every non-GET /api request (webhooks excluded).
app.use("/api", (req, res, next) =>
  req.method === "GET" || req.method === "OPTIONS" || WEBHOOK_PATHS.has(req.originalUrl.split("?")[0])
    ? next()
    : globalWriteLimiter(req, res, next),
);

// ========================================
// ROUTES
// ========================================

// Helper functions
function generateGudshoReceipt() {
  return `ekluvya_r${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

function generateGudTransactionId() {
  return `GUD-${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

function calculateSubscriptionDates(subscriptionDays) {
  const startDate = new Date();
  const endDate = new Date();
  endDate.setDate(endDate.getDate() + subscriptionDays);
  return { startDate, endDate };
}

app.use("/api/v1/reports", schoolReportRoutes);


const CHECKOUT_CURRENCY = "INR";
const GST_RATE = 0.18;
const RAZORPAY_TIMEOUT_MS = 15 * 1000;
const ACTIVATION_STALE_MS = 5 * 60 * 1000;

// The Razorpay SDK sets no request timeout; bound every call.
function withRazorpayTimeout(promise, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Razorpay ${label} timed out`)),
      RAZORPAY_TIMEOUT_MS,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Constant-time comparison of two hex signatures.
function signaturesMatch(received, expected) {
  return (
    typeof received === "string" &&
    received.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected))
  );
}

function transcModeForMethod(method) {
  return { card: "1", upi: "2", netbanking: "3", wallet: "4" }[method] || "6";
}

function findPurchasablePlan(subscriptionId) {
  if (!mongoose.isValidObjectId(subscriptionId)) return null;
  return Subscription.findOne({
    _id: subscriptionId,
    is_active: true,
    is_archived: false,
    status: true,
    category: SUBSCRIPTION_PURCHASE_TYPE.SUBSCRIPTION,
  }).lean();
}

async function findApplicableCoupon(couponCode, planId) {
  const code = String(couponCode || "")
    .trim()
    .toLowerCase();
  if (!code) return null;
  const now = new Date();
  const candidates = await Coupon.collection
    .find({
      is_active: true,
      is_archived: false,
      status: true,
      $or: [
        { is_global: true },
        {
          subscription_id: {
            $in: [new mongoose.Types.ObjectId(String(planId)), String(planId)],
          },
        },
      ],
    })
    .toArray();
  return (
    candidates.find((c) => {
      if (String(c.coupon_text || "").toLowerCase() !== code) return false;
      if (c.is_valid_period === true) {
        const start = new Date(c.validity_period?.start);
        const end = new Date(c.validity_period?.end);
        if (!(start <= now && now <= end)) return false;
      }
      return (c.usage_count ?? 0) < (c.coupon_usage_limit ?? 999999);
    }) || null
  );
}

function priceSubscription(plan, coupon) {
  const price = (plan.prices || []).find(
    (p) =>
      p.currency === CHECKOUT_CURRENCY &&
      p.is_active !== false &&
      p.is_archived !== true,
  );
  if (!price || typeof price.amount !== "number") return null;

  const base = price.amount - (price.discounted_price || 0);
  let discount = 0;
  if (coupon?.offer_type === 1) {
    const offerValue =
      Array.isArray(coupon.offer_value) && coupon.offer_value.length
        ? coupon.offer_value.find((v) => v.currency === CHECKOUT_CURRENCY) ||
          coupon.offer_value[0]
        : null;
    discount = offerValue?.amount || coupon.offer_amount || 0;
  } else if (coupon?.offer_type === 2) {
    discount = (base * (coupon.offer_percentage || 0)) / 100;
  }

  const afterDiscount = Math.max(0, base - discount);
  const total = Math.round(afterDiscount * (1 + GST_RATE));
  return {
    base,
    discount: Math.round((base - afterDiscount) * 100) / 100,
    total,
    totalMinor: total * 100,
  };
}

class ActivationClaimLost extends Error {}

async function claimOrderActivation(order, paymentId) {
  const token = crypto.randomBytes(16).toString("hex");
  const claimed = await PaymentOrder.findOneAndUpdate(
    {
      orderId: order.orderId,
      userId: order.userId,
      $or: [
        { status: { $in: ["PENDING", "FAILED"] } },
        {
          status: "PROCESSING",
          activationStartedAt: {
            $lt: new Date(Date.now() - ACTIVATION_STALE_MS),
          },
        },
      ],
    },
    {
      $set: {
        status: "PROCESSING",
        activationToken: token,
        activationStartedAt: new Date(),
        paymentId,
      },
    },
    { returnDocument: "after" },
  ).lean();
  return claimed ? { token, order: claimed } : null;
}

const heldClaim = (orderId, token) => ({
  orderId,
  status: "PROCESSING",
  activationToken: token,
});

async function assertClaimHeld(orderId, token) {
  if (!(await PaymentOrder.exists(heldClaim(orderId, token)))) {
    throw new ActivationClaimLost();
  }
}

async function saveActivationRecordId(orderId, token, field, id) {
  const result = await PaymentOrder.updateOne(heldClaim(orderId, token), {
    $set: { [field]: id },
  });
  if (result.matchedCount !== 1) throw new ActivationClaimLost();
}

async function activateClaimedOrder({
  order,
  token,
  razorpayPayment,
  plan,
  userId,
}) {
  const { orderId, paymentId } = order;
  const planPrice = priceSubscription(plan, null);
  const price = planPrice ? planPrice.base : razorpayPayment.amount / 100;
  const currencyType = razorpayPayment.currency === "INR" ? 1 : 2;

  // 1. Payment record
  let payment =
    (order.paymentRecordId &&
      (await Payment.findById(order.paymentRecordId))) ||
    (await Payment.findOne({
      payment_receipt: paymentId,
      order_id: orderId,
      status: 2,
    }));
  if (!payment) {
    await assertClaimHeld(orderId, token);
    payment = await new Payment({
      amount: razorpayPayment.amount / 100,
      user_id: userId,
      price,
      payment_receipt: paymentId,
      gudsho_receipt: generateGudshoReceipt(),
      order_id: orderId,
      currency: razorpayPayment.currency,
      currency_type: currencyType,
      status: 2,
      classification: 3,
      transc_mode: transcModeForMethod(razorpayPayment.method),
      payment_type: 1,
      created_at: new Date(),
      updated_at: new Date(),
      transc_date: new Date(),
    }).save();
    console.log("Payment saved:", payment._id);
  }
  if (String(order.paymentRecordId) !== String(payment._id)) {
    await saveActivationRecordId(
      orderId,
      token,
      "paymentRecordId",
      payment._id,
    );
  }

  // 2. User Subscription Transaction
  let userSubscription =
    (order.userSubscriptionId &&
      (await UserSubscriptionTransaction.findById(order.userSubscriptionId))) ||
    (await UserSubscriptionTransaction.findOne({ payment_id: payment._id }));
  if (!userSubscription) {
    await assertClaimHeld(orderId, token);
    const { startDate, endDate } = calculateSubscriptionDates(order.planDays);
    userSubscription = await new UserSubscriptionTransaction({
      subscription_from: null,
      category: 1,
      auto_renewal: false,
      user_id: userId,
      subscription_id: order.subscriptionId,
      name: {
        en: plan.name?.en || "Subscription",
      },
      subscription_data: {
        days: order.planDays,
        prices: [
          {
            is_active: true,
            is_archived: false,
            currency: razorpayPayment.currency,
            currency_type: currencyType,
            currency_sign: razorpayPayment.currency === "INR" ? "₹" : "$",
            amount: price,
            discounted_price: 0,
            discounted_percentage: 0,
          },
        ],
      },
      currency: razorpayPayment.currency,
      currency_type: currencyType,
      price,
      payment_id: payment._id,
      start_date: startDate,
      end_date: endDate,
      created_at: new Date(),
      updated_at: new Date(),
    }).save();
    console.log("User Subscription saved:", userSubscription._id);
  }
  if (String(order.userSubscriptionId) !== String(userSubscription._id)) {
    await saveActivationRecordId(
      orderId,
      token,
      "userSubscriptionId",
      userSubscription._id,
    );
  }

  // 3. User Payment Transaction
  let userPaymentTransaction =
    (order.userPaymentTransactionId &&
      (await UserPaymentTransaction.findById(
        order.userPaymentTransactionId,
      ))) ||
    (await UserPaymentTransaction.findOne({
      payment_id: payment._id,
      user_subscription_id: userSubscription._id,
    }));
  if (!userPaymentTransaction) {
    await assertClaimHeld(orderId, token);
    userPaymentTransaction = await new UserPaymentTransaction({
      is_played: true,
      user_id: userId,
      currency: razorpayPayment.currency,
      currency_type: currencyType === 1 ? "1" : "2",
      is_subscription: true,
      subscription_id: order.subscriptionId,
      payment_id: payment._id,
      user_subscription_id: userSubscription._id,
      price,
      gud_transaction_id: generateGudTransactionId(),
      created_at: new Date(),
      updated_at: new Date(),
    }).save();
    console.log("User Payment Transaction saved:", userPaymentTransaction._id);
  }
  if (
    String(order.userPaymentTransactionId) !==
    String(userPaymentTransaction._id)
  ) {
    await saveActivationRecordId(
      orderId,
      token,
      "userPaymentTransactionId",
      userPaymentTransaction._id,
    );
  }

  // Update user's subscription status
  try {
    await mongoose.model("User").findByIdAndUpdate(userId, {
      isSubscribed: true,
      currentSubscriptionId: userSubscription._id,
      subscriptionEndDate: userSubscription.end_date,
    });
  } catch (err) {
    console.log("User model update skipped - field may not exist");
  }

  const completed = await PaymentOrder.updateOne(heldClaim(orderId, token), {
    $set: { status: "SUCCESS", activatedAt: new Date() },
    $unset: { activationToken: 1 },
  });
  if (completed.matchedCount !== 1) throw new ActivationClaimLost();

  return { payment, userSubscription, userPaymentTransaction };
}

async function loadActivatedRecords(order) {
  const [payment, userSubscription, userPaymentTransaction] = await Promise.all(
    [
      order.paymentRecordId ? Payment.findById(order.paymentRecordId) : null,
      order.userSubscriptionId
        ? UserSubscriptionTransaction.findById(order.userSubscriptionId)
        : null,
      order.userPaymentTransactionId
        ? UserPaymentTransaction.findById(order.userPaymentTransactionId)
        : null,
    ],
  );
  return { payment, userSubscription, userPaymentTransaction };
}

async function queueSubscriptionSuccessEmail({
  userId,
  orderId,
  paymentId,
  records,
}) {
  if (!records.payment || !records.userSubscription) return;
  try {
    await enqueueSubscriptionSuccessEmail({
      userId,
      userSubscriptionId: records.userSubscription._id,
      paymentId: records.payment._id,
      gatewayOrderId: orderId,
      gatewayPaymentId: paymentId,
    });
    triggerSubscriptionEmailDispatch();
  } catch (err) {
    console.error(
      "Subscription success email could not be queued:",
      err.message,
    );
  }
}

// Create Order Route
app.post("/api/create-order", isAuth(), studentOnly, async (req, res) => {
  try {
    const userId = req.authUser._id;
    const subscriptionId =
      req.body?.subscriptionId || req.body?.notes?.subscription_id;
    const couponCode = req.body?.couponCode;

    const plan = await findPurchasablePlan(subscriptionId);
    if (!plan || !plan.days) {
      return res.status(400).json({
        success: false,
        message: "Subscription plan not available",
      });
    }

    let coupon = null;
    if (couponCode && String(couponCode).trim()) {
      coupon = await findApplicableCoupon(couponCode, plan._id);
      if (!coupon) {
        return res.status(400).json({
          success: false,
          message: "Invalid coupon code",
        });
      }
    }

    const pricing = priceSubscription(plan, coupon);
    if (!pricing || pricing.total < 1) {
      return res.status(400).json({
        success: false,
        message: "This plan cannot be purchased at the moment",
      });
    }

    const order = await withRazorpayTimeout(
      requireRazorpay().orders.create({
        amount: pricing.totalMinor,
        currency: CHECKOUT_CURRENCY,
        receipt: `receipt_${Date.now()}`,
        notes: {
          user_id: String(userId),
          subscription_id: String(plan._id),
        },
        payment_capture: 1,
      }),
      "order creation",
    );

    await PaymentOrder.create({
      orderId: order.id,
      userId,
      subscriptionId: plan._id,
      amount: pricing.total,
      amountMinor: pricing.totalMinor,
      currency: CHECKOUT_CURRENCY,
      planDays: plan.days,
      discountAmount: pricing.discount,
      couponCode: coupon ? coupon.coupon_text : undefined,
      status: "PENDING",
    });
    console.log(`Order created:`, order.id);

    res.status(200).json({
      success: true,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      key: process.env.RAZORPAY_KEY_ID,
      // Mock payments (dev/test only): the client completes checkout via /api/payments/mock-checkout
      // instead of loading Razorpay's checkout script.
      ...(isProviderMock("payment") ? { mock: true } : {}),
    });
  } catch (error) {
    console.error("Error creating order:", error);
    res.status(500).json({
      success: false,
      message: "Failed to create order",
      error: error.message,
    });
  }
});

// Stand-in for Razorpay's checkout modal when payments are mocked (dev/test, never production): signs the
// callback the way Razorpay would, for an order of the signed-in user, so /api/verify-payment runs unchanged.
app.post("/api/payments/mock-checkout", isAuth(), studentOnly, async (req, res) => {
  if (!isProviderMock("payment") || isProductionDeploy() || process.env.NODE_ENV === "production") {
    return res.status(404).json({ success: false, message: "Not found" });
  }
  const orderId = String(req.body?.orderId || "");
  const order = orderId && (await PaymentOrder.findOne({ orderId }).lean());
  if (!order || String(order.userId) !== String(req.authUser._id)) {
    return res.status(404).json({ success: false, message: "Order not found" });
  }
  const paymentId = `pay_mock_${orderId}`;
  const signature = crypto.createHmac("sha256", razorpaySigningSecret()).update(`${orderId}|${paymentId}`).digest("hex");
  return res.json({ success: true, orderId, paymentId, signature });
});

// Verify Payment Route - SINGLE DEFINITION (remove duplicates)
app.post("/api/verify-payment", isAuth(), studentOnly, async (req, res) => {
  try {
    const { orderId, paymentId, signature, userId: bodyUserId } = req.body;
    // The customer is the authenticated user, never a client-supplied id.
    const userId = String(req.authUser._id);

    console.log("Verifying payment:", { orderId, paymentId, userId });

    if (!orderId || !paymentId || !signature) {
      return res.status(400).json({
        success: false,
        message: "Order ID, payment ID and signature are required",
      });
    }

    if (bodyUserId && String(bodyUserId) !== userId) {
      return res.status(403).json({
        success: false,
        message: "Payment does not belong to this user",
      });
    }

    // Verify signature
    const signingSecret = razorpaySigningSecret();
    if (!signingSecret) {
      return res.status(503).json({ success: false, message: "Payments are not configured" });
    }
    const expectedSignature = crypto
      .createHmac("sha256", signingSecret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    if (!signaturesMatch(signature, expectedSignature)) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment signature",
      });
    }

    const order = await PaymentOrder.findOne({ orderId }).lean();
    if (!order) {
      // Created before server-side orders existed; needs manual reconciliation.
      console.warn(
        "verify-payment: no PaymentOrder for Razorpay order",
        orderId,
      );
      return res.status(409).json({
        success: false,
        message:
          "We could not match this payment to a checkout. Please contact support; your payment is safe.",
      });
    }

    if (String(order.userId) !== userId) {
      return res.status(403).json({
        success: false,
        message: "Payment does not belong to this user",
      });
    }

    // Fetch payment details from Razorpay
    const razorpayPayment = await withRazorpayTimeout(
      requireRazorpay().payments.fetch(paymentId),
      "payment lookup",
    );

    if (razorpayPayment.status !== "captured") {
      return res.status(400).json({
        success: false,
        message: `Payment status is ${razorpayPayment.status}, not captured`,
      });
    }

    if (
      razorpayPayment.order_id !== orderId ||
      razorpayPayment.amount !== order.amountMinor ||
      razorpayPayment.currency !== order.currency
    ) {
      console.warn("verify-payment: payment does not match order", orderId, {
        paymentOrder: razorpayPayment.order_id,
        paidMinor: razorpayPayment.amount,
        expectedMinor: order.amountMinor,
        currency: razorpayPayment.currency,
      });
      return res.status(400).json({
        success: false,
        message: "Payment does not match this order",
      });
    }

    let records;
    let alreadyVerified = false;

    if (order.status === "SUCCESS") {
      if (order.paymentId !== paymentId) {
        return res.status(409).json({
          success: false,
          message: "This order was paid with a different payment",
        });
      }
      alreadyVerified = true;
      records = await loadActivatedRecords(order);
    } else {
      const claim = await claimOrderActivation(order, paymentId);
      if (!claim) {
        const latest = await PaymentOrder.findOne({ orderId }).lean();
        if (latest?.status === "SUCCESS" && latest.paymentId === paymentId) {
          alreadyVerified = true;
          records = await loadActivatedRecords(latest);
        } else {
          return res.status(409).json({
            success: false,
            message: "Payment verification is already in progress",
          });
        }
      } else {
        const plan =
          (await Subscription.findById(order.subscriptionId).lean()) || {};
        try {
          records = await activateClaimedOrder({
            order: claim.order,
            token: claim.token,
            razorpayPayment,
            plan,
            userId,
          });
        } catch (activationError) {
          if (activationError instanceof ActivationClaimLost) {
            return res.status(409).json({
              success: false,
              message: "Payment verification is already in progress",
            });
          }
          // Release only our own claim so a retry can resume.
          await PaymentOrder.updateOne(heldClaim(orderId, claim.token), {
            $set: { status: "PENDING" },
            $unset: { activationToken: 1, activationStartedAt: 1 },
          }).catch(() => {});
          throw activationError;
        }
      }
    }

    await queueSubscriptionSuccessEmail({
      userId,
      orderId,
      paymentId,
      records,
    });

    res.status(200).json({
      success: true,
      message: alreadyVerified
        ? "Payment already verified"
        : "Payment verified and saved successfully",
      paymentId: paymentId,
      orderId: orderId,
      data: {
        payment: records.payment,
        userSubscription: records.userSubscription,
        userPaymentTransaction: records.userPaymentTransaction,
      },
    });
  } catch (error) {
    console.error("Verification error:", error);
    res.status(500).json({
      success: false,
      message: "Payment verification failed",
      error: error.message,
    });
  }
});

// Get Payment Status - SINGLE DEFINITION
app.get("/api/payment-status/:paymentId", isAuth(), async (req, res) => {
  try {
    const { paymentId } = req.params;
    const userId = String(req.authUser._id);

    // Check in database first
    const payment = await Payment.findOne({
      payment_receipt: paymentId,
      user_id: userId,
    }).lean();

    if (payment) {
      return res.status(200).json({
        success: true,
        status: "captured",
        paymentDetails: {
          payment_id: payment.payment_receipt,
          order_id: payment.order_id,
          amount: payment.amount,
          currency: payment.currency,
          transc_date: payment.transc_date,
        },
      });
    }

    // If not in DB, fetch from Razorpay
    const razorpayPayment = await withRazorpayTimeout(
      requireRazorpay().payments.fetch(paymentId),
      "payment fetch",
    );
    // Only report gateway payments for orders this user created.
    const order =
      razorpayPayment.order_id &&
      (await PaymentOrder.findOne({ orderId: razorpayPayment.order_id }).lean());
    if (!order || String(order.userId) !== userId) {
      return res
        .status(404)
        .json({ success: false, message: "Payment not found" });
    }

    res.status(200).json({
      success: true,
      status: razorpayPayment.status,
      paymentDetails: {
        payment_id: razorpayPayment.id,
        order_id: razorpayPayment.order_id,
        amount: razorpayPayment.amount / 100,
        currency: razorpayPayment.currency,
      },
    });
  } catch (error) {
    console.error("Error fetching payment status:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch payment status",
    });
  }
});

// Webhook
app.post("/api/webhook", async (req, res) => {
  const webhookSecret =
    process.env.RAZORPAY_WEBHOOK_SECRET || process.env.WEBHOOK_SECRET;
  const signature = req.headers["x-razorpay-signature"];

  if (!webhookSecret) {
    // Fail closed: without a secret no event can be trusted.
    console.error("Webhook secret not configured");
    return res.status(503).json({ error: "Webhook not configured" });
  }

  // Razorpay signs the raw request bytes, not re-serialised JSON.
  if (!req.rawBody) {
    return res.status(400).json({ error: "Invalid signature" });
  }
  const expectedSignature = crypto
    .createHmac("sha256", webhookSecret)
    .update(req.rawBody)
    .digest("hex");
  if (!signaturesMatch(signature, expectedSignature)) {
    return res.status(400).json({ error: "Invalid signature" });
  }

  const event = req.body?.event;
  const paymentEntity = req.body?.payload?.payment?.entity;
  console.log(`Webhook ${event} received for payment:`, paymentEntity?.id);

  if (event === "payment.failed" && paymentEntity?.order_id) {
    try {
      const order = await PaymentOrder.findOne({
        orderId: paymentEntity.order_id,
      }).lean();
      if (order?.userId) {
        await enqueueSubscriptionFailureEmail({
          userId: order.userId,
          gatewayOrderId: paymentEntity.order_id,
          gatewayPaymentId: paymentEntity.id,
          amount:
            typeof paymentEntity.amount === "number"
              ? paymentEntity.amount / 100
              : undefined,
          currency: paymentEntity.currency,
          method: paymentEntity.method,
          gatewayCreatedAt: paymentEntity.created_at
            ? new Date(paymentEntity.created_at * 1000)
            : undefined,
        });
      }
    } catch (err) {
      console.error(
        "payment.failed webhook could not be recorded:",
        err.message,
      );
      return res.status(500).json({ error: "Temporary failure" });
    }
  }

  res.status(200).json({ received: true });
});

// Mount all route modules
app.use("/api", cloudfrontRoutes);
app.use("/api", subscriptionRoutes);
app.use("/api", couponRoutes);
app.use("/api", paymentRoutes);
app.use("/api/watch-history", watchHistoryRoutes);
app.use("/api/ratings", ratingRoutes);
app.use("/api", emailRoutes);
app.use("/api/leads", leadRoutes);
app.use("/api", enterpriseRoutes);
app.use("/api/assessment", assessmentRoutes);
app.use("/api/report", schoolReportRoutes);
app.use("/api/report", reportRoutes);
// /api/reports/course-ott-usage (and the other school reports) fell into
// reportRoutes' GET /:id; the school report router now answers first, as on /api/report.
app.use("/api/reports", schoolReportRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/questions", questionsRoutes);
// MIGRATION-NOTE (audit phase 4): /api/auth/staff-* are new paths, mounted before the old auth router.
app.use("/api/auth", staffAuthRouter);
app.use("/api/auth", authRoutes);
app.use("/api/user", userRoutes);
app.use("/api/home", courseRoutes);
app.use("/api/videos", videoRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/multi-profile", multiProfileRoutes);
app.use("/api/exam", examRoutes);
// a second app.use("/api", emailRoutes) was here; removed (the routes are already
// mounted above, the duplicate only ran every unmatched /api request through them twice).
// Role-based dashboards: new prefixes only, each guarded by protect + requireRole.
// Parent/teacher API v2 + notification inbox + admin digest tool (additive; mounted first so the old routers' auth does not intercept them).
app.use("/api/parent/v2", parentPortalRoutes);
app.use("/api/teacher/v2", teacherPortalV2Routes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/admin/staff-accounts", staffAccountRouter);
app.use("/api/admin", adminDigestRoutes);
app.use("/api/teacher", teacherRoutes);
app.use("/api/parent", parentRoutes);
app.use("/api/school-admin", schoolAdminRoutes);
app.use("/api/student", studentRoutes);

app.use("/", sitemapRoutes);
app.use("/api/suggestions", suggestionRoutes);

// new features F1–F17 (auth via middleware/anyAuth.js: either site's token).
app.use("/api/progress", progressRoutes);
app.use("/api/gamification", gamificationRoutes);
app.use("/api/quick-checks", quickCheckRoutes);
app.use("/api/weak-topics", weakTopicRoutes);
app.use("/api/doubts", doubtRoutes);
app.use("/api/reminders", reminderRoutes);
app.use("/api/flashcards", flashcardRoutes);
app.use("/api/notes", noteRoutes);
app.use("/api/bookmarks", bookmarkRoutes);
app.use("/api/search", searchRoutes);
app.use("/api/chapter-notes", chapterNoteRoutes);
// MIGRATION-NOTE: My Learning planner routes (/options, /preview, /plans…) share /api/planner with the F13 router;
// they match only their own paths, so GET /, POST /generate and PATCH /tasks/:index still reach plannerRoutes.
app.use("/api/planner", learnerPlannerRoutes);
app.use("/api/planner", plannerRoutes);
app.use("/api/ai/tutor", aiTutorRoutes);
app.use("/api/ai", aiFeatureRoutes); // public AI features: doubt solver, support bot
app.use("/api/groups", groupRouter);
app.use("/api/duels", duelRouter);
app.use("/api/leaderboard", leaderboardRouter);
app.use("/api/live", liveRoutes);
// My Learning hub (_archive/docs/old-new-switch/MY-LEARNING-API.md): additive, student-only.
app.use("/api/my-learning", myLearningRoutes);

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.status(200).json({ status: "OK", timestamp: new Date().toISOString() });
});

// readiness probe for load balancers and the AppSail health check. /api/health says the
// process is up; /api/ready also pings MongoDB and answers 503 until the connection works.
app.get("/api/ready", async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ status: "NOT_READY", db: "disconnected" });
  }
  try {
    await mongoose.connection.db.admin().command({ ping: 1 });
    return res.status(200).json({ status: "READY", db: "ok", timestamp: new Date().toISOString() });
  } catch {
    return res.status(503).json({ status: "NOT_READY", db: "ping_failed" });
  }
});

// 404 handler + global error handler
// moved to middleware/errorHandler.js (same bodies; client errors keep their status).
app.use(notFound);
app.use(errorHandler);

// the connection is retried with backoff (it used to give up after one failure and
// leave the API running without a database). autoIndex is off on the shared DB unless
// DB_AUTO_INDEX=true; indexes are created in a maintenance window (docs/backend-handoff.md).
const DB_RETRY_MAX_MS = 60 * 1000;
async function connectWithRetry(attempt = 1) {
  try {
    // Shared/remote databases: no index builds or collection creation at boot (lib/safety.js).
    await mongoose.connect(process.env.MONGO_URI, mongoConnectOptions());
    console.log(`✅ MongoDB Connected (database: ${mongoTarget().dbName})`);
    // MIGRATION-NOTE (audit phase 4): a production deploy never runs with the local demo logins present.
    const demoProblem = await demoLoginProblem();
    if (demoProblem) {
      console.error(`❌ ${demoProblem}`);
      process.exit(1);
    }
    if (workersEnabled()) {
      startSubscriptionNotificationWorker();
      startReminderWorker();
      startWeeklyDigestWorker();
    } else {
      console.log("workers disabled (WORKERS_ENABLED=true and DEPLOY_ENV=production are both required)");
    }
  } catch (err) {
    const delay = Math.min(DB_RETRY_MAX_MS, 1000 * 2 ** Math.min(attempt, 6));
    console.log(`❌ MongoDB connection error (attempt ${attempt}), retrying in ${delay / 1000}s:`, err.message);
    setTimeout(() => connectWithRetry(attempt + 1), delay).unref();
  }
}

export function startServer() {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is not set");
  connectWithRetry();

  const PORT = process.env.PORT || 5000;
  const server = app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
    console.log(`📝 Environment: ${process.env.NODE_ENV || "development"}`);
    for (const line of bootSummary(Object.fromEntries(PROVIDER_KINDS.map((k) => [k, providerMode(k)])))) console.log(`   ${line}`);
    console.log(`✅ CORS enabled for origins:`, allowedOrigins);
  });

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down`);
    const closed = new Promise((resolve) => server.close(resolve));
    await stopSubscriptionNotificationWorker({ timeoutMs: 20000 });
    // the new workers stop too, then the DB connection is closed.
    await Promise.allSettled([stopReminderWorker(), stopWeeklyDigestWorker()]);
    await Promise.race([
      closed,
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
    await mongoose.connection.close().catch(() => {});
    process.exit(0);
  }
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.on("unhandledRejection", (reason) => {
    console.error("Unhandled promise rejection:", reason);
  });
  return server;
}

if (process.env.SERVER_AUTOSTART !== "false") startServer();

export default app;
