/**
 * Browser-like fetch for the contract suite: relative /api URLs go to the backend, each session keeps its own
 * cookie jar (the v1 HttpOnly cookies), and writes carry the page Origin like a browser does (CSRF check).
 */
import { inject } from 'vitest';
import { sendOtp, verifyOtp } from '@/api/account';

const APP_ORIGIN = 'http://app.ekluvya.test';
const realFetch = globalThis.fetch;

const storage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
};

export class Session {
  private jar = new Map<string, string>();
  /** Browser storage for this session: the old routes keep their Bearer token in localStorage. */
  private local = storage();
  private tab = storage();

  fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = String(input).startsWith('/') ? `${inject('backendOrigin')}${input}` : String(input);
    const headers = new Headers(init.headers);
    if (this.jar.size) headers.set('Cookie', [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '));
    if ((init.method ?? 'GET') !== 'GET') headers.set('Origin', APP_ORIGIN);
    const res = await realFetch(url, { ...init, headers, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (!value || /max-age=0|expires=thu, 01 jan 1970/i.test(c)) this.jar.delete(name);
      else this.jar.set(name, value);
    }
    return res;
  };

  use(): this {
    globalThis.fetch = this.fetch as typeof fetch;
    (globalThis as { window?: unknown }).window = { localStorage: this.local, sessionStorage: this.tab };
    return this;
  }
}

export const PHONES = {
  student: '9000000001',
  parent: '9000000002',
  teacher: '9000000003',
  schoolAdmin: '9000000004',
  admin: '9000000005',
} as const;

/** Signs in through the client's own OTP functions (a new number signs up a new student). */
export async function signInPhone(phone: string): Promise<Session> {
  const session = new Session().use();
  await sendOtp(phone);
  // Old-site test OTP: accepted only for E2E_TEST_USERS (set by globalSetup), and for students only.
  const result = await verifyOtp(phone, '111100');
  if (result.isNewUser) throw new Error(`${phone} is not a seeded account`);
  return session;
}

export const signIn = (role: keyof typeof PHONES) => signInPhone(PHONES[role]);
