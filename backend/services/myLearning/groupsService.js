// new file. Study groups for My Learning (MY-LEARNING-API.md §5). Reads the F9 StudyGroup documents; create and join
// reuse the F9 service after a DPDP consent check. Privacy:
//   - members are shown as "First L" with an opaque memberRef (HMAC of group + user), never a raw user id;
//   - the group leaderboard lists only members who opted in to the F9 leaderboard (LeaderboardOptIn.opted_in);
//   - the invite code is shown to the group owner only (as F9 does).
import crypto from "crypto";
import mongoose from "mongoose";
import GroupReport from "../../models/GroupReport.js";
import LeaderboardOptIn from "../../models/LeaderboardOptIn.js";
import LearnerStat from "../../models/LearnerStat.js";
import User from "../../models/User.js";
import { StudyGroup } from "../../models/Learning.js";
import { httpError } from "../../lib/featureHandler.js";
import { createGroup, joinGroup } from "../socialService.js";

const oid = (v) => new mongoose.Types.ObjectId(String(v));
const ADULT_AGE = 18;
const REF_SECRET = () => process.env.MEMBER_REF_SECRET || process.env.JWT_SECRET || "ek-member-ref";

export const memberRef = (groupId, userId) => crypto.createHmac("sha256", REF_SECRET()).update(`${groupId}:${userId}`).digest("hex").slice(0, 20);

/** "Priya M": first name + last initial; falls back to the first word of name, then "Learner". */
export function displayName(u) {
  const words = String(u?.name || "").trim().split(/\s+/).filter(Boolean);
  const first = String(u?.first_name || words[0] || "").trim();
  const last = String(u?.last_name || (u?.first_name ? "" : words[1]) || "").trim();
  if (!first) return "Learner";
  return `${first.slice(0, 30)}${last ? ` ${last[0].toUpperCase()}` : ""}`;
}

/** Pure: true when the account belongs to a minor. Unknown age counts as a minor. */
export function isMinor(user, now = new Date()) {
  const dob = user?.dob ? new Date(user.dob) : null;
  if (dob && !Number.isNaN(dob.getTime())) {
    const adult = new Date(dob);
    adult.setFullYear(adult.getFullYear() + ADULT_AGE);
    return adult > now;
  }
  // No date of birth: a school class (1-12) means a minor, and an unknown age is treated as a minor too.
  return true;
}

const hasConsent = (user) => Boolean(user?.dpdp_consent && (user.dpdp_consent === true || user.dpdp_consent.given === true || user.dpdp_consent.at));

/** Pure: consent is required when the student is a minor without DPDP guardian consent. */
export const consentRequired = (user, now = new Date()) => !hasConsent(user) && isMinor(user, now);

// users.dpdp_consent is not in the User schema, so it is read from the raw document.
const consentUser = (userId) => User.collection.findOne({ _id: oid(userId) }, { projection: { dob: 1, class: 1, dpdp_consent: 1 } });

const consentError = () => Object.assign(httpError("A parent or guardian needs to give consent before you can use study groups.", 403), { code: "consent_required" });

async function assertConsent(userId) {
  if (consentRequired(await consentUser(userId))) throw consentError();
}

const memberGroup = async (userId, groupId) => {
  const g = await StudyGroup.findOne({ _id: groupId, memberIds: oid(userId), isArchived: { $ne: true } }).lean();
  if (!g) throw httpError("Group not found", 404);
  return g;
};

const isOwner = (g, userId) => String(g.ownerId) === String(userId);

export async function listGroups(userId, { skip = 0, limit = 20 }) {
  const filter = { memberIds: oid(userId), isArchived: { $ne: true } };
  const [rows, total] = await Promise.all([
    StudyGroup.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).select("name classSlug inviteCode memberIds ownerId createdAt").lean(),
    StudyGroup.countDocuments(filter),
  ]);
  return {
    total,
    items: rows.map((g) => ({
      id: String(g._id),
      name: g.name,
      classSlug: g.classSlug || null,
      inviteCode: isOwner(g, userId) ? g.inviteCode : null,
      memberCount: g.memberIds?.length || 0,
      isOwner: isOwner(g, userId),
      createdAt: g.createdAt || null,
    })),
  };
}

export async function getGroupDetail(owner, groupId) {
  const userId = owner.user_id;
  const g = await memberGroup(userId, groupId);
  const ids = g.memberIds || [];
  const [users, optIns, me] = await Promise.all([
    User.find({ _id: { $in: ids } }).select("first_name last_name name").lean(),
    LeaderboardOptIn.find({ user_id: { $in: ids }, opted_in: true }).select("user_id profile_id").lean(),
    consentUser(userId),
  ]);
  const names = new Map(users.map((u) => [String(u._id), displayName(u)]));
  const members = ids
    .map((id) => ({ memberRef: memberRef(g._id, id), displayName: names.get(String(id)) || "Learner", you: String(id) === String(userId) }))
    .sort((a, b) => Number(b.you) - Number(a.you) || a.displayName.localeCompare(b.displayName));
  // One row per opted-in member: the opted-in profile with the most XP.
  const stats = optIns.length ? await LearnerStat.find({ $or: optIns.map((o) => ({ user_id: o.user_id, profile_id: o.profile_id })) }).select("user_id xp").lean() : [];
  const xpByUser = new Map();
  for (const o of optIns) xpByUser.set(String(o.user_id), Math.max(xpByUser.get(String(o.user_id)) ?? 0, 0));
  for (const s of stats) xpByUser.set(String(s.user_id), Math.max(xpByUser.get(String(s.user_id)) ?? 0, s.xp || 0));
  const leaderboard = [...xpByUser]
    .map(([id, xp]) => ({ memberRef: memberRef(g._id, id), displayName: names.get(id) || "Learner", xp }))
    .sort((a, b) => b.xp - a.xp || a.displayName.localeCompare(b.displayName))
    .map((r, i) => ({ ...r, rank: i + 1 }));
  const code = isOwner(g, userId) ? g.inviteCode : null;
  return {
    id: String(g._id),
    name: g.name,
    classSlug: g.classSlug || null,
    inviteCode: code,
    shareUrl: code ? `/my-learning/groups?join=${encodeURIComponent(code)}` : null, // relative: the page adds its origin
    isOwner: isOwner(g, userId),
    members,
    leaderboard,
    youOptedIn: optIns.some((o) => String(o.user_id) === String(userId) && String(o.profile_id || "") === String(owner.profile_id || "")),
    consentRequired: consentRequired(me),
  };
}

export async function createMyGroup(userId, body) {
  await assertConsent(userId);
  const g = await createGroup(userId, body);
  return { id: g.id, name: g.name, inviteCode: g.invite_code ?? null };
}

export async function joinMyGroup(userId, inviteCode) {
  await assertConsent(userId);
  const g = await joinGroup(userId, inviteCode);
  return { id: g.id, name: g.name };
}

export async function reportGroup(owner, groupId, { memberRef: ref, reason, note }) {
  await assertConsent(owner.user_id);
  const g = await memberGroup(owner.user_id, groupId);
  let reported = null;
  if (ref) {
    reported = (g.memberIds || []).find((id) => memberRef(g._id, id) === ref) || null;
    if (!reported) throw httpError("memberRef is not a member of this group", 422);
    if (String(reported) === String(owner.user_id)) throw httpError("memberRef: you cannot report yourself", 422);
  }
  await GroupReport.create({ group_id: g._id, reporter_user_id: oid(owner.user_id), reporter_profile_id: owner.profile_id ? oid(owner.profile_id) : null, reported_user_id: reported, reason, note: note || "" });
  return { reported: true };
}
