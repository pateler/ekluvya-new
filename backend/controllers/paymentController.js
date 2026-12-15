"use strict";
import { sendRsp, responseHandler } from "../lib/response.js";
import { resourceModel, references } from "../config/resource.js";
import {
  IS_BOOLEAN,
  SORT,
  PAYMENT_STATUS,
  SUBSCRIPTION_PURCHASE_TYPE,
  CLASSIFICATION_TYPES,
} from "../config/mapper.js";
import config from "../config/environment.js";
import moment from "moment";
import mongoose from "mongoose";
import Payment from "../models/Payment.js";
import UserSubscriptionTransaction from "../models/UserSubscriptionTransaction.js";
import UserPaymentTransaction from "../models/UserPaymentTransaction.js";
import Subscription from "../models/Subscription.js";

const { ObjectId } = mongoose.Types;

// Helper function to prepare date range
const prepareDateRange = async (req) => {
  try {
    const { from, to } = req.query;

    if (from && to) {
      const fromDate = moment(from).startOf("day").toDate();
      const toDate = moment(to).endOf("day").toDate();
      return { fromDate, toDate };
    }

    // Default to last 6 months if no dates provided
    const toDate = new Date();
    const fromDate = moment().subtract(6, "months").startOf("day").toDate();
    return { fromDate, toDate };
  } catch (error) {
    console.error("Error preparing date range:", error);
    return null;
  }
};

// Helper function to get coupon data
const getUserCouponData = async (paymentId, currency) => {
  try {
    // Try to find user coupon
    const userCoupon = await resourceModel["user_coupon"]
      ?.findOne({
        payment_id: paymentId,
        is_active: IS_BOOLEAN["TRUE"],
        is_archived: IS_BOOLEAN["FALSE"],
      })
      .populate("coupon_id")
      .lean();

    if (!userCoupon || !userCoupon.coupon_id) {
      return null;
    }

    const coupon = userCoupon.coupon_id;
    let couponDiscountAmount = 0;

    if (coupon.offer_type === 1) {
      // Flat discount
      const offerValue = coupon.offer_value?.find(
        (v) => v.currency === currency,
      );
      couponDiscountAmount = offerValue?.amount || 0;
    } else if (coupon.offer_type === 2) {
      // Percentage discount
      couponDiscountAmount =
        (userCoupon.original_amount * coupon.offer_percentage) / 100;
    }

    return {
      offer_type: coupon.offer_type,
      coupon_text: coupon.coupon_text,
      offer_percentage: coupon.offer_percentage,
      coupon_discount_amount: couponDiscountAmount,
    };
  } catch (error) {
    console.error("Error getting coupon data:", error);
    return null;
  }
};

// Helper function to get payment mode text
const getPaymentModeText = (transcMode) => {
  const modes = {
    1: "Card",
    2: "UPI",
    3: "Net Banking",
    4: "Wallet",
    5: "Cashfree",
    6: "Razorpay",
  };
  return modes[transcMode] || "Other";
};

// Helper function to get status text
const getStatusText = (status) => {
  const statuses = {
    1: "Pending",
    2: "Success",
    3: "Failed",
    4: "Refunded",
  };
  return statuses[status] || "Unknown";
};

export const userTransactions = async (req, res) => {
  try {
    console.log("=== Fetching user transactions ===");
    const authenticatedUser = req.authUser || req.user;

    if (!authenticatedUser || !authenticatedUser._id) {
      return sendRsp(res, 401, "User not authenticated", {
        data: [],
        total: 0,
      });
    }

    const userId = authenticatedUser._id;
    const userIdStr = userId.toString();
    const isB2B = authenticatedUser.user_type === "b2b"; // check user type

    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;
    const lang = req.headers["x-language-code"] || "en";
    const skip = (page - 1) * limit;

    // Query UserPaymentTransaction for this user
    const userPaymentTransactions = await UserPaymentTransaction.find({
      user_id: userIdStr,
    })
      .sort({ created_at: -1 })
      .lean();

    if (!userPaymentTransactions.length) {
      return sendRsp(res, 200, "Payment Fetched", {
        data: [],
        total: 0,
        recordsPerPage: limit,
        currentPage: page,
        totalPages: 0,
        previous: null,
        next: null,
      });
    }

    // Extract payment IDs to fetch Payment documents
    const paymentIds = userPaymentTransactions
      .map((t) => t.payment_id)
      .filter((id) => id);

    const paymentMap = {};
    if (paymentIds.length) {
      const payments = await Payment.find({ _id: { $in: paymentIds } }).lean();
      payments.forEach((p) => {
        paymentMap[p._id.toString()] = p;
      });
    }

    // Extract subscription IDs to fetch Subscription names
    const subscriptionIds = userPaymentTransactions
      .map((t) => t.subscription_id)
      .filter((id) => id);

    const subscriptionMap = {};
    if (subscriptionIds.length) {
      const subscriptions = await Subscription.find({
        _id: { $in: subscriptionIds },
      }).lean();
      subscriptions.forEach((s) => {
        // localize name
        let name = "Subscription";
        if (s.name) {
          if (typeof s.name === "string") name = s.name;
          else if (typeof s.name === "object")
            name = s.name[lang] || s.name.en || "Subscription";
        }
        subscriptionMap[s._id.toString()] = name;
      });
    }

    // Build transaction list
    const transactions = [];
    for (const txn of userPaymentTransactions) {
      const payment = paymentMap[txn.payment_id?.toString()];
      // Only include successful payments (status=2)
      if (!payment || payment.status !== 2) continue;

      const subscriptionName =
        subscriptionMap[txn.subscription_id?.toString()] || "One-time Purchase";

      // Determine payment mode: for B2B users, show "N/A"
      let paymentMode = "N/A";
      if (!isB2B) {
        const modeMap = {
          1: "Card",
          2: "UPI",
          3: "Net Banking",
          4: "Wallet",
          5: "Cashfree",
          6: "Razorpay",
        };
        paymentMode = modeMap[payment.transc_mode] || "Other";
      }

      // Get coupon data if available
      const couponData = await getUserCouponData(payment._id, payment.currency);
      const discountAmount = couponData?.coupon_discount_amount || 0;

      transactions.push({
        _id: txn._id,
        created_at: txn.created_at,
        subscription_name: subscriptionName,
        payment_type: payment.payment_type === 1 ? "Subscription" : "One-time",
        amount: payment.amount || 0, // fallback
        price: txn.price || 0, // actual price from UserPaymentTransaction
        currency: txn.currency || payment.currency || "INR",
        currency_sign:
          txn.currency_sign || (txn.currency === "INR" ? "₹" : "$"),
        payment_mode: paymentMode,
        status: payment.status === 2 ? "Success" : "Failed",
        order_id: payment.order_id,
        payment_id: payment._id,
        coupon_applied: !!couponData,
        discount_amount: discountAmount,
      });
    }

    // Apply pagination
    const totalCount = transactions.length;
    const paginated = transactions.slice(skip, skip + limit);
    const totalPages = Math.ceil(totalCount / limit);

    const response = {
      data: paginated,
      total: totalCount,
      recordsPerPage: limit,
      currentPage: page,
      totalPages: totalPages,
      previous: page > 1 ? page - 1 : null,
      next: page < totalPages ? page + 1 : null,
    };

    return sendRsp(res, 200, "Payment Fetched", response);
  } catch (error) {
    console.error("Error in userTransactions:", error);
    return sendRsp(res, 500, "Failed to fetch transactions", {}, error.message);
  }
};
