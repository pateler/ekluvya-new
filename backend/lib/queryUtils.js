// new file. Small helpers for query strings on new and /api/v1 routes.
//   str          - a query value as a plain string, or undefined. Blocks `?class[$ne]=x` style
//                  operator injection, since Express parses such keys into objects.
//   escapeRegex  - user text inside $regex is matched literally (no ReDoS / pattern injection).
//   pageParams   - ?page=&limit= -> { page, limit, skip }, limit capped (default 20, max 100).
//   pageMeta     - pagination block returned next to list results.
export const str = (value, maxLength = 200) =>
  typeof value === "string" && value.length > 0 ? value.slice(0, maxLength) : undefined;

export const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const containsRegex = (text) => ({ $regex: escapeRegex(String(text).slice(0, 100)), $options: "i" });

export function pageParams(query = {}, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, Number.parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

export const pageMeta = ({ page, limit }, total) => ({
  page,
  limit,
  total,
  total_pages: Math.ceil(total / limit),
});
