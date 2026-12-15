// In-app inbox (header bell) for every role. Producers call notify(); external channels (email/WhatsApp) go through
// the existing mocked services elsewhere. Titles/bodies are translation KEYS plus params (no prose, no PII beyond first names).
import Notification from "../models/Notification.js";

export const TYPES = ["digest_ready", "doubt_answered", "doubt_verified", "live_reminder", "child_linked", "child_unlinked", "export_ready"];

export async function notify(userId, { type, params = {}, link = null }) {
  if (!TYPES.includes(type)) throw new Error(`unknown notification type ${type}`);
  try {
    return await Notification.create({ userId, type, titleKey: `notif.${type}.title`, bodyKey: `notif.${type}.body`, params, link });
  } catch (error) {
    console.warn("[notify] failed:", error.message);
    return null;
  }
}

const view = (n) => ({ id: String(n._id), type: n.type, title_key: n.titleKey, body_key: n.bodyKey, params: n.params ?? {}, link: n.link, read: Boolean(n.readAt), created_at: n.createdAt });

export async function listInbox(userId, { unread = false, page = 1, limit = 20 }) {
  const filter = { userId, ...(unread ? { readAt: null } : {}) };
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId, readAt: null }),
  ]);
  return { items: items.map(view), total, unread: unreadCount, page, limit };
}

export async function markRead(userId, { ids, all }) {
  const filter = { userId, readAt: null, ...(all ? {} : { _id: { $in: ids } }) };
  const r = await Notification.updateMany(filter, { $set: { readAt: new Date() } });
  return { updated: r.modifiedCount, unread: await Notification.countDocuments({ userId, readAt: null }) };
}
