"use strict";
import { sendRsp } from "../lib/response.js";
import { resourceModel } from "../config/resource.js";
import { IS_BOOLEAN, PAYMENT_STATUS } from "../config/mapper.js";
import {
  getCurrencyData,
  getSubscriptionBalance,
  getValidCoupon,
} from "../services/commonService.js";
import moment from "moment";
import mongoose from "mongoose";

// IMPORTANT: Use this pattern for ObjectId
const { ObjectId } = mongoose.Types;

// Simple translation helper
const t = (key, defaultMsg) => {
  const translations = {
    coupons_fetched: "Coupons fetched successfully",
    something_went_wrong: "Something went wrong",
    invalid_coupon: "Invalid coupon code",
    coupon_is_valid: "Coupon is valid",
    coupon_valid: "Coupon is valid",
    subscription_not_found: "Subscription not found",
    currency_not_supported: "Currency not supported",
    coupon_usage_limit_reached: "Coupon usage limit reached",
    coupon_limit_for_user_reached: "You have already used this coupon",
    coupon_code_required: "Coupon code is required",
    fetch_failed: "Failed to fetch data",
  };
  return translations[key] || defaultMsg || key;
};

export const index = async (req, res) => {
  try {
    const { subscription_id, master_details_id } = req.query;

    console.log("Fetching coupons for subscription:", subscription_id);

    // Convert subscription_id to ObjectId if it's a valid ObjectId string
    let subscriptionObjectId = null;
    if (subscription_id && mongoose.Types.ObjectId.isValid(subscription_id)) {
      subscriptionObjectId = new mongoose.Types.ObjectId(subscription_id);
      console.log("Converted to ObjectId:", subscriptionObjectId);
    }

    // Build the aggregation pipeline
    const pipeline = [];

    // First match stage - basic filters
    const matchConditions = {
      is_active: IS_BOOLEAN["TRUE"],
      is_archived: IS_BOOLEAN["FALSE"],
      status: IS_BOOLEAN["TRUE"],
    };

    // Add subscription/course matching conditions
    if (subscription_id || master_details_id) {
      const orConditions = [];

      if (subscription_id && subscriptionObjectId) {
        // For subscription_id that is an array in the document
        orConditions.push({
          subscription_id: { $in: [subscription_id, subscriptionObjectId] },
        });
        // Also handle case where subscription_id is a single value
        orConditions.push({
          subscription_id: subscription_id,
        });
        orConditions.push({
          subscription_id: subscriptionObjectId,
        });
      } else if (subscription_id) {
        orConditions.push({ subscription_id: { $in: [subscription_id] } });
        orConditions.push({ subscription_id: subscription_id });
      }

      if (master_details_id) {
        orConditions.push({ master_details_id: { $in: [master_details_id] } });
      }

      orConditions.push({ is_global: true });

      matchConditions.$or = orConditions;
    } else {
      matchConditions.is_global = true;
    }

    console.log("Match conditions:", JSON.stringify(matchConditions, null, 2));
    pipeline.push({ $match: matchConditions });

    // Add validity period check
    const currentDate = moment().toDate();
    pipeline.push({
      $match: {
        $or: [
          {
            $and: [
              { is_valid_period: IS_BOOLEAN["TRUE"] },
              { "validity_period.start": { $lte: currentDate } },
              { "validity_period.end": { $gte: currentDate } },
            ],
          },
          { is_valid_period: { $ne: IS_BOOLEAN["TRUE"] } },
        ],
      },
    });

    // Add usage limit check
    pipeline.push({
      $addFields: {
        current_usage_count: { $ifNull: ["$usage_count", 0] },
        usage_limit_val: { $ifNull: ["$coupon_usage_limit", 999999] },
      },
    });

    pipeline.push({
      $match: {
        $expr: {
          $lt: ["$current_usage_count", "$usage_limit_val"],
        },
      },
    });

    console.log("Final pipeline:", JSON.stringify(pipeline, null, 2));

    // Fetch coupons
    let couponList = await resourceModel["coupons"].aggregate(pipeline);

    console.log(`Found ${couponList.length} coupons after aggregation`);

    // If no coupons found with aggregation, try a simpler find query
    if (couponList.length === 0 && subscription_id) {
      console.log("Trying simpler find query for debugging...");

      // Simple find query
      const simpleQuery = {
        is_active: IS_BOOLEAN["TRUE"],
        is_archived: IS_BOOLEAN["FALSE"],
        status: IS_BOOLEAN["TRUE"],
        $or: [
          { is_global: true },
          { subscription_id: subscription_id },
          { subscription_id: { $in: [subscription_id] } },
        ],
      };

      // Also try with ObjectId
      if (subscriptionObjectId) {
        simpleQuery.$or.push({ subscription_id: subscriptionObjectId });
        simpleQuery.$or.push({
          subscription_id: { $in: [subscriptionObjectId] },
        });
      }

      console.log("Simple query:", JSON.stringify(simpleQuery, null, 2));

      const simpleCoupons = await resourceModel["coupons"]
        .find(simpleQuery)
        .lean();
      console.log(`Simple query found ${simpleCoupons.length} coupons`);

      if (simpleCoupons.length > 0) {
        console.log("Sample coupon from simple query:", {
          id: simpleCoupons[0]._id,
          coupon_text: simpleCoupons[0].coupon_text,
          subscription_id: simpleCoupons[0].subscription_id,
          is_global: simpleCoupons[0].is_global,
        });

        // Filter by validity period
        const now = new Date();
        const validCoupons = simpleCoupons.filter((coupon) => {
          if (!coupon.is_valid_period) return true;
          const start = new Date(coupon.validity_period.start);
          const end = new Date(coupon.validity_period.end);
          return now >= start && now <= end;
        });

        console.log(`After validity filter: ${validCoupons.length} coupons`);
        couponList = validCoupons;
      }
    }

    // Return coupons
    return sendRsp(res, 200, t("coupons_fetched"), {
      couponData: couponList,
    });
  } catch (error) {
    console.error("Error in index:", error);
    return sendRsp(res, 500, t("fetch_failed"), {}, error.message);
  }
};

// Helper function to validate a single coupon (for specific coupon code)
const validateSingleCoupon = async (req, res, couponText, subscription_id) => {
  try {
    console.log(
      "Validating coupon:",
      couponText,
      "for subscription:",
      subscription_id,
    );

    // Build query for specific coupon
    const query = {
      coupon_text: couponText.toUpperCase(),
      is_active: IS_BOOLEAN["TRUE"],
      is_archived: IS_BOOLEAN["FALSE"],
      status: IS_BOOLEAN["TRUE"],
      $or: [
        { subscription_id: { $in: [subscription_id] } },
        { is_global: true },
      ],
    };

    // Add validity period check
    const currentDate = new Date();
    query.$and = [
      {
        $or: [
          { is_valid_period: { $ne: IS_BOOLEAN["TRUE"] } },
          {
            $and: [
              { "validity_period.start": { $lte: currentDate } },
              { "validity_period.end": { $gte: currentDate } },
            ],
          },
        ],
      },
    ];

    let coupon = await resourceModel["coupons"].findOne(query).lean();

    if (!coupon) {
      return sendRsp(res, 404, t("invalid_coupon"));
    }

    // Return coupon details
    return sendRsp(res, 200, t("coupon_valid"), {
      coupon: {
        code: coupon.coupon_text,
        description: coupon.description,
        discount_type: coupon.offer_type === 1 ? "fixed" : "percentage",
        discount_value:
          coupon.offer_type === 1
            ? coupon.offer_value?.amount
            : coupon.offer_percentage,
        discount_amount:
          coupon.offer_type === 1 ? coupon.offer_value?.amount : 0,
      },
    });
  } catch (error) {
    console.error("Error validating single coupon:", error);
    return sendRsp(res, 500, t("something_went_wrong"), {}, error.message);
  }
};

// Controller function to validate and process coupons (POST endpoint)
export const validateCoupon = async (req, res) => {
  try {
    const { coupon_text, master_details_id, subscription_id, upgrade } =
      req.body;
    const { _id } = req.authUser;
    const currency = await getCurrencyData(req.ipData);
    const lang = req.headers["x-language-code"] || "en";

    const validationResult = await getValidCoupon(req, {
      subscription_id,
      master_details_id,
      coupon_text,
      user_id: _id,
    });

    if (!validationResult.isValid) {
      return sendRsp(res, 429, t(validationResult.message, "Invalid coupon"));
    }

    const couponData = validationResult.couponData;

    if (typeof couponData["title"] !== "string") {
      couponData["title"] =
        couponData["title"][lang] || couponData["title"]["en"];
    }
    if (typeof couponData["description"] !== "string") {
      couponData["description"] =
        couponData["description"][lang] || couponData["description"]["en"];
    }

    couponData.finalAmount = validationResult.finalAmount;
    if (upgrade) {
      couponData.finalAmount = await getSubscriptionBalance(
        _id,
        currency,
        couponData.finalAmount,
        IS_BOOLEAN["TRUE"],
      );
    }

    if (!couponData || couponData.finalAmount <= 0) {
      return sendRsp(res, 429, t("invalid_coupon"));
    }

    return sendRsp(res, 200, t("coupon_is_valid"), {
      couponDetails: couponData,
    });
  } catch (error) {
    console.error("Error validating coupon:", error);
    return sendRsp(res, 500, t("something_went_wrong"), {}, error.message);
  }
};

// Quick coupon validation endpoint (POST)
export const validateCouponQuick = async (req, res) => {
  try {
    const { subscription_id, coupon_code } = req.body;
    const { _id: user_id } = req.authUser;
    const currency = await getCurrencyData(req.ipData);

    const subscription = await resourceModel["subscription"]
      .findById(subscription_id)
      .lean();
    if (!subscription) {
      return sendRsp(res, 404, t("subscription_not_found"));
    }

    const subscriptionPrice = subscription.prices.filter(
      (p) => p.currency === (currency.code || currency),
    )[0];
    if (!subscriptionPrice) {
      return sendRsp(res, 400, t("currency_not_supported"));
    }

    const validationResult = await getValidCoupon(req, {
      subscription_id,
      coupon_text: coupon_code,
      user_id,
    });

    if (!validationResult.isValid) {
      return sendRsp(
        res,
        400,
        t(validationResult.message, "Invalid coupon code"),
      );
    }

    const originalAmount = subscriptionPrice.amount;
    let discountedAmount = originalAmount;
    let discountAmount = 0;

    if (validationResult.couponData.offer_type === 1) {
      const offerValue = validationResult.couponData.offer_value.filter(
        (v) => v.currency === (currency.code || currency),
      );
      discountAmount = offerValue[0]?.amount || 0;
      discountedAmount = Math.max(0, originalAmount - discountAmount);
    } else if (validationResult.couponData.offer_type === 2) {
      discountAmount =
        (originalAmount * validationResult.couponData.offer_percentage) / 100;
      discountedAmount = originalAmount - discountAmount;
    }

    const gstAmount = (discountedAmount * 18) / 100;
    const finalAmount = discountedAmount + gstAmount;

    return sendRsp(res, 200, t("coupon_valid"), {
      valid: true,
      coupon: {
        code: validationResult.couponData.coupon_text,
        description: validationResult.couponData.description,
        discount_type:
          validationResult.couponData.offer_type === 1 ? "fixed" : "percentage",
        discount_value:
          validationResult.couponData.offer_type === 1
            ? discountAmount
            : validationResult.couponData.offer_percentage,
        discount_amount: discountAmount,
      },
      pricing: {
        original_amount: originalAmount,
        discounted_amount: discountedAmount,
        gst_amount: gstAmount,
        final_amount: finalAmount,
      },
    });
  } catch (error) {
    console.error("Error in quick coupon validation:", error);
    return sendRsp(res, 500, t("something_went_wrong"), {}, error.message);
  }
};

// Function to calculate the offer amount based on coupon data and request details
export const getOfferAmount = async (req, couponData) => {
  try {
    const reqObj =
      req.body.master_details_id || req.body.subscription_id
        ? req.body
        : req.query;
    const { master_details_id, subscription_id } = reqObj;
    const collectionName = subscription_id
      ? resourceModel.subscription
      : resourceModel.media_prices;
    const _id = subscription_id || master_details_id;
    const currency = await getCurrencyData(req.ipData);

    const getValidAmount = await collectionName.findOne({ _id });
    if (!getValidAmount) return 0;

    const prices = getValidAmount.prices.filter(
      (row) => row.currency === (currency.code || currency),
    );

    const finalAmount =
      prices[0]?.discounted_price > 0
        ? prices[0].amount - prices[0].discounted_price
        : prices[0]?.amount || 0;

    if (couponData.offer_type === 1) {
      const offer_value = couponData.offer_value.filter(
        (row) => row.currency === (currency.code || currency),
      );
      const flatAmount = offer_value[0]?.amount || 0;
      return Math.round(Math.max(0, finalAmount - flatAmount));
    }

    const percentageAmount = Math.round(
      finalAmount * (couponData.offer_percentage / 100),
    );
    return Math.round(Math.max(0, finalAmount - percentageAmount));
  } catch (error) {
    console.error("Error in getOfferAmount:", error);
    return 0;
  }
};

// Function to build MongoDB aggregation query for coupon validation
export const qryBuilder = async (
  subscription_id,
  master_details_id,
  couponText = "",
) => {
  try {
    const couponObj = couponText ? { coupon_text: couponText } : {};
    const currentDate = moment().format("YYYY-MM-DD");

    const subscriptionFilter = subscription_id
      ? [{ subscription_id: { $in: [subscription_id] } }]
      : [];

    const masterFilter = master_details_id
      ? [{ master_details_id: { $in: [master_details_id] } }]
      : [];

    const finalQryObj = [
      {
        $match: {
          ...couponObj,
          is_active: IS_BOOLEAN["TRUE"],
          is_archived: IS_BOOLEAN["FALSE"],
          status: IS_BOOLEAN["TRUE"],
          $or: [...subscriptionFilter, ...masterFilter, { is_global: true }],
        },
      },
      {
        $match: {
          $or: [
            {
              $and: [
                { is_valid_period: IS_BOOLEAN["TRUE"] },
                { "validity_period.start": { $lte: new Date(currentDate) } },
                { "validity_period.end": { $gte: new Date(currentDate) } },
              ],
            },
            { is_valid_period: IS_BOOLEAN["FALSE"] },
          ],
        },
      },
    ];

    return finalQryObj;
  } catch (error) {
    console.error("Error in qryBuilder:", error);
    return [];
  }
};
