/**
 * Structural contract check: every key the UI reads from a fixture (the shape the screens were built on)
 * must also be present in the real response. Arrays and pages compare their first element.
 * Returns the missing key paths; [] means the shapes agree (or the real list was empty: see `empty`).
 */
const first = (v: unknown): unknown => {
  if (Array.isArray(v)) return v[0];
  if (v && typeof v === 'object' && Array.isArray((v as { items?: unknown }).items)) return (v as { items: unknown[] }).items[0];
  return v;
};

export function missingKeys(real: unknown, expected: unknown, path = '', depth = 0): string[] {
  const r = first(real);
  const e = first(expected);
  // Plain values and arrays of values (chart series) have no keys to compare.
  if (e === null || typeof e !== 'object' || Array.isArray(e) || r === undefined) return [];
  if (r === null || typeof r !== 'object') return [path || '(root)'];
  const out: string[] = [];
  for (const [k, v] of Object.entries(e)) {
    if (v === undefined) continue;
    const here = path ? `${path}.${k}` : k;
    if (!(k in r)) out.push(here);
    else if (depth < 2 && v && typeof v === 'object') out.push(...missingKeys((r as Record<string, unknown>)[k], v, here, depth + 1));
  }
  return out;
}

export const empty = (v: unknown) => first(v) === undefined;
