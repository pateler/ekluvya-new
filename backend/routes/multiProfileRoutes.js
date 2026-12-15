// multi-profile.route.js

import { pinLimiter } from "../middleware/rateLimiters.js";
import express from "express";
import { Validation } from "../middleware/validation.js";
import validateBody from "../config/validator.js";
// was `import bodyParser from "body-parser"` (undeclared). Express 5 re-exports the same
// body-parser 2 parsers as express.json/express.urlencoded.
const bodyParser = { json: express.json, urlencoded: express.urlencoded };
import { multipartCompat as multipart } from "../middleware/multipartCompat.js";
import { isAuth } from "../services/authService.js";
import { studentOnly } from "../middleware/rbac.js";

const router = express.Router();

import {
  createNewProfile,
  listOfProfiles,
  updateProfile,
  PINVerification,
  fetchProfileById,
  listDefaultAvatarImages,
  deleteProfile,
  sendMailOTP,
  verifyMailOTP,
} from "../controllers/multiProfileController.js";

// Register the bodyParser middleware here
router.use(bodyParser.json());
router.use(
  bodyParser.urlencoded({
    extended: true,
  }),
);

// Profile CRUD operations
router.post(
  "/create/new",
  isAuth(), studentOnly,
  multipart(),
  Validation(validateBody.multiProfile.create),
  createNewProfile,
);
router.get("/list", isAuth(), studentOnly, listOfProfiles);
router.post("/update-profile/:id", isAuth(), studentOnly, multipart(), updateProfile);
router.post(
  "/pin-verification/:id",
  isAuth(), studentOnly, pinLimiter,
  Validation(validateBody.multiProfile.update),
  PINVerification,
);
router.get("/fetch/:id", isAuth(), studentOnly, fetchProfileById);
router.get("/default-avatar/images", isAuth(), studentOnly, listDefaultAvatarImages);
router.delete("/:profile_id", isAuth(), studentOnly, deleteProfile);

// OTP related routes
router.get("/mail-otp/:profile_id", isAuth(), studentOnly, pinLimiter, sendMailOTP);
router.post(
  "/verify-mail-otp/:profile_id",
  isAuth(), studentOnly, pinLimiter,
  Validation(validateBody.multiProfile.verify_otp),
  verifyMailOTP,
);

export default router;
