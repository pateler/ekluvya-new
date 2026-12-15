import React, { useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useNavigate } from 'react-router';
import { CheckCircle2, FileDown, MonitorPlay, PlayCircle, Smartphone } from 'lucide-react';
import { BRAND } from '@/shared/constants';
import { createLegacyLead } from '@/api/account';
import { useT } from '@/i18n';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';

/** Policy routes. The first six keep their exact SSR copy; the last six port the old site's extra policies. */
export const POLICY_PAGES: { slug: string; title: string; summary: string }[] = [
  { slug: 'privacy-policy', title: 'Privacy Policy', summary: "How Kenexcel Software Private Limited (EKLUVYA) collects, uses, protects, and deletes learner and guardian data in accordance with India's DPDP Act." },
  { slug: 'cookie-policy', title: 'Cookie Policy', summary: 'How Ekluvya uses essential session cookies, sticky class/board preferences, and optional analytics cookies.' },
  { slug: 'refund-and-cancellation-policy', title: 'Refund & Cancellation Policy', summary: 'Terms covering 7-day trial cancellations, subscription renewals, and refund requests for individual and family subscriptions.' },
  { slug: 'delivery-policy', title: 'Delivery Policy', summary: 'Instant digital provisioning of video courses, PDF chapter notes, and mobile app access upon trial or subscription activation.' },
  { slug: 'grievance-redressal-policy', title: 'Grievance Redressal Policy', summary: 'Escalation process and timelines for resolving learner, parent, or institutional grievances.' },
  { slug: 'terms-of-service', title: 'Terms of Service', summary: 'Terms governing access to Ekluvya video courses, AI doubt tools, and institutional accounts.' },
  { slug: 'gdpr-compliance', title: 'GDPR Compliance', summary: 'How Ekluvya honours access, correction, portability and erasure requests from learners and guardians outside India.' },
  { slug: 'trademark-policy', title: 'Trademark Policy', summary: 'Permitted and prohibited uses of the EKLUVYA name, logo and partner marks.' },
  { slug: 'anti-spam-policy', title: 'Anti-Spam Policy', summary: 'Our consent-first rules for SMS, WhatsApp and email, and how to opt out at any time.' },
  { slug: 'compliance', title: 'Compliance', summary: 'Regulatory frameworks Ekluvya follows, including the DPDP Act, IT Rules and consumer-protection requirements.' },
  { slug: 'ipr-complaints', title: 'IPR Complaints', summary: 'How rights holders can report content that infringes copyright or other intellectual property.' },
  { slug: 'security', title: 'Security', summary: 'How we protect accounts, payments and learning data, and how to report a vulnerability responsibly.' },
];

const input = 'min-h-tap w-full rounded-2xl border border-line bg-canvas px-4 text-sm text-ink placeholder:text-muted';
const PHONE = /^[6-9]\d{9}$/;

/** /e-learning and /study-online ad landers (+ /thanks). Lead goes to the old /api/leads/create, same payload as before. */
export const LanderPage: React.FC<{ variant: 'e-learning' | 'study-online'; thanks?: boolean }> = ({ variant, thanks }) => {
  const { t } = useT();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', role: 'student', stage: '', challenge: '', preferredTime: '', whatsapp: true });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value }));
  const canonical = `https://ekluvya.guru/${variant}${thanks ? '/thanks' : ''}`;

  if (thanks) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center">
        <Helmet>
          <title>{`${t('marketing.lander.thanksTitle')} — Ekluvya`}</title>
          <meta name="robots" content="noindex" />
          <link rel="canonical" href={canonical} />
        </Helmet>
        <CheckCircle2 className="h-14 w-14 text-success" aria-hidden="true" />
        <h1 className="type-h2 mt-4 text-ink">{t('marketing.lander.thanksTitle')}</h1>
        <p className="mt-2 text-muted">{t('marketing.lander.thanksBody')}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <ButtonLink to="/courses">{t('marketing.lander.browse')}</ButtonLink>
          <ButtonLink to="/" variant="outline">
            {t('common.goHome')}
          </ButtonLink>
        </div>
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.fullName.trim().length < 2) return setError(t('marketing.lander.errName'));
    if (!PHONE.test(form.phone)) return setError(t('marketing.lander.errPhone'));
    setBusy(true);
    try {
      await createLegacyLead({
        name: form.fullName.trim(),
        phone: form.phone,
        email: form.email.trim(),
        role: form.role,
        stage: form.stage,
        challenge: form.challenge.trim(),
        preferredTime: form.preferredTime,
        whatsapp: form.whatsapp,
        contactSource: 'META FORM LEAD',
      });
      navigate(`/${variant}/thanks`);
    } catch {
      setError(t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:items-center">
      <Helmet>
        <title>{`${t(variant === 'e-learning' ? 'marketing.lander.elTitle' : 'marketing.lander.soTitle')} — Ekluvya`}</title>
        <meta name="description" content={t('marketing.lander.sub')} />
        <link rel="canonical" href={canonical} />
      </Helmet>
      <div>
        <Badge tone="accent">{t('marketing.lander.badge')}</Badge>
        <h1 className="type-display mt-3 text-ink">{t(variant === 'e-learning' ? 'marketing.lander.elTitle' : 'marketing.lander.soTitle')}</h1>
        <p className="mt-4 text-base text-muted">{t('marketing.lander.sub')}</p>
        <ul className="mt-6 space-y-3 text-sm text-ink">
          {(['marketing.lander.p1', 'marketing.lander.p2', 'marketing.lander.p3'] as const).map((k) => (
            <li key={k} className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
              {t(k)}
            </li>
          ))}
        </ul>
      </div>
      <form onSubmit={submit} noValidate className="space-y-3 rounded-3xl border border-line bg-surface p-6 shadow-2" aria-labelledby="lander-form-title">
        <h2 id="lander-form-title" className="type-h3 text-ink">
          {t('marketing.lander.formTitle')}
        </h2>
        <label className="block text-sm font-medium text-ink" htmlFor="ld-name">
          {t('marketing.lander.name')}
          <input id="ld-name" required autoComplete="name" value={form.fullName} onChange={set('fullName')} className={`${input} mt-1`} />
        </label>
        <label className="block text-sm font-medium text-ink" htmlFor="ld-phone">
          {t('marketing.lander.phone')}
          <input id="ld-phone" required inputMode="numeric" autoComplete="tel-national" maxLength={10} value={form.phone} onChange={set('phone')} className={`${input} mt-1 tabular`} />
        </label>
        <label className="block text-sm font-medium text-ink" htmlFor="ld-email">
          {t('marketing.lander.email')} <span className="text-muted">({t('common.optional')})</span>
          <input id="ld-email" type="email" autoComplete="email" value={form.email} onChange={set('email')} className={`${input} mt-1`} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-ink" htmlFor="ld-role">
            {t('marketing.lander.iam')}
            <select id="ld-role" value={form.role} onChange={set('role')} className={`${input} mt-1`}>
              <option value="student">{t('common.role.student')}</option>
              <option value="parent">{t('common.role.parent')}</option>
              <option value="teacher">{t('common.role.teacher')}</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-ink" htmlFor="ld-stage">
            {t('marketing.lander.stage')}
            <select id="ld-stage" value={form.stage} onChange={set('stage')} className={`${input} mt-1`}>
              <option value="">—</option>
              {['Pre-Primary', 'Class 1-5', 'Class 6-8', 'Class 9-10', 'Class 11-12', 'IIT JEE', 'NEET', 'College'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="block text-sm font-medium text-ink" htmlFor="ld-challenge">
          {t('marketing.lander.challenge')} <span className="text-muted">({t('common.optional')})</span>
          <textarea id="ld-challenge" rows={2} maxLength={500} value={form.challenge} onChange={set('challenge')} className={`${input} mt-1 py-2`} />
        </label>
        <label className="block text-sm font-medium text-ink" htmlFor="ld-time">
          {t('marketing.lander.time')}
          <select id="ld-time" value={form.preferredTime} onChange={set('preferredTime')} className={`${input} mt-1`}>
            <option value="">—</option>
            <option value="morning">{t('marketing.lander.morning')}</option>
            <option value="afternoon">{t('marketing.lander.afternoon')}</option>
            <option value="evening">{t('marketing.lander.evening')}</option>
          </select>
        </label>
        <label className="flex min-h-tap items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={form.whatsapp} onChange={set('whatsapp')} className="h-4 w-4 accent-(--ek-accent)" />
          {t('marketing.lander.whatsapp')}
        </label>
        {error && (
          <p role="alert" className="rounded-2xl bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" isLoading={busy}>
          {t('marketing.lander.submit')}
        </Button>
        <p className="text-xs text-muted">
          {t('marketing.lander.consent')}{' '}
          <Link to="/privacy-policy" className="font-medium text-accent underline">
            {t('marketing.lander.privacy')}
          </Link>
        </p>
      </form>
    </div>
  );
};

/** /videos — the old public video showcase, now a gateway to free sample lessons (no third-party embeds: CSP). */
export const VideosPage: React.FC = () => {
  const { t } = useT();
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <Helmet>
        <title>{`${t('marketing.videos.title')} — Ekluvya`}</title>
        <meta name="description" content={t('marketing.videos.sub')} />
        <link rel="canonical" href="https://ekluvya.guru/videos" />
      </Helmet>
      <Badge tone="accent">{t('marketing.videos.badge')}</Badge>
      <h1 className="type-display mt-3 text-ink">{t('marketing.videos.title')}</h1>
      <p className="mt-3 max-w-2xl text-muted">{t('marketing.videos.sub')}</p>
      <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {[
          // MIGRATION-NOTE (audit 2026-12-14): /exams/* (dropped v1 hubs) -> the old JEE/NEET exam page.
          { to: '/home/courses', title: 'marketing.videos.school', icon: PlayCircle },
          { to: '/exam', title: 'marketing.videos.jee', icon: MonitorPlay },
          { to: '/exam', title: 'marketing.videos.neet', icon: MonitorPlay },
        ].map(({ to, title, icon: Icon }, i) => (
          <li key={title}>
            <Link to={to} className="group block overflow-hidden rounded-3xl border border-line bg-surface shadow-1 transition-shadow hover:shadow-2">
              <div className="ek-thumb-art flex aspect-video items-center justify-center" style={{ color: `var(--ek-track-${i + 1})` }}>
                <Icon className="h-12 w-12 opacity-90 transition-transform group-hover:scale-110 motion-reduce:transition-none" aria-hidden="true" />
              </div>
              <p className="p-4 font-semibold text-ink">{t(title as 'marketing.videos.school')}</p>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-sm text-muted">
        {t('marketing.videos.more')}{' '}
        <a href={BRAND.social.youtube} target="_blank" rel="noopener noreferrer" className="font-medium text-accent underline">
          YouTube
        </a>
      </p>
    </div>
  );
};

/** About#resources — where /promo-video and /brochure 301 to. */
export const ResourcesSection: React.FC = () => {
  const { t } = useT();
  return (
    <section id="resources" aria-labelledby="resources-title" className="scroll-mt-24 rounded-3xl border border-line bg-surface p-6">
      <h2 id="resources-title" className="type-h3 text-ink">
        {t('marketing.resources.title')}
      </h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <a href={BRAND.social.youtube} target="_blank" rel="noopener noreferrer" className="flex min-h-tap items-center gap-3 rounded-2xl bg-surface-2 p-4 text-sm font-medium text-ink hover:text-accent">
          <PlayCircle className="h-6 w-6 text-accent" aria-hidden="true" />
          {t('marketing.resources.promo')}
        </a>
        <a href="/files/brochure.pdf" download className="flex min-h-tap items-center gap-3 rounded-2xl bg-surface-2 p-4 text-sm font-medium text-ink hover:text-accent">
          <FileDown className="h-6 w-6 text-accent" aria-hidden="true" />
          {t('marketing.resources.brochure')}
        </a>
      </div>
    </section>
  );
};

/** FAQ#web-guide / #app-guide — where /user-guide-web and /user-guide-app 301 to. */
export const UserGuideSection: React.FC = () => {
  const { t } = useT();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <section id="web-guide" aria-labelledby="web-guide-title" className="scroll-mt-24 rounded-3xl border border-line bg-surface p-6">
        <MonitorPlay className="h-7 w-7 text-accent" aria-hidden="true" />
        <h2 id="web-guide-title" className="type-h3 mt-2 text-ink">
          {t('marketing.guide.web')}
        </h2>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>{t('marketing.guide.w1')}</li>
          <li>{t('marketing.guide.w2')}</li>
          <li>{t('marketing.guide.w3')}</li>
        </ol>
        <a href="/files/user-guide-web.pdf" download className="mt-4 inline-flex min-h-tap items-center gap-2 text-sm font-medium text-accent underline">
          <FileDown className="h-4 w-4" aria-hidden="true" />
          {t('marketing.guide.pdf')}
        </a>
      </section>
      <section id="app-guide" aria-labelledby="app-guide-title" className="scroll-mt-24 rounded-3xl border border-line bg-surface p-6">
        <Smartphone className="h-7 w-7 text-accent" aria-hidden="true" />
        <h2 id="app-guide-title" className="type-h3 mt-2 text-ink">
          {t('marketing.guide.app')}
        </h2>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>{t('marketing.guide.a1')}</li>
          <li>{t('marketing.guide.a2')}</li>
          <li>{t('marketing.guide.a3')}</li>
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          <a href={BRAND.playStoreUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-tap items-center rounded-pill border border-line px-4 text-sm font-medium text-ink hover:border-accent">
            Google Play
          </a>
          <a href={BRAND.appStoreUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-tap items-center rounded-pill border border-line px-4 text-sm font-medium text-ink hover:border-accent">
            App Store
          </a>
        </div>
      </section>
    </div>
  );
};
