// new file (F9). Study groups, duels, leaderboard.
import { handle } from "../lib/featureHandler.js";
import { pageMeta, pageParams } from "../lib/queryUtils.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import * as social from "../services/socialService.js";

const paged = (fn) =>
  handle(async (req) => {
    const paging = pageParams(req.query);
    const { items, total } = await fn(req.user._id, paging);
    return { data: { items, pagination: pageMeta(paging, total) } };
  });

export const myGroups = paged(social.listMyGroups);
export const createGroup = handle(async (req) => ({ message: "Group created", data: await social.createGroup(req.user._id, req.body) }));
export const joinGroup = handle(async (req) => ({ message: "Joined group", data: await social.joinGroup(req.user._id, req.body.invite_code) }));
export const getGroup = handle(async (req) => ({ data: await social.getGroup(req.user._id, req.params.id) }));
export const leaveGroup = handle(async (req) => ({ message: "Left group", data: await social.leaveGroup(req.user._id, req.params.id) }));

export const myDuels = paged(social.listDuels);
export const createDuel = handle(async (req) => ({ message: "Challenge sent", data: await social.createDuel(req.user._id, req.body) }));
export const answerDuel = handle(async (req) => ({ message: "Duel finished", data: await social.answerDuel(req.user._id, req.params.id, req.body.score) }));

export const leaderboard = handle(async (req) => ({
  data: await social.getLeaderboard(ownerFilter(req), { scope: req.query.scope, limit: Number(req.query.limit) || 20 }),
}));
export const optIn = handle(async (req) => ({ message: "Leaderboard preference saved", data: await social.setOptIn(ownerFilter(req), req.user, req.body) }));
