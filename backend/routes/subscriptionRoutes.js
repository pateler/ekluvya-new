"use strict";

import express from "express";
import {
  index,
  subscriptionDetailById,
  getBulkPurchaseSubscriptions,
  getBulkMediaContents,
  getBulkPurchasePlansByCategory,
  getUserSubscriptionStatus,
  validateCouponForSubscription,
  getSubscriptionPlansWithCoupon,
} from "../controllers/subscriptionController.js";
import { isAuth, isAuthOrUnauth } from "../services/authService.js";
import { writeLimiter } from "../middleware/rateLimiters.js";

const router = express.Router();

router.get("/subscriptions", isAuthOrUnauth(), index);
router.get(
  "/subscriptions/plans-with-coupon",
  isAuth(),
  getSubscriptionPlansWithCoupon,
);
router.get("/subscriptions/status", isAuth(), getUserSubscriptionStatus);

// this debug endpoint was declared after "/subscriptions/:id", which always matched
// first, so it could never be reached. It is now declared before it, and only when
// ENABLE_DEBUG_ROUTES=true (default off). The request-logging lines were dropped (no tokens in logs).
if (String(process.env.ENABLE_DEBUG_ROUTES || "").toLowerCase() === "true") {
  router.get("/subscriptions/test-auth", isAuthOrUnauth(), async (req, res) => {
    const user = req.user || req.authUser;
    res.json({
      success: true,
      hasUser: !!user,
      userId: user?._id,
      userData: user
        ? { _id: user._id, email: user.email, username: user.username }
        : null,
      headers: {
        hasAuthorization: !!req.headers.authorization,
      },
    });
  });
}

router.get("/subscriptions/:id", isAuth(), subscriptionDetailById);
// writeLimiter added (coupon guessing).
router.post(
  "/subscriptions/validate-coupon",
  isAuth(),
  writeLimiter,
  validateCouponForSubscription,
);
router.get(
  "/subscriptions/get_bulk_purchase/:studio_id",
  isAuthOrUnauth(),
  getBulkPurchaseSubscriptions,
);
router.get(
  "/subscriptions/bulk_purchase/row/plans",
  isAuthOrUnauth(),
  getBulkPurchasePlansByCategory,
);
router.get(
  "/subscriptions/bulk_media_content/:subscription_id",
  isAuthOrUnauth(),
  getBulkMediaContents,
);

export default router;
