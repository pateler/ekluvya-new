// new file (F7). Mounted at /api/bookmarks.
//   GET  /?kind=video|chapter|note&page=&limit=
//   POST /toggle   { kind: video|chapter|note, id }
import express from "express";
import { z } from "zod";
import { learnerAuth } from "../middleware/anyAuth.js";
import { studentOnlyStrict } from "../middleware/rbac.js";
import { writeLimiter } from "../middleware/rateLimiters.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { objectId, pageQuery } from "../lib/featureSchemas.js";
import { list, toggle } from "../controllers/bookmarkController.js";

const router = express.Router();
const kind = z.enum(["video", "chapter", "note"]);

router.use(learnerAuth, studentOnlyStrict);

router.get("/", validateLegacy({ query: pageQuery.and(z.object({ kind: kind.optional() })) }), list);
router.post("/toggle", writeLimiter, validateLegacy({ body: z.object({ kind, id: objectId }) }), toggle);

export default router;
