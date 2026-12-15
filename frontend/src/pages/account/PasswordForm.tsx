import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { changeMyPassword, firstTimePassword } from '@/api/me';
import { Button } from '@/components/ui/Button';
import { FIELD, Field } from '@/components/ui/Kit';
import { Alert, errText, useL } from './ui';

/** Old rules: at least 6 characters. `firstTime` sends only the new password (old /change-password page). */
export const PasswordForm: React.FC<{ firstTime?: boolean; onNeedCurrent?: () => void; onDone?: () => void }> = ({ firstTime, onNeedCurrent, onDone }) => {
  const l = useL();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [invalid, setInvalid] = useState('');
  const save = useMutation({
    mutationFn: () => (firstTime ? firstTimePassword(next) : changeMyPassword(current, next)),
    onSuccess: () => {
      setCurrent('');
      setNext('');
      setAgain('');
      onDone?.();
    },
    onError: (e) => {
      // The server refuses the first-time route once a password is set: ask for the current one instead.
      if (firstTime && (e as { status?: number }).status === 403) onNeedCurrent?.();
    },
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    save.reset();
    if (!firstTime && !current) return setInvalid(l('Enter your current password.', 'अपना मौजूदा पासवर्ड डालें।'));
    if (next.length < 6) return setInvalid(l('Password must be at least 6 characters.', 'पासवर्ड कम से कम 6 अक्षर का हो।'));
    if (next !== again) return setInvalid(l('The two new passwords do not match.', 'दोनों नए पासवर्ड एक जैसे नहीं हैं।'));
    setInvalid('');
    save.mutate();
  };
  const input = (value: string, set: (v: string) => void, autoComplete: string) => (
    <input type={show ? 'text' : 'password'} className={FIELD} value={value} autoComplete={autoComplete} onChange={(e) => set(e.target.value)} />
  );
  return (
    <form onSubmit={submit} className="max-w-md space-y-4" noValidate>
      {!firstTime && (
        <Field id="pw-current" label={l('Current password', 'मौजूदा पासवर्ड')}>
          {input(current, setCurrent, 'current-password')}
        </Field>
      )}
      <Field id="pw-new" label={l('New password', 'नया पासवर्ड')} hint={l('At least 6 characters.', 'कम से कम 6 अक्षर।')}>
        {input(next, setNext, 'new-password')}
      </Field>
      <Field id="pw-again" label={l('Confirm new password', 'नया पासवर्ड दोबारा')}>
        {input(again, setAgain, 'new-password')}
      </Field>
      <label className="flex min-h-tap items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-4 w-4 accent-(--ek-accent)" />
        {l('Show passwords', 'पासवर्ड दिखाएँ')}
      </label>
      {invalid && <Alert>{invalid}</Alert>}
      {save.isError && <Alert>{errText(save.error, l('Could not change the password.', 'पासवर्ड नहीं बदल सका।'))}</Alert>}
      {save.isSuccess && <Alert tone="success">{l('Password changed.', 'पासवर्ड बदल गया।')}</Alert>}
      <Button type="submit" isLoading={save.isPending}>
        {l('Change password', 'पासवर्ड बदलें')}
      </Button>
    </form>
  );
};
