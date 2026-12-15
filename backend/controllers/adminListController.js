// admin list endpoints the new admin console needs (frontend-handoff §3 ⚠️ rows).
// All behind protect + authorize("admin"). Lists paginate (?page=&limit=, limit ≤ 100) and mask phone and
// e-mail (lib/mask.js). Envelope: { success, data: { items, pagination } } like the other role routes.
import mongoose from "mongoose";
import User from "../models/User.js";
import UserDevice from "../models/UserDevice.js";
import Coupon from "../models/Coupons.js";
import { ROLES, normalizeRole, isValidRole, getUserRole } from "../lib/roles.js";
import { toAppRole } from "../lib/appRoles.js";
import { maskEmail, maskPhone } from "../lib/mask.js";

const paging = (query) => {
  const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 20, 1), 100);
  return { page, limit, skip: (page - 1) * limit };
};
const meta = ({ page, limit }, total) => ({ page, limit, total, pages: Math.max(Math.ceil(total / limit), 1) });
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const fail = (res, status, message) => res.status(status).json({ success: false, message });

// GET /api/user/all?page=&limit=&role=&q=
export const listUsers = async (req, res) => {
  try {
    const p = paging(req.query);
    const and = [];
    if (req.query.role) {
      if (!isValidRole(req.query.role)) return fail(res, 422, "Unknown role");
      const role = normalizeRole(req.query.role);
      // Accounts without a role are students (lib/roles.js).
      and.push(role === "student" ? { $or: [{ role: "student" }, { role: { $exists: false } }, { role: null }] } : { role });
    }
    if (req.query.q) {
      const rx = new RegExp(escapeRegex(String(req.query.q).slice(0, 60)), "i");
      and.push({ $or: [{ name: rx }, { first_name: rx }, { last_name: rx }, { email: rx }, { phone: rx }] });
    }
    const filter = and.length ? { $and: and } : {};
    const users = mongoose.connection.collection("users");
    const [rows, total] = await Promise.all([
      users
        .find(filter, { projection: { name: 1, first_name: 1, last_name: 1, phone: 1, email: 1, role: 1, is_active: 1, is_archived: 1, created_at: 1, createdAt: 1 } })
        .sort({ _id: -1 })
        .skip(p.skip)
        .limit(p.limit)
        .toArray(),
      users.countDocuments(filter),
    ]);
    const items = rows.map((u) => ({
      id: String(u._id),
      name: u.name || [u.first_name, u.last_name].filter(Boolean).join(" ") || "",
      phone: maskPhone(u.phone),
      email: maskEmail(u.email),
      role: toAppRole(getUserRole(u)),
      status: u.is_archived === 1 || u.is_archived === true ? "deleted" : u.is_active === 0 || u.is_active === false ? "inactive" : "active",
      created_at: u.created_at || u.createdAt || u._id.getTimestamp(),
    }));
    return res.json({ success: true, data: { items, pagination: meta(p, total) } });
  } catch (error) {
    console.error("listUsers:", error.message);
    return fail(res, 500, "Unable to load users");
  }
};

// PUT /api/user/:id/role { role }  (app or stored spelling). The user's sessions end: tokens carry the old role.
export const setUserRole = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return fail(res, 422, "Invalid user id");
    if (!isValidRole(req.body?.role)) return fail(res, 422, `role must be one of ${ROLES.join(", ")}`);
    if (String(req.user._id) === id) return fail(res, 409, "You cannot change your own role");
    const role = normalizeRole(req.body.role);
    const _id = new mongoose.Types.ObjectId(id);
    const result = await mongoose.connection
      .collection("users")
      .updateOne({ _id }, { $set: { role, v1SessionIds: [], refreshTokenHashes: [], updated_at: new Date() } });
    if (!result.matchedCount) return fail(res, 404, "User not found");
    await UserDevice.updateMany({ user_id: _id, is_active: true }, { $set: { is_active: false, logout_reason: "role_changed", logged_out_at: new Date() } });
    console.log(`[admin] role of ${id} set to ${role} by ${req.user._id}`);
    return res.json({ success: true, data: { ok: true, id, role: toAppRole(role) } });
  } catch (error) {
    console.error("setUserRole:", error.message);
    return fail(res, 500, "Unable to change the role");
  }
};

// GET /api/coupons/all?page=&limit=  The old site's coupons (admin list).
export const listAllCoupons = async (req, res) => {
  try {
    const p = paging(req.query);
    const now = new Date();
    const legacy = await Coupon.find({ is_archived: { $ne: true } }).sort({ created_at: -1 }).limit(500).lean();
    const all = legacy.map((c) => ({
      id: String(c._id),
      source: "legacy",
      code: c.coupon_text || c.coupon_code,
      percent: c.offer_type === 2 ? c.offer_percentage ?? null : null,
      flat_inr: c.offer_type === 1 ? c.offer_amount ?? null : null,
      uses: null,
      max_uses: c.coupon_usage_limit ?? null,
      expires_at: c.validity_period?.end || null,
      active: Boolean(c.is_active && c.status) && (!c.validity_period?.end || new Date(c.validity_period.end) > now),
    }));
    return res.json({ success: true, data: { items: all.slice(p.skip, p.skip + p.limit), pagination: meta(p, all.length) } });
  } catch (error) {
    console.error("listAllCoupons:", error.message);
    return fail(res, 500, "Unable to load coupons");
  }
};

