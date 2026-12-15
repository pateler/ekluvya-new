/**
 * MIGRATION-NOTE (audit phase 4): the 4th sign-in method, "Parent / Teacher": username + password for teacher and
 * parent accounts made by the school admin (POST /api/auth/staff-login). Lazy chunk of /login, strings [en, hi].
 * Wrong username or password, a disabled account and a student/admin username all get the same message; after
 * 5 failures the server locks the pair for 15 minutes and the form counts down (Retry-After).
 */
import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { staffForgot, staffLogin } from '@/api/account';
import { ApiError } from '@/api/http';
import type { SessionUser } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { FIELD, Field } from '@/components/ui/Kit';
import { Alert, useL } from '@/pages/account/ui';

type Run = (action: (force: boolean) => Promise<void>) => Promise<void>;

const USERNAME_RE = /^[a-z0-9._]{4,32}$/;

export const StaffLoginPanel: React.FC<{
  run: Run;
  busy: boolean;
  onSignedIn: (user: SessionUser, mustChangePassword: boolean) => Promise<void> | void;
}> = ({ run, busy, onSignedIn }) => {
  const l = useL();
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [errors, setErrors] = useState<{ username?: string; password?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(0);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (lockedUntil <= Date.now()) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [lockedUntil]);
  const lockLeft = Math.max(0, Math.ceil((lockedUntil - now) / 1000));
  const lockText =
    lockLeft > 90
      ? l(`Too many attempts. Try again in ${Math.ceil(lockLeft / 60)} minutes.`, `बहुत ज़्यादा कोशिशें। ${Math.ceil(lockLeft / 60)} मिनट बाद फिर कोशिश करें।`)
      : l(`Too many attempts. Try again in ${lockLeft} seconds.`, `बहुत ज़्यादा कोशिशें। ${lockLeft} सेकंड बाद फिर कोशिश करें।`);

  const name = username.trim().toLowerCase();
  const checkName = () =>
    !name
      ? l('Enter your username.', 'अपना यूज़रनेम डालें।')
      : !USERNAME_RE.test(name)
        ? l('Usernames have 4–32 letters, digits, dots or underscores.', 'यूज़रनेम में 4–32 अक्षर, अंक, बिंदु या अंडरस्कोर होते हैं।')
        : undefined;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next = { username: checkName(), password: password ? undefined : l('Enter your password.', 'अपना पासवर्ड डालें।') };
    setErrors(next);
    if (next.username || next.password || lockLeft > 0) return;
    setFailure(null);
    void run(async (force) => {
      try {
        const r = await staffLogin(name, password, force);
        await onSignedIn(r.user, r.mustChangePassword);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setPassword('');
          setFailure(l('Invalid username or password.', 'यूज़रनेम या पासवर्ड गलत है।'));
          return;
        }
        if (err instanceof ApiError && err.status === 429) {
          const seconds = Number(err.body?.retryAfter) || 60;
          setPassword('');
          setNow(Date.now());
          setLockedUntil(Date.now() + seconds * 1000);
          return;
        }
        throw err; // device conflict (409), offline, role sign-in off: handled by the login page
      }
    });
  };

  const submitForgot = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = checkName();
    setErrors({ username: problem });
    if (problem) return;
    void run(async () => {
      await staffForgot(name);
      setSent(true);
    });
  };

  const capsKey = (e: React.KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState('CapsLock'));
  const usernameInput = (
    <input
      name="username"
      className={`${FIELD} min-w-0`}
      autoComplete="username"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      maxLength={32}
      value={username}
      onChange={(e) => {
        setUsername(e.target.value);
        setErrors((x) => ({ ...x, username: undefined }));
        setSent(false);
      }}
    />
  );

  if (mode === 'forgot')
    return (
      <form onSubmit={submitForgot} className="space-y-4" noValidate aria-label={l('Forgot password', 'पासवर्ड भूल गए')}>
        <p className="text-sm text-muted">
          {l(
            'Enter your username. Your school administrator will reset the password and share the new one with you.',
            'अपना यूज़रनेम डालें। आपके स्कूल एडमिन पासवर्ड रीसेट करके नया पासवर्ड आपको देंगे।',
          )}
        </p>
        <Field id="staff-forgot-username" label={l('Username', 'यूज़रनेम')} error={errors.username}>
          {usernameInput}
        </Field>
        {sent && (
          <Alert tone="success">
            {l(
              'Request sent. If this username belongs to a teacher or parent account, your school administrator has been asked to reset the password.',
              'अनुरोध भेज दिया गया। अगर यह यूज़रनेम किसी शिक्षक या अभिभावक खाते का है, तो स्कूल एडमिन से पासवर्ड रीसेट करने को कहा गया है।',
            )}
          </Alert>
        )}
        <Button type="submit" fullWidth size="lg" isLoading={busy}>
          {l('Ask for a reset', 'रीसेट का अनुरोध भेजें')}
        </Button>
        <div className="text-center text-sm">
          <button
            type="button"
            onClick={() => (setMode('login'), setSent(false), setErrors({}))}
            className="inline-flex min-h-tap items-center gap-1 font-semibold text-accent hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {l('Back to login', 'लॉग इन पर वापस')}
          </button>
        </div>
      </form>
    );

  const describedBy = [errors.password ? 'staff-password-error' : null, caps ? 'staff-caps' : null].filter(Boolean).join(' ') || undefined;
  return (
    <form onSubmit={submit} className="space-y-4" noValidate aria-label={l('Parent / Teacher login', 'अभिभावक / शिक्षक लॉग इन')}>
      {lockLeft > 0 ? <Alert>{lockText}</Alert> : failure && <Alert>{failure}</Alert>}
      <Field id="staff-username" label={l('Username', 'यूज़रनेम')} error={errors.username}>
        {usernameInput}
      </Field>
      <div>
        <label htmlFor="staff-password" className="text-xs font-semibold text-ink">
          {l('Password', 'पासवर्ड')}
        </label>
        <div className="relative mt-1">
          <input
            id="staff-password"
            name="password"
            type={show ? 'text' : 'password'}
            className={`${FIELD} min-w-0 pr-12`}
            autoComplete="current-password"
            maxLength={128}
            value={password}
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={describedBy}
            onKeyDown={capsKey}
            onKeyUp={capsKey}
            onBlur={() => setCaps(false)}
            onChange={(e) => {
              setPassword(e.target.value);
              setErrors((x) => ({ ...x, password: undefined }));
            }}
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-pressed={show}
            aria-label={show ? l('Hide password', 'पासवर्ड छिपाएँ') : l('Show password', 'पासवर्ड दिखाएँ')}
            title={show ? l('Hide password', 'पासवर्ड छिपाएँ') : l('Show password', 'पासवर्ड दिखाएँ')}
            className="absolute inset-y-0 right-1 my-auto flex h-10 w-10 items-center justify-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink"
          >
            {show ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
        {errors.password && (
          <p id="staff-password-error" className="mt-1 text-xs text-danger" role="alert">
            {errors.password}
          </p>
        )}
        <p id="staff-caps" className="mt-1 min-h-4 text-xs font-semibold text-warning" aria-live="polite">
          {caps ? l('Caps Lock is on.', 'Caps Lock चालू है।') : ''}
        </p>
      </div>
      <Button type="submit" fullWidth size="lg" isLoading={busy} disabled={lockLeft > 0}>
        {l('Login', 'लॉग इन')}
      </Button>
      <div className="text-center text-sm">
        <button
          type="button"
          onClick={() => (setMode('forgot'), setErrors({}), setFailure(null))}
          className="inline-flex min-h-tap items-center font-semibold text-accent hover:underline"
        >
          {l('Forgot password?', 'पासवर्ड भूल गए?')}
        </button>
      </div>
    </form>
  );
};
