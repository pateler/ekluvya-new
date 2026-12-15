// new file (F3). Study reminder preferences and in-app reminders.
import { handle } from "../lib/featureHandler.js";
import { pageMeta, pageParams } from "../lib/queryUtils.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import { getPreferences, listInbox, updatePreferences } from "../services/reminderService.js";

export const getPrefs = handle(async (req) => ({ data: await getPreferences(ownerFilter(req)) }));

export const updatePrefs = handle(async (req) => ({
  message: "Reminder preferences saved",
  data: await updatePreferences(ownerFilter(req), req.body, `${req.authSource || "api"}:${req.ip}`),
}));

export const inbox = handle(async (req) => {
  const paging = pageParams(req.query);
  const { items, total } = await listInbox(ownerFilter(req), paging);
  return { data: { items, pagination: pageMeta(paging, total) } };
});
