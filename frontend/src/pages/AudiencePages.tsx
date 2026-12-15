import React, { useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { createLegacyLead } from '@/api/account';
import { Link } from 'react-router';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { Badge, Button } from '@/components/ui';

export const ForParentsPage: React.FC = () => (
  <>
    <Helmet>
      <title>For Parents — Track Progress, Screen-Time Safety &amp; Outcomes | Ekluvya</title>
      <meta
        name="description"
        content="Why Indian parents trust Ekluvya: weekly WhatsApp progress digests, DPDP child-safety consent, offline learning, and clear INR pricing."
      />
      <link rel="canonical" href="https://ekluvya.guru/for-parents" />
    </Helmet>

    <section className="border-b border-borderc bg-linear-to-br from-accent-soft via-canvas to-surface-2 py-12">
      <div className="mx-auto max-w-5xl px-4 text-center sm:px-6">
        <Badge tone="primary">Built for Indian Parents</Badge>
        <h1 className="type-display mt-3 text-ink">
          Know Exactly How Your Child Is Learning — Without Nagging
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-sm text-ink-muted sm:text-base">
          Weekly WhatsApp &amp; email digests, topic-level weak-area alerts, ad-free distraction-free
          video playback, and verifiable DPDP Act parental consent.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link to="/home/courses">
            <Button size="lg">Explore courses</Button>
          </Link>
          <Link to="/pricing">
            <Button variant="outline" size="lg">Compare Family Plans</Button>
          </Link>
        </div>
      </div>
    </section>

    <section className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-12 sm:px-6 md:grid-cols-3">
      {[
        {
          title: 'Weekly WhatsApp Digest',
          body: 'Receive plain-language English or Hindi summaries every Sunday covering videos watched, chapter mastery, and 1 suggested action.',
        },
        {
          title: 'Distraction-Free & Ad-Free',
          body: 'No YouTube recommendations, no ads, and offline mobile app downloads so students study safely even on limited data.',
        },
        {
          title: 'DPDP Child-Safety First',
          body: 'Verifiable guardian consent for learners under 18, opt-in-only leaderboards, and strict AI guardrails.',
        },
      ].map((card) => (
        <article key={card.title} className="rounded-card border border-borderc bg-surface p-6 shadow-card">
          <ShieldCheck className="h-6 w-6 text-primary" aria-hidden="true" />
          <h2 className="type-h3 mt-3 text-ink">{card.title}</h2>
          <p className="mt-2 text-sm text-ink-muted">{card.body}</p>
        </article>
      ))}
    </section>
  </>
);

export const ForSchoolsPage: React.FC = () => {
  const [form, setForm] = useState({ name: '', phone: '', institutionName: '', studentCount: '250', city: '' });
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  const submitDemo = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('sending');
    try {
      // MIGRATION-NOTE (audit 2026-12-14): old lead API (/api/v1/public/leads was dropped). Rebuilt in Phase 5.
      await createLegacyLead({
        name: form.name,
        phone: form.phone,
        role: 'school',
        challenge: `${form.institutionName}, ${form.city}, ${Number(form.studentCount) || 100} students`,
        contactSource: 'for-schools',
      });
      setStatus('sent');
    } catch {
      setStatus('error');
    }
  };

  return (
    <>
      <Helmet>
        <title>Ekluvya for Schools &amp; Colleges — Blended Learning &amp; LMS Analytics</title>
        <meta
          name="description"
          content="Partner with Ekluvya for school-wide blended learning, bulk student licences, and teacher/principal analytics dashboards."
        />
        <link rel="canonical" href="https://ekluvya.guru/for-schools" />
      </Helmet>

      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-6">
          <Badge tone="accent">Trusted by 200+ Partner Schools</Badge>
          <h1 className="type-display text-ink">
            Blended Learning &amp; Analytics Built for Indian Schools
          </h1>
          <p className="text-sm text-ink-muted sm:text-base">
            Equip every classroom and student with 30,000+ curriculum-mapped lessons, instant chapter
            assessments, and a unified Principal &amp; Teacher Analytics Portal.
          </p>
          <ul className="space-y-2.5 text-sm text-ink">
            {[
              'Bulk institutional licences with dedicated onboarding',
              'Teacher/Parent progress & weak-topic class heatmaps',
              'Works smoothly in smart classrooms and low-bandwidth homes',
            ].map((pt) => (
              <li key={pt} className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                <span>{pt}</span>
              </li>
            ))}
          </ul>
        </div>

        <form
          onSubmit={submitDemo}
          className="space-y-4 rounded-card border border-borderc bg-surface p-6 shadow-card lg:col-span-6"
        >
          <h2 className="type-h3 text-ink">Request a School Demo &amp; Quote</h2>
          <div>
            <label htmlFor="b2b-name" className="text-xs font-bold text-ink">Your Name *</label>
            <input
              id="b2b-name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-borderc px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="b2b-phone" className="text-xs font-bold text-ink">Phone Number *</label>
              <input
                id="b2b-phone"
                required
                placeholder="10-digit mobile"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-borderc px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="b2b-city" className="text-xs font-bold text-ink">City</label>
              <input
                id="b2b-city"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-borderc px-3 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="b2b-inst" className="text-xs font-bold text-ink">School / College Name *</label>
              <input
                id="b2b-inst"
                required
                value={form.institutionName}
                onChange={(e) => setForm({ ...form, institutionName: e.target.value })}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-borderc px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="b2b-count" className="text-xs font-bold text-ink">Estimated Students</label>
              <input
                id="b2b-count"
                type="number"
                value={form.studentCount}
                onChange={(e) => setForm({ ...form, studentCount: e.target.value })}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-borderc px-3 text-sm"
              />
            </div>
          </div>
          <Button type="submit" fullWidth isLoading={status === 'sending'}>
            Request School Demo
          </Button>
          {status === 'sent' && (
            <p className="text-xs font-semibold text-success">
              Thank you! Our institutional team will reach out within 1 business day.
            </p>
          )}
          {status === 'error' && (
            <p className="text-xs font-semibold text-danger">
              Please check the phone number (10-digit Indian mobile) and try again.
            </p>
          )}
        </form>
      </div>
    </>
  );
};
