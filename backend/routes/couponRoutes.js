"use strict";
import express from "express";
import {
  index,
  validateCoupon,
  validateCouponQuick,
} from "../controllers/couponController.js";
import { isAuthOrUnauth } from "../services/authService.js";
import { protect, authorize } from "../middleware/authMiddleware.js";
import { listAllCoupons } from "../controllers/adminListController.js";

const router = express.Router();

router.get("/coupons", isAuthOrUnauth(), index);
// admin list of every coupon (new-site commerce + old-site).
router.get("/coupons/all", protect, authorize("admin"), listAllCoupons);
router.post("/coupons/validation", isAuthOrUnauth(), validateCoupon);
router.post("/coupons/validate-quick", isAuthOrUnauth(), validateCouponQuick);

export default router;
