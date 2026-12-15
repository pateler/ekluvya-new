/**
 * Auth family on the OLD URLs, ported from old pages/ott/LoginPage.tsx onto the pattern kit:
 * /login (mobile OTP → new-number sign-up via /api/auth/signup, admission number + password, forgot/reset,
 * first-login password change, Google, device conflict), /auth/callback (Google), /profiles (picker + PIN),
 * /device-limit. Role-based redirect after sign-in.
 */
import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Lock, MonitorSmartphone, WifiOff } from 'lucide-react';
import {
  admissionLogin,
  changeTempPassword,
  completeSignup,
  deviceConflictOf,
  forgotPassword,
  googleAuthUrl,
  listProfiles,
  resetPassword,
  resolveGoogleConflict,
  sendOtp,
  setActiveProfile,
  storeSession,
  userFromCallback,
  verifyOtp,
  verifyProfilePin,
  type DeviceConflict,
} from '@/api/account';
import { ApiError, legacyToken } from '@/api/http';
import type { LearnerProfile, SessionUser } from '@/api/types';
import { homeForRole } from '@/auth/RoleGuard';
import { AuthLayout } from '@/layouts/AuthLayout';
import { Button } from '@/components/ui/Button';
import { FIELD, Field, FormCard, OtpInput, Stepper } from '@/components/ui/Kit';
import { Modal } from '@/components/ui/Modal';
import { useAppStore } from '@/stores/useAppStore';
import { Helmet } from 'react-helmet-async';
import { clearStaffFlags } from '@/auth/staffSession';
import { useL } from '@/pages/account/ui';

// MIGRATION-NOTE (audit phase 4): the teacher/parent username login is its own lazy chunk (keeps /login's entry small).
const StaffLoginPanel = lazy(() => import('./StaffLogin').then((m) => ({ default: m.StaffLoginPanel })));

/* ── shared ── */

const PHONE_RE = /^[6-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_SECONDS = 30;

/** Old ?error= codes from the Google callback. */
const CALLBACK_ERRORS: Record<string, string> = {
  google_auth_failed: 'Google sign-in failed. Please try again.',
  auth_failed: 'Google sign-in failed. Please try again.',
  no_user: 'We could not find your Google account. Please try again.',
  no_user_data: 'Google did not share your profile. Please try again.',
  no_email: 'Your Google account has no email address. Please sign in with your mobile number.',
  invalid_role: 'This account cannot sign in here.',
  role_login_unavailable: 'Sign-in for this account type is not available here.',
  role_signup_not_allowed: 'Accounts of this type are created by your school.',
};

export function authErrorText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 0)
      return "You're offline or our server can't be reached. Check your connection and try again.";
    if (err.status === 429)
      return 'Too many attempts. Please wait a few minutes before trying again.';
    return err.message || 'Something went wrong. Please try again.';
  }
  return (err as Error)?.message || 'Something went wrong. Please try again.';
}

/** Where a signed-in user goes: ?redirect / stored target, else the old role rule (school admin → reports, students → courses). */
export function postLoginTarget(user: Pick<SessionUser, 'role'>, redirect?: string | null): string {
  const safe = (p?: string | null) =>
    p && p.startsWith('/') && !p.startsWith('//') && !p.startsWith('/login') ? p : null;
  let stored: string | null = null;
  try {
    stored = window.sessionStorage.getItem('redirectAfterLogin');
    window.sessionStorage.removeItem('redirectAfterLogin');
  } catch {
    /* storage blocked */
  }
  const pick = safe(redirect) ?? safe(stored);
  if (pick) return pick;
  if (user.role === 'schoolAdmin') return '/school-admin/reports';
  if (user.role === 'student') return '/home/courses';
  return homeForRole(user.role);
}

/** Finish any sign-in: refresh the session, pick a profile (old finalizeLoginWithProfile), go to the target. */
function useFinishLogin() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const setUser = useAppStore((s) => s.setUser);
  return async (user: SessionUser, redirect?: string | null, opts: { staff?: boolean; mustChangePassword?: boolean } = {}) => {
    // A non-staff sign-in drops the staff flags of an earlier teacher/parent session in this browser.
    if (!opts.staff) clearStaffFlags();
    setUser(user);
    await qc.invalidateQueries();
    const target = postLoginTarget(user, redirect);
    // A temporary password from the admin: choose a new one first, then go on to the role's page (or ?next).
    if (opts.mustChangePassword) return navigate(`/change-password?next=${encodeURIComponent(target)}`, { replace: true });
    if (user.role === 'student') {
      try {
        const profiles = await listProfiles();
        if (profiles.length > 1)
          return navigate(`/profiles?next=${encodeURIComponent(target)}`, { replace: true });
        if (profiles.length === 1) await setActiveProfile(profiles[0]._id);
      } catch {
        /* profiles are optional: continue to the target */
      }
    }
    navigate(target, { replace: true });
  };
}

const Alert: React.FC<{
  tone?: 'danger' | 'success' | 'info';
  children: React.ReactNode;
  icon?: React.ReactNode;
}> = ({ tone = 'danger', children, icon }) => (
  <div
    role={tone === 'danger' ? 'alert' : 'status'}
    className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-sm ${
      tone === 'danger'
        ? 'border-danger/40 bg-danger/10 text-ink'
        : tone === 'success'
          ? 'border-success/40 bg-success-soft text-ink'
          : 'border-line bg-surface-2 text-ink'
    }`}
  >
    {icon ??
      (tone === 'danger' ? (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
      ) : null)}
    <span>{children}</span>
  </div>
);

const GoogleMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
    <path
      fill="currentColor"
      d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3Z"
      opacity=".9"
    />
    <path
      fill="currentColor"
      d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Z"
      opacity=".7"
    />
    <path
      fill="currentColor"
      d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2L6.4 14Z"
      opacity=".5"
    />
    <path
      fill="currentColor"
      d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 6 12 6Z"
      opacity=".8"
    />
  </svg>
);

const LinkButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({
  className = '',
  ...rest
}) => (
  <button
    type="button"
    className={`inline-flex min-h-tap items-center gap-1 font-semibold text-accent hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline ${className}`}
    {...rest}
  />
);

/** Device-limit notice (old "Device conflict" modal): sign out the other device and continue here. */
const DeviceConflictModal: React.FC<{
  conflict: DeviceConflict | null;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}> = ({ conflict, busy, onConfirm, onClose }) => (
  <Modal
    open={!!conflict}
    onClose={onClose}
    title="You're signed in on another device"
    description={
      conflict
        ? `Your account is active on ${conflict.currentDeviceName}${conflict.activeDevicesCount > 1 ? ` and ${conflict.activeDevicesCount - 1} more` : ''}. Your plan allows one device at a time.`
        : undefined
    }
    footer={
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={onConfirm} isLoading={busy}>
          Sign out there and continue here
        </Button>
      </div>
    }
  >
    <p className="flex items-start gap-2 text-sm text-muted">
      <MonitorSmartphone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      Continuing will end the session on the other device. Anything playing there will stop.
    </p>
  </Modal>
);

/* ── /login ── */

type Step = 'phone' | 'otp' | 'signup' | 'admission' | 'forgot' | 'reset' | 'changePassword' | 'staff';
type Method = 'phone' | 'admission' | 'staff';
const METHODS: Method[] = ['phone', 'admission', 'staff'];

const GENDERS = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
];
const PREPARING_FOR = [
  { value: 'class-10', label: 'Class 10' },
  { value: 'class-11', label: 'Class 11' },
  { value: 'class-12', label: 'Class 12' },
  { value: 'jee-main', label: 'JEE Main' },
  { value: 'jee-advanced', label: 'JEE Advanced' },
  { value: 'neet', label: 'NEET' },
  { value: 'cbse-board', label: 'CBSE Board' },
];

export const LoginPage: React.FC = () => {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const finish = useFinishLogin();
  const redirect =
    params.get('redirect') ?? params.get('next') ?? (location.state as { from?: string } | null)?.from ?? null;
  const wantsSignup = !!(location.state as { signup?: boolean } | null)?.signup;
  // Parent and teacher accounts are looked up only when asked for: from their dashboard or the links below.
  const role = (['parent', 'teacher'] as const).find((r) => params.get('role') === r || redirect?.startsWith(`/${r}`));

  const l = useL();
  const [step, setStep] = useState<Step>(params.get('method') === 'staff' ? 'staff' : 'phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const [signupToken, setSignupToken] = useState('');
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    dateOfBirth: '',
    gender: '',
    preparingFor: '',
  });
  const [admission, setAdmission] = useState({
    number: '',
    password: '',
    resetToken: '',
    newPassword: '',
    confirm: '',
    tempToken: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<DeviceConflict | null>(null);
  const [conflictBusy, setConflictBusy] = useState(false);
  const retry = useRef<(() => Promise<void>) | null>(null);

  // Already signed in → straight on (old LoginPage checked /auth/profile the same way).
  const [hasToken, setHasToken] = useState(false);
  useEffect(() => setHasToken(!!legacyToken()), []);

  // Google callback errors and Google device conflicts arrive on /login's query string.
  const conflictToken = params.get('conflictToken');
  useEffect(() => {
    const code = params.get('error');
    if (code)
      setError(
        params.get('message') || CALLBACK_ERRORS[code] || 'Sign-in failed. Please try again.',
      );
    if (params.get('deviceConflict') === 'true' && conflictToken) {
      setConflict({
        currentDeviceName: params.get('deviceName') || 'another device',
        activeDevicesCount: Number(params.get('activeDevicesCount') || 1),
      });
      retry.current = async () => {
        const r = await resolveGoogleConflict(conflictToken);
        if (r.redirectUrl) window.location.assign(r.redirectUrl);
      };
    }
  }, [params, conflictToken]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [resendIn]);

  if (hasToken && !busy && !conflict)
    return <Navigate to={redirect && redirect.startsWith('/') ? redirect : '/dashboard'} replace />;

  const go = (next: Step) => {
    setStep(next);
    setError(null);
    setNotice(null);
    setFieldErrors({});
  };

  /** Run an action; a 409 device conflict opens the notice and remembers how to continue with forceLogout. */
  const run = async (action: (force: boolean) => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action(false);
    } catch (err) {
      const c = deviceConflictOf(err);
      if (c) {
        setConflict(c);
        retry.current = () => action(true);
      } else setError(authErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmConflict = async () => {
    if (!retry.current) return;
    setConflictBusy(true);
    try {
      await retry.current();
      setConflict(null);
    } catch (err) {
      setConflict(null);
      setError(authErrorText(err));
    } finally {
      setConflictBusy(false);
      if (conflictToken) setParams({}, { replace: true });
    }
  };

  const submitPhone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!PHONE_RE.test(phone))
      return setFieldErrors({ phone: 'Enter a valid 10-digit Indian mobile number.' });
    setFieldErrors({});
    void run(async () => {
      await sendOtp(phone, role);
      setOtp('');
      setResendIn(RESEND_SECONDS);
      go('otp');
      setNotice(`We sent a 6-digit code to +91 ${phone}.`);
    });
  };

  const resend = () =>
    void run(async () => {
      await sendOtp(phone, role);
      setResendIn(RESEND_SECONDS);
      setNotice('A new code is on its way.');
    });

  const submitOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (otp.length !== 6) return setFieldErrors({ otp: 'Enter the 6-digit code.' });
    setFieldErrors({});
    void run(async (force) => {
      const r = await verifyOtp(phone, otp, force, role);
      if (r.isNewUser) {
        setSignupToken(r.signupToken);
        go('signup');
        return;
      }
      await finish(r.user, redirect);
    });
  };

  const submitSignup = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.firstName.trim()) errs.firstName = 'Enter your first name.';
    if (!form.lastName.trim()) errs.lastName = 'Enter your last name.';
    if (!EMAIL_RE.test(form.email.trim())) errs.email = 'Enter a valid email address.';
    if (!form.dateOfBirth) errs.dateOfBirth = 'Enter the date of birth.';
    else if (new Date(form.dateOfBirth) > new Date())
      errs.dateOfBirth = 'Date of birth cannot be in the future.';
    if (!form.gender) errs.gender = 'Select a gender.';
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;
    void run(async () => {
      try {
        const user = await completeSignup({
          signupToken,
          mobile: phone,
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          email: form.email.trim(),
          dateOfBirth: form.dateOfBirth ? new Date(form.dateOfBirth).toISOString() : '',
          gender: form.gender,
          preparingFor: form.preparingFor,
        });
        await finish(user, redirect);
      } catch (err) {
        // The signup token lives 30 minutes; after that the number must be verified again.
        if (err instanceof ApiError && err.status === 401) {
          go('phone');
          setError('Your verification expired. Please verify your mobile number again.');
          return;
        }
        throw err;
      }
    });
  };

  const submitAdmission = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!admission.number.trim()) errs.number = 'Enter your admission number.';
    if (!admission.password) errs.password = 'Enter your password.';
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;
    void run(async (force) => {
      const r = await admissionLogin(admission.number.trim(), admission.password, force);
      if (r.kind === 'changePassword') {
        setAdmission((a) => ({ ...a, tempToken: r.tempToken, newPassword: '', confirm: '' }));
        go('changePassword');
        setNotice('First sign-in: please choose a new password.');
        return;
      }
      await finish(r.user, redirect);
    });
  };

  const submitForgot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!admission.number.trim()) return setFieldErrors({ number: 'Enter your admission number.' });
    void run(async () => {
      await forgotPassword(admission.number.trim());
      go('reset');
      setNotice('Reset token sent to your registered email!');
    });
  };

  const passwordErrors = () => {
    const errs: Record<string, string> = {};
    if (admission.newPassword.length < 6) errs.newPassword = 'Use at least 6 characters.';
    if (admission.newPassword !== admission.confirm) errs.confirm = 'Passwords do not match.';
    return errs;
  };

  const submitReset = (e: React.FormEvent) => {
    e.preventDefault();
    const errs = passwordErrors();
    if (!admission.resetToken.trim()) errs.resetToken = 'Enter the token from your email.';
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;
    void run(async () => {
      await resetPassword({
        admissionNumber: admission.number.trim(),
        resetToken: admission.resetToken.trim(),
        newPassword: admission.newPassword,
      });
      setAdmission((a) => ({ ...a, password: '', resetToken: '', newPassword: '', confirm: '' }));
      go('admission');
      setNotice('Password reset successfully! Please login.');
    });
  };

  const submitChange = (e: React.FormEvent) => {
    e.preventDefault();
    const errs = passwordErrors();
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;
    void run(async () => {
      await changeTempPassword(admission.tempToken, admission.password, admission.newPassword);
      const r = await admissionLogin(admission.number.trim(), admission.newPassword);
      if (r.kind === 'signedIn') await finish(r.user, redirect);
      else go('admission');
    });
  };

  const clearError = (key: string) =>
    setFieldErrors((e) =>
      e[key] ? Object.fromEntries(Object.entries(e).filter(([k]) => k !== key)) : e,
    );
  const edit = (key: keyof typeof form, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    clearError(key);
  };
  const editAdm = (key: keyof typeof admission, value: string) => {
    setAdmission((a) => ({ ...a, [key]: value }));
    clearError(key === 'confirm' ? 'confirm' : key);
  };

  const isMobileFlow = step === 'phone' || step === 'otp' || step === 'signup';
  const isMethodStep = (METHODS as Step[]).includes(step);
  const methodLabel: Record<Method, string> = {
    phone: l('Mobile number', 'मोबाइल नंबर'),
    admission: l('Admission no.', 'एडमिशन नंबर'),
    staff: l('Parent / Teacher', 'अभिभावक / शिक्षक'),
  };
  // Tabs pattern: arrow keys, Home and End move between the sign-in methods; only the selected tab is in the tab order.
  const onTabKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const i = METHODS.indexOf(step as Method);
    const to = e.key === 'ArrowRight' ? (i + 1) % METHODS.length : e.key === 'ArrowLeft' ? (i + METHODS.length - 1) % METHODS.length : e.key === 'Home' ? 0 : e.key === 'End' ? METHODS.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    go(METHODS[to]);
    document.getElementById(`login-tab-${METHODS[to]}`)?.focus();
  };
  const title =
    step === 'signup'
      ? 'Complete your profile'
      : step === 'forgot' || step === 'reset'
        ? 'Reset your password'
        : step === 'changePassword'
          ? 'Choose a new password'
          : wantsSignup
            ? 'Start learning for free'
            : 'Login to Ekluvya';
  const helper =
    step === 'otp'
      ? `Enter the code sent to +91 ${phone}`
      : step === 'signup'
        ? 'One last step: tell us about the learner.'
        : step === 'admission'
          ? 'School students: use the admission number from your school.'
          : step === 'staff'
            ? l('Parents and teachers: use the username and password from your school.', 'अभिभावक और शिक्षक: स्कूल से मिला यूज़रनेम और पासवर्ड डालें।')
            : 'New here? Your free account is created after you verify your number.';

  const input = (name: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <input name={name} className={`${FIELD} min-w-0`} {...props} />
  );

  return (
    <AuthLayout>
      <Helmet>
        <title>Login | Ekluvya</title>
        <meta
          name="description"
          content="Sign in to Ekluvya with your mobile number, admission number or Google account."
        />
        <link rel="canonical" href="https://ekluvya.guru/login" />
      </Helmet>
      <FormCard
        title={title}
        helper={helper}
        footer={
          <span>
            By continuing you agree to our{' '}
            <Link to="/terms-of-service" className="font-semibold text-accent">
              Terms of Service
            </Link>{' '}
            and{' '}
            <Link to="/privacy-policy" className="font-semibold text-accent">
              Privacy Policy
            </Link>
            .
          </span>
        }
      >
        {isMobileFlow && (
          <Stepper
            steps={['Mobile', 'Verify', 'Profile']}
            current={step === 'phone' ? 0 : step === 'otp' ? 1 : 2}
          />
        )}

        {isMethodStep && (
          <div
            role="tablist"
            aria-label={l('Sign-in method', 'लॉग इन का तरीका')}
            className="grid grid-cols-3 gap-1 rounded-3xl border border-line bg-surface-2 p-1"
          >
            {METHODS.map((k) => (
              <button
                key={k}
                id={`login-tab-${k}`}
                type="button"
                role="tab"
                aria-selected={step === k}
                aria-controls="login-method-panel"
                tabIndex={step === k ? 0 : -1}
                onClick={() => go(k)}
                onKeyDown={onTabKey}
                className={`min-h-tap rounded-2xl px-1 text-xs leading-tight font-semibold transition-colors duration-fast sm:text-sm ${step === k ? 'bg-surface text-ink shadow-1' : 'text-muted hover:text-ink'}`}
              >
                {methodLabel[k]}
              </button>
            ))}
          </div>
        )}

        {error && (
          <Alert
            icon={
              error.startsWith("You're offline") ? (
                <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
              ) : undefined
            }
          >
            {error}
          </Alert>
        )}
        {notice && !error && <Alert tone="success">{notice}</Alert>}

        {step === 'staff' && (
          <div id="login-method-panel" role="tabpanel" aria-labelledby="login-tab-staff">
            <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface-2" aria-busy="true" />}>
              <StaffLoginPanel
                run={run}
                busy={busy}
                onSignedIn={(user, mustChangePassword) => finish(user, redirect, { staff: true, mustChangePassword })}
              />
            </Suspense>
          </div>
        )}

        {step === 'phone' && (
          <form id="login-method-panel" role="tabpanel" aria-labelledby="login-tab-phone" onSubmit={submitPhone} className="space-y-4" noValidate>
            <p className="text-sm text-muted">
              {role ? `Signing in as a ${role}. ` : 'Parent or teacher? '}
              {role ? (
                <Link to="/login" className="font-semibold text-accent underline">
                  Student sign-in
                </Link>
              ) : (
                <>
                  <Link to="/login?role=parent" className="font-semibold text-accent underline">
                    Sign in as a parent
                  </Link>
                  {' · '}
                  <Link to="/login?role=teacher" className="font-semibold text-accent underline">
                    Sign in as a teacher
                  </Link>
                </>
              )}
            </p>
            <Field
              id="login-phone"
              label="Mobile number"
              error={fieldErrors.phone}
              hint="We'll send a one-time code by SMS."
            >
              <div className="flex items-center gap-2">
                <span
                  className="tabular flex min-h-tap shrink-0 items-center rounded-2xl border border-line bg-surface-2 px-3 text-sm text-muted"
                  aria-hidden="true"
                >
                  +91
                </span>
                {input('mobile', {
                  type: 'tel',
                  inputMode: 'numeric',
                  autoComplete: 'tel-national',
                  maxLength: 10,
                  placeholder: '10-digit mobile number',
                  value: phone,
                  onChange: (e) => {
                    setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                    clearError('phone');
                  },
                  'aria-label': 'Mobile number',
                })}
              </div>
            </Field>
            <Button type="submit" fullWidth size="lg" isLoading={busy}>
              Get OTP
            </Button>
            <div className="flex items-center gap-3 text-xs text-muted" aria-hidden="true">
              <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
            </div>
            <Button
              type="button"
              variant="outline"
              fullWidth
              size="lg"
              onClick={() => window.location.assign(googleAuthUrl())}
            >
              <GoogleMark /> Continue with Google
            </Button>
          </form>
        )}

        {step === 'otp' && (
          <form onSubmit={submitOtp} className="space-y-4" noValidate>
            <Field id="login-otp" label="One-time code" error={fieldErrors.otp}>
              <OtpInput id="login-otp" value={otp} onChange={setOtp} />
            </Field>
            <Button type="submit" fullWidth size="lg" isLoading={busy}>
              Verify &amp; continue
            </Button>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <LinkButton onClick={() => go('phone')}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Change number
              </LinkButton>
              <LinkButton onClick={resend} disabled={resendIn > 0 || busy}>
                {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
              </LinkButton>
            </div>
          </form>
        )}

        {step === 'signup' && (
          <form onSubmit={submitSignup} className="space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="su-first" label="First name" error={fieldErrors.firstName}>
                {input('firstName', {
                  autoComplete: 'given-name',
                  value: form.firstName,
                  onChange: (e) => edit('firstName', e.target.value),
                })}
              </Field>
              <Field id="su-last" label="Last name" error={fieldErrors.lastName}>
                {input('lastName', {
                  autoComplete: 'family-name',
                  value: form.lastName,
                  onChange: (e) => edit('lastName', e.target.value),
                })}
              </Field>
            </div>
            <Field id="su-email" label="Email" error={fieldErrors.email}>
              {input('email', {
                type: 'email',
                autoComplete: 'email',
                value: form.email,
                onChange: (e) => edit('email', e.target.value),
              })}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="su-dob" label="Date of birth" error={fieldErrors.dateOfBirth}>
                {input('dateOfBirth', {
                  type: 'date',
                  autoComplete: 'bday',
                  value: form.dateOfBirth,
                  onChange: (e) => edit('dateOfBirth', e.target.value),
                })}
              </Field>
              <Field id="su-gender" label="Gender" error={fieldErrors.gender}>
                <select
                  className={FIELD}
                  value={form.gender}
                  onChange={(e) => edit('gender', e.target.value)}
                >
                  <option value="">Select Gender</option>
                  {GENDERS.map((g) => (
                    <option key={g.value} value={g.value}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field id="su-prep" label="Preparing for (optional)">
              <select
                className={FIELD}
                value={form.preparingFor}
                onChange={(e) => edit('preparingFor', e.target.value)}
              >
                <option value="">Select Option</option>
                {PREPARING_FOR.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
            </Field>
            <Button type="submit" fullWidth size="lg" isLoading={busy}>
              Create account
            </Button>
          </form>
        )}

        {step === 'admission' && (
          <form id="login-method-panel" role="tabpanel" aria-labelledby="login-tab-admission" onSubmit={submitAdmission} className="space-y-4" noValidate>
            <Field id="adm-number" label="Admission number" error={fieldErrors.number}>
              {input('admissionNumber', {
                autoComplete: 'username',
                value: admission.number,
                onChange: (e) => editAdm('number', e.target.value),
              })}
            </Field>
            <Field id="adm-password" label="Password" error={fieldErrors.password}>
              {input('password', {
                type: 'password',
                autoComplete: 'current-password',
                value: admission.password,
                onChange: (e) => editAdm('password', e.target.value),
              })}
            </Field>
            <Button type="submit" fullWidth size="lg" isLoading={busy}>
              Login
            </Button>
            <div className="text-center text-sm">
              <LinkButton onClick={() => go('forgot')}>Forgot password?</LinkButton>
            </div>
          </form>
        )}

        {step === 'forgot' && (
          <form onSubmit={submitForgot} className="space-y-4" noValidate>
            <Field
              id="fp-number"
              label="Admission number"
              error={fieldErrors.number}
              hint="We'll email a reset token to the address your school registered."
            >
              {input('admissionNumber', {
                autoComplete: 'username',
                value: admission.number,
                onChange: (e) => editAdm('number', e.target.value),
              })}
            </Field>
            <Button type="submit" fullWidth size="lg" isLoading={busy}>
              Send reset token
            </Button>
            <div className="text-center text-sm">
              <LinkButton onClick={() => go('admission')}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to login
              </LinkButton>
            </div>
          </form>
        )}

        {(step === 'reset' || step === 'changePassword') && (
          <form
            onSubmit={step === 'reset' ? submitReset : submitChange}
            className="space-y-4"
            noValidate
          >
            {step === 'reset' && (
              <Field id="rp-token" label="Reset token" error={fieldErrors.resetToken}>
                {input('resetToken', {
                  autoComplete: 'one-time-code',
                  value: admission.resetToken,
                  onChange: (e) => editAdm('resetToken', e.target.value),
                })}
              </Field>
            )}
            <Field id="rp-new" label="New password" error={fieldErrors.newPassword}>
              {input('newPassword', {
                type: 'password',
                autoComplete: 'new-password',
                value: admission.newPassword,
                onChange: (e) => editAdm('newPassword', e.target.value),
              })}
            </Field>
            <Field id="rp-confirm" label="Confirm new password" error={fieldErrors.confirm}>
              {input('confirmPassword', {
                type: 'password',
                autoComplete: 'new-password',
                value: admission.confirm,
                onChange: (e) => editAdm('confirm', e.target.value),
              })}
            </Field>
            <Button type="submit" fullWidth size="lg" isLoading={busy}>
              {step === 'reset' ? 'Reset password' : 'Save and continue'}
            </Button>
            <div className="text-center text-sm">
              <LinkButton onClick={() => go('admission')}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to login
              </LinkButton>
            </div>
          </form>
        )}
      </FormCard>

      <DeviceConflictModal
        conflict={conflict}
        busy={conflictBusy}
        onConfirm={() => void confirmConflict()}
        onClose={() => setConflict(null)}
      />
    </AuthLayout>
  );
};

/* ── /auth/callback (Google) ── */

export const AuthCallbackPage: React.FC = () => {
  const [params] = useSearchParams();
  const finish = useFinishLogin();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = params.get('token');
    const user = userFromCallback(params.get('user'));
    if (!token || !user) {
      setFailed(true);
      return;
    }
    storeSession(token);
    window.history.replaceState(null, '', '/auth/callback'); // keep tokens out of history
    void finish(user, params.get('redirect'));
  }, [params, finish]);

  return (
    <AuthLayout>
      <FormCard
        title={failed ? 'Sign-in could not finish' : 'Signing you in…'}
        helper={failed ? 'The sign-in link is missing or has expired.' : 'Please wait a moment.'}
      >
        {failed ? (
          <Link
            to="/login"
            className="flex min-h-tap w-full items-center justify-center rounded-pill bg-accent text-sm font-semibold text-on-accent"
          >
            Back to login
          </Link>
        ) : (
          <div
            className="mx-auto h-8 w-8 animate-spin rounded-pill border-2 border-line border-t-accent"
            role="status"
            aria-label="Signing in"
          />
        )}
      </FormCard>
    </AuthLayout>
  );
};

/* ── /device-limit ── */

export const DeviceLimitPage: React.FC = () => {
  const [params] = useSearchParams();
  const device = params.get('deviceName');
  return (
    <AuthLayout>
      <FormCard
        title="Device limit reached"
        helper={`Your account is already active on ${device || 'another device'}. Your plan allows one device at a time.`}
        footer={
          <Link to="/contact-us" className="font-semibold text-accent">
            Need more devices? Contact us
          </Link>
        }
      >
        <Alert
          tone="info"
          icon={
            <MonitorSmartphone className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          }
        >
          Sign in again here and choose “Sign out there and continue here” to move your session to
          this device.
        </Alert>
        <Link
          to="/login"
          className="flex min-h-tap w-full items-center justify-center rounded-pill bg-accent text-sm font-semibold text-on-accent"
        >
          Sign in on this device
        </Link>
        <Link
          to="/"
          className="flex min-h-tap w-full items-center justify-center rounded-pill border border-line text-sm font-semibold text-ink"
        >
          Back to home
        </Link>
      </FormCard>
    </AuthLayout>
  );
};

/* ── /profiles (picker + PIN) ── */

export const ProfilePickerPage: React.FC = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = params.get('next');
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/home/courses';
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => setSignedIn(!!legacyToken()), []);
  const profiles = useQuery({
    queryKey: ['profiles'],
    queryFn: listProfiles,
    enabled: signedIn === true,
  });
  const [pinFor, setPinFor] = useState<LearnerProfile | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (signedIn === false)
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(`/profiles${next ? `?next=${encodeURIComponent(next)}` : ''}`)}`}
        replace
      />
    );

  const choose = async (p: LearnerProfile, withPin?: string) => {
    setBusy(p._id);
    setError(null);
    try {
      if (withPin !== undefined) await verifyProfilePin(p._id, withPin);
      await setActiveProfile(p._id);
      try {
        window.sessionStorage.setItem('activeProfileId', p._id);
      } catch {
        /* storage blocked */
      }
      navigate(target, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError && (err.status === 400 || err.status === 401 || err.status === 403)
          ? 'That PIN is not right. Try again.'
          : authErrorText(err),
      );
      setPin('');
    } finally {
      setBusy(null);
    }
  };

  return (
    <AuthLayout>
      <FormCard
        title={pinFor ? `Enter ${pinFor.name}'s PIN` : "Who's learning?"}
        helper={
          pinFor ? 'This profile is locked with a 4-digit PIN.' : 'Choose a profile to continue.'
        }
      >
        {error && <Alert>{error}</Alert>}
        {pinFor ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (pin.length === 4) void choose(pinFor, pin);
              else setError('Enter all 4 digits.');
            }}
            className="space-y-4"
          >
            <Field id="profile-pin" label="PIN">
              <OtpInput id="profile-pin" value={pin} onChange={setPin} length={4} />
            </Field>
            <Button type="submit" fullWidth size="lg" isLoading={busy === pinFor._id}>
              Unlock
            </Button>
            <div className="text-center text-sm">
              <LinkButton
                onClick={() => {
                  setPinFor(null);
                  setPin('');
                  setError(null);
                }}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All profiles
              </LinkButton>
            </div>
          </form>
        ) : profiles.isError ? (
          <Alert>
            Profiles could not be loaded.{' '}
            <LinkButton onClick={() => void profiles.refetch()} className="min-h-0">
              Try again
            </LinkButton>
          </Alert>
        ) : !profiles.data ? (
          <ul className="grid grid-cols-2 gap-3" aria-busy="true" aria-label="Loading profiles">
            {[0, 1].map((i) => (
              <li key={i} className="h-32 animate-pulse rounded-2xl bg-surface-2" />
            ))}
          </ul>
        ) : profiles.data.length === 0 ? (
          <Navigate to={target} replace />
        ) : (
          <ul className="grid grid-cols-2 gap-3">
            {profiles.data.map((p) => (
              <li key={p._id}>
                <button
                  type="button"
                  onClick={() => (p.has_pin ? setPinFor(p) : void choose(p))}
                  disabled={!!busy}
                  className="flex w-full flex-col items-center gap-2 rounded-2xl border border-line bg-surface p-4 text-center transition-colors duration-fast hover:border-accent disabled:opacity-60"
                >
                  <span
                    className="flex h-16 w-16 items-center justify-center rounded-pill bg-accent-soft text-2xl font-semibold text-accent"
                    aria-hidden="true"
                  >
                    {p.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="text-sm font-semibold text-ink">{p.name}</span>
                  <span className="flex items-center gap-1 text-xs text-muted">
                    {p.has_pin && <Lock className="h-3 w-3" aria-label="PIN locked" />}
                    {p.class_name ?? (p.is_child ? 'Child' : 'Learner')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </FormCard>
    </AuthLayout>
  );
};
