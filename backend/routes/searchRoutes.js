// new file (F16). Mounted at /api/search.
//   GET /?q=&type=course|chapter|video&page=&limit=    (q: 2-100 chars)
import express from "express";
import { z } from "zod";
import { anyAuth } from "../middleware/anyAuth.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { pageQuery } from "../lib/featureSchemas.js";
import { searchAll } from "../controllers/searchController.js";

const router = express.Router();

router.get(
  "/",
  anyAuth,
  validateLegacy({
    query: pageQuery.and(z.object({ q: z.string().trim().min(2).max(100), type: z.enum(["course", "chapter", "video"]).optional() })),
  }),
  searchAll,
);

export default router;
