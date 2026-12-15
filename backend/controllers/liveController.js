// new file (F17). Live doubt sessions.
import { handle } from "../lib/featureHandler.js";
import { pageMeta, pageParams } from "../lib/queryUtils.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import { getUserRole } from "../lib/roles.js";
import * as live from "../services/liveService.js";

const paged = (fn) =>
  handle(async (req) => {
    const paging = pageParams(req.query);
    const { items, total } = await fn(ownerFilter(req), paging);
    return { data: { items, pagination: pageMeta(paging, total) } };
  });

export const list = paged(live.listSessions);
export const mine = paged(live.mySessions);
export const register = handle(async (req) => ({ message: "Registered", data: await live.register(ownerFilter(req), req.params.id) }));
export const cancel = handle(async (req) => ({ message: "Registration cancelled", data: await live.cancel(ownerFilter(req), req.params.id) }));
export const create = handle(async (req) => ({ message: "Session created", data: await live.createSession(req.user._id, req.body) }));
export const cancelSession = handle(async (req) => ({ message: "Session cancelled", data: await live.cancelSession(req.params.id, getUserRole(req.user) === "teacher" ? req.user._id : null) }));
