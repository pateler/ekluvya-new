import React, { useState } from 'react';
import { Logo } from '@/components/brand/Logo';
import { Helmet } from 'react-helmet-async';
import { createLegacyLead } from '@/api/account';
import { Mail, Phone } from 'lucide-react';
import { BRAND } from '@/shared/constants';
import { Accordion, Badge, Button } from '@/components/ui';
import { ResourcesSection, UserGuideSection } from './MarketingExtras';

export const AboutPage: React.FC = () => (
  <>
    <Helmet>
      <title>About Ekluvya — Built for Every Kind of Learner</title>
      <link rel="canonical" href="https://ekluvya.guru/about" />
    </Helmet>
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6">
      <Badge tone="primary">About Ekluvya</Badge>
      <h1 className="type-display text-ink">Built for Every Kind of Learner</h1>
      <p className="text-base leading-relaxed text-ink-muted">
        Operated by {BRAND.legalEntity}, Ekluvya gives every student from Nursery to Class 12,
        IIT-JEE, and NEET access to 30,000+ structured video lessons across 200+ partner schools
        and direct-to-home learners.
      </p>
      <div className="flex items-center gap-6 rounded-card border border-borderc bg-surface p-6">
        <Logo variant="stacked" height={80} className="shrink-0" />
        <div>
          <h2 className="type-h3 text-ink">Why “Educational OTT”?</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Students choose their preferred educator for any topic, learn in English or Hindi,
            download lessons offline on Android &amp; iOS, and keep parents informed weekly.
          </p>
        </div>
      </div>
      <ResourcesSection />
    </div>
  </>
);

export const ContactPage: React.FC = () => {
  const [form, setForm] = useState({ name: '', email: '', phone: '', message: '' });
  const [status, setStatus] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('sending');
    try {
      // MIGRATION-NOTE (audit 2026-12-14): old lead API (/api/v1/public/leads was dropped). Rebuilt in Phase 5.
      await createLegacyLead({ name: form.name, phone: form.phone, email: form.email || undefined, challenge: form.message, contactSource: 'contact-page' });
      setStatus('done');
    } catch {
      setStatus('error');
    }
  };

  return (
    <>
      <Helmet>
        <title>Contact Us — Ekluvya Support</title>
        <link rel="canonical" href="https://ekluvya.guru/contact" />
      </Helmet>
      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-8 px-4 py-12 sm:px-6 md:grid-cols-12">
        <div className="space-y-4 md:col-span-5">
          <Badge tone="primary">Get in Touch</Badge>
          <h1 className="type-display text-ink">We’re Here to Help</h1>
          <p className="text-sm text-ink-muted">
            Questions about plans, trials, school partnerships, or parent linking? Reach our team
            directly.
          </p>
          <div className="space-y-2 text-sm text-ink">
            <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-primary" /> {BRAND.supportPhone}</p>
            <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-primary" /> {BRAND.supportEmail}</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-4 rounded-card border border-borderc bg-surface p-6 shadow-card md:col-span-7">
          <h2 className="type-h3 text-ink">Send a Message</h2>
          <input
            required
            placeholder="Full Name *"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="min-h-[42px] w-full rounded-lg border border-borderc px-3 text-sm"
          />
          <input
            required
            type="email"
            placeholder="Email Address *"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="min-h-[42px] w-full rounded-lg border border-borderc px-3 text-sm"
          />
          <input
            required
            placeholder="10-digit Mobile Number *"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="min-h-[42px] w-full rounded-lg border border-borderc px-3 text-sm"
          />
          <textarea
            rows={3}
            placeholder="How can we help?"
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            className="w-full rounded-lg border border-borderc p-3 text-sm"
          />
          <Button type="submit" fullWidth isLoading={status === 'sending'}>Submit Message</Button>
          {status === 'done' && <p className="text-xs font-semibold text-success">Message received! We will respond shortly.</p>}
          {status === 'error' && <p className="text-xs font-semibold text-danger">Enter a valid 10-digit Indian mobile &amp; email.</p>}
        </form>
      </div>
    </>
  );
};

export const FaqPage: React.FC = () => (
  <>
    <Helmet>
      <title>Frequently Asked Questions — Ekluvya</title>
      <link rel="canonical" href="https://ekluvya.guru/faq" />
    </Helmet>
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6">
      <Badge tone="primary">Help Centre</Badge>
      <h1 className="type-display text-ink">Frequently Asked Questions</h1>
      <Accordion
        items={[
          { id: '1', title: 'How do I start a 7-day free trial?', content: 'Click Login, verify your phone via OTP, choose your class & board, and begin learning right away.' },
          { id: '2', title: 'Can I watch videos offline?', content: 'Yes, download lessons inside the Ekluvya Android or iOS app for offline playback.' },
          { id: '3', title: 'How do parents receive weekly progress digests?', content: 'Link a parent phone during onboarding or from Settings to receive automatic weekly WhatsApp & email reports.' },
          { id: '4', title: 'How do schools partner with Ekluvya?', content: 'Submit a demo request on the For Schools page or call +91 7815997070 for institutional pricing.' },
        ]}
      />
      <UserGuideSection />
    </div>
  </>
);

export const PolicyPage: React.FC<{
  title: string;
  slug: string;
  summary: string;
}> = ({ title, slug, summary }) => (
  <>
    <Helmet>
      <title>{title} — Ekluvya</title>
      <link rel="canonical" href={`https://ekluvya.guru/${slug}`} />
    </Helmet>
    <article className="mx-auto max-w-4xl space-y-4 px-4 py-12 sm:px-6">
      <Badge tone="neutral">Legal &amp; Compliance • Last Updated 10 April 2026</Badge>
      <h1 className="type-display text-ink">{title}</h1>
      <p className="text-sm leading-7 text-ink-muted sm:text-base">{summary}</p>
      <div className="rounded-card border border-borderc bg-surface p-6 text-sm leading-7 text-ink">
        <p>
          This service is operated by <strong>{BRAND.legalEntity}</strong> (“EKLUVYA”). For
          grievances, refund inquiries, or DPDP Act data requests, contact{' '}
          <a href={`mailto:${BRAND.supportEmail}`} className="font-semibold text-primary underline">
            {BRAND.supportEmail}
          </a>{' '}
          or call {BRAND.supportPhone}.
        </p>
      </div>
    </article>
  </>
);
