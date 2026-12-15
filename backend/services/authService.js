"use strict";

import compose from "composable-middleware";
import { sendRsp } from "../lib/response.js";
import config from "../config/environment.js";
import { references, resourceModel } from "../config/resource.js";
import { getIpData } from "../services/geolocationService.js";
import moment from "moment";
import {
  IS_BOOLEAN,
  MEDIA_STATUS,
  MONETIZATION,
} from "../config/mapper.js";
import mongoose from "mongoose";
const { ObjectId } = mongoose.Types;
import jwt from "jsonwebtoken";
import { normalizeRole, getUserRole } from "../lib/roles.js";
import { bridgeV1 } from "../middleware/authMiddleware.js";
const { verify } = jwt;

// a JWT in the query string leaks into access logs and Referer headers. It is read
// only when ALLOW_QUERY_TOKEN=true (default false), e.g. for an old player that cannot send headers.
const allowQueryToken = () =>
  String(process.env.ALLOW_QUERY_TOKEN || "").toLowerCase() === "true";

// A token issued with a role is only valid while the account still has that role.
// Tokens without a role claim (all tokens issued before roles existed) are accepted.
const tokenRoleMatches = (decoded, user) =>
  !decoded?.role || normalizeRole(decoded.role) === getUserRole(user);

export const isAuth = () => {
  return compose().use(async (req, res, next) => {
    try {

      try {
        req.ipData = await getIpData(req);
      } catch (ipError) {
        console.error("Error getting IP data:", ipError);
        req.ipData = {
          ip: "0.0.0.0",
          country: "IN",
          currency: "INR",
          currency_symbol: "₹",
        };
      }

      // query-string tokens only when ALLOW_QUERY_TOKEN=true (see allowQueryToken).
      if (allowQueryToken() && req.query.authorization) {
        req.headers.authorization = req.query.authorization;
      }

      // a new-site session (ek_access cookie, or a Bearer token
      // signed with JWT_ACCESS_SECRET) is accepted too; an old Bearer token is checked first as before.
      const attachBridged = (bridged) => {
        req.authUser = bridged.user;
        req.user = bridged.user;
        req.userRole = getUserRole(bridged.user);
        req.authSource = "v1";
        return next();
      };

      if (!req.headers.authorization) {
        const bridged = req.cookies?.ek_access ? await bridgeV1(req.cookies.ek_access, { lean: true }) : null;
        if (bridged) return attachBridged(bridged);
        return sendRsp(res, 401, "No authorization header provided");
      }

      const accessToken = await headerCheck(req.headers.authorization);
      if (!accessToken) {
        return sendRsp(res, 401, "Invalid authorization header format");
      }

      let decodedToken;
      try {
        decodedToken = await jwtVerify(accessToken);
      } catch (err) {
        const bridged = await bridgeV1(accessToken, { lean: true });
        if (bridged) return attachBridged(bridged);
        console.error("JWT verification failed:", err.message);
        return sendRsp(res, 401, "Invalid or expired token");
      }

      if (!decodedToken) {
        return sendRsp(res, 401, "Invalid token");
      }

      // Must-change-password tokens only work on /auth/first-time-password-change (see protect).
      if (decodedToken.purpose === "password_change") {
        return sendRsp(res, 403, "Please change your password to continue");
      }

      // Get user ID from token - try multiple fields
      const userId =
        decodedToken.id ||
        decodedToken._id ||
        decodedToken.userId ||
        decodedToken.sub;

      if (!userId) {
        return sendRsp(res, 401, "Invalid token structure");
      }

      let checkUsers;
      try {
        // Try to find user by ID
        checkUsers = await resourceModel.users.findById(userId).lean();

        // If not found, try by username or email if available in token
        if (!checkUsers && decodedToken.username) {
          checkUsers = await resourceModel.users
            .findOne({ username: decodedToken.username })
            .lean();
        }

        if (!checkUsers && decodedToken.email) {
          checkUsers = await resourceModel.users
            .findOne({ email: decodedToken.email })
            .lean();
        }
      } catch (err) {
        console.error("Database error finding user:", err.message);
        return sendRsp(res, 500, "Database error");
      }

      if (!checkUsers) {
        return sendRsp(res, 401, "User not found");
      }

      if (checkUsers.is_archived === 1) {
        return sendRsp(res, 403, "Account archived");
      }

      if (checkUsers.is_active === 0) {
        return sendRsp(res, 403, "Account inactive");
      }

      if (!tokenRoleMatches(decodedToken, checkUsers)) {
        return sendRsp(res, 401, "Your access changed, please sign in again");
      }

      // Same rule as protect: the token must belong to an active device session.
      const device = await resourceModel.user_device
        .findOne({
          access_token: accessToken,
          user_id: checkUsers._id,
          is_active: true,
        })
        .lean();
      if (!device) {
        return sendRsp(
          res,
          401,
          "Session expired or logged out from another device",
        );
      }

      req.authUser = checkUsers;
      req.user = checkUsers;
      req.userRole = getUserRole(checkUsers);

      next();
    } catch (error) {
      console.error("isAuth error:", error);
      console.error("Error stack:", error.stack);
      return sendRsp(res, 500, "Authentication error", {}, error.message);
    }
  });
};

export const option = () => {
  return compose().use(async (req, res, next) => {
    const { method } = req;
    if (method === "OPTIONS") {
      return sendRsp(res, 200, req.trans("Options request"));
    } else {
      return next();
    }
  });
};

export const headerCheck = async (header) => {
  try {
    if (!header) return null;
    if (header.startsWith("Bearer ")) {
      return header.split(" ")[1];
    }
    return header; // If it's already just the token
  } catch (error) {
    console.error("headerCheck error:", error);
    return null;
  }
};

export const jwtVerify = async (token) => {

  return new Promise((resolve, reject) => {
    verify(token, config.jwt.secret, (err, verifiedJwt) => {
      if (err) {
        console.error("JWT verification error:", err.message);
        console.error("Error name:", err.name);
        reject({ statusCode: 401, message: err.message });
      } else {
        resolve(verifiedJwt);
      }
    });
  });
};

export const checkValidStudioUser = () => {
  return compose().use(async (req, res, next) => {
    try {
      const studioId =
        req.params.studio_id || req.query.studio_id || req.body.studio_id;
      if (studioId) {
        req.studio_id = studioId;
      }

      await checkValidUser(req);
      next();
    } catch (error) {
      handleValidationErrorResponse(res, error);
    }
  });
};

const handleValidationErrorResponse = (res, error) => {
  const statusCode = error.statusCode || 500;
  const errorMessage = error.message || "Internal Server Error";
  sendRsp(res, statusCode, errorMessage, {}, error);
};

const checkValidUser = async (req) => {
  try {
    const studio = await resourceModel.studio.findById(req.studio_id);
    if (!studio || !studio[0] || !studio[0].is_active) {
      return Promise.reject({
        statusCode: 403,
        message: req.trans("forbidden"),
      });
    }
    const studioUser = await resourceModel.studio_user.find({
      studio_id: req.studio_id,
      user_id: req.authUser._id,
    });
    if (!studioUser || !studioUser[0]) {
      return Promise.reject({
        statusCode: 401,
        message: req.trans("studio_no_access"),
      });
    }
    return Promise.resolve(true);
  } catch (error) {
    return Promise.reject(error);
  }
};

export const isAuthOrUnauth = () => {
  return compose().use(async (req, res, next) => {
    // Any failure below means "continue as a guest": these routes serve guests too.
    const asGuest = () => {
      req.user = null;
      req.authUser = null;
      return next();
    };
    try {
      // Get IP data
      try {
        req.ipData = await getIpData(req);
      } catch (ipError) {
        console.error("Error getting IP data:", ipError);
        req.ipData = {
          ip: "0.0.0.0",
          country: "IN",
          currency: "INR",
          currency_symbol: "₹",
        };
      }

      // Check for authorization header
      // query-string tokens only when ALLOW_QUERY_TOKEN=true (see allowQueryToken).
      if (allowQueryToken() && req.query.authorization) {
        req.headers.authorization = req.query.authorization;
      }

      if (!req.headers.authorization) return asGuest();

      const accessToken = await headerCheck(req.headers.authorization);

      let decodedToken;
      try {
        decodedToken = await jwtVerify(accessToken);
      } catch (err) {
        return asGuest();
      }
      if (!decodedToken) return asGuest();

      const userId = decodedToken.id || decodedToken._id || decodedToken.userId;
      if (!userId) return asGuest();

      let user;
      try {
        const mongoose = await import("mongoose");
        const userIdObj = new mongoose.Types.ObjectId(userId);
        user = await resourceModel.users.findById(userIdObj).lean();
      } catch (err) {
        return asGuest();
      }

      if (!user || user.is_archived === 1 || user.is_active === 0) {
        return asGuest();
      }

      if (!tokenRoleMatches(decodedToken, user)) return asGuest();

      // Same rule as protect and isAuth: a logged-out session counts as a guest.
      const device = await resourceModel.user_device
        .findOne({
          access_token: accessToken,
          user_id: user._id,
          is_active: true,
        })
        .lean();
      if (!device) return asGuest();

      req.user = user;
      req.authUser = user;
      req.userRole = getUserRole(user);
      next();
    } catch (error) {
      console.error("isAuthOrUnauth error:", error);
      req.user = null;
      req.authUser = null;
      next();
    }
  });
};

export const prepareSlug = () => {
  return compose().use(async (req, res, next) => {
    try {
      next();
    } catch (error) {
      if (error.statusCode) {
        return sendRsp(res, error.statusCode, req.trans("jwt_token_expired"));
      }
      return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
    }
  });
};

export const checkAccessPeriod = async (req, masterData) => {
  try {
    const { _id, access_period } = masterData.master_details_id;
    let accessValidity = {
      expiry_time_play: null,
      expiry_date: null,
      is_played: false,
    };
    if (
      req.isClient === true ||
      masterData.master_details_id.monetization === MONETIZATION["ADS"]
    ) {
      req.isValidateUser = true;
      masterData["is_allow"] = true;
      return accessValidity;
    }
    const checkUser = await resourceModel["userPaymentTransactions"]
      .findOne({
        master_details_id: ObjectId(_id),
        user_id: req.authUser._id,
      })
      .populate(references.access_period)
      .sort({ created_at: -1 })
      .limit(1)
      .lean();
    let checkStatus = false;
    if (checkUser && !Object.hasOwn(checkUser, "access_period")) {
      checkUser.access_period = access_period;
    }

    if (!checkUser) {
      req.isValidateUser = false;
      masterData["is_allow"] = checkStatus;
      return accessValidity;
    }

    if (
      Object.hasOwn(checkUser, "expiry_date") &&
      checkUser.expiry_date &&
      moment() <= moment(checkUser.expiry_date)
    ) {
      checkStatus = true;
      accessValidity = {
        expiry_time_play: null,
        expiry_date: checkUser.expiry_date,
        is_played: true,
      };
    } else if (
      Object.hasOwn(checkUser, "expiry_date") &&
      checkUser.expiry_date === null &&
      checkUser.is_played
    ) {
      checkStatus = true;
      accessValidity = {
        expiry_time_play: null,
        expiry_date: null,
        is_played: true,
      };
    } else if (req.isClient === false) {
      await resourceModel["userPaymentTransactions"].updateOne(
        { _id: checkUser._id },
        {
          is_played: false,
        },
      );
      accessValidity = {
        expiry_time_play: null,
        expiry_date: checkUser.expiry_date,
        is_played: false,
      };
    }
    masterData["is_allow"] = checkStatus;
    req.isValidateUser = checkStatus;
    return accessValidity;
  } catch (error) {
    return Promise.reject(error);
  }
};

export const oAuth = () => {
  return compose().use(async (req, res, next) => {
    try {
      const keys = config.third_party_key.split(",");
      // query-string tokens only when ALLOW_QUERY_TOKEN=true (see allowQueryToken).
      if (allowQueryToken() && req.query.authorization) {
        req.headers.authorization = req.query.authorization;
      }
      if (!req.headers.authorization) {
        return sendRsp(res, 501, req.trans("bad_gateway"));
      }
      if (keys.indexOf(req.headers.authorization) < 0) {
        return sendRsp(res, 501, req.trans("incorrect_token"));
      }

      return next();
    } catch (error) {
      if (error.statusCode) {
        return sendRsp(res, error.statusCode, req.trans("incorrect_token"));
      }
      return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
    }
  });
};

export const getShoSeriesPromoOnSlug = (type) => {
  console.log("getShoSeriesPromoOnSlug");
  return compose().use(async (req, res, next) => {
    try {
      const data = await resourceModel[type].findOne({
        slug: req.params.watchSlug,
      });
      if (!data) {
        return sendRsp(res, 500, req.trans("something_went_wrong"), {}, {});
      }
      req.params.id = data._id.toString();
      return next();
    } catch (error) {
      return sendRsp(res, 500, req.trans("something_went_wrong"), {}, error);
    }
  });
};

export const isPrivateMedia = async (req, res, next) => {
  try {
    const { master_details_id } = req.params;
    if (master_details_id) {
      const { status } = await resourceModel["master_detail"].findOne({
        _id: master_details_id,
      });
      req.isPrivate =
        status === MEDIA_STATUS["PRIVATE"]
          ? IS_BOOLEAN["TRUE"]
          : IS_BOOLEAN["FALSE"];
    }
    next();
  } catch (error) {
    return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
  }
};
