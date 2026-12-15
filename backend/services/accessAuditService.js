// Writes AccessAudit rows. Never throws into a request and never stores PII (the IP is hashed).
import crypto from "node:crypto";
import AccessAudit from "../models/AccessAudit.js";

const salt = () => process.env.AUDIT_IP_SALT || process.env.JWT_SECRET || "audit";
export const hashIp = (ip) => (ip ? crypto.createHash("sha256").update(`${salt()}|${ip}`).digest("hex").slice(0, 32) : null);

export async function audit(req, { targetType, targetId, action }) {
  try {
    await AccessAudit.create({
      actorId: req.user._id,
      role: req.user.role || "student",
      targetType,
      targetId: String(targetId),
      action,
      ipHash: hashIp(req.ip),
    });
  } catch (error) {
    console.warn("[audit] write failed:", error.message);
  }
}
