"use strict";

import { sendRsp } from "../lib/response.js";
import { resourceModel } from "../config/resource.js";
import {
  IS_BOOLEAN,
  IS_BOOLEAN_NUM,
  profileMaxLimit,
  otpMaxLimit,
} from "../config/mapper.js";
// was `import { ObjectId } from "mongodb"`, an undeclared transitive dependency.
// mongoose.Types.ObjectId is the same bson class mongoose uses, so casts and $match keep working.
import mongoose from "mongoose";
const { ObjectId } = mongoose.Types;
import { pinUpdate, checkPin, hashSecret, verifySecret } from "../lib/secretHash.js";
import {
  commonProfileImageUpload,
  getProfileCount,
  sendEmail,
  randomCharGen,
} from "../services/commonService.js";

export const createNewProfile = async (req, res) => {
  try {
    const {
      firstName,  
      first_name,
      lastName,
      last_name,
      is_pin_lock_enable,
      PIN,
      is_pin_verified,
      profile_picture_path,
      gender,
      class: userClass,
      section,
      school_name,
      schoolName,
      school_code,
      schoolCode,
      preparing_for,
      preparingFor,
      dob,
    } = req.body;

    const user_id = req.authUser._id;

    // Accept both camelCase and snake_case
    const firstNameValue = first_name || firstName || req.body.firstName || req.body.first_name || "";
    const lastNameValue = last_name || lastName || req.body.lastName || req.body.last_name || "";

    if (!firstNameValue || !firstNameValue.trim()) {
      return sendRsp(res, 422, "The first name is mandatory.");
    }

    const profileCount = await getProfileCount(req.authUser);
    if (profileCount >= profileMaxLimit) {
      return sendRsp(res, 422, "Profile Limit Reached");
    }

    const duplicate = await resourceModel.profiles
      .findOne({
        user_id: new ObjectId(user_id),
        first_name: firstNameValue.trim(),
        last_name: lastNameValue.trim() || "",
        is_archived: IS_BOOLEAN_NUM["FALSE"],
      })
      .lean();

    if (duplicate) {
      return sendRsp(res, 422, "Profile Already Exists");
    }

    let key = "";

    console.log("req.files:", req.files);
    console.log("req.body:", req.body);

    // Upload file if present
    if (req.files && Object.keys(req.files).length !== 0) {
      if (req.files.profile_picture) {
        key = await commonProfileImageUpload(req);
        console.log("Uploaded file URL:", key);
      } else if (req.files.file) {
        key = await commonProfileImageUpload(req);
      }
    }

    // If no file uploaded but path provided
    if (!key && profile_picture_path) {
      key = profile_picture_path;
    }

    const profileData = {
      user_id: new ObjectId(user_id),
      first_name: firstNameValue.trim(),
      last_name: lastNameValue.trim() || "",
      auto_play_next_episode: true,
      auto_play_preview: true,
      maturity_rating: 4,
      is_active: IS_BOOLEAN_NUM["TRUE"],
      is_archived: IS_BOOLEAN_NUM["FALSE"],
      is_default_profile: IS_BOOLEAN_NUM["FALSE"],
      mail_otp: 0,
      no_of_otp: 0,
    };

    // Store as array to match main profile format
    if (key && key !== "undefined" && !key.includes("undefined")) {
      profileData.profile_picture = [key];
      console.log(
        "Storing profile picture as array:",
        profileData.profile_picture,
      );
    }

    const pinEnabled =
      is_pin_lock_enable === "true" || is_pin_lock_enable === true;

    if (pinEnabled) {
      if (!PIN) {
        return sendRsp(res, 422, "PIN is required when pin lock is enabled");
      }
      profileData.is_pin_lock_enable = true;
      // the PIN is stored as a bcrypt hash (lib/secretHash.js pinUpdate).
      Object.assign(profileData, (await pinUpdate(PIN)) || { PIN: parseInt(PIN, 10) });
      profileData.is_pin_verified =
        is_pin_verified === "true" || is_pin_verified === true;
      profileData.is_pin_active = IS_BOOLEAN["TRUE"];
    } else {
      profileData.is_pin_lock_enable = false;
      profileData.PIN = null;
      profileData.is_pin_verified = false;
      profileData.is_pin_active = IS_BOOLEAN["TRUE"];
    }

    const newProfile = await resourceModel.profiles.create(profileData);

    const responseProfile = {
      ...newProfile.toObject(),
      profile_picture: newProfile.profile_picture || null,
    };

    console.log(
      "Profile created with picture:",
      responseProfile.profile_picture,
    );

    return sendRsp(res, 200, "success", responseProfile);
  } catch (error) {
    console.error("Error creating profile:", error);
    const errorMessage = error.message || "fetch_failed";
    return sendRsp(res, 500, errorMessage);
  }
};

export const listOfProfiles = async (req, res) => {
  try {
    const user_id = req.authUser._id;

    let result = await resourceModel.profiles
      .find(
        {
          user_id: new ObjectId(user_id),
          is_archived: IS_BOOLEAN_NUM["FALSE"],
        },
        { PIN: 0, created_at: 0, updated_at: 0 },
      )
      .lean();

    for (const profile of result) {
      if (profile?.is_pin_lock_enable) {
        const verified = await resourceModel.user_device
          .findOne({
            access_token: req?.authUser?.accessToken ?? "",
            profile_id: new ObjectId(profile._id),
          })
          .lean();

        profile.PIN_Verified = Boolean(verified);
      }
    }

    return sendRsp(res, 200, "profiles", {
      data: result,
      profileMaxLimit,
    });
  } catch (error) {
    console.error("Error listing profiles:", error);
    return sendRsp(res, 500, "fetch_failed");
  }
};

export const updateProfile = async (req, res) => {
  try {
    const {
      first_name,
      last_name,
      is_pin_lock_enable,
      PIN,
      is_pin_verified,
      profile_picture_path,
      maturity_rating,
      auto_play_next_episode,
      auto_play_preview,
    } = req.body;

    const user_id = req.authUser._id;

    let key = "";

    if (req.files && Object.keys(req.files).length !== 0) {
      if (req.files.profile_picture) {
        req.file = req.files.profile_picture;
        key = await commonProfileImageUpload(req);
      } else if (req.files.file) {
        req.file = req.files.file;
        key = await commonProfileImageUpload(req);
      }
    }

    if (!key && profile_picture_path) {
      key = profile_picture_path;
    }

    const profileData = {};

    if (first_name) profileData.first_name = String(first_name).trim();
    if (last_name) profileData.last_name = String(last_name).trim();
    if (maturity_rating !== undefined)
      profileData.maturity_rating = maturity_rating;
    if (auto_play_next_episode !== undefined)
      profileData.auto_play_next_episode = auto_play_next_episode;
    if (auto_play_preview !== undefined)
      profileData.auto_play_preview = auto_play_preview;
    if (is_pin_lock_enable !== undefined)
      profileData.is_pin_lock_enable = is_pin_lock_enable;
    if (PIN !== undefined) {
      // the PIN is stored as a bcrypt hash (lib/secretHash.js pinUpdate).
      Object.assign(profileData, (await pinUpdate(PIN)) || { PIN: parseInt(PIN, 10) });
      profileData.is_pin_verified = is_pin_verified;
    }
    if (is_pin_verified !== undefined)
      profileData.is_pin_active = IS_BOOLEAN["TRUE"];

    if (key) {
      profileData.profile_picture = [key];
    }

    const query = {
      _id: new ObjectId(req.params.id),
      user_id: new ObjectId(user_id),
    };

    const update = { $set: profileData };

    await resourceModel.profiles.updateOne(query, update);

    const profileInfo = await resourceModel.profiles
      .findOne(query, { PIN: 0, created_at: 0, updated_at: 0 })
      .lean();

    if (
      profileInfo?.profile_picture &&
      Array.isArray(profileInfo.profile_picture)
    ) {
      profileInfo.profile_picture = profileInfo.profile_picture[0] || null;
    }

    if (profileInfo?.is_default_profile === IS_BOOLEAN_NUM["TRUE"]) {
      const userUpdate = { $set: {} };
      if (key) userUpdate.$set.profile_picture = [key];
      if (first_name) userUpdate.$set.first_name = first_name.trim();
      if (last_name) userUpdate.$set.last_name = last_name.trim();

      await resourceModel.users.updateOne(
        {
          _id: new ObjectId(req.authUser._id),
          is_archived: IS_BOOLEAN["FALSE"],
          is_active: IS_BOOLEAN["TRUE"],
        },
        userUpdate,
      );
    }

    return sendRsp(res, 200, "Profile Updated successfully", profileInfo);
  } catch (error) {
    console.error("Error updating profile:", error);
    return sendRsp(res, 500, "fetch_failed");
  }
};

export const PINVerification = async (req, res) => {
  try {
    const user_id = req.authUser._id;

    const profile = await resourceModel.profiles
      .findOne(
        { _id: new ObjectId(req.params.id), user_id: new ObjectId(user_id) },
        { PIN: 1, pin_hash: 1, user_id: 1 },
      )
      .lean();

    if (!profile) return sendRsp(res, 400, "Bad Request");

    let PIN_Verified = false;

    // checks the hash, or the old numeric PIN (then upgrades it to a hash).
    const pinCheck = await checkPin(profile, req.body.PIN);
    if (pinCheck.ok) {
      PIN_Verified = true;
      if (pinCheck.upgrade) {
        await resourceModel.profiles.updateOne({ _id: profile._id }, { $set: pinCheck.upgrade });
      }

      await resourceModel.user_device.updateOne(
        { access_token: req?.authUser?.accessToken ?? "" },
        { $set: { profile_id: new ObjectId(req.params.id) } },
      );
    }

    return sendRsp(res, 200, "PIN_Verification", { data: { PIN_Verified } });
  } catch (error) {
    console.error("Error verifying PIN:", error);
    return sendRsp(res, 500, "fetch_failed");
  }
};

export const fetchProfileById = async (req, res) => {
  try {
    const user_id = req.authUser._id;

    let profileData = await resourceModel.profiles
      .findOne(
        { _id: new ObjectId(req.params.id), user_id: new ObjectId(user_id) },
        { PIN: 0, created_at: 0, updated_at: 0 },
      )
      .lean();

    if (!profileData) return sendRsp(res, 400, "Bad Request");

    if (profileData?.profile_picture) {
      if (Array.isArray(profileData.profile_picture)) {
        profileData.profile_picture = profileData.profile_picture[0] || null;
      }
    }

    if (profileData?.is_pin_lock_enable) {
      const verifyPIN = await resourceModel.user_device
        .findOne({
          access_token: req?.authUser?.accessToken ?? "",
          profile_id: new ObjectId(req.params.id),
        })
        .lean();

      profileData.PIN_Verified = Boolean(verifyPIN);
    }

    return sendRsp(res, 200, "Profile_Data", profileData);
  } catch (error) {
    console.error("Error fetching profile:", error);
    return sendRsp(res, 500, "fetch_failed");
  }
};

export const listDefaultAvatarImages = async (req, res) => {
  try {
    const avatarImages = await resourceModel.defaultAvatar
      .find(
        { is_active: true, is_archived: false },
        { type: 1, profile_picture: 1 },
      )
      .lean();

    return sendRsp(
      res,
      200,
      "Default_Images_fetched_successfully",
      avatarImages,
    );
  } catch (error) {
    console.error("Error listing default avatars:", error);
    return sendRsp(res, 500, "fetch_failed");
  }
};

export const deleteProfile = async (req, res) => {
  try {
    const { _id } = req.authUser;
    const { profile_id } = req.params;

    const queryObj = {
      _id: new ObjectId(profile_id),
      user_id: new ObjectId(_id),
      is_archived: IS_BOOLEAN_NUM["FALSE"],
    };

    const profileData = await resourceModel.profiles.findOne(queryObj).lean();

    if (!profileData) {
      return sendRsp(res, 422, "No profile found to delete");
    }

    if (profileData.is_default_profile === IS_BOOLEAN_NUM["TRUE"]) {
      return sendRsp(res, 422, "Cannot delete Default profile");
    }

    const updateResult = await resourceModel.profiles.updateOne(queryObj, {
      $set: { is_archived: IS_BOOLEAN_NUM["TRUE"] },
    });

    if (updateResult.modifiedCount > 0) {
      return sendRsp(res, 200, "Profile Deleted Successfully", { deleted: 1 });
    }

    return sendRsp(res, 500, "Failed to delete profile");
  } catch (error) {
    console.error("Error deleting profile:", error);
    return sendRsp(res, 500, "fetch_failed");
  }
};

export const sendMailOTP = async (req, res) => {
  try {
    const { _id } = req.authUser;
    const { profile_id } = req.params;

    const queryObj = {
      _id: new ObjectId(profile_id),
      user_id: new ObjectId(_id),
      is_archived: IS_BOOLEAN_NUM["FALSE"],
    };

    const profileData = await resourceModel.profiles.findOne(queryObj).lean();
    if (!profileData) return sendRsp(res, 422, "No profile found");

    const { no_of_otp } = profileData;

    if (no_of_otp && no_of_otp >= otpMaxLimit) {
      return sendRsp(res, 422, "OTP Max Limit reached");
    }

    const uniqueOtp = await randomCharGen(4, true);

    const setOTP = await resourceModel.profiles.updateOne(queryObj, {
      // the OTP is stored as a bcrypt hash in mail_otp_hash; mail_otp stays 0.
      $set: {
        mail_otp: 0,
        mail_otp_hash: await hashSecret(String(uniqueOtp)),
        no_of_otp: (no_of_otp || 0) + 1,
      },
    });

    if (setOTP.modifiedCount > 0) {
      sendEmail(req.authUser.email, "profile_otp", uniqueOtp);
      return sendRsp(res, 200, "OTP Sent Successfully");
    }

    return sendRsp(res, 422, "Failed to send OTP");
  } catch (error) {
    console.error("Error sending OTP:", error);
    return sendRsp(res, 500, "fetch_failed");
  }
};

export const verifyMailOTP = async (req, res) => {
  try {
    const { _id } = req.authUser;
    const { profile_id } = req.params;
    const { otp } = req.body;

    const queryObj = {
      _id: new ObjectId(profile_id),
      user_id: new ObjectId(_id),
      is_archived: IS_BOOLEAN_NUM["FALSE"],
    };

    const profileData = await resourceModel.profiles
      .findOne(queryObj)
      .select("+mail_otp_hash")
      .lean();
    if (!profileData) return sendRsp(res, 422, "No profile found");

    const { mail_otp, mail_otp_hash, updated_at } = profileData;

    // hashed OTPs are checked with bcrypt; an OTP sent before the switch (plain
    // mail_otp) is still compared as before.
    const matched = mail_otp_hash
      ? (await verifySecret(String(otp ?? ""), mail_otp_hash)).ok
      : !!mail_otp && mail_otp === otp; // 0 means "no OTP issued", never a match
    if (!matched) {
      return sendRsp(res, 422, "OTP Not Matched");
    }

    const TEN_MINUTES = 10 * 60 * 1000;
    if (Date.now() - new Date(updated_at).getTime() > TEN_MINUTES) {
      await resourceModel.profiles.updateOne(queryObj, {
        $set: { mail_otp: 0, mail_otp_hash: null, no_of_otp: 0 },
      });
      return sendRsp(res, 422, "10 Min OTP time exceeded");
    }

    const verifyOTP = await resourceModel.profiles.updateOne(queryObj, {
      $set: { mail_otp: 0, mail_otp_hash: null, no_of_otp: 0 },
    });

    if (verifyOTP.modifiedCount > 0) {
      return sendRsp(res, 200, "OTP verified", { verified: 1 });
    }

    return sendRsp(res, 422, "Failed to verify OTP");
  } catch (error) {
    console.error("Error verifying OTP:", error);
    return sendRsp(res, 500, "fetch_failed");
  }
};
