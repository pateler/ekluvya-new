/**
 * Account: v1 auth (cookie JWT) + old profiles, subscriptions, payments, enterprise and leads.
 * Ported from old src/services/api.ts, paymentService.ts and enterpriseApi.ts.
 */
import { API_BASE, api, withFixture } from './http';
import type { LearnerProfile, SessionUser } from './types';
import { clearStaffFlags, markStaffLogin } from '@/auth/staffSession';

const fxUser: SessionUser = {
  id: 'u-demo',
  name: 'Ananya',
  phone: '9876501234',
  role: 'student',
  classSlug: 'class-8',
  boardCode: 'cbse',
  language: 'en',
  xp: 1240,
  streakDays: 6,
};

/** Fixture role override for review: VITE_FIXTURE_ROLE=parent|teacher|schoolAdmin|admin. */
const fixtureRole =
  (import.meta.env.VITE_FIXTURE_ROLE as SessionUser['role'] | undefined) ?? 'student';

// Old-site auth (/api/auth/*): OTP sign-in returns a Bearer token, kept in localStorage "token"
// (http.ts sends it on every request, as the old axios interceptor did).
const TOKEN_KEY = 'token';
const setToken = (token: string | null) => {
  if (typeof window === 'undefined') return;
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else {
      window.localStorage.removeItem(TOKEN_KEY);
      window.sessionStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    /* storage blocked */
  }
};

interface OldUser {
  _id?: string;
  id?: string;
  first_name?: string;
  last_name?: string;
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  mobile?: string | null;
  email?: string;
  account_role?: string;
  profile_picture?: string;
  profilePicture?: string;
}
const ROLE_FROM_OLD: Record<string, SessionUser['role']> = {
  school_admin: 'schoolAdmin',
  schoolAdmin: 'schoolAdmin',
  parent: 'parent',
  teacher: 'teacher',
  admin: 'admin',
};
export const toSessionUser = (u: OldUser): SessionUser => ({
  id: String(u._id ?? u.id ?? ''),
  name:
    [u.first_name ?? u.firstName, u.last_name ?? u.lastName].filter(Boolean).join(' ') || 'Learner',
  phone: u.phone ?? u.mobile ?? undefined,
  email: u.email || undefined,
  role: ROLE_FROM_OLD[u.account_role ?? ''] ?? 'student',
  language: 'en',
  xp: 0,
  streakDays: 0,
  avatar: u.profile_picture ?? u.profilePicture ?? undefined,
});

export const getMe = () =>
  withFixture(
    () =>
      api<{ user: OldUser }>('/api/auth/profile', { raw: true }).then((r) => toSessionUser(r.user)),
    () => ({ ...fxUser, role: fixtureRole }),
  );
/** `role` is sent only for parent or teacher sign-in; without it the backend looks for a student account. */
export const sendOtp = (phone: string, role?: 'parent' | 'teacher') =>
  api<{ success: boolean; message?: string }>('/api/auth/send-otp', {
    method: 'POST',
    body: { mobile: phone, role },
  });

export type VerifyResult =
  | { isNewUser: false; user: SessionUser }
  | { isNewUser: true; signupToken: string; mobile: string };
/** Existing account → signed in (token stored). New number → a signup token for /api/auth/signup (onboarding). */
export const verifyOtp = async (
  phone: string,
  otp: string,
  forceLogout = false,
  role?: 'parent' | 'teacher',
): Promise<VerifyResult> => {
  const r = await api<{
    isNewUser?: boolean;
    token?: string;
    user?: OldUser;
    signupToken?: string;
    verifiedMobile?: string;
  }>('/api/auth/verify-otp', {
    method: 'POST',
    body: { mobile: phone, otp, ...deviceInfo(), forceLogout, role },
    raw: true,
  });
  if (r.isNewUser && r.signupToken)
    return { isNewUser: true, signupToken: r.signupToken, mobile: r.verifiedMobile ?? phone };
  if (!r.token || !r.user) throw new Error('Sign-in failed');
  setToken(r.token);
  return { isNewUser: false, user: toSessionUser(r.user) };
};
const deviceId = () => {
  try {
    const existing = window.localStorage.getItem('deviceId');
    if (existing) return existing;
    const id = `web-${crypto.randomUUID()}`;
    window.localStorage.setItem('deviceId', id);
    return id;
  } catch {
    return 'web';
  }
};
// MIGRATION-NOTE (audit 2026-12-14): the unused POST googleLogin was removed; the old backend only serves the GET
// redirect flow (googleAuthUrl below).
export const logout = async () => {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } finally {
    setToken(null);
    clearStaffFlags();
  }
};
export const linkChild = (code: string) =>
  api<{ already_linked?: boolean }>('/api/parent/links', { method: 'POST', body: { code } });

// Old-site profiles (multi-profile switcher + PIN)
/** Old profile document → LearnerProfile (names are split; the PIN itself never leaves the backend). */
interface RawProfile {
  _id: string;
  first_name?: string | null;
  last_name?: string | null;
  name?: string;
  avatar?: string;
  is_child?: boolean;
  is_pin_lock_enable?: boolean | number;
  is_default_profile?: number | boolean;
  class_name?: string;
}
const toProfile = (p: RawProfile): LearnerProfile => ({
  _id: String(p._id),
  name: p.name ?? ([p.first_name, p.last_name].filter(Boolean).join(' ') || 'Learner'),
  avatar: p.avatar,
  is_child: p.is_child,
  has_pin: Boolean(p.is_pin_lock_enable),
  class_name: p.class_name,
});
const rawProfiles = () =>
  api<{ data?: RawProfile[] } | RawProfile[]>('/api/profile/list').then((r) =>
    Array.isArray(r) ? r : (r.data ?? []),
  );
export const listProfiles = () =>
  withFixture(
    () => rawProfiles().then((list) => list.map(toProfile)),
    () => [
      { _id: 'p-1', name: 'Ananya', class_name: 'Class 8', has_pin: false },
      { _id: 'p-2', name: 'Rohan', class_name: 'Class 6', is_child: true, has_pin: true },
    ],
  );
/** The chosen profile; until one is chosen, the account's default profile (same rule as the backend). */
export const getActiveProfile = () =>
  withFixture(
    async (): Promise<LearnerProfile | null> => {
      const active = await api<RawProfile | null>('/api/profile/active');
      if (active) return toProfile(active);
      const list = await rawProfiles();
      const fallback = list.find((p) => Number(p.is_default_profile) === 1) ?? list[0];
      return fallback ? toProfile(fallback) : null;
    },
    () => ({ _id: 'p-1', name: 'Ananya', class_name: 'Class 8' }),
  );
export const setActiveProfile = (profileId: string) =>
  withFixture(
    () => api<LearnerProfile>(`/api/profile/active/${profileId}`, { method: 'POST' }),
    () => ({ _id: profileId, name: 'Profile' }),
  );
export const verifyProfilePin = (profileId: string, pin: string) =>
  withFixture(
    () =>
      api<{ PIN_Verified?: boolean }>(`/api/profile/pin-verification/${profileId}`, {
        method: 'POST',
        body: { PIN: pin },
      }).then((r) => ({
        verified: r.PIN_Verified === true,
      })),
    () => ({ verified: pin === '1234' }),
  );
export const setProfilePin = (profileId: string, pin: string) =>
  withFixture(
    () =>
      api<{ ok: boolean }>(`/api/profile/set-pin/${profileId}`, {
        method: 'POST',
        body: { PIN: pin },
      }),
    () => ({ ok: true }),
  );

// Leads / enterprise
export const createLegacyLead = (body: Record<string, unknown>) =>
  api<{ ok: boolean }>('/api/leads/create', { method: 'POST', body });
export const submitEnterpriseEnquiry = (body: Record<string, unknown>) =>
  api<{ ok: boolean }>('/api/send-enterprise-email', { method: 'POST', body });

/** Plan card for the home pricing section, mapped like the old pages/Pricing.tsx (price − discount %, per period, 18% GST). */
export interface MarketingPlan {
  id: string;
  name: string;
  description: string;
  price: number;
  originalPrice: number;
  discountPercent?: number;
  period: string;
  features: string[];
}
interface RawMarketingPlan {
  _id?: string;
  slug?: string;
  name?: string;
  title?: string;
  description?: string;
  price?: number;
  discounted_percentage?: number;
  discounted_price?: number;
  days?: number;
  features?: string[];
  prices?:
    | { amount?: number; discounted_price?: number }
    | { amount?: number; discounted_price?: number }[];
}
const periodLabel = (days: number) =>
  days === 365
    ? 'year'
    : days === 30
      ? 'month'
      : days === 7
        ? 'week'
        : days === 1
          ? 'day'
          : `${days} days`;
export const listMarketingPlans = (fallbackFeatures: string[]) =>
  withFixture(
    () =>
      api<{ subscriptionList?: { subscriptions?: RawMarketingPlan[] } }>('/api/subscriptions').then(
        (r) =>
          (r.subscriptionList?.subscriptions ?? []).map((s, i): MarketingPlan => {
            const first = Array.isArray(s.prices) ? s.prices[0] : s.prices;
            const original = s.price ?? first?.amount ?? 0;
            const pct = s.discounted_percentage ?? 0;
            const final =
              pct > 0
                ? original - (original * pct) / 100
                : s.discounted_price
                  ? original - s.discounted_price
                  : (first?.discounted_price ?? original);
            return {
              id: String(s._id ?? s.slug ?? `plan-${i}`),
              name: s.name ?? s.title ?? 'Subscription Plan',
              description: s.description ?? 'Access all grades, all subjects, all expert teachers.',
              price: Math.round(final),
              originalPrice: original,
              discountPercent: pct > 0 ? pct : undefined,
              period: periodLabel(s.days ?? 365),
              features: (s.features?.length ? s.features : fallbackFeatures).slice(0, 4),
            };
          }),
      ),
    (): MarketingPlan[] => [
      {
        id: 'plan-12m',
        name: 'Yearly',
        description: 'Access all grades, all subjects, all expert teachers.',
        price: 2999,
        originalPrice: 4999,
        discountPercent: 40,
        period: 'year',
        features: fallbackFeatures,
      },
    ],
  );

// ---- Old-site sign-in extras (pages/ott/LoginPage.tsx): device ids, signup, admission login, passwords, Google ----
const sessionId = () => {
  try {
    const existing = window.sessionStorage.getItem('sessionId');
    if (existing) return existing;
    const id = `s-${crypto.randomUUID()}`;
    window.sessionStorage.setItem('sessionId', id);
    return id;
  } catch {
    return 's-web';
  }
};
const deviceName = () => {
  if (typeof navigator === 'undefined') return 'Web browser';
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad/.test(ua)
        ? 'iOS'
        : /Mac OS/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Web';
  return `${browser} on ${os}`;
};
export const deviceInfo = () => ({
  deviceId: deviceId(),
  deviceName: deviceName(),
  sessionId: sessionId(),
});

/** Store a session token from any old sign-in path (OTP, signup, admission, Google callback). */
export const storeSession = (token: string) => setToken(token);

/** Old 409 "Device conflict detected" body. */
export interface DeviceConflict {
  currentDeviceName: string;
  activeDevicesCount: number;
}
export const deviceConflictOf = (err: unknown): DeviceConflict | null => {
  const e = err as { status?: number; body?: Record<string, unknown> };
  if (e?.status !== 409 || !e.body?.hasConflict) return null;
  return {
    currentDeviceName: String(e.body.currentDeviceName ?? 'another device'),
    activeDevicesCount: Number(e.body.activeDevicesCount ?? 1),
  };
};

export interface SignupInput {
  signupToken: string;
  mobile: string;
  firstName: string;
  lastName: string;
  email: string;
  dateOfBirth?: string;
  gender?: string;
  preparingFor?: string;
}
/** Old /api/auth/signup (multipart, signupToken from verify-otp) → signed in. */
export const completeSignup = async (input: SignupInput): Promise<SessionUser> => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(input)) fd.append(k, v ?? '');
  const r = await api<{ token?: string; user?: OldUser }>('/api/auth/signup', {
    method: 'POST',
    body: fd,
    raw: true,
  });
  if (!r.token || !r.user) throw new Error('Sign-up failed');
  setToken(r.token);
  return toSessionUser(r.user);
};

export type AdmissionResult =
  { kind: 'signedIn'; user: SessionUser } | { kind: 'changePassword'; tempToken: string };
/** Old /api/auth/admission-login (school students: admission number + password). */
export const admissionLogin = async (
  admissionNumber: string,
  password: string,
  forceLogout = false,
): Promise<AdmissionResult> => {
  const r = await api<{
    token?: string;
    user?: OldUser;
    requiresPasswordChange?: boolean;
    tempToken?: string;
  }>('/api/auth/admission-login', {
    method: 'POST',
    body: { admissionNumber, password, ...deviceInfo(), forceLogout },
    raw: true,
  });
  if (r.requiresPasswordChange && r.tempToken)
    return { kind: 'changePassword', tempToken: r.tempToken };
  if (!r.token || !r.user) throw new Error('Sign-in failed');
  setToken(r.token);
  return { kind: 'signedIn', user: toSessionUser(r.user) };
};
// MIGRATION-NOTE (audit phase 4): teacher/parent username + password sign-in. Same response shape as the old
// logins (token + user); a temporary password from the admin comes back with mustChangePassword.
export type StaffLoginResult = { user: SessionUser; mustChangePassword: boolean };
export const staffLogin = async (username: string, password: string, forceLogout = false): Promise<StaffLoginResult> => {
  const r = await api<{ token?: string; user?: OldUser; mustChangePassword?: boolean }>('/api/auth/staff-login', {
    method: 'POST',
    body: { username, password, ...deviceInfo(), forceLogout },
    raw: true,
  });
  if (!r.token || !r.user) throw new Error('Sign-in failed');
  setToken(r.token);
  markStaffLogin(!!r.mustChangePassword);
  return { user: toSessionUser(r.user), mustChangePassword: !!r.mustChangePassword };
};
/** Always the same neutral answer: the school admin is asked to reset the password. */
export const staffForgot = (username: string) =>
  api<{ success: boolean; message: string }>('/api/auth/staff-forgot', { method: 'POST', body: { username }, raw: true });
export const staffChangePassword = (currentPassword: string, newPassword: string) =>
  api<{ success: boolean; message: string }>('/api/auth/staff-change-password', { method: 'POST', body: { currentPassword, newPassword }, raw: true });

export const forgotPassword = (admissionNumber: string) =>
  api<{ success: boolean }>('/api/auth/forgot-password', {
    method: 'POST',
    body: { admissionNumber },
    raw: true,
  });
export const resetPassword = (body: {
  admissionNumber: string;
  resetToken: string;
  newPassword: string;
}) => api<{ success: boolean }>('/api/auth/reset-password', { method: 'POST', body, raw: true });
/** Old /api/auth/change-password with the admission temp token (first sign-in), then sign in again. */
export const changeTempPassword = async (
  tempToken: string,
  oldPassword: string,
  newPassword: string,
) => {
  setToken(tempToken);
  try {
    return await api<{ success: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: { oldPassword, newPassword },
      raw: true,
    });
  } finally {
    setToken(null);
  }
};

/** Old Google sign-in: full-page redirect to /api/auth/google with device ids in `state`; the backend returns to /auth/callback. */
export const googleAuthUrl = (forceLogout = false) => {
  const state = encodeURIComponent(
    JSON.stringify({ ...deviceInfo(), forceLogout, frontendUrl: window.location.origin }),
  );
  return `${API_BASE}/api/auth/google?prompt=select_account&state=${state}`;
};
/** Google device conflict (redirected to /login?deviceConflict=true&conflictToken=…) → sign out the other device → redirect URL. */
export const resolveGoogleConflict = (conflictToken: string) =>
  api<{ redirectUrl?: string }>('/api/auth/google/resolve-conflict', {
    method: 'POST',
    body: { conflictToken, forceLogout: true, frontendUrl: window.location.origin },
    raw: true,
  });
export const userFromCallback = (raw: string | null): SessionUser | null => {
  if (!raw) return null;
  try {
    return toSessionUser(JSON.parse(raw) as OldUser);
  } catch {
    return null;
  }
};
