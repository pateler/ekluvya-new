/**
 * MIGRATION-NOTE (audit phase 4): /change-password for a teacher/parent signed in with a username
 * (POST /api/auth/staff-change-password). Policy: 10+ characters, not the username, not a common password (the server
 * decides; the hints here only save a round trip). After a temporary password it continues to ?next.
 */
import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { Eye, EyeOff } from 'lucide-react';
import { staffChangePassword } from '@/api/account';
import { passwordChanged } from '@/auth/staffSession';
import { homeForRole } from '@/auth/RoleGuard';
import { useAppStore } from '@/stores/useAppStore';
import { Button } from '@/components/ui/Button';
import { FIELD, Field } from '@/components/ui/Kit';
import { Alert, errText, useL } from './ui';

const safeNext = (p: string | null) => (p && p.startsWith('/') && !p.startsWith('//') && !p.startsWith('/change-password') && !p.startsWith('/login') ? p : null);

export const StaffPasswordForm: React.FC<{ forced: boolean }> = ({ forced }) => {
  const l = useL();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const role = useAppStore((s) => s.user?.role);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [invalid, setInvalid] = useState('');
  const save = useMutation({
    mutationFn: () => staffChangePassword(current, next),
    onSuccess: () => {
      passwordChanged();
      navigate(safeNext(params.get('next')) ?? homeForRole(role), { replace: true });
    },
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    save.reset();
    if (!current) return setInvalid(l('Enter your current password.', 'अपना मौजूदा पासवर्ड डालें।'));
    if (next.length < 10) return setInvalid(l('Use at least 10 characters.', 'कम से कम 10 अक्षर रखें।'));
    if (next === current) return setInvalid(l('Choose a password you have not used here.', 'ऐसा पासवर्ड चुनें जो यहाँ पहले इस्तेमाल न हुआ हो।'));
    if (next !== again) return setInvalid(l('The two new passwords do not match.', 'दोनों नए पासवर्ड एक जैसे नहीं हैं।'));
    setInvalid('');
    save.mutate();
  };
  const input = (value: string, set: (v: string) => void, autoComplete: string) => (
    <input type={show ? 'text' : 'password'} className={FIELD} value={value} autoComplete={autoComplete} maxLength={128} onChange={(e) => set(e.target.value)} />
  );
  return (
    <form onSubmit={submit} className="max-w-md space-y-4" noValidate>
      {forced && (
        <Alert tone="info">
          {l(
            'Your school administrator gave you a temporary password. Choose your own to continue.',
            'आपके स्कूल एडमिन ने अस्थायी पासवर्ड दिया है। आगे बढ़ने के लिए अपना पासवर्ड चुनें।',
          )}
        </Alert>
      )}
      <Field id="spw-current" label={forced ? l('Temporary password', 'अस्थायी पासवर्ड') : l('Current password', 'मौजूदा पासवर्ड')}>
        {input(current, setCurrent, 'current-password')}
      </Field>
      <Field
        id="spw-new"
        label={l('New password', 'नया पासवर्ड')}
        hint={l('At least 10 characters. Not your username, not a common password.', 'कम से कम 10 अक्षर। यूज़रनेम या आम पासवर्ड नहीं।')}
      >
        {input(next, setNext, 'new-password')}
      </Field>
      <Field id="spw-again" label={l('Confirm new password', 'नया पासवर्ड दोबारा')}>
        {input(again, setAgain, 'new-password')}
      </Field>
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-pressed={show}
        className="inline-flex min-h-tap items-center gap-2 text-sm font-semibold text-accent hover:underline"
      >
        {show ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        {show ? l('Hide passwords', 'पासवर्ड छिपाएँ') : l('Show passwords', 'पासवर्ड दिखाएँ')}
      </button>
      {invalid && <Alert>{invalid}</Alert>}
      {save.isError && <Alert>{errText(save.error, l('Could not change the password.', 'पासवर्ड नहीं बदल सका।'))}</Alert>}
      <Button type="submit" isLoading={save.isPending}>
        {forced ? l('Save and continue', 'सेव करके आगे बढ़ें') : l('Change password', 'पासवर्ड बदलें')}
      </Button>
    </form>
  );
};
