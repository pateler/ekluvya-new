"use strict";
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
  PAYMENT_STATUS,
} from "../config/mapper.js";
import _ from "lodash";
import moment from "moment";
import axios from "axios";
import config from "../config/environment.js";
import UserSubscriptionTransaction from "../models/UserSubscriptionTransaction.js";
import UserPaymentTransaction from "../models/UserPaymentTransaction.js";
import Subscription from "../models/Subscription.js";
import mongoose from "mongoose";
import { putObject, storageMode } from "../lib/objectStorage.js";
import fs from "fs";
import crypto from "node:crypto";
import { sendEmail as sendMail } from "./sendEmail.js";

// count characters drawn from `alphabet` with a CSPRNG (the result is used for OTPs).
const randomFrom = (alphabet, count) => Array.from({ length: count }, () => alphabet[crypto.randomInt(alphabet.length)]).join("");
import { promisify } from "util";

const unlinkAsync = promisify(fs.unlink);
const readFileAsync = promisify(fs.readFile);
const PROFILE_BUCKET_NAME =
  process.env.S3_BUCKET_IMAGES || process.env.S3_BUCKET;
const PUBLIC_FILE_BASE_URL =
  process.env.CDN_URL || process.env.CLOUDFRONT_URL || process.env.S3_URL || "";
const hasS3UploadConfig = () =>
  Boolean(
    PROFILE_BUCKET_NAME && process.env.S3_KEY_ID && process.env.S3_SECRET,
  );


const { ObjectId } = mongoose.Types;

export const checkSubscriptionExists = async (userParam, currency = null) => {
  try {
    console.log("=== checkSubscriptionExists called ===");
    let user = userParam;
    if (userParam?.user || userParam?.authUser) {
      user = userParam.user || userParam.authUser;
    }

    if (!user || !user._id) {
      return {
        is_user_subscribed: IS_BOOLEAN["FALSE"],
        active_subscription: {},
        balance_amount: 0,
      };
    }

    const currentDate = new Date();
    const userIdStr = user._id.toString();

    // Query active subscription
    let activeSubscription = await UserSubscriptionTransaction.findOne({
      user_id: userIdStr,
      end_date: { $gte: currentDate },
    })
      .sort({ created_at: -1 })
      .lean();

    if (!activeSubscription && userIdStr.match(/^[0-9a-fA-F]{24}$/)) {
      activeSubscription = await UserSubscriptionTransaction.findOne({
        user_id: new mongoose.Types.ObjectId(userIdStr),
        end_date: { $gte: currentDate },
      })
        .sort({ created_at: -1 })
        .lean();
    }

    if (activeSubscription) {
      let subscriptionDetails = null;
      if (activeSubscription.subscription_id) {
        subscriptionDetails = await Subscription.findById(
          activeSubscription.subscription_id,
        ).lean();
      }

      const remainingDays = Math.ceil(
        (new Date(activeSubscription.end_date) - currentDate) /
          (1000 * 60 * 60 * 24),
      );

      // Map currency to symbol
      const currencySignMap = {
        INR: "₹",
        USD: "$",
        EUR: "€",
        GBP: "£",
      };
      const currencyCode = activeSubscription.currency || "INR";
      const currencySign = currencySignMap[currencyCode] || "₹";

      const activeSubscriptionWithDetails = {
        _id: activeSubscription._id,
        subscription_id: activeSubscription.subscription_id,
        start_date: activeSubscription.start_date,
        end_date: activeSubscription.end_date,
        subscription_data: subscriptionDetails,
        remaining_days: remainingDays,
        // ✅ Actual paid price from UserSubscriptionTransaction
        price: activeSubscription.price || 0,
        currency: currencyCode,
        currency_sign: currencySign,
      };

      return {
        is_user_subscribed: IS_BOOLEAN["TRUE"],
        active_subscription: activeSubscriptionWithDetails,
        balance_amount: 0,
      };
    }

    return {
      is_user_subscribed: IS_BOOLEAN["FALSE"],
      active_subscription: {},
      balance_amount: 0,
    };
  } catch (error) {
    console.error("Error in checkSubscriptionExists:", error);
    return {
      is_user_subscribed: IS_BOOLEAN["FALSE"],
      active_subscription: {},
      balance_amount: 0,
    };
  }
};

export const randomCharGen = async (
  count,
  number = false,
  upperCase = false,
) => {
  if (number) {
    const key = "2014753689";
    const randomCharacters = randomFrom(key, count);
    return upperCase ? randomCharacters.toUpperCase() : randomCharacters;
  } else {
    const key =
      "abcdeVWXYZEFG0123fghiMNOPQRjklmpqABCrstuv957wxyzDHIJKLnoSTU468";
    const randomCharacters = randomFrom(key, count);
    return upperCase
      ? `USR-${randomCharacters.toUpperCase()}`
      : `usr-${randomCharacters}`;
  }
};

// Get subscription balance for upgrade
export const getSubscriptionBalance = async (
  userId,
  currency,
  newPlanAmount = 0,
  isUpgrade = false,
) => {
  try {
    if (!isUpgrade) return newPlanAmount;

    const currentDate = new Date();
    const userSubscription = await resourceModel["user_subscription"]
      .findOne({
        user_id: ObjectId(userId),
        is_active: IS_BOOLEAN["TRUE"],
        is_archived: IS_BOOLEAN["FALSE"],
        status: "active",
        start_date: { $lte: currentDate },
        end_date: { $gte: currentDate },
      })
      .populate("subscription_id")
      .lean();

    if (!userSubscription) return newPlanAmount;

    const subscriptionData = userSubscription.subscription_id;
    const currentPlanPrice = subscriptionData.prices.filter(
      (p) => p.currency === currency.code,
    );
    const currentAmount = currentPlanPrice[0]?.amount || 0;

    // Calculate prorated balance
    const totalDays = Math.ceil(
      (userSubscription.end_date - userSubscription.start_date) /
        (1000 * 60 * 60 * 24),
    );
    const usedDays = Math.ceil(
      (currentDate - userSubscription.start_date) / (1000 * 60 * 60 * 24),
    );
    const remainingDays = totalDays - usedDays;

    const proratedBalance = (currentAmount / totalDays) * remainingDays;
    const balanceAmount = newPlanAmount - proratedBalance;

    return Math.max(0, balanceAmount);
  } catch (error) {
    console.error("Error calculating subscription balance:", error);
    return newPlanAmount;
  }
};

// Check if user has purchased a specific subscription
export const checkIsPurchasedSubscription = async (subscriptionId, userId) => {
  try {
    const userSubscription = await resourceModel["user_subscription"]
      .findOne({
        subscription_id: ObjectId(subscriptionId),
        user_id: ObjectId(userId),
        is_active: IS_BOOLEAN["TRUE"],
        is_archived: IS_BOOLEAN["FALSE"],
        status: "active",
      })
      .lean();

    return userSubscription || IS_BOOLEAN["FALSE"];
  } catch (error) {
    console.error("Error checking purchased subscription:", error);
    return IS_BOOLEAN["FALSE"];
  }
};

export const getCurrencyData = async (ipData) => {
  try {
    const currency =
      ipData && ipData.currency === "INR" && ipData.countryCode === "IN"
        ? "INR"
        : "INR";
    return currency;
  } catch (error) {
    return Promise.reject(error);
  }
};

// Get video duration for master details
export const getVideoDuration = async (masterDetails) => {
  try {
    if (!masterDetails || masterDetails.sho_type !== SHO_TYPE["EPISODE"]) {
      return;
    }

    const video = await resourceModel["videos"]
      .findOne({
        master_details_id: masterDetails._id,
        is_active: IS_BOOLEAN_NUM["TRUE"],
        status: MEDIA_STATUS["PUBLISHED"],
      })
      .lean();

    if (video && video.duration) {
      masterDetails.duration = video.duration;
    }
  } catch (error) {
    console.error("Error getting video duration:", error);
  }
};

// Get seasons count for series
export const getSeasonsCount = async (masterDetails) => {
  try {
    if (!masterDetails || masterDetails.sho_type !== SHO_TYPE["SERIES"]) {
      return;
    }

    const seasons = await resourceModel["seasons"].countDocuments({
      series_id: masterDetails._id,
      is_active: IS_BOOLEAN_NUM["TRUE"],
      is_archived: IS_BOOLEAN_NUM["FALSE"],
    });

    masterDetails.seasons_count = seasons;
  } catch (error) {
    console.error("Error getting seasons count:", error);
  }
};

// Get media price based on currency
export const mediaPriceCoinDataBasedOnCurrency = async (
  req,
  masterDetailsId,
) => {
  try {
    const currency = await getCurrencyData(req.ipData);

    const mediaPrice = await resourceModel["media_prices"]
      .findOne({
        master_details_id: ObjectId(masterDetailsId),
        is_active: IS_BOOLEAN_NUM["TRUE"],
      })
      .lean();

    if (!mediaPrice) return [];

    const priceData = mediaPrice.prices.filter(
      (p) => p.currency === currency.code,
    );
    return priceData.map((price) => ({
      ...price,
      currency_symbol: currency.symbol,
    }));
  } catch (error) {
    console.error("Error getting media price:", error);
    return [];
  }
};

// Get monetization type for content
export const getMonetization = async (req, monetization) => {
  try {
    if (!monetization) return MONETIZATION["FREE"];

    // Check if user has subscription
    const subscriptionStatus = await checkSubscriptionExists(req);
    if (subscriptionStatus.is_user_subscribed === IS_BOOLEAN["TRUE"]) {
      return MONETIZATION["SUBSCRIPTION"];
    }

    return monetization;
  } catch (error) {
    console.error("Error getting monetization:", error);
    return MONETIZATION["FREE"];
  }
};

export const getGlobalLanguage = async (lang, id) => {
  return new Promise((resolve, reject) => {
    const multiLang = {
      collection_id: id,
      language_code: lang,
    };
    resourceModel["globalLanguage"]
      .findOne(multiLang)
      .then(async (data) => {
        let details = {};
        if (data && data.local_data) {
          details = data.local_data;
        }
        resolve(details);
      })
      .catch((error) => {
        reject(error);
      });
  });
};

// Check if ad exists for content
export const checkAdExists = async (
  domainType,
  adType,
  contentId,
  requestType,
) => {
  try {
    const ad = await resourceModel["ads"]
      .findOne({
        domain_type: domainType,
        content_id: contentId ? ObjectId(contentId) : null,
        is_active: IS_BOOLEAN["TRUE"],
        status: "active",
        start_date: { $lte: new Date() },
        end_date: { $gte: new Date() },
      })
      .lean();

    return ad ? IS_BOOLEAN["TRUE"] : IS_BOOLEAN["FALSE"];
  } catch (error) {
    console.error("Error checking ad exists:", error);
    return IS_BOOLEAN["FALSE"];
  }
};

// Check if content is in user's watch later list
export const isWatchLater = async (req, masterDetailsId) => {
  try {
    if (!req.authUser || !req.authUser._id) return IS_BOOLEAN_NUM["FALSE"];

    const watchLater = await resourceModel["watch_later"]
      .findOne({
        user_id: ObjectId(req.authUser._id),
        master_details_id: ObjectId(masterDetailsId),
        is_active: IS_BOOLEAN_NUM["TRUE"],
      })
      .lean();

    return watchLater ? IS_BOOLEAN_NUM["TRUE"] : IS_BOOLEAN_NUM["FALSE"];
  } catch (error) {
    console.error("Error checking watch later:", error);
    return IS_BOOLEAN_NUM["FALSE"];
  }
};

// Get studio details
export const studioDetails = async (req, studioId) => {
  try {
    const studio = await resourceModel["studio"]
      .findOne({
        studio_id: studioId,
        is_active: IS_BOOLEAN_NUM["TRUE"],
        is_archived: IS_BOOLEAN_NUM["FALSE"],
      })
      .lean();

    if (!studio) return {};

    const lang = req.headers["x-language-code"] || "en";

    return {
      _id: studio._id,
      name:
        studio.name && typeof studio.name !== "string"
          ? studio.name[lang] || studio.name["en"]
          : studio.name,
      slug: studio.slug,
      logo: studio.logo,
      description:
        studio.description && typeof studio.description !== "string"
          ? studio.description[lang] || studio.description["en"]
          : studio.description,
    };
  } catch (error) {
    console.error("Error getting studio details:", error);
    return {};
  }
};

// Common catalog details processing
export const catalogDetailsCommon = async (catalogDetails, languageCode) => {
  try {
    if (!catalogDetails || !catalogDetails.data) return;

    for (const item of catalogDetails.data) {
      if (item.name && typeof item.name !== "string") {
        item.name = item.name[languageCode] || item.name.en;
      }
      if (item.description && typeof item.description !== "string") {
        item.description =
          item.description[languageCode] || item.description.en;
      }
    }
  } catch (error) {
    console.error("Error in catalog details common:", error);
  }
};

// Get localized genres
export const getLocalGenres = async (languageCode, masterDetails) => {
  try {
    if (!masterDetails || !masterDetails.genre) return masterDetails;

    const localizedGenres = [];
    for (const genre of masterDetails.genre) {
      if (genre.name && typeof genre.name !== "string") {
        localizedGenres.push({
          ...genre,
          name: genre.name[languageCode] || genre.name.en,
        });
      } else {
        localizedGenres.push(genre);
      }
    }

    masterDetails.genre = localizedGenres;
    return masterDetails;
  } catch (error) {
    console.error("Error getting local genres:", error);
    return masterDetails;
  }
};

// Get category details with pagination
export const getCategoryDetails = async (
  req,
  catalogDetails,
  playlistModel,
) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 20;
    const skip = (page - 1) * limit;

    const query = {
      category_id: catalogDetails._id,
      is_active: IS_BOOLEAN_NUM["TRUE"],
      is_archived: IS_BOOLEAN_NUM["FALSE"],
    };

    const playlists = await resourceModel[playlistModel]
      .find(query)
      .populate(references.master_details_id)
      .skip(skip)
      .limit(limit)
      .sort({ rank: SORT["ASC"] })
      .lean();

    return playlists;
  } catch (error) {
    console.error("Error getting category details:", error);
    return [];
  }
};

// Get promo URL for content
export const getPromoUrl = async (req, masterDetails) => {
  try {
    if (!masterDetails) return;

    const promo = await resourceModel["promo_videos"]
      .findOne({
        master_details_id: masterDetails._id,
        is_active: IS_BOOLEAN_NUM["TRUE"],
        status: "active",
      })
      .lean();

    if (promo) {
      masterDetails.promo_url = promo.video_url;
      masterDetails.promo_thumbnail = promo.thumbnail_url;
    }
  } catch (error) {
    console.error("Error getting promo URL:", error);
  }
};

// Get valid coupon for subscription or media
export const getValidCoupon = async (req, options = {}) => {
  try {
    const { subscription_id, master_details_id, coupon_text, user_id } =
      options;

    if (!coupon_text) {
      return { isValid: false, message: "coupon_code_required" };
    }

    // Build query for coupon
    const currentDate = moment().format("YYYY-MM-DD");
    const subscriptionFilter = subscription_id
      ? [{ subscription_id: { $in: [ObjectId(subscription_id)] } }]
      : [];
    const masterFilter = master_details_id
      ? [{ master_details_id: { $in: [ObjectId(master_details_id)] } }]
      : [];

    const couponQuery = [
      {
        $match: {
          coupon_text: coupon_text.toUpperCase(),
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

    const coupons = await resourceModel["coupons"].aggregate(couponQuery);

    if (coupons.length === 0) {
      return { isValid: false, message: "invalid_coupon" };
    }

    const couponData = coupons[0];

    // Check usage limits
    const couponUsageQuery = {
      coupon_id: ObjectId(couponData._id),
      is_archived: IS_BOOLEAN["FALSE"],
      is_active: IS_BOOLEAN["TRUE"],
    };
    const userCouponQuery = {
      ...couponUsageQuery,
      user_id: ObjectId(user_id),
      status: PAYMENT_STATUS.SUCCESS,
    };

    const couponPerUser =
      await resourceModel.user_coupon.countDocuments(userCouponQuery);
    let couponUsage = 0;

    if (couponData.coupon_usage_limit > 0) {
      const couponUsageData =
        await resourceModel.coupon_usage.findOne(couponUsageQuery);
      couponUsage = couponUsageData?.no_of_used_coupon || 0;
    }

    if (
      couponData.coupon_usage_limit > 0 &&
      couponData.coupon_usage_limit <= couponUsage
    ) {
      return { isValid: false, message: "coupon_usage_limit_reached" };
    }

    if (
      couponData.coupon_per_user > 0 &&
      couponData.coupon_per_user <= couponPerUser
    ) {
      return { isValid: false, message: "coupon_limit_for_user_reached" };
    }

    // Calculate final amount
    const currency = await getCurrencyData(req.ipData);

    let originalAmount = 0;
    if (subscription_id) {
      const subscription =
        await resourceModel["subscription"].findById(subscription_id);
      const price = subscription.prices.filter(
        (p) => p.currency === currency.code,
      );
      originalAmount = price[0]?.amount || 0;
    } else if (master_details_id) {
      const mediaPrice = await resourceModel["media_prices"].findOne({
        master_details_id: ObjectId(master_details_id),
      });
      const price = mediaPrice?.prices.filter(
        (p) => p.currency === currency.code,
      );
      originalAmount = price[0]?.amount || 0;
    }

    let finalAmount = originalAmount;
    if (couponData.offer_type === 1) {
      const offerValue = couponData.offer_value.filter(
        (v) => v.currency === currency.code,
      );
      const discountAmount = offerValue[0]?.amount || 0;
      finalAmount = Math.max(0, originalAmount - discountAmount);
    } else {
      const discountAmount =
        (originalAmount * couponData.offer_percentage) / 100;
      finalAmount = originalAmount - discountAmount;
    }

    return {
      isValid: true,
      couponData,
      finalAmount,
      originalAmount,
      message: "coupon_valid",
    };
  } catch (error) {
    console.error("Error in getValidCoupon:", error);
    return { isValid: false, message: "something_went_wrong" };
  }
};

// Get exchange rate for currency conversion
export const getExchangeRate = async (fromCurrency, toCurrency) => {
  try {
    if (fromCurrency === toCurrency) return 1;

    // Use free exchange rate API
    const response = await axios.get(
      `https://api.exchangerate-api.com/v4/latest/${fromCurrency}`,
    );
    const rate = response.data.rates[toCurrency];

    return rate || 1;
  } catch (error) {
    console.error("Error fetching exchange rate:", error);
    return 1;
  }
};

// Get user's watch history
export const getUserWatchHistory = async (userId, limit = 50) => {
  try {
    const history = await resourceModel["watch_history"]
      .find({
        user_id: ObjectId(userId),
        is_active: IS_BOOLEAN_NUM["TRUE"],
      })
      .sort({ last_watched_at: -1 })
      .limit(limit)
      .populate("master_details_id")
      .lean();

    return history;
  } catch (error) {
    console.error("Error getting watch history:", error);
    return [];
  }
};

// Update user's watch progress
export const updateWatchProgress = async (
  userId,
  masterDetailsId,
  progress,
  duration,
) => {
  try {
    const watchHistory = await resourceModel["watch_history"]
      .findOneAndUpdate(
        {
          user_id: ObjectId(userId),
          master_details_id: ObjectId(masterDetailsId),
        },
        {
          $set: {
            progress: Math.min(progress, duration),
            duration: duration,
            last_watched_at: new Date(),
            updated_at: new Date(),
          },
          $setOnInsert: {
            created_at: new Date(),
            is_active: IS_BOOLEAN_NUM["TRUE"],
          },
        },
        {
          upsert: true,
          new: true,
        },
      )
      .lean();

    return watchHistory;
  } catch (error) {
    console.error("Error updating watch progress:", error);
    return null;
  }
};

// Get recommended content based on user's watch history
export const getRecommendedContent = async (req, userId, limit = 10) => {
  try {
    // Get user's watch history genres
    const watchHistory = await getUserWatchHistory(userId, 20);
    const genreIds = [];

    for (const history of watchHistory) {
      if (history.master_details_id && history.master_details_id.genre) {
        history.master_details_id.genre.forEach((genre) => {
          if (genre._id) genreIds.push(genre._id);
        });
      }
    }

    const uniqueGenreIds = [...new Set(genreIds.map((id) => id.toString()))];

    // Find content with similar genres
    let recommendedContent = [];
    if (uniqueGenreIds.length > 0) {
      recommendedContent = await resourceModel["master_detail"]
        .find({
          genre: { $in: uniqueGenreIds.map((id) => ObjectId(id)) },
          is_active: IS_BOOLEAN_NUM["TRUE"],
          is_archived: IS_BOOLEAN_NUM["FALSE"],
          _id: { $nin: watchHistory.map((h) => h.master_details_id?._id) },
        })
        .limit(limit)
        .lean();
    }

    // If not enough recommendations, get popular content
    if (recommendedContent.length < limit) {
      const popularContent = await resourceModel["master_detail"]
        .find({
          is_active: IS_BOOLEAN_NUM["TRUE"],
          is_archived: IS_BOOLEAN_NUM["FALSE"],
          _id: {
            $nin: [
              ...watchHistory.map((h) => h.master_details_id?._id),
              ...recommendedContent.map((c) => c._id),
            ],
          },
        })
        .sort({ view_count: -1 })
        .limit(limit - recommendedContent.length)
        .lean();

      recommendedContent.push(...popularContent);
    }

    return recommendedContent;
  } catch (error) {
    console.error("Error getting recommended content:", error);
    return [];
  }
};

// aws-sdk v2 -> lib/objectStorage.js (S3 v3, or local disk in dev when S3 is not configured).
export const s3Upload = async (fileBuffer, key, contentType) => {
  if (storageMode() === "s3" && !hasS3UploadConfig()) {
    throw new Error(
      "S3 configuration is missing. Please set S3_BUCKET_IMAGES (or S3_BUCKET), S3_KEY_ID, and S3_SECRET to upload profile images to CloudFront.",
    );
  }
  return putObject({ key, body: fileBuffer, contentType, bucket: PROFILE_BUCKET_NAME });
};

export const commonProfileImageUpload = async (req) => {
  try {
    // Handle both multer (req.file) and express-fileupload (req.files)
    let file = null;

    if (req.file) {
      file = req.file;
    } else if (req.files) {
      if (req.files.profile_picture) {
        file = req.files.profile_picture;
      } else if (req.files.file) {
        file = req.files.file;
      }
    }

    if (!file) {
      throw new Error("No file provided for upload");
    }

    const mimetype = file.mimetype || file.type;
    const allowedTypes = [
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
      "image/gif",
    ];

    if (!allowedTypes.includes(mimetype)) {
      throw new Error(`Invalid file type: ${mimetype}`);
    }

    const fileSize = file.size || file.data?.length || 0;
    const maxSize = 5 * 1024 * 1024;
    if (fileSize > maxSize) {
      throw new Error(`File too large: ${fileSize} bytes. Max size: 5MB`);
    }

    const timestamp = Date.now();
    const randomStr = Math.random().toString(36).substring(2, 8);
    const originalName = file.name || file.originalname || "image";
    const sanitizedName = originalName.replace(/[^a-zA-Z0-9.-]/g, "_");
    const filename = `${timestamp}-${randomStr}-${sanitizedName}`;
    const key = `images/profiles/${filename}`;

    console.log("Starting upload for file:", filename);
    console.log("File size:", fileSize, "bytes");
    console.log("File type:", mimetype);

    let fileData;

    if (file.data) {
      fileData = file.data;
    } else if (file.buffer) {
      fileData = file.buffer;
    } else if (file.path) {
      console.log("Reading file from temp path:", file.path);
      fileData = await readFileAsync(file.path);
      unlinkAsync(file.path).catch((err) =>
        console.error("Error deleting temp file:", err),
      );
    } else {
      throw new Error("Unable to read file data");
    }

    if (!fileData) {
      throw new Error("File data is empty");
    }

    // Upload to S3 and get the URL
    const uploadedUrl = await s3Upload(fileData, key, mimetype);

    console.log("Upload completed. URL received:", uploadedUrl);

    // Verify the URL is valid
    if (
      !uploadedUrl ||
      uploadedUrl === "undefined" ||
      uploadedUrl.includes("undefined")
    ) {
      console.error("Invalid URL received from s3Upload:", uploadedUrl);
      // Fallback to constructing URL manually
      const cloudfrontUrl = PUBLIC_FILE_BASE_URL
        ? `${PUBLIC_FILE_BASE_URL}/${key}`
        : null;
      console.log("Using fallback URL:", cloudfrontUrl);
      return cloudfrontUrl;
    }

    return uploadedUrl;
  } catch (error) {
    console.error("Error in commonProfileImageUpload:", error);
    throw error;
  }
};

export const getProfileCount = async (users) => {
  let user_id = users._id;
  const qry = {
    user_id,
    is_archived: IS_BOOLEAN_NUM["FALSE"],
  };
  let profileCount = await resourceModel.profiles.countDocuments(qry);

  if (profileCount === 0) {
    // Need to create Primary Profile first
    const { first_name, username, profile_picture } = users;
    const profileData = {
      user_id,
      first_name,
      username,
      profile_picture: profile_picture || [],
      is_default_profile: IS_BOOLEAN_NUM["TRUE"],
    };

    await resourceModel["profiles"].create(profileData);
    profileCount += 1;
  }
  return profileCount;
};

// The old code queued this on a Kafka producer that no longer exists (produceMessage was undefined, so
// every call threw). Send directly through the mailer instead. Only the profile OTP uses it today.
const EMAIL_SUBJECTS = { profile_otp: "Your Ekluvya profile verification code" };
export const sendEmail = (email, emailFor, otp = null) => {
  const code = otp === null ? "" : String(otp).replace(/[^0-9A-Za-z]/g, "");
  return sendMail({
    email,
    subject: EMAIL_SUBJECTS[emailFor] || "Ekluvya",
    html: code ? `<p>Your verification code is <strong>${code}</strong>. It expires soon; do not share it.</p>` : "<p>Ekluvya</p>",
  });
};
