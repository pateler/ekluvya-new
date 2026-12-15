import React, { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { logoutAll } from '@/api/me';
import { RolePage } from '@/components/shell/RolePage';
import { Button, ButtonLink } from '@/components/ui/Button';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { useAppStore } from '@/stores/useAppStore';
import { useThemeStore, type ThemePref } from '@/theme/theme';
import { PasswordForm } from './PasswordForm';
import { ProfilesSection } from './ProfilesSection';
import { RemindersSection } from './RemindersSection';
import { Alert, Section, errText, useL } from './ui';

export const SettingsPage: React.FC = () => {
  const l = useL();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { hash } = useLocation();
  const role = useAppStore((s) => s.user?.role);
  const setUser = useAppStore((s) => s.setUser);
  const { pref: preference, setPref: setPreference } = useThemeStore();
  const everywhere = useMutation({
    mutationFn: logoutAll,
    onSuccess: () => {
      window.localStorage.removeItem('token');
      window.sessionStorage.removeItem('token');
      setUser(null);
      qc.clear();
      navigate('/login');
    },
  });
  useEffect(() => {
    if (hash === '#reminders') document.getElementById('set-reminders')?.scrollIntoView();
  }, [hash, role]);
  const themes: [ThemePref, string][] = [
    ['light', l('Light', 'लाइट')],
    ['dark', l('Dark', 'डार्क')],
    ['system', l('System', 'सिस्टम')],
  ];
  return (
    <RolePage title={l('Settings', 'सेटिंग्स')}>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Section id="set-appearance" title={l('Appearance & language', 'दिखावट और भाषा')}>
          <div role="radiogroup" aria-label={l('Theme', 'थीम')} className="flex flex-wrap gap-2">
            {themes.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={preference === id}
                onClick={() => setPreference(id)}
                className={`min-h-tap rounded-pill px-4 text-sm font-medium ${preference === id ? 'bg-accent text-on-accent' : 'bg-surface-2 text-ink hover:bg-accent-soft'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mt-3">
            <LanguageSwitcher />
          </div>
        </Section>
        <Section id="set-account" title={l('Account', 'खाता')}>
          <div className="flex flex-wrap gap-2">
            <ButtonLink to="/profile" variant="outline" size="sm">{l('Edit profile', 'प्रोफ़ाइल बदलें')}</ButtonLink>
            <ButtonLink to="/subscription" variant="outline" size="sm">{l('Subscription', 'सदस्यता')}</ButtonLink>
            <ButtonLink to="/invoices" variant="outline" size="sm">{l('Invoices', 'इनवॉइस')}</ButtonLink>
          </div>
        </Section>
        {role === 'student' && <ProfilesSection />}
        <RemindersSection />
        <Section id="set-password" title={l('Password', 'पासवर्ड')}>
          <PasswordForm />
        </Section>
        <Section id="set-security" title={l('Devices & security', 'डिवाइस और सुरक्षा')}>
          <p className="text-sm text-muted">{l('Sign out of Ekluvya on every device, including this one.', 'इस डिवाइस समेत हर डिवाइस से लॉग आउट करें।')}</p>
          {everywhere.isError && <div className="mt-3"><Alert>{errText(everywhere.error, l('Could not sign out everywhere.', 'सभी डिवाइस से लॉग आउट नहीं हो सका।'))}</Alert></div>}
          <Button variant="outline" size="sm" className="mt-3" isLoading={everywhere.isPending} onClick={() => everywhere.mutate()}>
            {l('Log out of all devices', 'सभी डिवाइस से लॉग आउट')}
          </Button>
        </Section>
        <Section id="set-help" title={l('Help & support', 'सहायता')}>
          <ul className="flex flex-wrap gap-x-5 text-sm">
            {[
              ['/faq', l('FAQ', 'सामान्य प्रश्न')],
              ['/contact-us', l('Contact us', 'संपर्क करें')],
              ['/privacy-policy', l('Privacy policy', 'गोपनीयता नीति')],
            ].map(([to, label]) => (
              <li key={to}>
                <Link to={to} className="inline-flex min-h-tap items-center font-medium text-accent">{label}</Link>
              </li>
            ))}
          </ul>
        </Section>
        <Section id="set-delete" title={l('Delete account', 'खाता हटाएँ')}>
          <p className="text-sm text-muted">{l('Permanently remove your account and its data.', 'अपना खाता और डेटा स्थायी रूप से हटाएँ।')}</p>
          <ButtonLink to="/account-delete" variant="ghost" size="sm" className="mt-3 text-danger">
            {l('Delete my account', 'मेरा खाता हटाएँ')}
          </ButtonLink>
        </Section>
      </div>
    </RolePage>
  );
};
