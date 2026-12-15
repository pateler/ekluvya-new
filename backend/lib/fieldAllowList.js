// Deny-by-default response filtering for the parent and teacher APIs.
// Each endpoint has a template: `true` keeps a value, an object recurses, `[template]` applies to each array item,
// `{ "*": template }` applies to every key of a map. Anything not named is dropped. Keys that must never leave
// the server are additionally removed by name at every depth (FORBIDDEN), as a second line of defence.
export const FORBIDDEN = new Set([
  "notes", "bookmarks", "chats", "tutor", "tutor_chats", "ai_chats", "doubt_drafts", "drafts",
  "phone", "mobile", "email", "address", "dob", "date_of_birth", "password", "payment", "payments", "card", "upi", "token", "otp",
]);

export function pick(value, template) {
  if (template === true) return value;
  if (Array.isArray(template)) return Array.isArray(value) ? value.map((v) => pick(v, template[0])) : [];
  if (value === null || typeof value !== "object" || Array.isArray(value)) return template && typeof template === "object" ? null : value;
  const out = {};
  if (template && template["*"] !== undefined) {
    for (const [k, v] of Object.entries(value)) if (!FORBIDDEN.has(k.toLowerCase())) out[k] = pick(v, template["*"]);
    return out;
  }
  for (const [k, t] of Object.entries(template)) {
    if (FORBIDDEN.has(k.toLowerCase()) || !(k in value)) continue;
    out[k] = pick(value[k], t);
  }
  return out;
}

/** Applies a named template; throws on an unknown name (a programming error). */
export const allowList = (templates) => (name, data) => {
  if (!templates[name]) throw new Error(`fieldAllowList: no template "${name}"`);
  return pick(data, templates[name]);
};

/** Finds forbidden keys anywhere in a value (used by tests and the allow-list middleware's dev assertion). */
export function findForbidden(value, path = "") {
  const hits = [];
  if (Array.isArray(value)) value.forEach((v, i) => hits.push(...findForbidden(v, `${path}[${i}]`)));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) {
    if (FORBIDDEN.has(k.toLowerCase())) hits.push(`${path}.${k}`);
    hits.push(...findForbidden(v, `${path}.${k}`));
  }
  return hits;
}
