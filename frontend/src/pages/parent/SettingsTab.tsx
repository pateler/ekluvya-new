/** Parent settings: linked children, weekly digest, guardian consent and billing. */
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { linkChild } from '@/api/account';
import { getPlans } from '@/api/billing';
import { getPreferences, savePreferences, setConsent, unlinkChild, type Child, type Preferences } from '@/api/parent';
import { Field, FIELD } from '@/components/ui/Kit';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { ErrorState } from '@/components/ui/States';
import { Skeleton, toast } from '@/components/ui/Toast';
import { Alert, errText, Section, useL } from '@/pages/account/ui';

export const useChildrenRefresh = () => {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['parent-children'] });
    qc.invalidateQueries({ queryKey: ['children'] });
  };
};

export const LinkChildForm: React.FC = () => {
  const L = useL();
  const refresh = useChildrenRefresh();
  const [code, setCode] = useState('');
  const m = useMutation({
    mutationFn: () => linkChild(code.trim()),
    onSuccess: () => {
      setCode('');
      toast(L('Child linked.', 'बच्चा जोड़ दिया गया।'), 'success');
      refresh();
    },
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) m.mutate();
      }}
      className="space-y-3"
    >
      <Field id="parent-link-code" label={L('Link code', 'लिंक कोड')} hint={L('Your child creates this code in their Ekluvya account. It works once, for 24 hours.', 'बच्चा यह कोड अपने Ekluvya खाते में बनाता है। यह 24 घंटे में एक बार काम करता है।')}>
        <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} autoComplete="off" className={`${FIELD} uppercase tabular`} />
      </Field>
      {m.isError && <Alert>{errText(m.error, L('Could not link this code.', 'यह कोड जोड़ा नहीं जा सका।'))}</Alert>}
      <Button type="submit" disabled={!code.trim()} isLoading={m.isPending}>
        {L('Link child', 'बच्चे को जोड़ें')}
      </Button>
    </form>
  );
};

const Children: React.FC<{ items: Child[]; prefs: Preferences }> = ({ items, prefs }) => {
  const L = useL();
  const qc = useQueryClient();
  const refresh = useChildrenRefresh();
  const [removing, setRemoving] = useState<Child | null>(null);
  const unlink = useMutation({
    mutationFn: (id: string) => unlinkChild(id),
    onSuccess: () => {
      setRemoving(null);
      toast(L('Child removed.', 'बच्चा हटा दिया गया।'), 'success');
      refresh();
    },
    onError: (e) => toast(errText(e, L('Could not remove.', 'हटाया नहीं जा सका।')), 'error'),
  });
  const consent = useMutation({
    mutationFn: (v: { id: string; granted: boolean }) => setConsent(v.id, v.granted),
    onSuccess: (data) => qc.setQueryData(['parent-preferences'], data),
    onError: (e) => toast(errText(e, L('Could not save.', 'सहेजा नहीं जा सका।')), 'error'),
  });
  return (
    <>
      <ul className="divide-y divide-line">
        {items.map((c) => {
          const granted = prefs.consents.find((x) => x.student_id === c.id)?.granted ?? false;
          return (
            <li key={c.id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-ink">
                  {c.name}
                  {c.class ? <span className="font-normal text-muted"> · {L('Class', 'कक्षा')} {c.class}</span> : null}
                </p>
                <Button variant="ghost" size="sm" onClick={() => setRemoving(c)} aria-label={`${L('Unlink', 'हटाएँ')} ${c.name}`}>
                  {L('Unlink', 'हटाएँ')}
                </Button>
              </div>
              <label className="flex min-h-tap items-start gap-3 text-sm text-muted">
                <input type="checkbox" className="mt-1 h-5 w-5 accent-[var(--ek-accent)]" checked={granted} disabled={consent.isPending} onChange={(e) => consent.mutate({ id: c.id, granted: e.target.checked })} />
                {L(
                  `I am ${c.name}’s parent or guardian and I consent to Ekluvya processing their learning data (DPDP Act).`,
                  `मैं ${c.name} का अभिभावक हूँ और Ekluvya द्वारा उनके पढ़ाई के डेटा के उपयोग की सहमति देता/देती हूँ (DPDP अधिनियम)।`,
                )}
              </label>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted">
        {L('To ask for your child’s data to be deleted, contact us from the Contact page.', 'बच्चे का डेटा हटाने के अनुरोध के लिए संपर्क पेज से लिखें।')}
      </p>
      <Modal
        open={!!removing}
        onClose={() => setRemoving(null)}
        size="sm"
        title={L('Unlink child?', 'बच्चे को हटाएँ?')}
        description={L('You will stop seeing their progress. They can share a new code to link again.', 'उनकी प्रगति दिखना बंद हो जाएगी। दोबारा जोड़ने के लिए वे नया कोड दे सकते हैं।')}
        footer={
          <Button isLoading={unlink.isPending} onClick={() => removing && unlink.mutate(removing.id)}>
            {L('Unlink', 'हटाएँ')}
          </Button>
        }
      >
        <p className="text-sm text-ink">{removing?.name}</p>
      </Modal>
    </>
  );
};

const DigestForm: React.FC<{ initial: Preferences }> = ({ initial }) => {
  const L = useL();
  const qc = useQueryClient();
  const [form, setForm] = useState(initial);
  const m = useMutation({
    mutationFn: () => savePreferences({ digest_enabled: form.digest_enabled, digest_channel: form.digest_channel, language: form.language, quiet_hours: form.quiet_hours }),
    onSuccess: (data) => {
      qc.setQueryData(['parent-preferences'], data);
      toast(L('Settings saved.', 'सेटिंग सहेजी गई।'), 'success');
    },
  });
  const channels: [Preferences['digest_channel'], string, string][] = [
    ['email', L('Email', 'ईमेल'), L('Sent to the email on your account, once a week.', 'आपके खाते के ईमेल पर, सप्ताह में एक बार।')],
    ['whatsapp', 'WhatsApp', L('Saved as your choice. WhatsApp sending is not available yet.', 'आपकी पसंद सहेजी जाती है। WhatsApp पर भेजना अभी उपलब्ध नहीं है।')],
    ['in_app', L('In the app', 'ऐप में'), L('No message; read it on the AI analysis tab.', 'कोई संदेश नहीं; AI विश्लेषण टैब पर पढ़ें।')],
  ];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        m.mutate();
      }}
      className="space-y-4"
    >
      <label className="flex min-h-tap items-center gap-3 text-sm font-medium text-ink">
        <input type="checkbox" className="h-5 w-5 accent-[var(--ek-accent)]" checked={form.digest_enabled} onChange={(e) => setForm({ ...form, digest_enabled: e.target.checked })} />
        {L('Send me the weekly digest', 'मुझे साप्ताहिक सारांश भेजें')}
      </label>
      <fieldset className="space-y-1" disabled={!form.digest_enabled}>
        <legend className="mb-1 text-sm font-medium text-ink">{L('Channel', 'माध्यम')}</legend>
        {channels.map(([id, name, hint]) => (
          <label key={id} className="flex min-h-tap items-start gap-3 text-sm text-ink">
            <input type="radio" name="digest-channel" className="mt-1 h-5 w-5 accent-[var(--ek-accent)]" checked={form.digest_channel === id} onChange={() => setForm({ ...form, digest_channel: id })} />
            <span>
              {name}
              <span className="block text-xs text-muted">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <Field id="digest-language" label={L('Digest language', 'सारांश की भाषा')}>
        <select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value as 'en' | 'hi' })} className={FIELD}>
          <option value="en">English</option>
          <option value="hi">हिन्दी</option>
        </select>
      </Field>
      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="mb-1 text-sm font-medium text-ink">{L('Quiet hours (IST)', 'शांत समय (IST)')}</legend>
        {(['start', 'end'] as const).map((k) => (
          <Field key={k} id={`quiet-${k}`} label={k === 'start' ? L('From', 'से') : L('To', 'तक')}>
            <input type="time" required value={form.quiet_hours[k]} onChange={(e) => setForm({ ...form, quiet_hours: { ...form.quiet_hours, [k]: e.target.value } })} className={FIELD} />
          </Field>
        ))}
        <p className="col-span-2 text-xs text-muted">{L('Saved for message reminders. The weekly email does not use it yet.', 'संदेश रिमाइंडर के लिए सहेजा जाता है। साप्ताहिक ईमेल अभी इसका उपयोग नहीं करता।')}</p>
      </fieldset>
      {m.isError && <Alert>{errText(m.error, L('Could not save.', 'सहेजा नहीं जा सका।'))}</Alert>}
      <Button type="submit" isLoading={m.isPending}>
        {L('Save settings', 'सेटिंग सहेजें')}
      </Button>
    </form>
  );
};

const Billing: React.FC = () => {
  const L = useL();
  const plans = useQuery({ queryKey: ['plans-page'], queryFn: getPlans, retry: false });
  return (
    <>
      <p className="text-sm text-ink">
        {plans.isError
          ? L('Plan status could not be loaded.', 'प्लान की स्थिति लोड नहीं हुई।')
          : !plans.data
            ? L('Checking your plan…', 'आपका प्लान देखा जा रहा है…')
            : plans.data.subscribed
              ? L('You have an active subscription.', 'आपकी सदस्यता सक्रिय है।')
              : L('No active subscription.', 'कोई सक्रिय सदस्यता नहीं।')}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <ButtonLink to="/subscription" variant="outline">
          {L('Plans', 'प्लान')}
        </ButtonLink>
        <ButtonLink to="/invoices" variant="ghost">
          {L('Invoices', 'इनवॉइस')}
        </ButtonLink>
      </div>
    </>
  );
};

export const SettingsTab: React.FC<{ items: Child[] }> = ({ items }) => {
  const L = useL();
  const prefs = useQuery({ queryKey: ['parent-preferences'], queryFn: getPreferences });
  if (prefs.isError) return <ErrorState onRetry={() => prefs.refetch()} />;
  if (!prefs.data) return <Skeleton className="h-72" />;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <Section id="pa-linked" title={L('Linked children', 'जुड़े बच्चे')}>
          <Children items={items} prefs={prefs.data} />
        </Section>
        <Section id="pa-link" title={L('Link another child', 'और बच्चा जोड़ें')}>
          <LinkChildForm />
        </Section>
      </div>
      <div className="space-y-4">
        <Section id="pa-digest" title={L('Weekly digest', 'साप्ताहिक सारांश')}>
          <DigestForm initial={prefs.data} />
        </Section>
        <Section id="pa-billing" title={L('Billing', 'बिलिंग')}>
          <Billing />
        </Section>
      </div>
    </div>
  );
};
