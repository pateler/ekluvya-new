// new file (F2). Streaks, daily goal and badges.
import { handle } from "../lib/featureHandler.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import { getMe, setDailyGoal } from "../services/gamificationService.js";
import { badgeList } from "../services/myLearning/badgeService.js";

export const me = handle(async (req) => ({ data: await getMe(ownerFilter(req)) }));

export const updateGoal = handle(async (req) => ({
  message: "Daily goal updated",
  data: await setDailyGoal(ownerFilter(req), req.body.daily_goal_minutes),
}));

// MIGRATION-NOTE: My Learning B4 adds category / remaining / percent / unit and the derived chapter + planner
// badges (MY-LEARNING-API.md §4). Every old field and the { badges } wrapper are unchanged.
export const badges = handle(async (req) => ({ data: { badges: await badgeList(ownerFilter(req)) } }));
