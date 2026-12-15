// new file (audit phase 4). Lockout for the staff login: 5 failures within 15 minutes for one username from
// one IP lock that pair for 15 minutes. Unknown usernames are counted the same way, so the answer never
// tells whether an account exists.
// shortcut: in-memory, per process (like the other limiters in routes/authRoutes.js); use a shared store
// if the API runs on more than one instance.
export const MAX_FAILURES = 5;
export const WINDOW_MS = 15 * 60 * 1000;
export const LOCK_MS = 15 * 60 * 1000;

const entries = new Map(); // key -> { failures: number[], lockedUntil: number }

const keyOf = (username, ip) => `${username}|${ip || "?"}`;

function prune(now) {
  if (entries.size < 5000) return;
  for (const [key, e] of entries) if (e.lockedUntil < now && !e.failures.some((t) => now - t < WINDOW_MS)) entries.delete(key);
}

/** Seconds until the pair is unlocked, or 0. */
export function lockedFor(username, ip, now = Date.now()) {
  const e = entries.get(keyOf(username, ip));
  return e && e.lockedUntil > now ? Math.ceil((e.lockedUntil - now) / 1000) : 0;
}

/** Records one failure; returns the lock end (ms) when this failure locks the pair, else 0. */
export function recordFailure(username, ip, now = Date.now()) {
  prune(now);
  const key = keyOf(username, ip);
  const e = entries.get(key) ?? { failures: [], lockedUntil: 0 };
  e.failures = [...e.failures.filter((t) => now - t < WINDOW_MS), now];
  if (e.failures.length >= MAX_FAILURES) {
    e.lockedUntil = now + LOCK_MS;
    e.failures = [];
  }
  entries.set(key, e);
  return e.lockedUntil > now ? e.lockedUntil : 0;
}

export function clearFailures(username, ip) {
  entries.delete(keyOf(username, ip));
}

/** An admin password reset unlocks the account from every IP. */
export function clearUsername(username) {
  for (const key of entries.keys()) if (key.startsWith(`${username}|`)) entries.delete(key);
}
