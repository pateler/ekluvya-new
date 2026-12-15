"use strict";
import { sendRsp, responseHandler } from "../lib/response.js";
import { resourceModel, references } from "../config/resource.js";
import {
  IS_BOOLEAN,
  SORT,
  SUBSCRIPTION_TYPE,
  SUBSCRIPTION_PURCHASE_TYPE,
  SHO_TYPE,
  DOMAIN_TYPE,
  IS_BOOLEAN_NUM,
  MONETIZATION,
  MEDIA_STATUS,
} from "../config/mapper.js";
import {
  checkSubscriptionExists,
  getCurrencyData,
  getSubscriptionBalance,
  checkIsPurchasedSubscription,
  getVideoDuration,
  getSeasonsCount,
  mediaPriceCoinDataBasedOnCurrency,
  getMonetization,
  checkAdExists,
  isWatchLater,
  studioDetails,
  catalogDetailsCommon,
  getLocalGenres,
  getCategoryDetails,
  getPromoUrl,
  getValidCoupon,
} from "../services/commonService.js";
import _ from "lodash";
import mongoose from "mongoose";
const { ObjectId } = mongoose.Types;
import { selectFields, globalRemoveFields } from "../config/removableFields.js";
import { getClientMedia } from "../services/authClientUserService.js";
import config from "../config/environment.js";
import moment from "moment";
import { getIpData } from "../services/geolocationService.js";
import UserSubscriptionTransaction from "../models/UserSubscriptionTransaction.js";
import UserPaymentTransaction from "../models/UserPaymentTransaction.js";
import Subscription from "../models/Subscription.js";

// Helper function for translations (fallback)
const t = (key, defaultMsg) => {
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
  };
  return translations[key] || defaultMsg || key;
};

export const index = async (req, res) => {
  try {

    // Get authenticated user
    const authenticatedUser = req.user || req.authUser;

    // Get IP data if not already set
    if (!req.ipData) {
      req.ipData = await getIpData(req);
    }

    // Fetch currency data based on IP address
    const currency = await getCurrencyData(req.ipData);

    // Determine language preference
    const lang = req.headers["x-language-code"] || "en";

    // Define query object to filter subscriptions
    const queryObj = {
      is_active: IS_BOOLEAN["TRUE"],
      is_archived: IS_BOOLEAN["FALSE"],
      status: IS_BOOLEAN["TRUE"],
      category: SUBSCRIPTION_PURCHASE_TYPE["SUBSCRIPTION"],
    };

    // Fetch subscriptions
    let subscriptions = await resourceModel["subscription"]
      .find(queryObj, { __v: 0 })
      .lean();


    // Modify subscription data
    subscriptions = subscriptions.map((subscription) => {
      if (subscription["name"] && typeof subscription["name"] !== "string") {
        subscription["name"] =
          subscription["name"][lang] || subscription["name"]["en"];
      }
      if (
        subscription["description"] &&
        typeof subscription["description"] !== "string"
      ) {
        subscription["description"] =
          subscription["description"][lang] ||
          subscription["description"]["en"];
      }
      const [subsPrice] = subscription["prices"].filter(
        (row) => row.currency === currency.code,
      );
      subscription["prices"] = subsPrice || subscription["prices"][0];
      return subscription;
    });

    subscriptions = _.orderBy(subscriptions, ["prices.amount"], ["desc"]);

    // DIRECTLY CHECK USER SUBSCRIPTION - NO SERVICE FUNCTION
    let isUserSubscribed = false;
    let activeSubscription = {};
    let balanceAmount = 0;

    if (authenticatedUser && authenticatedUser._id) {
      const userId = authenticatedUser._id.toString();
      const currentDate = new Date();


      // Direct database query
      const userSub = await UserSubscriptionTransaction.findOne({
        user_id: userId,
        end_date: { $gte: currentDate },
      }).lean();


      if (userSub) {
        isUserSubscribed = true;

        // Get subscription details
        const subDetails = await Subscription.findById(
          userSub.subscription_id,
        ).lean();

        // Determine currency sign
        const currencySignMap = {
          INR: "₹",
          USD: "$",
          EUR: "€",
          GBP: "£",
        };
        const currencyCode = userSub.currency || "INR";
        const currencySign = currencySignMap[currencyCode] || "₹";

        activeSubscription = {
          _id: userSub._id,
          subscription_id: userSub.subscription_id,
          start_date: userSub.start_date,
          end_date: userSub.end_date,
          subscription_data: subDetails,
          remaining_days: Math.ceil(
            (new Date(userSub.end_date) - currentDate) / (1000 * 60 * 60 * 24),
          ),
          // ✅ NEW: Add actual paid price, currency, and currency sign
          price: userSub.price || 0,
          currency: currencyCode,
          currency_sign: currencySign,
        };
      }
    }

    // Add GST calculation
    subscriptions = subscriptions.map((subs) => {
      const amount = subs.prices?.amount || 0;
      const gstAmount = (amount * 18) / 100;
      return {
        ...subs,
        gst_amount: gstAmount,
        total_amount: amount + gstAmount,
      };
    });


    return sendRsp(res, 200, t("subscriptions_fetched"), {
      subscriptionList: {
        subscriptions,
        user_subscription: {
          is_user_subscribed: isUserSubscribed,
          active_subscription: activeSubscription,
          balance_amount: balanceAmount,
        },
        title: "Subscription Plans",
        payment_type: config.payment_type || "3",
      },
    });
  } catch (error) {
    console.error("Error in index:", error);
    console.error("Error stack:", error.stack);
    return sendRsp(res, 500, t("fetch_failed"), {}, error.message);
  }
};

// Controller function to fetch subscription details by ID
export const subscriptionDetailById = async (req, res) => {
  try {
    // Get IP data if not already set
    if (!req.ipData) {
      req.ipData = await getIpData(req);
    }

    // Fetch currency data based on IP address
    const currency = await getCurrencyData(req.ipData);

    // Find subscription details by ID
    const subscriptionDetail = await resourceModel["subscription"]
      .findById(req.params.id)
      .lean();

    // Check if subscription detail exists
    if (!subscriptionDetail) {
      return sendRsp(res, 406, t("subscription_not_available"));
    }

    // Filter prices based on currency
    const prices = subscriptionDetail["prices"].filter(
      (row) => row.currency === currency.code,
    );
    subscriptionDetail["prices"] = prices.length > 0 ? prices[0] : {};

    // Add GST calculation
    const amount = subscriptionDetail["prices"].amount || 0;
    const gstAmount = (amount * 18) / 100;
    subscriptionDetail["gst_amount"] = gstAmount;
    subscriptionDetail["total_amount"] = amount + gstAmount;

    // Return subscription detail in response
    return sendRsp(res, 200, t("subscriptions_fetched"), {
      data: [subscriptionDetail],
    });
  } catch (error) {
    console.error("Error in subscriptionDetailById:", error);
    return sendRsp(res, 500, t("fetch_failed"), {}, error.message);
  }
};

export const getUserSubscriptionStatus = async (req, res) => {
  try {
    if (!req.user || !req.user._id) {
      return sendRsp(res, 200, "No user logged in", { is_subscribed: false });
    }
    const currency = await getCurrencyData(req.ipData);
    const subscription = await checkSubscriptionExists(req, currency);
    const isSubscribed = subscription.is_user_subscribed === IS_BOOLEAN["TRUE"];
    return sendRsp(res, 200, t("subscription_status_fetched"), {
      is_subscribed: isSubscribed,
      active_subscription: subscription.active_subscription || null,
      balance_amount: subscription.balance_amount || 0,
    });
  } catch (error) {
    console.error(error);
    return sendRsp(res, 500, t("fetch_failed"));
  }
};

// Controller function to validate and apply coupon for subscription
export const validateCouponForSubscription = async (req, res) => {
  try {
    const { subscription_id, coupon_code } = req.body;
    const user_id = req.authUser._id;

    // Get IP data if not already set
    if (!req.ipData) {
      req.ipData = await getIpData(req);
    }

    const currency = await getCurrencyData(req.ipData);

    // Fetch subscription details
    const subscription = await resourceModel["subscription"]
      .findById(subscription_id)
      .lean();
    if (!subscription) {
      return sendRsp(res, 404, t("subscription_not_found"));
    }

    // Get subscription price in user's currency
    const subscriptionPrice = subscription.prices.filter(
      (p) => p.currency === currency.code,
    )[0];
    if (!subscriptionPrice) {
      return sendRsp(res, 400, t("currency_not_supported"));
    }

    // Validate coupon
    const couponValidation = await getValidCoupon(req, {
      subscription_id,
      coupon_text: coupon_code,
      user_id,
    });

    if (!couponValidation.isValid) {
      return sendRsp(res, 400, couponValidation.message);
    }

    // Calculate discounted amount
    let discountedAmount = subscriptionPrice.amount;
    let discountAmount = 0;

    if (couponValidation.couponData.offer_type === 1) {
      // Flat discount
      const offerValue = couponValidation.couponData.offer_value.filter(
        (v) => v.currency === currency.code,
      );
      discountAmount = offerValue[0]?.amount || 0;
      discountedAmount = Math.max(0, subscriptionPrice.amount - discountAmount);
    } else {
      // Percentage discount
      discountAmount =
        (subscriptionPrice.amount *
          couponValidation.couponData.offer_percentage) /
        100;
      discountedAmount = subscriptionPrice.amount - discountAmount;
    }

    const gstAmount = (discountedAmount * 18) / 100;
    const finalAmount = discountedAmount + gstAmount;

    return sendRsp(res, 200, t("coupon_valid"), {
      coupon: {
        code: couponValidation.couponData.coupon_text,
        description: couponValidation.couponData.description,
        discount_type:
          couponValidation.couponData.offer_type === 1 ? "fixed" : "percentage",
        discount_value:
          couponValidation.couponData.offer_type === 1
            ? discountAmount
            : couponValidation.couponData.offer_percentage,
        discount_amount: discountAmount,
      },
      original_amount: subscriptionPrice.amount,
      discounted_amount: discountedAmount,
      gst_amount: gstAmount,
      final_amount: finalAmount,
    });
  } catch (error) {
    console.error("Error validating coupon:", error);
    return sendRsp(res, 500, t("something_went_wrong"), {}, error.message);
  }
};

// Controller function to get active subscription plans with coupon
export const getSubscriptionPlansWithCoupon = async (req, res) => {
  try {
    // Get IP data if not already set
    if (!req.ipData) {
      req.ipData = await getIpData(req);
    }

    // First get all subscriptions
    const currency = await getCurrencyData(req.ipData);
    const lang = req.headers["x-language-code"] || "en";

    const queryObj = {
      is_active: IS_BOOLEAN["TRUE"],
      is_archived: IS_BOOLEAN["FALSE"],
      status: IS_BOOLEAN["TRUE"],
      category: SUBSCRIPTION_PURCHASE_TYPE["SUBSCRIPTION"],
    };

    let subscriptions = await resourceModel["subscription"]
      .find(queryObj, { __v: 0 })
      .sort({ rank: SORT["ASC"] })
      .lean();

    // Process subscriptions with localized names and prices
    subscriptions = subscriptions.map((subscription) => {
      if (subscription["name"] && typeof subscription["name"] !== "string") {
        subscription["name"] =
          subscription["name"][lang] || subscription["name"]["en"];
      }
      const [subsPrice] = subscription["prices"].filter(
        (row) => row.currency === currency.code,
      );
      subscription["prices"] = subsPrice || subscription["prices"][0];

      const amount = subscription["prices"]?.amount || 0;
      const gstAmount = (amount * 18) / 100;
      subscription["gst_amount"] = gstAmount;
      subscription["total_amount"] = amount + gstAmount;
      subscription["features"] = subscription.features || [
        "Access to all courses",
        "Unlimited video streaming",
        "Download for offline",
        "Practice tests included",
      ];

      return subscription;
    });

    // Check user subscription status
    const userSubscription =
      req.authUser && req.authUser._id
        ? await checkSubscriptionExists(req, currency)
        : { is_user_subscribed: IS_BOOLEAN["FALSE"] };

    return sendRsp(res, 200, t("subscriptions_fetched"), {
      subscriptions,
      user_subscription: {
        is_subscribed:
          userSubscription.is_user_subscribed === IS_BOOLEAN["TRUE"],
        active_subscription: userSubscription.active_subscription || null,
      },
    });
  } catch (error) {
    console.error("Error fetching subscription plans:", error);
    return sendRsp(res, 500, t("fetch_failed"), {}, error.message);
  }
};

export const getBulkPurchaseSubscriptions = async (req, res) => {
  try {
    // Extract language code from request headers or default to 'en'
    const lang = req.headers["x-language-code"] || "en";

    // Extract pagination parameters or use default values
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;
    const limitP = limit * page;
    const skip = limitP - limit;

    // Define sorting criteria
    const sort = { rank: SORT["ASC"] };

    // Extract studio ID from request params
    const { studio_id } = req.params;

    // Define query object to filter bulk purchase subscriptions
    const queryObj = {
      studio_id: Number(studio_id),
      category: SUBSCRIPTION_PURCHASE_TYPE["BULK"],
      is_active: IS_BOOLEAN["TRUE"],
      is_archived: IS_BOOLEAN["FALSE"],
      status: IS_BOOLEAN["TRUE"],
    };

    // Define common aggregation pipeline stages for querying subscriptions
    const commonAggregation = [
      { $match: queryObj },
      {
        $lookup: {
          from: "bulkmedias",
          let: { subId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$subscription_id", "$$subId"] },
                    { is_media_active: true },
                  ],
                },
              },
            },
          ],
          as: "videos",
        },
      },
      {
        $project: {
          video_count: { $size: "$videos" },
          name: 1,
          slug: 1,
          studio_id: 1,
          banner_img: 1,
          description: 1,
          days: 1,
          rank: 1,
          created_at: 1,
        },
      },
      { $match: { video_count: { $gt: 0 } } },
    ];

    // Count total bulk purchase subscriptions
    const bulkPurchaseCount = await resourceModel.subscription.aggregate([
      ...commonAggregation,
      { $count: "total" },
    ]);
    const totalBulkPurchase = bulkPurchaseCount[0]?.total
      ? bulkPurchaseCount[0].total
      : 0;

    // Fetch bulk purchase subscriptions based on pagination and sorting
    let bulkPurchaseSubscriptions = totalBulkPurchase
      ? await resourceModel.subscription.aggregate([
          ...commonAggregation,
          { $sort: sort },
          { $skip: skip ? skip : 0 },
          { $limit: limit ? limit : 10 },
        ])
      : [];

    // Fetch studio information
    const studio_info = await studioDetails(req, Number(studio_id));

    // Modify subscription data based on language and studio information
    bulkPurchaseSubscriptions = bulkPurchaseSubscriptions.map(
      (subscription) => {
        subscription.studio_name = studio_info.name;
        subscription.studio_slug = studio_info.slug;
        if (subscription["name"] && typeof subscription["name"] !== "string") {
          subscription["name"] = subscription["name"][lang]
            ? subscription["name"][lang]
            : subscription["name"]["en"];
        }
        if (
          subscription["description"] &&
          typeof subscription["description"] !== "string"
        ) {
          subscription["description"] = subscription["description"][lang]
            ? subscription["description"][lang]
            : subscription["description"]["en"];
        }
        return subscription;
      },
    );

    // Calculate total pages for pagination
    const pages = Math.ceil(totalBulkPurchase / limit);

    // Prepare response object
    const response = responseHandler(
      bulkPurchaseSubscriptions,
      totalBulkPurchase,
      page,
      pages,
    );

    // Send successful response with fetched data
    return sendRsp(res, 200, req.trans("data_fetched"), response);
  } catch (error) {
    // Handle errors and send appropriate response
    return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
  }
};

export const getBulkMediaContents = async (req, res) => {
  try {
    // Extract language code from request headers or default to 'en'
    const lang_code = req.headers["x-language-code"] || "en";

    // Extract pagination parameters or use default values
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;
    const limitP = limit * page;
    const skip = limitP - limit;

    // Determine sorting criteria based on query parameters
    const sort =
      req.query?.sort === "newest"
        ? { "master_details_id.created_at": -1 } // Sort by newest if requested
        : { "master_details_id.created_at": 1 }; // Default sorting

    // Extract subscription ID from request params
    const { subscription_id } = req.params;

    // Define query object to filter media contents
    const queryObj = {
      subscription_id: new ObjectId(subscription_id),
    };

    // Fetch base data for the bulk subscription
    let bulkSubscriptionData = await resourceModel.subscription
      .findById(subscription_id, selectFields.bulk_subscription_base)
      .lean();

    // Modify subscription data based on language
    if (
      bulkSubscriptionData["name"] &&
      typeof bulkSubscriptionData["name"] !== "string"
    ) {
      bulkSubscriptionData["name"] = bulkSubscriptionData["name"][lang_code]
        ? bulkSubscriptionData["name"][lang_code]
        : bulkSubscriptionData["name"]["en"];
    }
    if (
      bulkSubscriptionData["description"] &&
      typeof bulkSubscriptionData["description"] !== "string"
    ) {
      bulkSubscriptionData["description"] = bulkSubscriptionData["description"][
        lang_code
      ]
        ? bulkSubscriptionData["description"][lang_code]
        : bulkSubscriptionData["description"]["en"];
    }

    // Check if the user has an active subscription
    const activeSubscription =
      req.authUser && req.authUser._id
        ? await checkIsPurchasedSubscription(
            bulkSubscriptionData._id,
            req.authUser._id,
          )
        : IS_BOOLEAN["FALSE"];

    // Initialize collection name and set 'is_purchased' flag
    let collectionName = "bulk_media_model";
    bulkSubscriptionData.is_purchased = IS_BOOLEAN["FALSE"];
    if (activeSubscription) {
      bulkSubscriptionData.is_purchased = IS_BOOLEAN["TRUE"];
      queryObj.user_id = req.authUser._id;
      queryObj.user_subscription_id = activeSubscription._id;
      collectionName = "user_trans_bulk_media";
    }

    // Define aggregation pipeline stages for fetching media contents
    const aggregateQuery = [
      { $match: queryObj },
      {
        $lookup: {
          from: "masterdetails",
          localField: "master_details_id",
          foreignField: "_id",
          as: "master_details_id",
        },
      },
      {
        $match: {
          "master_details_id.is_active": IS_BOOLEAN_NUM["TRUE"],
          "master_details_id.is_archived": IS_BOOLEAN_NUM["FALSE"],
          "master_details_id.is_public": IS_BOOLEAN_NUM["TRUE"],
          "master_details_id.is_published": IS_BOOLEAN_NUM["TRUE"],
          "master_details_id.status": MEDIA_STATUS["PUBLISHED"],
        },
      },
    ];

    // Count total videos matching the criteria
    const videoCount = await resourceModel[collectionName]
      .aggregate(aggregateQuery)
      .count("total");
    const totalVideos = videoCount[0]?.total ? videoCount[0].total : 0;

    // Fetch bulk media contents based on pagination and sorting
    const bulkMediaContents = totalVideos
      ? await resourceModel[collectionName].aggregate([
          ...aggregateQuery,
          { $sort: sort },
          { $skip: skip ? skip : 0 },
          { $limit: limit ? limit : 10 },
          { $unwind: "$master_details_id" },
          {
            $project: {
              _id: 0,
              studio_slug: "$master_details_id.studio_slug",
              studio_name: "$master_details_id.studio_name",
              master_details_id: selectFields.master_details_cardslist,
            },
          },
        ])
      : [];

    // Update studio information in bulkSubscriptionData if videos are available
    if (bulkMediaContents.length > 0) {
      bulkSubscriptionData.studio_slug = bulkMediaContents[0].studio_slug;
      bulkSubscriptionData.studio_name = bulkMediaContents[0].studio_name;

      // Fetch additional details for each media content
      await Promise.all(
        bulkMediaContents.map(async (media_list) => {
          await fetchMasterDetails(
            req,
            media_list.master_details_id,
            lang_code,
            bulkSubscriptionData.is_purchased,
          );
        }),
      );
    }

    // Fetch currency data based on IP address
    const currency = await getCurrencyData(req.ipData);

    // Filter prices based on currency
    const prices =
      bulkSubscriptionData && bulkSubscriptionData.prices
        ? bulkSubscriptionData.prices
        : null;
    if (prices) {
      bulkSubscriptionData.prices = prices.length
        ? prices.filter((data) => data.currency === currency)
        : [];
    }

    // Calculate total pages for pagination
    const pages = Math.ceil(totalVideos / limit);

    // Prepare response data
    const videoData = responseHandler(
      bulkMediaContents.map((content) =>
        content.master_details_id ? content.master_details_id : {},
      ),
      totalVideos,
      page,
      pages,
    );
    const payment_type = config.payment_type;

    // Send successful response with fetched data
    return sendRsp(res, 200, req.trans("data_fetched"), {
      ...bulkSubscriptionData,
      ...videoData,
      payment_type,
    });
  } catch (error) {
    // Handle errors and send appropriate response
    return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
  }
};

export const fetchMasterDetails = async (
  req,
  masterDetails,
  lang_code,
  is_purchased,
) => {
  try {
    // Define query object to fetch master details
    const queryObj = { _id: new ObjectId(masterDetails._id) };

    // Fetch master details from the database
    let tempMaster = await resourceModel["master_detail"]
      .findOne(
        {
          ...queryObj,
          is_archived: IS_BOOLEAN_NUM["FALSE"],
          is_active: IS_BOOLEAN_NUM["TRUE"],
        },
        globalRemoveFields.master_details,
      )
      .populate(references.genres)
      .populate(references.access_period)
      .lean();

    // Update masterDetails with fetched data
    masterDetails.access_period = tempMaster.access_period;
    masterDetails.genre = tempMaster.genre;
    masterDetails.default_genre = tempMaster.default_genre;
    masterDetails.default_language = tempMaster.default_language;
    masterDetails.sho_type = tempMaster.sho_type;
    masterDetails.studio_name = tempMaster.studio_name;
    masterDetails.studio_slug = tempMaster.studio_slug;

    // Fetch localized genres for masterDetails
    masterDetails = await getLocalGenres(lang_code, masterDetails);

    // Fetch video duration for masterDetails
    await getVideoDuration(masterDetails);

    // Fetch seasons count for masterDetails
    await getSeasonsCount(masterDetails);

    // Fetch media prices based on currency for masterDetails
    masterDetails.prices = await mediaPriceCoinDataBasedOnCurrency(
      req,
      masterDetails._id,
    );

    // Modify masterDetails based on purchase status
    if (is_purchased) {
      delete masterDetails.prices;
      masterDetails.is_subscription = IS_BOOLEAN["FALSE"];
    }

    // Fetch and modify monetization details for masterDetails
    masterDetails.monetization = await getMonetization(
      req,
      masterDetails.monetization,
    );

    // Check for ads availability for SHO type masterDetails
    if (masterDetails.sho_type === SHO_TYPE["SHO"]) {
      masterDetails["isAdsAvailable"] = await checkAdExists(
        DOMAIN_TYPE[req.headers["device_type"]],
        null,
        masterDetails._id,
        req.headers["x-request-type"],
      );
      if (masterDetails["isAdsAvailable"] === IS_BOOLEAN["FALSE"]) {
        masterDetails.monetization = MONETIZATION["FREE"];
      }
    }

    // Check user subscription status
    const { is_user_subscribed } = await checkSubscriptionExists(req);
    masterDetails.is_user_subscribed =
      req.authUser && req.authUser._id && is_user_subscribed
        ? is_user_subscribed
        : IS_BOOLEAN["FALSE"];

    // Check if the media is accessible by clients
    const isClient =
      req.authUser && req.authUser._id
        ? await getClientMedia(req, masterDetails._id)
        : IS_BOOLEAN_NUM["FALSE"];
    if (isClient) {
      masterDetails.monetization = MONETIZATION["INVITE"];
      masterDetails.geo_type = IS_BOOLEAN_NUM["TRUE"];
      masterDetails.is_allowed = IS_BOOLEAN_NUM["TRUE"];
    }

    // Check if the media is in the user's watch later list
    masterDetails.is_watch_later = await isWatchLater(req, masterDetails._id);
    await getPromoUrl(req, masterDetails);
  } catch (error) {
    // Handle errors and reject the promise
    return Promise.reject(error);
  }
};

export const getBulkPurchasePlansByCategory = async (req, res) => {
  try {
    // Extract language code from request headers or default to 'en'
    const language_code = req.headers["x-language-code"]
      ? req.headers["x-language-code"]
      : "en";

    // Define sorting criteria
    const sort = {
      rank: SORT["ASC"],
    };

    // Extract pagination parameters for inside page
    const insidePage = parseInt(req.query.inside_page, 10) || 1;
    const insideLimit = parseInt(req.query.inside_limit, 10) || 10;
    const insideSkip = insideLimit * insidePage - insideLimit;

    // Define options for pagination and sorting
    req.options = {
      limit: insideLimit,
      skip: insideSkip,
      sort,
    };

    // Determine the model based on the page (home or studio category)
    const page = req.query.page || "home";
    const category_model = page === "home" ? "category" : "studio_category";
    const playlist_model = category_model + "_playlist";

    // Fetch catalog details based on category ID
    let catalogDetails = await resourceModel[category_model]
      .findOne(
        {
          _id: new ObjectId(req.query.category_id),
          is_active: IS_BOOLEAN_NUM["TRUE"],
        },
        selectFields.catalog,
      )
      .lean();

    // Fetch category details and count
    catalogDetails["data"] = await getCategoryDetails(
      req,
      catalogDetails,
      playlist_model,
    );
    if (catalogDetails["data"].length > 0) {
      await catalogDetailsCommon(catalogDetails, language_code);
      const catalogCount = await resourceModel[playlist_model].countDocuments({
        category_id: catalogDetails["_id"],
      });
      catalogDetails["count"] = catalogCount;
    }

    // Calculate total pages for pagination
    const pages = Math.ceil(catalogDetails["count"] / insideLimit);

    // Prepare response data
    let data = catalogDetails["data"];
    let count = catalogDetails["count"];
    const response = responseHandler(data, count, insidePage, pages);

    // Send successful response with fetched data
    return sendRsp(res, 200, req.trans("data_fetched"), response);
  } catch (error) {
    // Handle errors and send appropriate response
    return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
  }
};
