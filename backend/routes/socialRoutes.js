// new file (F9). server.js mounts these three routers:
//   /api/groups       GET / · POST / { name, class_slug } · POST /join { invite_code } · GET /:id · POST /:id/leave
//   /api/duels        GET / · POST / { opponent_id, group_id, chapter_slug, score } · POST /:id/answer { score }
//   /api/leaderboard  GET /?scope= · PUT /opt-in { opt_in, scope? }
import express from "express";
import { z } from "zod";
import { learnerAuth } from "../middleware/anyAuth.js";
import { studentOnlyStrict } from "../middleware/rbac.js";
import { writeLimiter } from "../middleware/rateLimiters.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { idParams, objectId, pageQuery } from "../lib/featureSchemas.js";
import * as c from "../controllers/socialController.js";

const score = z.coerce.number().min(0).max(100);
const scope = z.string().trim().regex(/^[\w-]{1,60}$/).default("global");

export const groupRouter = express.Router();
groupRouter.use(learnerAuth, studentOnlyStrict);
groupRouter.get("/", validateLegacy({ query: pageQuery }), c.myGroups);
groupRouter.post(
  "/",
  writeLimiter,
  validateLegacy({ body: z.object({ name: z.string().trim().min(3).max(60), class_slug: z.string().trim().min(1).max(60).default("general") }) }),
  c.createGroup,
);
groupRouter.post("/join", writeLimiter, validateLegacy({ body: z.object({ invite_code: z.string().trim().regex(/^[A-Za-z0-9]{6,8}$/) }) }), c.joinGroup);
groupRouter.get("/:id", validateLegacy({ params: idParams("id") }), c.getGroup);
groupRouter.post("/:id/leave", writeLimiter, validateLegacy({ params: idParams("id") }), c.leaveGroup);

export const duelRouter = express.Router();
duelRouter.use(learnerAuth, studentOnlyStrict);
duelRouter.get("/", validateLegacy({ query: pageQuery }), c.myDuels);
duelRouter.post(
  "/",
  writeLimiter,
  validateLegacy({ body: z.object({ opponent_id: objectId, group_id: objectId, chapter_slug: z.string().trim().min(1).max(150), score }) }),
  c.createDuel,
);
duelRouter.post("/:id/answer", writeLimiter, validateLegacy({ params: idParams("id"), body: z.object({ score }) }), c.answerDuel);

export const leaderboardRouter = express.Router();
leaderboardRouter.use(learnerAuth, studentOnlyStrict);
leaderboardRouter.get("/", validateLegacy({ query: z.object({ scope, limit: z.coerce.number().int().min(1).max(100).optional() }) }), c.leaderboard);
leaderboardRouter.put("/opt-in", writeLimiter, validateLegacy({ body: z.object({ opt_in: z.boolean(), scope: scope.optional() }) }), c.optIn);
