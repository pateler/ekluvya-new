// new file (F13). Study planner.
import { handle } from "../lib/featureHandler.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import { generatePlan, getPlan, setTaskCompleted } from "../services/plannerService.js";

export const current = handle(async (req) => ({ data: { plan: await getPlan(ownerFilter(req)) } }));
export const generate = handle(async (req) => ({ message: "Study plan ready", data: { plan: await generatePlan(ownerFilter(req), req.body) } }));
export const updateTask = handle(async (req) => ({
  message: "Task updated",
  data: { plan: await setTaskCompleted(ownerFilter(req), req.params.index, req.body.completed) },
}));
