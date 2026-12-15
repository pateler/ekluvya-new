/**
 * Single HTTP entry point for every API module.
 * - Same-origin by default (`VITE_API_BASE` overrides, e.g. when /backend runs on another host).
 * - `credentials: 'include'` sends the v1 `ek_access` cookie; a legacy token (old site, sessionStorage /
 *   localStorage `token`) is sent as Bearer so old `protect` routes keep working (decision D5).
 * - Unwraps both envelopes: old `sendRsp {statusCode,message,status,response,error}` and `{success,data}`;
 *   v1 JSON is returned as is. Errors become ApiError with status + message (+ code).
 */
export const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';
export const USE_FIXTURES: boolean = import.meta.env.VITE_USE_FIXTURES === 'true';

export class ApiError extends Error {
  status: number;
  code?: string;
  /** The error response body (e.g. the old 409 device-conflict details). */
  body?: Record<string, unknown>;
  constructor(status: number, message: string, code?: string, body?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

export function legacyToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem('token') || window.localStorage.getItem('token');
  } catch {
    return null;
  }
}

type Query = Record<string, string | number | boolean | null | undefined>;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Query;
  signal?: AbortSignal;
  /** Return the raw JSON without envelope unwrapping. */
  raw?: boolean;
}

export function buildUrl(path: string, query?: Query): string {
  const qs = query
    ? Object.entries(query)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&')
    : '';
  return `${API_BASE}${path}${qs ? `${path.includes('?') ? '&' : '?'}${qs}` : ''}`;
}

function unwrap(json: unknown): unknown {
  if (!json || typeof json !== 'object') return json;
  const obj = json as Record<string, unknown>;
  const inner =
    'statusCode' in obj && 'response' in obj
      ? obj.response
      : 'success' in obj && 'data' in obj
        ? obj.data
        : json;
  return withTotal(inner);
}

/** Feature lists answer { items, pagination: { total } }; Page<T> reads `total` at the top. */
function withTotal(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const v = value as { items?: unknown; total?: unknown; pagination?: { total?: unknown } };
  if (Array.isArray(v.items) && v.total === undefined && typeof v.pagination?.total === 'number') {
    return { ...v, total: v.pagination.total };
  }
  return value;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = legacyToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) body = opts.body;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? (body ? 'POST' : 'GET'),
      headers,
      body,
      credentials: 'include',
      signal: opts.signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, 'Network error');
  }

  const type = res.headers.get('content-type') || '';
  const json = type.includes('application/json') ? await res.json().catch(() => null) : null;
  const envelopeError = json && typeof json === 'object' && (json as { error?: unknown }).error;
  if (!res.ok || (envelopeError && typeof envelopeError === 'string')) {
    // Old sendRsp sends `error: true` beside the real `message`; v1 sends the text in `error`.
    const j = (json || {}) as { error?: unknown; message?: string; code?: string };
    const text = typeof j.error === 'string' ? j.error : j.message;
    throw new ApiError(
      res.status,
      text || res.statusText || 'Request failed',
      j.code,
      json && typeof json === 'object' ? (json as Record<string, unknown>) : undefined,
    );
  }
  return (opts.raw ? json : unwrap(json)) as T;
}

/** Fixture switch: when VITE_USE_FIXTURES=true the fixture is returned (after a short delay) instead of calling the API. */
export function withFixture<T>(real: () => Promise<T>, fixture: () => T): Promise<T> {
  if (!USE_FIXTURES) return real();
  return new Promise((resolve) => setTimeout(() => resolve(structuredClone(fixture())), 250));
}

/** Backend list shape: { total, items } (sometimes with meta). */
export interface Page<T> {
  total: number;
  items: T[];
}
