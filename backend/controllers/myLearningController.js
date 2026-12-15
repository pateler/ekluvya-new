// new file. My Learning (MY-LEARNING-API.md). Owner = signed-in student + active profile (learnerAuth).
import { handle } from "../lib/featureHandler.js";
import { pageMeta, pageParams } from "../lib/queryUtils.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import { getChapters, getOverview, setGoal } from "../services/myLearning/overviewService.js";
import { getList } from "../services/myLearning/listService.js";
import { sendRsp } from "../lib/response.js";
import { getBadgeSummary } from "../services/myLearning/badgeService.js";
import { createMyGroup, getGroupDetail, joinMyGroup, listGroups, reportGroup as reportGroupMember } from "../services/myLearning/groupsService.js";
import { listLive } from "../services/myLearning/liveService.js";
import { getReportSummary } from "../services/myLearning/reportsService.js";

export const overview = handle(async (req) => ({ data: await getOverview(ownerFilter(req), req.user) }));

export const goal = handle(async (req) => ({ message: "Goal saved", data: await setGoal(ownerFilter(req), req.body.videosPerDay) }));

export const chapters = handle(async (req) => {
  const paging = pageParams(req.query, { defaultLimit: 20 });
  const { total, ...rest } = await getChapters(ownerFilter(req), { ...req.query, ...paging });
  return { data: { ...rest, pagination: pageMeta(paging, total) } };
});

export const list = handle(async (req) => {
  const paging = pageParams(req.query, { defaultLimit: 20 });
  const { total, ...rest } = await getList(ownerFilter(req), { ...req.query, ...paging });
  return { data: { ...rest, pagination: pageMeta(paging, total) } };
});

// ---- B4–B7: badges, study groups, live classes, reports (MY-LEARNING-API.md §4–§7)

// Like handle(), but a consent_required 403 also carries a top-level `code` (the frontend ApiError reads it).
const withConsent = (fn) => async (req, res) => {
  try {
    const out = await fn(req);
    return sendRsp(res, 200, out?.message || "success", out?.data ?? {});
  } catch (error) {
    const status = Number(error?.statusCode);
    if (error?.code === "consent_required") {
      return res.status(403).json({ statusCode: 403, message: error.message, status: "error", response: { code: error.code }, error: true, code: error.code });
    }
    if (status >= 400 && status < 500) return sendRsp(res, status, error.message, {}, error);
    console.error(`[feature] ${req.method} ${req.baseUrl}${req.route?.path || ""}:`, error);
    return sendRsp(res, 500, "Something went wrong", {}, error);
  }
};

export const badgeSummary = handle(async (req) => ({ data: await getBadgeSummary(ownerFilter(req)) }));

export const groups = handle(async (req) => {
  const paging = pageParams(req.query, { defaultLimit: 20 });
  const { total, items } = await listGroups(req.user._id, paging);
  return { data: { items, pagination: pageMeta(paging, total) } };
});

export const group = handle(async (req) => ({ data: await getGroupDetail(ownerFilter(req), req.params.id) }));

export const createGroup = withConsent(async (req) => ({ message: "Group created", data: await createMyGroup(req.user._id, req.body) }));

export const joinGroup = withConsent(async (req) => ({ message: "Joined group", data: await joinMyGroup(req.user._id, req.body.invite_code) }));

export const reportGroup = withConsent(async (req) => ({ message: "Thanks, we will look into it", data: await reportGroupMember(ownerFilter(req), req.params.id, req.body) }));

export const live = handle(async (req) => {
  const paging = pageParams(req.query, { defaultLimit: 20 });
  const { total, items, counts } = await listLive(ownerFilter(req), { when: req.query.when, ...paging });
  return { data: { items, pagination: pageMeta(paging, total), counts } };
});

export const reports = handle(async (req) => ({ data: await getReportSummary(ownerFilter(req), { language: req.query.lang }) }));
