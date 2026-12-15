// new file. Drops object keys that start with "$" from JSON / form
// bodies before any route sees them, so `{ "email": { "$ne": null } }` style operator injection
// cannot reach a Mongo query. (express-mongo-sanitize does not work with Express 5's read-only
// req.query; query strings are handled by lib/queryUtils.str / zod on the new routes.)
// Strings, numbers and arrays are untouched. SANITIZE_BODY=false switches it off.
const clean = (value, depth = 0) => {
  if (depth > 20 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => clean(item, depth + 1));
  if (Buffer.isBuffer(value) || value instanceof Date) return value;
  for (const key of Object.keys(value)) {
    if (key.startsWith("$")) delete value[key];
    else value[key] = clean(value[key], depth + 1);
  }
  return value;
};

export const sanitizeBody = (req, _res, next) => {
  if (String(process.env.SANITIZE_BODY || "true").toLowerCase() !== "false" && req.body && typeof req.body === "object") {
    clean(req.body);
  }
  next();
};

export { clean as stripOperatorKeys };
