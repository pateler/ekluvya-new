// new file (F9). Study groups, duels and the opt-in leaderboard.
//   Groups: mirrored StudyGroup (studygroups); memberIds are user ids (per account, A13), invite
//           codes are random 8-char codes; at most maxMembers (default 30) members.
//   Duels:  mirrored FriendChallenge (friendchallenges); the opponent must share a group with the
//           challenger (children only duel people they already study with); expire after 7 days.
//   Leaderboard: LeaderboardOptIn per profile, off by default; shows display names (first name
//           only) and XP from LearnerStat. Nobody appears without opting in.
import crypto from "crypto";
import mongoose from "mongoose";
import LeaderboardOptIn from "../models/LeaderboardOptIn.js";
import LearnerStat from "../models/LearnerStat.js";
import User from "../models/User.js";
import { FriendChallenge, StudyGroup } from "../models/Learning.js";
import { httpError } from "../lib/featureHandler.js";
import { moderateText } from "./moderationService.js";

const { ObjectId } = mongoose.Types;
const DEFAULT_MAX_MEMBERS = 30;
const DUEL_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const firstName = (u) => (u?.first_name || String(u?.name || "").split(" ")[0] || "Learner").trim().slice(0, 30);
const inviteCode = () => crypto.randomBytes(6).toString("base64url").replace(/[-_]/g, "").slice(0, 8).toUpperCase().padEnd(8, "X");

const groupView = (g, me, names = new Map()) => ({
  id: String(g._id),
  name: g.name,
  class_slug: g.classSlug,
  invite_code: String(g.ownerId) === String(me) ? g.inviteCode : undefined,
  is_owner: String(g.ownerId) === String(me),
  member_count: g.memberIds?.length || 0,
  members: names.size ? g.memberIds.map((id) => ({ id: String(id), name: names.get(String(id)) || "Learner" })) : undefined,
  created_at: g.createdAt,
});

export async function listMyGroups(userId, { skip = 0, limit = 20 }) {
  const filter = { memberIds: userId, isArchived: { $ne: true } };
  const [items, total] = await Promise.all([
    StudyGroup.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
    StudyGroup.countDocuments(filter),
  ]);
  return { total, items: items.map((g) => groupView(g, userId)) };
}

export async function createGroup(userId, { name, class_slug }) {
  if (moderateText(name).status !== "approved") throw httpError("Please choose a different group name.");
  for (let i = 0; i < 3; i += 1) {
    try {
      const group = await StudyGroup.create({
        name,
        classSlug: class_slug,
        inviteCode: inviteCode(),
        memberIds: [userId],
        ownerId: userId,
        maxMembers: DEFAULT_MAX_MEMBERS,
      });
      return groupView(group.toObject(), userId);
    } catch (error) {
      if (error?.code !== 11000) throw error; // invite code collision: try another
    }
  }
  throw httpError("Could not create the group, please try again.", 503);
}

export async function joinGroup(userId, code) {
  const group = await StudyGroup.findOneAndUpdate(
    {
      inviteCode: code.toUpperCase(),
      isArchived: { $ne: true },
      memberIds: { $ne: userId },
      $expr: { $lt: [{ $size: { $ifNull: ["$memberIds", []] } }, { $ifNull: ["$maxMembers", DEFAULT_MAX_MEMBERS] }] },
    },
    { $addToSet: { memberIds: userId } },
    { new: true },
  ).lean();
  if (group) return groupView(group, userId);
  const existing = await StudyGroup.findOne({ inviteCode: code.toUpperCase(), isArchived: { $ne: true } }).select("memberIds").lean();
  if (!existing) throw httpError("Invite code not found", 404);
  if (existing.memberIds.some((id) => String(id) === String(userId))) throw httpError("You are already in this group", 409);
  throw httpError("This group is full", 409);
}

export async function getGroup(userId, groupId) {
  const group = await StudyGroup.findOne({ _id: groupId, memberIds: userId, isArchived: { $ne: true } }).lean();
  if (!group) throw httpError("Group not found", 404);
  const users = await User.find({ _id: { $in: group.memberIds } }).select("first_name name").lean();
  return groupView(group, userId, new Map(users.map((u) => [String(u._id), firstName(u)])));
}

export async function leaveGroup(userId, groupId) {
  const group = await StudyGroup.findOneAndUpdate({ _id: groupId, memberIds: userId }, { $pull: { memberIds: userId } }, { new: true }).lean();
  if (!group) throw httpError("Group not found", 404);
  // The last member leaving archives the group.
  if (!group.memberIds.length) await StudyGroup.updateOne({ _id: group._id }, { $set: { isArchived: true } });
  return { group_id: String(groupId), left: true };
}

// Duels ---------------------------------------------------------------------------------

const duelView = (d, me) => ({
  id: String(d._id),
  chapter_slug: d.chapterSlug,
  status: d.status,
  i_am_challenger: String(d.challengerId) === String(me),
  my_score: String(d.challengerId) === String(me) ? d.challengerScore : d.opponentScore,
  their_score: d.status === "completed" ? (String(d.challengerId) === String(me) ? d.opponentScore : d.challengerScore) : null,
  winner: d.winnerId ? (String(d.winnerId) === String(me) ? "me" : "them") : d.status === "completed" ? "draw" : null,
  expires_at: d.expiresAt || null,
  created_at: d.createdAt,
});

export async function createDuel(userId, { opponent_id, group_id, chapter_slug, score }) {
  if (String(opponent_id) === String(userId)) throw httpError("You cannot challenge yourself");
  const shared = await StudyGroup.exists({ _id: group_id, memberIds: { $all: [userId, new ObjectId(String(opponent_id))] }, isArchived: { $ne: true } });
  if (!shared) throw httpError("You can only challenge members of your study group", 403);
  const duel = await FriendChallenge.create({
    challengerId: userId,
    opponentId: opponent_id,
    groupId: group_id,
    chapterSlug: chapter_slug,
    challengerScore: score,
    status: "pending",
    expiresAt: new Date(Date.now() + DUEL_TTL_MS),
  });
  return duelView(duel.toObject(), userId);
}

export async function answerDuel(userId, duelId, score) {
  const pending = await FriendChallenge.findOne({ _id: duelId, opponentId: userId, status: "pending", expiresAt: { $gt: new Date() } }).lean();
  if (!pending) throw httpError("Duel not found or already finished", 404);
  const winnerId = score > pending.challengerScore ? userId : score < pending.challengerScore ? pending.challengerId : undefined;
  const duel = await FriendChallenge.findOneAndUpdate(
    { _id: duelId, status: "pending" },
    { $set: { opponentScore: score, status: "completed", completedAt: new Date(), ...(winnerId ? { winnerId } : {}) } },
    { new: true },
  ).lean();
  if (!duel) throw httpError("Duel already finished", 409);
  return duelView(duel, userId);
}

export async function listDuels(userId, { skip = 0, limit = 20 }) {
  const filter = { $or: [{ challengerId: userId }, { opponentId: userId }] };
  const [items, total] = await Promise.all([
    FriendChallenge.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    FriendChallenge.countDocuments(filter),
  ]);
  return { total, items: items.map((d) => duelView(d, userId)) };
}

// Leaderboard ---------------------------------------------------------------------------

export async function setOptIn(owner, user, { opt_in, scope }) {
  const doc = await LeaderboardOptIn.findOneAndUpdate(
    owner,
    {
      $set: {
        ...owner,
        opted_in: opt_in,
        scope: scope || "global",
        display_name: firstName(user),
        ...(opt_in ? { opted_in_at: new Date() } : {}),
      },
    },
    { upsert: true, new: true },
  ).lean();
  return { opted_in: doc.opted_in, scope: doc.scope, display_name: doc.display_name };
}

export async function getLeaderboard(owner, { scope = "global", limit = 20 }) {
  const optIns = await LeaderboardOptIn.find({ opted_in: true, scope }).select("user_id profile_id display_name").limit(2000).lean();
  if (!optIns.length) return { scope, items: [], me: null };
  const stats = await LearnerStat.find({ $or: optIns.map((o) => ({ user_id: o.user_id, profile_id: o.profile_id })) })
    .select("user_id profile_id xp current_streak")
    .lean();
  const key = (r) => `${r.user_id}:${r.profile_id || ""}`;
  const statMap = new Map(stats.map((s) => [key(s), s]));
  const ranked = optIns
    .map((o) => ({ key: key(o), name: o.display_name || "Learner", xp: statMap.get(key(o))?.xp || 0, streak: statMap.get(key(o))?.current_streak || 0 }))
    .sort((a, b) => b.xp - a.xp)
    .map((r, i) => ({ ...r, rank: i + 1 }));
  const meKey = key(owner);
  const me = ranked.find((r) => r.key === meKey) || null;
  const strip = ({ key: _key, ...rest }) => rest;
  return { scope, items: ranked.slice(0, limit).map(strip), me: me && strip(me) };
}
