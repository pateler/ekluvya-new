/** Old-site account routes: own profile, mobile change, passwords, sessions, deletion, multi-profiles. */
import { api } from './http';

export interface MyUser {
  _id: string;
  username?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  mobile?: string;
  gender?: string | number;
  dob?: string;
  profile_picture?: unknown;
  school_code?: string;
  school_name?: string;
  school_address?: string;
  class?: string;
  section?: string;
  preparing_for?: string;
  user_type?: string;
}
export const getMyUser = () => api<{ user: MyUser }>('/api/auth/profile', { raw: true }).then((r) => r.user);
export const updateMyProfile = (form: FormData) => api('/api/auth/update-profile', { method: 'POST', body: form, raw: true });
export const checkMobile = (mobile: string) =>
  api<{ exists?: boolean }>('/api/auth/check-mobile', { method: 'POST', body: { mobile }, raw: true });
export const sendMobileOtp = (mobile: string) =>
  api<{ success?: boolean; message?: string }>('/api/auth/send-otp', { method: 'POST', body: { mobile }, raw: true });
export const verifyMobileOtp = (mobile: string, otp: string) =>
  api<{ success?: boolean; message?: string; mobileVerified?: boolean; signupToken?: string }>('/api/auth/verify-otp', {
    method: 'POST',
    body: { mobile, otp },
    raw: true,
  });

export const changeMyPassword = (oldPassword: string, newPassword: string) =>
  api('/api/auth/change-password', { method: 'POST', body: { oldPassword, newPassword }, raw: true });
export const firstTimePassword = (newPassword: string) =>
  api('/api/auth/first-time-password-change', { method: 'POST', body: { newPassword }, raw: true });
export const logoutAll = () => api<{ message?: string }>('/api/auth/logout-all', { method: 'POST', raw: true });
export const deleteMyAccount = () => api('/api/auth/delete-account', { method: 'DELETE', raw: true });

export interface ManagedProfile {
  _id: string;
  first_name?: string;
  last_name?: string;
  profile_picture?: unknown;
  is_default_profile?: number | boolean;
  is_pin_lock_enable?: boolean | number;
}
export const getProfiles = () =>
  api<{ data?: ManagedProfile[]; profileMaxLimit?: number }>('/api/multi-profile/list').then((r) => ({
    profiles: r.data ?? [],
    max: r.profileMaxLimit ?? 0,
  }));
export const saveProfile = (form: FormData, id?: string) =>
  api(id ? `/api/multi-profile/update-profile/${id}` : '/api/multi-profile/create/new', { method: 'POST', body: form });
export const removeProfile = (id: string) => api(`/api/multi-profile/${id}`, { method: 'DELETE' });
