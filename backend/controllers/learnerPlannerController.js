// new file. My Learning study planner (MY-LEARNING-API.md §3). Owner = signed-in student + active profile.
import { handle } from "../lib/featureHandler.js";
import { pageMeta, pageParams } from "../lib/queryUtils.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import * as svc from "../services/planner/plannerService.js";

const subjectList = (v) => (v ? String(v).split(",").map((s) => s.trim()).filter(Boolean) : undefined);

export const options = handle(async (req) => ({ data: await svc.getOptions({ ...req.query, subjectRefs: subjectList(req.query.subjectRefs) }) }));
export const preview = handle(async (req) => ({ data: await svc.preview(ownerFilter(req), req.body) }));
export const create = handle(async (req) => {
  const { name, ...input } = req.body;
  return { message: "Plan created", data: await svc.createPlan(ownerFilter(req), input, name) };
});
export const list = handle(async (req) => {
  const paging = pageParams(req.query, { defaultLimit: 20 });
  const { items, total } = await svc.listPlans(ownerFilter(req), paging);
  return { data: { items, pagination: pageMeta(paging, total) } };
});
export const get = handle(async (req) => ({ data: await svc.getPlan(ownerFilter(req), req.params.id, req.query.week) }));
export const update = handle(async (req) => ({ message: "Plan saved", data: await svc.updatePlan(ownerFilter(req), req.params.id, req.body) }));
export const primary = handle(async (req) => ({ message: "Primary plan set", data: await svc.setPrimary(ownerFilter(req), req.params.id) }));
export const pause = handle(async (req) => ({ message: "Plan paused", data: await svc.setPaused(ownerFilter(req), req.params.id, true) }));
export const resume = handle(async (req) => ({ message: "Plan resumed", data: await svc.setPaused(ownerFilter(req), req.params.id, false) }));
export const duplicate = handle(async (req) => ({ message: "Plan copied", data: await svc.duplicatePlan(ownerFilter(req), req.params.id) }));
export const reschedule = handle(async (req) => ({ message: "Missed work moved forward", data: await svc.reschedulePlan(ownerFilter(req), req.params.id) }));
export const remove = handle(async (req) => ({ message: "Plan deleted", data: await svc.deletePlan(ownerFilter(req), req.params.id) }));
export const complete = handle(async (req) => ({
  data: await svc.completeItem(ownerFilter(req), req.params.id, req.params.sessionId, req.params.itemId),
}));
