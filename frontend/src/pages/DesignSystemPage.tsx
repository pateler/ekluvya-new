import React, { useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Bookmark, Search } from 'lucide-react';
import { Badge, Chip } from '@/components/ui/Badge';
import { Button, IconButton } from '@/components/ui/Button';
import { ChapterJourney } from '@/components/ui/ChapterJourney';
import { ClassSlider } from '@/components/ui/ClassSlider';
import { SubjectIcon } from '@/components/ui/Icons';
import { Logo } from '@/components/brand/Logo';
import { Breadcrumbs, CtaBand, FIELD, FeatureCard, Field, FormCard, HeroPanel, OtpInput, PageHeader, Panel, SectionHeading, StatCard, Stepper, TestimonialCard } from '@/components/ui/Kit';
import { ProgressBar, ProgressRing } from '@/components/ui/ProgressRing';
import { ProviderRow, ProviderRowSkeleton } from '@/components/ui/ProviderRow';
import { BarChart, DonutChart } from '@/components/ui/SimpleCharts';
import { StatBlock } from '@/components/ui/StatBlock';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Pills, Tabs } from '@/components/ui/Tabs';
import { Toast } from '@/components/ui/Toast';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { VideoCard } from '@/components/ui/VideoCard';

/** Token names only (values live in styles/tokens.css); swatches read the CSS variables, so they follow the theme. */
const COLOR_TOKENS = [
  'canvas', 'surface', 'surface-2', 'line', 'ink', 'muted', 'accent', 'accent-hover', 'accent-vivid', 'accent-soft',
  'indigo', 'indigo-soft', 'teal', 'teal-soft', 'success', 'success-soft', 'warning', 'warning-soft', 'danger', 'danger-soft', 'media',
];
const TRACKS = [1, 2, 3, 4, 5, 6, 7];
const JOURNEY = [
  { id: 'ch-1', number: 1, title: 'Mathematical Tools', progressPct: 40 },
  { id: 'ch-2', number: 2, title: 'Rational Numbers' },
  { id: 'ch-3', number: 3, title: 'Linear Equations' },
  { id: 'ch-4', number: 4, title: 'Understanding Quadrilaterals' },
  { id: 'ch-5', number: 5, title: 'Data Handling' },
];
const ROW = {
  id: 'ekluvya',
  name: 'Ekluvya',
  videoCount: 32,
  badge: 'most_watched' as const,
  rating: 4.6,
  ratingCount: 1284,
  videos: [
    { id: 'ds-1', title: 'Direct and Inverse Proportion', durationSec: 581, progressPct: 62, href: '/design-system' },
    { id: 'ds-2', title: 'Laws of Exponents', durationSec: 734, completed: true, progressPct: 100, href: '/design-system' },
    { id: 'ds-3', title: 'Cube and Cube Roots of a Number', durationSec: 1022, href: '/design-system' },
    { id: 'ds-4', title: 'Percentage, Profit and Loss with real-life examples', durationSec: 905, href: '/design-system' },
  ],
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="space-y-4">
    <h3 className="eyebrow">{title}</h3>
    {children}
  </section>
);

/** Every primitive, rendered once per theme. */
const Showcase: React.FC<{ theme: 'light' | 'dark' }> = ({ theme }) => {
  const [cls, setCls] = useState('8');
  const [tab, setTab] = useState('maths');
  const [pill, setPill] = useState('all');
  const [chapter, setChapter] = useState('ch-1');
  const id = `ds-${theme}`;
  return (
    <div data-theme={theme} className={`${theme === 'dark' ? 'dark ' : ''}space-y-10 rounded-3xl border border-line bg-canvas p-5 text-ink sm:p-8`}>
      <div className="flex items-center justify-between gap-3">
        <Logo variant="horizontal" height={36} />
        <Badge tone="neutral">{theme}</Badge>
      </div>

      <Section title="Colour tokens">
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 xl:grid-cols-7">
          {COLOR_TOKENS.map((c) => (
            <li key={c} className="text-xs">
              <span className="block h-12 rounded-xl border border-line" style={{ background: `var(--ek-${c})` }} aria-hidden="true" />
              <code className="mt-1 block text-muted">{c}</code>
            </li>
          ))}
          {TRACKS.map((n) => (
            <li key={n} className="text-xs">
              <span className="block h-12 rounded-xl" style={{ background: `var(--ek-track-${n})` }} aria-hidden="true" />
              <code className="mt-1 block text-muted">track-{n}</code>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Type · Poppins 400–700 (Latin + देवनागरी)">
        <p className="type-display">Learn like Ekluvya</p>
        <p className="type-h2">Mathematical Tools</p>
        <p className="type-h3">अध्याय 1 · गणितीय उपकरण</p>
        <p className="text-base text-muted">Body copy in muted ink on canvas.</p>
      </Section>

      <Section title="Buttons, badges, chips">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button isLoading>Loading</Button>
          <IconButton label="Search">
            <Search className="h-5 w-5" aria-hidden="true" />
          </IconButton>
          <IconButton label="Save" tone="accent">
            <Bookmark className="h-5 w-5" aria-hidden="true" />
          </IconButton>
          <ThemeToggle />
        </div>
        <div className="flex flex-wrap gap-2">
          {(['primary', 'accent', 'solid', 'success', 'warning', 'danger', 'indigo', 'teal', 'neutral'] as const).map((tone) => (
            <Badge key={tone} tone={tone}>
              {tone}
            </Badge>
          ))}
          <Chip>32 videos</Chip>
        </div>
      </Section>

      <Section title="Course header: class slider + subject tabs">
        <ClassSlider classes={['6', '7', '8', '9', '10'].map((c) => ({ id: c, label: c }))} value={cls} onChange={setCls} label={`Class (${theme})`} />
        <Tabs
          idPrefix={`${id}-subject`}
          label={`Subjects (${theme})`}
          value={tab}
          onChange={setTab}
          items={[
            { id: 'maths', label: 'Maths', icon: <SubjectIcon subject="maths" /> },
            { id: 'physics', label: 'Physics', icon: <SubjectIcon subject="physics" /> },
            { id: 'chemistry', label: 'Chemistry', icon: <SubjectIcon subject="chemistry" /> },
          ]}
        />
      </Section>

      <Section title="Chapter journey">
        <ChapterJourney chapters={JOURNEY} currentId={chapter} onSelect={setChapter} label={`Chapters (${theme})`} />
      </Section>

      <Section title="Provider pills + row + skeleton">
        <Pills
          label={`Providers (${theme})`}
          value={pill}
          onChange={setPill}
          options={[
            { id: 'all', label: 'All' },
            { id: 'ekluvya', label: 'Ekluvya' },
            { id: 'ahaguru', label: 'AhaGuru' },
            { id: 'tutorix', label: 'Tutorix' },
          ]}
        />
        <ProviderRow provider={ROW} />
        <ProviderRowSkeleton />
      </Section>

      <Section title="Cards, progress, stats">
        <div className="grid gap-4 sm:grid-cols-3">
          <VideoCard video={ROW.videos[0]} />
          <StatBlock label="XP" value="1,240" detail="+40 today" />
          <div className="flex items-center gap-4 rounded-3xl border border-line bg-surface p-5">
            <ProgressRing percent={64} size={72} strokeWidth={7} label="Daily goal">
              <span className="text-sm font-semibold tabular">64%</span>
            </ProgressRing>
            <ProgressBar percent={40} label="Chapter progress" className="flex-1" />
          </div>
        </div>
      </Section>

      <Section title="Charts">
        <div className="grid gap-4 lg:grid-cols-2">
          <BarChart caption={`Minutes by day (${theme})`} labels={['Mon', 'Tue', 'Wed', 'Thu', 'Fri']} series={[{ label: 'Minutes', values: [20, 35, 15, 40, 30] }]} />
          <DonutChart caption={`Quick checks (${theme})`} slices={[{ label: 'Correct', value: 12 }, { label: 'Wrong', value: 4 }]} />
        </div>
      </Section>

      <Section title="Feedback states">
        <div className="grid gap-4 lg:grid-cols-2">
          <EmptyState title="Nothing saved yet" body="Bookmark a video and it shows up here." />
          <ErrorState onRetry={() => undefined} />
        </div>
        <div className="flex flex-wrap gap-3">
          <Toast tone="success" message="Saved" onClose={() => undefined} />
          <Toast tone="error" message="Something went wrong" onClose={() => undefined} />
        </div>
      </Section>
    </div>
  );
};

/** /design-system: tokens and every primitive in light and dark (noindex). */
/** Page-pattern kit (from the Courses screen) and the real logo variants, per theme. */
const KitShowcase: React.FC<{ theme: 'light' | 'dark' }> = ({ theme }) => {
  const [otp, setOtp] = React.useState('');
  return (
    <div data-theme={theme} className={`${theme === 'dark' ? 'dark' : ''} space-y-4 rounded-3xl bg-canvas p-4 text-ink`}>
      <p className="eyebrow">{theme} · pattern kit</p>
      <Panel className="flex flex-wrap items-center gap-6">
        <Logo variant="mark" height={40} />
        <Logo variant="horizontal" height={36} />
        <Logo variant="stacked" height={72} />
      </Panel>
      <Panel>
        <PageHeader eyebrow="Maths · Chapter 1" title="Mathematical Tools" subtitle="PageHeader with back button and actions" back="/" actions={<Badge tone="accent">Action</Badge>} />
      </Panel>
      <Panel>
        <SectionHeading title="Ekluvya" count="32 videos" badge="Most watched" />
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Courses', to: '/home/courses' }, { label: 'Chapter' }]} />
      </Panel>
      <HeroPanel eyebrow="Learn smarter" title="India's educational OTT" copy="HeroPanel for marketing intros." />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard value="30,000+" label="Lessons" />
        <FeatureCard title="FeatureCard">Short supporting copy.</FeatureCard>
        <TestimonialCard quote="Clear lessons, great teachers." name="A parent" role="Class 8" />
      </div>
      <FormCard title="Sign in" helper="FormCard with the stacked logo" footer={<span>Secondary link</span>}>
        <Field id={`ds-phone-${theme}`} label="Mobile number" hint="10 digits">
          <input className={FIELD} inputMode="tel" />
        </Field>
        <Field id={`ds-otp-${theme}`} label="OTP">
          <OtpInput id={`ds-otp-${theme}`} value={otp} onChange={setOtp} />
        </Field>
      </FormCard>
      <Panel>
        <Stepper steps={['Plan', 'Details', 'Pay']} current={1} />
      </Panel>
      <CtaBand title="CtaBand" copy="One primary action." action={<Badge tone="accent">Start</Badge>} />
    </div>
  );
};

export const DesignSystemPage: React.FC = () => (
  <>
    <Helmet>
      <title>Ekluvya Design System — Tokens &amp; UI Primitives</title>
      <meta name="robots" content="noindex,nofollow" />
    </Helmet>
    <div className="mx-auto max-w-[1600px] space-y-8 px-4 py-10 sm:px-6">
      <div className="space-y-2">
        <Badge tone="accent">Design System v3 · Providers</Badge>
        <h1 className="type-display text-ink">Ekluvya design system</h1>
        <p className="max-w-3xl text-muted">
          One source of truth: <code>client/src/styles/tokens.css</code>. Components use token classes only, one typeface (Poppins), WCAG AA in both themes, and motion behind
          <code> prefers-reduced-motion</code>.
        </p>
      </div>
      <div className="grid gap-8 2xl:grid-cols-2">
        <KitShowcase theme="light" />
        <KitShowcase theme="dark" />
      </div>
      <div className="grid gap-8 2xl:grid-cols-2">
        <Showcase theme="light" />
        <Showcase theme="dark" />
      </div>
    </div>
  </>
);
