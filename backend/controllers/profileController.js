import Profile from "../models/Profile.js";
import { pinUpdate, checkPin, hashSecret, verifySecret } from "../lib/secretHash.js";
import User from "../models/User.js";
import UserDevice from "../models/UserDevice.js";
import DefaultAvatar from "../models/DefaultAvatar.js";
import { sendEmail } from "../services/sendEmail.js";
import { s3Upload } from "../services/commonService.js";
import mongoose from "mongoose";
import path from "path";
import fs from "fs";

// profiles.user_id is a Mixed field: old rows hold an ObjectId, some hold the id string. Match both, as the
// list/active handlers below already do (userIdConditions).
const ownedBy = (userId) => {
  const id = String(userId);
  return { $in: mongoose.isValidObjectId(id) ? [id, new mongoose.Types.ObjectId(id)] : [id] };
};

// Constants
const PROFILE_MAX_LIMIT = 2;
const OTP_MAX_LIMIT = 5;
const OTP_EXPIRY_MINUTES = 10;

// Helper function to generate OTP
const generateOtp = () => {
  return Math.floor(1000 + Math.random() * 9000).toString();
};

const uploadProfilePicture = async (file, profileId) => {
  if (!file?.originalname) return null;

  let fileBuffer = file.buffer;
  if (!fileBuffer && file.data) {
    fileBuffer = file.data;
  }
  if (!fileBuffer && file.path) {
    fileBuffer = await fs.promises.readFile(file.path);
    await fs.promises.unlink(file.path).catch(() => {});
  }

  if (!fileBuffer) {
    throw new Error("Unable to read uploaded profile image");
  }

  const fileExtension = path.extname(file.originalname);
  const safeExtension = fileExtension || ".jpg";
  const fileName = `${profileId}_${Date.now()}${safeExtension}`;
  const key = `images/profiles/${fileName}`;

  return s3Upload(fileBuffer, key, file.mimetype || "image/jpeg");
};

// Helper function to check profile limit
const checkProfileLimit = async (userId) => {
  const profileCount = await Profile.countDocuments({
    user_id: userId,
    is_archived: 0,
  });

  if (profileCount >= PROFILE_MAX_LIMIT) {
    throw new Error(`Profile Limit Reached`);
  }
  return profileCount;
};

// Helper function to get PIN verification status
const getPinVerificationStatus = async (accessToken, profileId) => {
  if (!accessToken) return false;
  const device = await UserDevice.findOne({
    access_token: accessToken,
    profile_id: profileId,
  });
  return !!device;
};

const normalizeProfileName = (value) => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
};

// Create new profile
export const createProfile = async (req, res) => {
  try {
    // Get user_id from request
    const user_id = req.authUser?._id || req.user?._id || req.user?.id;

    if (!user_id) {
      return res.status(401).json({
        statusCode: 401,
        message: "Unauthorized - User not found",
        status: "error",
        error: true,
      });
    }

    const {
      first_name,
      last_name,
      is_pin_lock_enable,
      PIN,
      is_pin_verified,
      profile_picture_path,
    } = req.body;

    let key = "";
    if (req?.file) {
      key = await uploadProfilePicture(req.file, "new");
    } else if (profile_picture_path) {
      key = profile_picture_path;
    }

    // Create ObjectId for storing (THIS IS THE KEY FIX)
    const userObjectId = new mongoose.Types.ObjectId(user_id.toString());

    // Check profile limit
    const normalizedFirstName = normalizeProfileName(first_name);
    const normalizedLastName = normalizeProfileName(last_name);

    const profileCount = await Profile.countDocuments({
      user_id: userObjectId,
      is_archived: 0,
    });

    console.log("Profile count:", profileCount, "Limit:", PROFILE_MAX_LIMIT);

    if (profileCount === PROFILE_MAX_LIMIT) {
      return res.status(422).json({
        statusCode: 422,
        message: "Profile Limit Reached",
        status: "error",
        error: true,
      });
    }

    // Check if profile already exists
    const existingProfile = await Profile.findOne({
      user_id: userObjectId,
      first_name: normalizedFirstName,
      last_name: normalizedLastName,
      is_archived: 0,
    });

    if (existingProfile) {
      return res.status(422).json({
        statusCode: 422,
        message: "Profile Already Exists",
        status: "error",
        error: true,
      });
    }

    // Build profile data - store user_id as ObjectId
    const profileData = {
      user_id: userObjectId, // Store as ObjectId, not string
      first_name: normalizedFirstName,
      last_name: normalizedLastName,
      profile_picture: key ? [key] : [],
      is_pin_lock_enable: is_pin_lock_enable || false,
      is_pin_active: true,
      is_pin_verified: is_pin_verified || false,
      is_default_profile: profileCount === 0 ? 1 : 0,
      maturity_rating: 4,
      auto_play_next_episode: true,
      auto_play_preview: true,
      is_active: 1,
      is_archived: 0,
      mail_otp: 0,
      no_of_otp: 0,
      username: `usr-${Math.random().toString(36).substring(2, 12)}`,
    };

    if (is_pin_lock_enable && PIN) {
      // the PIN is stored as a bcrypt hash (lib/secretHash.js pinUpdate).
      Object.assign(profileData, (await pinUpdate(PIN)) || { PIN: PIN.toString() });
      profileData.is_pin_active = true;
      profileData.is_pin_verified = is_pin_verified || false;
    }

    const profile = await Profile.create(profileData);

    const profileResponse = profile.toObject();
    delete profileResponse.PIN;

    // If this is the default profile and user doesn't have a profile picture, update user
    if (profileData.is_default_profile === 1 && key) {
      await User.findByIdAndUpdate(user_id, {
        profile_picture: key,
      });
    }

    return res.status(200).json({
      statusCode: 200,
      message: "success",
      status: "success",
      response: profileResponse,
      error: false,
    });
  } catch (error) {
    console.error("Create profile error:", error);
    return res.status(500).json({
      statusCode: 500,
      message: "fetch_failed",
      status: "error",
      error: true,
    });
  }
};

export const listProfiles = async (req, res) => {
  try {

    // Get user_id from request (original pattern)
    const user_id = req.authUser?._id || req.user?._id || req.user?.id;

    if (!user_id) {
      return res.status(401).json({
        statusCode: 401,
        message: "Unauthorized - User not found",
        status: "error",
        error: true,
      });
    }

    // Prepare possible user_id formats
    let userObjectId = null;
    let userIdString = user_id.toString();

    try {
      userObjectId = new mongoose.Types.ObjectId(userIdString);
    } catch (err) {
      console.log("Invalid ObjectId format, will query by string only");
    }

    // Build query that matches both string and ObjectId formats
    const userIdConditions = [];
    if (userObjectId) userIdConditions.push({ user_id: userObjectId });
    userIdConditions.push({ user_id: userIdString });

    // Also handle both number (0) and boolean (false) for is_archived
    const query = {
      $and: [{ $or: userIdConditions }, { is_archived: { $in: [0, false] } }],
    };


    const results = await Profile.find(query)
      .select("-PIN -created_at -updated_at")
      .sort({ is_default_profile: -1, created_at: 1 })
      .lean();


    // PIN verification (unchanged)
    const accessToken = req.headers.authorization?.split(" ")[1];
    for (const profileData of results) {
      if (profileData?.is_pin_lock_enable) {
        const verifyPIN = await UserDevice.findOne({
          access_token: accessToken || "",
          profile_id: profileData._id,
        }).lean();
        profileData.PIN_Verified = !!verifyPIN;
      }
    }


    return res.status(200).json({
      statusCode: 200,
      message: "profiles",
      status: "success",
      response: {
        data: results,
        profileMaxLimit: PROFILE_MAX_LIMIT,
      },
      error: false,
    });
  } catch (error) {
    console.error("List profiles error:", error);
    return res.status(500).json({
      statusCode: 500,
      message: "fetch_failed",
      status: "error",
      error: true,
    });
  }
};

export const updateProfile = async (req, res) => {
  try {
    const userId =
      req.user?.id || req.user?._id || req.authUser?._id || req.authUser?.id;
    if (!userId) {
      return res.status(401).json({
        statusCode: 401,
        message: "Unauthorized - User not found",
        status: "error",
        error: true,
      });
    }

    const { profileId } = req.params;
    const {
      first_name,
      last_name,
      is_pin_lock_enable,
      PIN,
      is_pin_verified,
      maturity_rating,
      auto_play_next_episode,
      auto_play_preview,
      profile_picture_path,
    } = req.body;

    // --- Flexible user_id matching ---
    let userObjectId = null;
    let userIdString = userId.toString();
    try {
      userObjectId = new mongoose.Types.ObjectId(userIdString);
    } catch {
      // not an ObjectId: the string form below still matches
    }

    const userIdConditions = [];
    if (userObjectId) userIdConditions.push({ user_id: userObjectId });
    userIdConditions.push({ user_id: userIdString });

    const profile = await Profile.findOne({
      _id: profileId,
      $or: userIdConditions,
      is_archived: 0,
    });

    if (!profile) {
      return res.status(400).json({
        statusCode: 400,
        message: "Bad Request",
        status: "error",
        error: true,
      });
    }

    // --- Rest of your existing update logic (unchanged) ---
    const updateData = { updated_at: new Date() };

    const normalizedFirstName = normalizeProfileName(first_name);
    const normalizedLastName = normalizeProfileName(last_name);

    if (normalizedFirstName) {
      const existingProfile = await Profile.findOne({
        _id: { $ne: profileId },
        $or: userIdConditions,
        first_name: normalizedFirstName,
        last_name: normalizedLastName,
        is_archived: 0,
      });
      if (existingProfile) {
        return res.status(422).json({
          statusCode: 422,
          message: "Profile name already exists",
          status: "error",
          error: true,
        });
      }
      updateData.first_name = normalizedFirstName;
    }

    if (typeof last_name !== "undefined") {
      updateData.last_name = normalizedLastName;
    }

    if (maturity_rating) updateData.maturity_rating = maturity_rating;
    if (typeof auto_play_next_episode !== "undefined")
      updateData.auto_play_next_episode = auto_play_next_episode;
    if (typeof auto_play_preview !== "undefined")
      updateData.auto_play_preview = auto_play_preview;
    if (typeof is_pin_lock_enable !== "undefined")
      updateData.is_pin_lock_enable = is_pin_lock_enable ? 1 : 0;
    if (PIN !== undefined) {
      // the PIN is stored as a bcrypt hash (lib/secretHash.js pinUpdate).
      Object.assign(updateData, (await pinUpdate(PIN)) || { PIN: PIN.toString() });
      if (is_pin_verified !== undefined) {
        updateData.is_pin_active = true;
        updateData.is_pin_verified = is_pin_verified;
      }
    }

    if (req.file) {
      const picturePath = await uploadProfilePicture(req.file, profileId);
      updateData.profile_picture = picturePath ? [picturePath] : [];
    } else if (profile_picture_path) {
      updateData.profile_picture = [profile_picture_path];
    }

    await Profile.findByIdAndUpdate(profileId, { $set: updateData });

    const updatedProfile = await Profile.findById(profileId)
      .select("-PIN -created_at -updated_at")
      .lean();

    if (profile.is_default_profile === 1 && updateData.profile_picture) {
      await User.findByIdAndUpdate(userId, {
        profile_picture: updateData.profile_picture[0],
      });
    }

    return res.status(200).json({
      statusCode: 200,
      message: "Profile Updated successfully",
      status: "success",
      response: updatedProfile,
      error: false,
    });
  } catch (error) {
    console.error("Update profile error:", error);
    return res.status(500).json({
      statusCode: 500,
      message: "fetch_failed",
      status: "error",
      error: true,
    });
  }
};

export const fetchProfileById = async (req, res) => {
  try {
    const userId =
      req.user?.id || req.user?._id || req.authUser?._id || req.authUser?.id;
    if (!userId) {
      return res.status(401).json({
        statusCode: 401,
        message: "Unauthorized - User not found",
        status: "error",
        error: true,
      });
    }

    const { profileId } = req.params;
    const accessToken = req.headers.authorization?.split(" ")[1];

    // --- Convert userId to both ObjectId and string formats ---
    let userObjectId = null;
    let userIdString = userId.toString();
    try {
      userObjectId = new mongoose.Types.ObjectId(userIdString);
    } catch {
      // not an ObjectId: the string form below still matches
    }

    const userIdConditions = [];
    if (userObjectId) userIdConditions.push({ user_id: userObjectId });
    userIdConditions.push({ user_id: userIdString });

    const profile = await Profile.findOne({
      _id: profileId,
      $or: userIdConditions,
      is_archived: 0,
      is_active: 1,
    })
      .select("-PIN -created_at -updated_at")
      .lean();

    if (!profile) {
      return res.status(400).json({
        statusCode: 400,
        message: "Bad Request",
        status: "error",
        error: true,
      });
    }

    if (
      profile.is_pin_lock_enable === 1 ||
      profile.is_pin_lock_enable === true
    ) {
      profile.PIN_Verified = await getPinVerificationStatus(
        accessToken,
        profileId,
      );
    } else {
      profile.PIN_Verified = false;
    }

    return res.status(200).json({
      statusCode: 200,
      message: "Profile_Data",
      status: "success",
      response: profile,
      error: false,
    });
  } catch (error) {
    console.error("Fetch profile error:", error);
    return res.status(500).json({
      statusCode: 500,
      message: "fetch_failed",
      status: "error",
      error: true,
    });
  }
};

// Delete profile
export const deleteProfile = async (req, res) => {
  try {
    const userId =
      req.user?.id || req.user?._id || req.authUser?._id || req.authUser?.id;

    if (!userId) {
      return res.status(401).json({
        statusCode: 401,
        message: "Unauthorized - User not found",
        status: "error",
        error: true,
      });
    }

    const { profileId } = req.params;

    const profile = await Profile.findOne({
      _id: profileId,
      user_id: ownedBy(userId),
      is_archived: 0,
    });

    if (!profile) {
      return res.status(422).json({
        statusCode: 422,
        message: "No profile found to delete",
        status: "error",
        error: true,
      });
    }

    if (profile.is_default_profile === 1) {
      return res.status(422).json({
        statusCode: 422,
        message: "Can not delete Default profile",
        status: "error",
        error: true,
      });
    }

    const updateResult = await Profile.findByIdAndUpdate(profileId, {
      $set: {
        is_archived: 1,
        is_active: 0,
        updated_at: new Date(),
      },
    });

    if (updateResult) {
      await UserDevice.updateMany(
        { profile_id: profileId },
        { $unset: { profile_id: "" } },
      );

      return res.status(200).json({
        statusCode: 200,
        message: "Profile Deleted Successfully",
        status: "success",
        response: { deleted: 1 },
        error: false,
      });
    } else {
      return res.status(500).json({
        statusCode: 500,
        message: "Failed to delete profile",
        status: "error",
        error: true,
      });
    }
  } catch (error) {
    console.error("Delete profile error:", error);
    return res.status(500).json({
      statusCode: 500,
      message: "fetch_failed",
      status: "error",
      error: true,
    });
  }
};

// Verify PIN
export const verifyPin = async (req, res) => {
  try {
    const userId =
      req.user?.id || req.user?._id || req.authUser?._id || req.authUser?.id;

    if (!userId) {
      return res.status(401).json({
        statusCode: 401,
        message: "Unauthorized - User not found",
        status: "error",
        error: true,
      });
    }

    const { profileId } = req.params;
    const { PIN } = req.body;
    const accessToken = req.headers.authorization?.split(" ")[1];

    if (!PIN) {
      return res.status(400).json({
        statusCode: 400,
        message: "Bad Request",
        status: "error",
        error: true,
      });
    }

    const profile = await Profile.findOne({
      _id: profileId,
      user_id: ownedBy(userId),
      is_archived: 0,
      is_active: 1,
    }).select("+pin_hash");

    if (!profile) {
      return res.status(400).json({
        statusCode: 400,
        message: "Bad Request",
        status: "error",
        error: true,
      });
    }

    let PIN_Verified = false;

    // was `profile.PIN === PIN.toString()`, a Number compared with a String, which
    // never matched. Now checks the hash, or the old numeric PIN (then upgrades it to a hash).
    const pinCheck = await checkPin(profile, PIN);
    if (pinCheck.ok) {
      PIN_Verified = true;
      if (pinCheck.upgrade) {
        await Profile.updateOne({ _id: profile._id }, { $set: pinCheck.upgrade });
      }

      // Old-site Bearer sessions remember the profile on their device row. Cookie (v1) sessions have no
      // Bearer token: upserting on access_token "" would create junk rows that collide on the unique index.
      if (accessToken) {
        await UserDevice.findOneAndUpdate({ access_token: accessToken }, { $set: { profile_id: profileId } }, { upsert: true });
      }
    }

    return res.status(200).json({
      statusCode: 200,
      message: "PIN_Verification",
      status: "success",
      response: {
        PIN_Verified,
      },
      error: false,
    });
  } catch (error) {
    console.error("Verify PIN error:", error);
    return res.status(500).json({
      statusCode: 500,
      message: "fetch_failed",
      status: "error",
      error: true,
    });
  }
};

// Set PIN for profile
export const setPin = async (req, res) => {
  try {
    const userId =
      req.user?.id || req.user?._id || req.authUser?._id || req.authUser?.id;

    if (!userId) {
      return res.status(401).json({
        statusCode: 401,
        message: "Unauthorized - User not found",
        status: "error",
        error: true,
      });
    }

    const { profileId } = req.params;
    const { PIN, is_pin_lock_enable } = req.body;

    const profile = await Profile.findOne({
      _id: profileId,
      user_id: ownedBy(userId),
      is_archived: 0,
    });

    if (!profile) {
      return res.status(422).json({
        statusCode: 422,
        message: "No profile found",
        status: "error",
        error: true,
      });
    }

    await Profile.findByIdAndUpdate(profileId, {
      $set: {
        // the PIN is stored as a bcrypt hash (lib/secretHash.js pinUpdate).
        ...((await pinUpdate(PIN)) || { PIN: PIN.toString() }),
        is_pin_lock_enable:
          is_pin_lock_enable !== undefined ? (is_pin_lock_enable ? 1 : 0) : 1,
        is_pin_active: true,
        is_pin_verified: false,
        updated_at: new Date(),
      },
    });

    return res.status(200).json({
      statusCode: 200,
      message: "PIN set successfully",
      status: "success",
      error: false,
    });
  } catch (error) {
    console.error("Set PIN error:", error);
    return res.status(500).json({
      statusCode: 500,
      message: "fetch_failed",
      status: "error",
      error: true,
    });
  }
};

// Disable PIN for profile
export const disablePin = async (req, res) => {
  try {
    const userId =
      req.user?.id || req.user?._id || req.authUser?._id || req.authUser?.id;

    if (!userId) {
      return res.status(401).json({
        statusCode: 401,
        message: "Unauthorized - User not found",
        status: "error",
        error: true,
      });
    }

    const { profileId } = req.params;

    const profile = await Profile.findOne({
      _id: profileId,
      user_id: ownedBy(userId),
      is_archived: 0,
    });

    if (!profile) {
      return res.status(422).json({
        statusCode: 422,
        message: "No profile found",
        status: "error",
        error: true,
      });
    }

    await Profile.findByIdAndUpdate(profileId, {
      $set: {
        is_pin_lock_enable: 0,
        is_pin_active: false,
        updated_at: new Date(),
      },
    });

    return res.status(200).json({
      statusCode: 200,
      message: "PIN disabled successfully",
      status: "success",
      error: false,
    });
  } catch (error) {
    console.error("Disable PIN error:", error);
    return res.status(500).json({
      statusCode: 500,
      message: "fetch_failed",
      status: "error",
      error: true,
    });
  }
};

// Get default avatar images
export const getDefaultAvatars = async (req, res) => {
  try {
    const avatars = await DefaultAvatar.find({
      is_active: true,
      is_archived: false,
    }).select("type profile_picture");

    return res.status(200).json({
      statusCode: 200,
      message: "Default_Images_fetced_successfully",
      status: "success",
      response: avatars,
      error: false,
    });
  } catch (error) {
    console.error("Get default avatars error:", error);
    return res.status(500).json({
      statusCode: 500,
      message: "fetch_failed",
      status: "error",
      error: true,
    });
  }
};

// Send email OTP for profile actions
export const sendEmailOtp = async (req, res) => {
  try {
    const userId =
      req.user?.id || req.user?._id || req.authUser?._id || req.authUser?.id;

    if (!userId) {
      return res.status(401).json({
        statusCode: 401,
        message: "Unauthorized - User not found",
        status: "error",
        error: true,
      });
    }

    const { profileId } = req.params;

    const profile = await Profile.findOne({
      _id: profileId,
      user_id: ownedBy(userId),
      is_archived: 0,
    });

    if (!profile) {
      return res.status(422).json({
        statusCode: 422,
        message: "No profile found",
        status: "error",
        error: true,
      });
    }

    const { no_of_otp = 0 } = profile;

    if (no_of_otp === OTP_MAX_LIMIT) {
      return res.status(422).json({
        statusCode: 422,
        message: "OTP Max Limit reached",
        status: "error",
        error: true,
      });
    }

    const user = await User.findById(userId);
    if (!user || !user.email) {
      return res.status(422).json({
        statusCode: 422,
        message: "User email not found",
        status: "error",
        error: true,
      });
    }

    const otp = generateOtp();

    const updateResult = await Profile.findByIdAndUpdate(profileId, {
      // the OTP is stored as a bcrypt hash in mail_otp_hash; mail_otp stays 0.
      $set: {
        mail_otp: 0,
        mail_otp_hash: await hashSecret(String(parseInt(otp))),
        updated_at: new Date(),
      },
      $inc: { no_of_otp: 1 },
    });

    if (updateResult) {
      // Send email - implement your email service here
      // await sendEmail(user.email, 'profile_otp', otp);

      return res.status(200).json({
        statusCode: 200,
        message: "OTP Sent Successfully",
        status: "success",
        error: false,
      });
    }

    return res.status(422).json({
      statusCode: 422,
      message: "Failed to send OTP",
      status: "error",
      error: true,
    });
  } catch (error) {
    console.error("Send email OTP error:", error);
    return res.status(500).json({
      statusCode: 500,
      message: "fetch_failed",
      status: "error",
      error: true,
    });
  }
};

// Verify email OTP
export const verifyEmailOtp = async (req, res) => {
  try {
    const userId =
      req.user?.id || req.user?._id || req.authUser?._id || req.authUser?.id;

    if (!userId) {
      return res.status(401).json({
        statusCode: 401,
        message: "Unauthorized - User not found",
        status: "error",
        error: true,
      });
    }

    const { profileId } = req.params;
    const { otp } = req.body;

    if (!otp) {
      return res.status(400).json({
        statusCode: 400,
        message: "Bad Request",
        status: "error",
        error: true,
      });
    }

    const profile = await Profile.findOne({
      _id: profileId,
      user_id: ownedBy(userId),
      is_archived: 0,
    }).select("+mail_otp_hash");

    if (!profile) {
      return res.status(422).json({
        statusCode: 422,
        message: "No profile found",
        status: "error",
        error: true,
      });
    }

    const { mail_otp, mail_otp_hash, updated_at } = profile;
    // hashed OTPs are verified with bcrypt; an old plain mail_otp still works, and 0
    // ("none issued") never matches (the old code accepted "0" after any reset).
    const matched = mail_otp_hash
      ? (await verifySecret(String(parseInt(otp)), mail_otp_hash)).ok
      : !!mail_otp && mail_otp === parseInt(otp);

    if (!matched) {
      return res.status(422).json({
        statusCode: 422,
        message: "OTP Not Matched",
        status: "error",
        error: true,
      });
    }

    const currentTimestamp = new Date();
    const timeDifference = currentTimestamp - updated_at;
    const tenMinutesInMilliseconds = 10 * 60 * 1000;

    if (timeDifference > tenMinutesInMilliseconds) {
      await Profile.findByIdAndUpdate(profileId, {
        $set: { mail_otp: 0, mail_otp_hash: null, no_of_otp: 0, updated_at: new Date() },
      });
      return res.status(422).json({
        statusCode: 422,
        message: "10 Min OTP time exceeded",
        status: "error",
        error: true,
      });
    }

    const verifyResult = await Profile.findByIdAndUpdate(profileId, {
      $set: { mail_otp: 0, mail_otp_hash: null, no_of_otp: 0, updated_at: new Date() },
    });

    if (verifyResult) {
      return res.status(200).json({
        statusCode: 200,
        message: "OTP verified",
        status: "success",
        response: { verified: 1 },
        error: false,
      });
    }

    return res.status(422).json({
      statusCode: 422,
      message: "Failed to verify OTP",
      status: "error",
      error: true,
    });
  } catch (error) {
    console.error("Verify email OTP error:", error);
    return res.status(500).json({
      statusCode: 500,
      message: "fetch_failed",
      status: "error",
      error: true,
    });
  }
};

// Get active profile
export const getActiveProfile = async (req, res) => {
  try {
    const userId =
      req.user?.id || req.user?._id || req.authUser?._id || req.authUser?.id;

    if (!userId) {
      return res.status(401).json({
        statusCode: 401,
        message: "Unauthorized - User not found",
        status: "error",
        error: true,
      });
    }

    const accessToken = req.headers.authorization?.split(" ")[1];

    const device = await UserDevice.findOne({ access_token: accessToken });

    if (!device || !device.profile_id) {
      return res.status(200).json({
        statusCode: 200,
        message: "No active profile",
        status: "success",
        response: null,
        error: false,
      });
    }

    const profile = await Profile.findOne({
      _id: device.profile_id,
      user_id: ownedBy(userId),
      is_archived: 0,
      is_active: 1,
    })
      .select("-PIN -created_at -updated_at")
      .lean();

    if (!profile) {
      return res.status(200).json({
        statusCode: 200,
        message: "No active profile",
        status: "success",
        response: null,
        error: false,
      });
    }

    return res.status(200).json({
      statusCode: 200,
      message: "success",
      status: "success",
      response: profile,
      error: false,
    });
  } catch (error) {
    console.error("Get active profile error:", error);
    return res.status(500).json({
      statusCode: 500,
      message: "fetch_failed",
      status: "error",
      error: true,
    });
  }
};

export const setActiveProfile = async (req, res) => {
  try {
    const userId =
      req.user?.id || req.user?._id || req.authUser?._id || req.authUser?.id;
    if (!userId) {
      return res.status(401).json({
        statusCode: 401,
        message: "Unauthorized - User not found",
        status: "error",
        error: true,
      });
    }

    const { profileId } = req.params;
    const accessToken = req.headers.authorization?.split(" ")[1];

    // Convert userId to possible formats
    let userObjectId = null;
    let userIdString = userId.toString();
    try {
      userObjectId = new mongoose.Types.ObjectId(userIdString);
    } catch {
      // not an ObjectId: the string form below still matches
    }

    // Build query matching both string and ObjectId
    const userIdConditions = [];
    if (userObjectId) userIdConditions.push({ user_id: userObjectId });
    userIdConditions.push({ user_id: userIdString });

    const profile = await Profile.findOne({
      $and: [
        { _id: profileId },
        { $or: userIdConditions },
        { is_archived: 0 },
        { is_active: 1 },
      ],
    });

    if (!profile) {
      return res.status(404).json({
        statusCode: 404,
        message: "Profile not found",
        status: "error",
        error: true,
      });
    }

    await UserDevice.findOneAndUpdate(
      { access_token: accessToken },
      { $set: { profile_id: profileId } },
      { upsert: true },
    );

    return res.status(200).json({
      statusCode: 200,
      message: "success",
      status: "success",
      response: {
        id: profile._id,
        first_name: profile.first_name,
        profile_picture: profile.profile_picture,
        is_default_profile: profile.is_default_profile,
      },
      error: false,
    });
  } catch (error) {
    console.error("Set active profile error:", error);
    return res.status(500).json({
      statusCode: 500,
      message: "fetch_failed",
      status: "error",
      error: true,
    });
  }
};
