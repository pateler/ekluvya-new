/**
 * MIGRATION-NOTE (audit phase 4): flags for a session that started with the teacher/parent username login.
 * `ek-staff-login` makes /change-password use the staff endpoint; `ek-must-change` (a temporary password from the
 * admin) sends every page to /change-password until it is changed (AppFrame). Cleared on logout and by any other login.
 */
const STAFF = 'ek-staff-login';
const MUST = 'ek-must-change';

const read = (key: string) => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* storage blocked: the server still refuses nothing, the page simply is not forced */
  }
};

export function markStaffLogin(mustChangePassword: boolean) {
  write(STAFF, '1');
  write(MUST, mustChangePassword ? '1' : null);
}
export const isStaffLogin = () => read(STAFF) === '1';
export const needsPasswordChange = () => read(MUST) === '1';
export const passwordChanged = () => write(MUST, null);
export function clearStaffFlags() {
  write(STAFF, null);
  write(MUST, null);
}
