// new file (F11). Mounted at /api/weak-topics.
//   GET /me   ?page=&limit=   weakest topics first, with a video to re-watch when known
import express from "express";
import { learnerAuth } from "../middleware/anyAuth.js";
import { studentOnlyStrict } from "../middleware/rbac.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { pageQuery } from "../lib/featureSchemas.js";
import { me } from "../controllers/weakTopicController.js";

const router = express.Router();

router.get("/me", learnerAuth, studentOnlyStrict, validateLegacy({ query: pageQuery }), me);

export default router;
