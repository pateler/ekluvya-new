/**
 * "/" — the OLD landing page (pages/LandingPage + pages/Home sections), rebuilt with the pattern kit.
 * Order: banner carousel · stats bar · continue watching (signed in) · why choose us · courses (live tracks)
 * · providers · sample lessons · pricing (live /api/subscriptions) · testimonials · directors · newsletter · CTA.
 * Marketing nav, footer and floating action buttons come from PublicLayout.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  Brain,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  IndianRupee,
  Mail,
  MonitorSmartphone,
  Play,
  School,
  Smile,
  Trophy,
  Users,
  Video,
} from 'lucide-react';
import type { SsrPayload } from '@/types/ssr';
import { useTracks } from '@/api/hooks';
import { legacyToken } from '@/api/http';
import { getContinue } from '@/api/learner';
import { listMarketingPlans } from '@/api/account';
import { ButtonLink } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { ErrorState } from '@/components/ui/States';
import {
  CtaBand,
  FeatureCard,
  Panel,
  SectionHeading,
  StatCard,
  TestimonialCard,
} from '@/components/ui/Kit';
import { Logo } from '@/components/brand/Logo';
import {
  BANNER_FEATURES,
  BANNER_SLIDES,
  CHOOSE_US,
  DEFAULT_PLAN_FEATURES,
  DIRECTORS,
  FEATURES,
  HOME_META,
  PROVIDERS,
  SAMPLE_LESSONS,
  SITE_URL,
  STATIC_PLANS,
  STATS_BAR,
  TESTIMONIALS,
  orgSchema,
  trackArt,
  webSiteSchema,
} from './home/homeContent';

const WRAP = 'mx-auto w-full max-w-7xl px-4 sm:px-6';
const FEATURE_ICONS = [BookOpen, GraduationCap, MonitorSmartphone, Trophy, Brain, School];
const STAT_ICONS = [Video, Users, IndianRupee];
const CHOOSE_ICONS = [GraduationCap, Users, Smile];

/** Client-only "is signed in" (the token lives in storage; SSR always renders the signed-out page). */
function useSignedIn() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => setSignedIn(!!legacyToken()), []);
  return signedIn;
}

const Section: React.FC<{
  id: string;
  title: string;
  eyebrow?: string;
  copy?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}> = ({ id, title, eyebrow, copy, actions, children }) => (
  <Panel aria-labelledby={`${id}-title`} id={id} className="scroll-mt-24">
    {eyebrow && <p className="eyebrow">{eyebrow}</p>}
    <SectionHeading id={`${id}-title`} title={title} actions={actions} />
    {copy && <p className="-mt-1 mb-4 max-w-2xl text-sm text-muted">{copy}</p>}
    {children}
  </Panel>
);

/* ── Banner carousel (old BannerCarousel: hero copy + 2 slides + 4 feature tiles) ── */
const BannerCarousel: React.FC = () => {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const count = BANNER_SLIDES.length;
  useEffect(() => {
    if (paused || count < 2) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % count), 6000);
    return () => window.clearInterval(id);
  }, [paused, count]);
  const go = (d: number) => setIndex((i) => (i + d + count) % count);
  const slide = BANNER_SLIDES[index];

  return (
    <Panel className="grid items-center gap-6 lg:grid-cols-12 lg:p-10">
      <div className="lg:col-span-6">
        <p className="eyebrow">EKLUVYA</p>
        <h1 className="type-display mt-2 text-ink">
          Empowering <span className="text-accent">Every Student</span> to Learn, Grow &amp; Succeed
        </h1>
        <p className="mt-3 max-w-xl text-base text-muted">
          Transform the way students learn with expert-designed courses, engaging activities, and a
          flexible online platform that supports learning at every stage.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink to="/home/courses" size="lg">
            Find Courses <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </ButtonLink>
          <ButtonLink to="/enterprise-contact" size="lg" variant="outline">
            Best Schools <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </ButtonLink>
        </div>
      </div>

      <div
        className="lg:col-span-6"
        role="region"
        aria-roledescription="carousel"
        aria-label="Banner images"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
      >
        <div className="relative aspect-video overflow-hidden rounded-2xl border border-line bg-surface-2">
          {broken[slide.id] ? (
            <div className="flex h-full items-center justify-center text-sm text-muted">
              Image unavailable
            </div>
          ) : (
            <img
              key={slide.id}
              src={slide.image}
              alt={slide.alt}
              className="ek-enter h-full w-full object-cover"
              fetchPriority={index === 0 ? 'high' : 'auto'}
              onError={() => setBroken((b) => ({ ...b, [slide.id]: true }))}
            />
          )}
          {count > 1 && (
            <>
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label="Previous slide"
                className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-pill border border-line bg-surface text-ink shadow-1"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label="Next slide"
                className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-pill border border-line bg-surface text-ink shadow-1"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
        {count > 1 && (
          <div className="mt-3 flex justify-center gap-1" role="group" aria-label="Choose slide">
            {BANNER_SLIDES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Slide ${i + 1} of ${count}`}
                aria-current={i === index}
                className="flex h-11 w-11 items-center justify-center"
              >
                <span
                  className={`block h-2 rounded-pill transition-all duration-fast ${i === index ? 'w-6 bg-accent' : 'w-2 bg-line'}`}
                />
              </button>
            ))}
          </div>
        )}
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 lg:col-span-12 lg:grid-cols-4">
        {BANNER_FEATURES.map((f, i) => {
          const Icon = FEATURE_ICONS[[0, 1, 2, 5][i]];
          return (
            <li key={f.title}>
              <FeatureCard icon={<Icon className="h-5 w-5" aria-hidden="true" />} title={f.title}>
                {f.desc}
              </FeatureCard>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
};

/* ── Continue watching (old ContinueWatchingContainer, signed in only) ── */
const ContinueWatching: React.FC = () => {
  const q = useQuery({ queryKey: ['continue', 'home'], queryFn: () => getContinue(10) });
  const items = q.data?.items ?? [];
  if (q.isLoading || q.isError || items.length === 0) return null;
  return (
    <Section
      id="continue-watching"
      title="Continue Watching"
      actions={
        <Link to="/continue-watching/all" className="text-sm font-semibold text-accent">
          View all
        </Link>
      }
    >
      <ul className="flex snap-x gap-3 overflow-x-auto pb-2">
        {items.map((v) => {
          const pct = Math.round(
            v.percent ?? (v.duration_sec ? (v.position_sec / v.duration_sec) * 100 : 0),
          );
          return (
            <li key={v.video_id} className="w-64 shrink-0 snap-start">
              <Link
                to={`/app/watch/v/${encodeURIComponent(v.video_id)}`}
                className="block rounded-2xl border border-line bg-surface p-3 hover:border-accent"
              >
                <div className="flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-surface-2">
                  {v.thumbnail_url ? (
                    <img
                      src={v.thumbnail_url}
                      alt=""
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <Play className="h-8 w-8 text-muted" aria-hidden="true" />
                  )}
                </div>
                <p className="mt-2 line-clamp-2 text-sm font-semibold text-ink">{v.title}</p>
                <div
                  className="mt-2 h-1.5 overflow-hidden rounded-pill bg-surface-2"
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${pct}% watched`}
                >
                  <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </Section>
  );
};

/* ── Courses: live staging tracks (old CoursesSection → /api/home/get-home-data) ── */
const TrackCard: React.FC<{ title: string; to: string }> = ({ title, to }) => {
  const [failed, setFailed] = useState(false);
  const art = trackArt(title);
  return (
    <Link
      to={to}
      className="group block rounded-2xl border border-line bg-surface p-3 transition-colors duration-fast hover:border-accent"
    >
      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl bg-surface-2">
        {art && !failed ? (
          <img
            src={art}
            alt=""
            loading="lazy"
            className="h-full w-full object-contain"
            onError={() => setFailed(true)}
          />
        ) : (
          <span
            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-lg font-semibold text-accent"
            aria-hidden="true"
          >
            {title.slice(0, 2).toUpperCase()}
          </span>
        )}
      </div>
      <p className="mt-2 flex items-center justify-between gap-2 text-sm font-semibold text-ink">
        {title}
        <ArrowRight
          className="h-4 w-4 shrink-0 text-muted group-hover:text-accent"
          aria-hidden="true"
        />
      </p>
    </Link>
  );
};

const CoursesSection: React.FC = () => {
  const tracks = useTracks();
  const groups = (tracks.data ?? []).filter((g) => g.data.length > 0);
  const [active, setActive] = useState<string | null>(null);
  const group = groups.find((g) => g._id === active) ?? groups[0];

  return (
    <Section
      id="courses"
      eyebrow="Courses"
      title="Most Popular Courses"
      actions={
        <Link to="/home/courses" className="text-sm font-semibold text-accent">
          View all courses
        </Link>
      }
    >
      {tracks.isError ? (
        <ErrorState onRetry={() => void tracks.refetch()} />
      ) : tracks.isLoading ? (
        <ul
          className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5"
          aria-busy="true"
          aria-label="Loading courses"
        >
          {Array.from({ length: 5 }, (_, i) => (
            <li key={i} className="aspect-[4/3] animate-pulse rounded-2xl bg-surface-2" />
          ))}
        </ul>
      ) : (
        <>
          {groups.length > 1 && (
            <div role="tablist" aria-label="Course tracks" className="mb-4 flex flex-wrap gap-2">
              {groups.map((g) => (
                <button
                  key={g._id}
                  role="tab"
                  type="button"
                  aria-selected={g._id === group?._id}
                  onClick={() => setActive(g._id)}
                  className={`min-h-tap rounded-pill border px-4 text-sm font-semibold transition-colors duration-fast ${
                    g._id === group?._id
                      ? 'border-accent bg-accent text-on-accent'
                      : 'border-line bg-surface text-ink hover:border-accent'
                  }`}
                >
                  {g.title}
                </button>
              ))}
            </div>
          )}
          <ul
            role="tabpanel"
            aria-label={group?.title}
            className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5"
          >
            {(group?.data ?? []).map((c) => (
              <li key={c._id}>
                <TrackCard
                  title={c.title}
                  to={`/home/courses/${encodeURIComponent(c.slug || c._id)}`}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
};

/* ── Sample lessons (old SampleLessonsSection: landing videos in a player modal) ── */
const SampleLessons: React.FC = () => {
  const [playing, setPlaying] = useState<(typeof SAMPLE_LESSONS)[number] | null>(null);
  return (
    <Section
      id="sample-lessons"
      eyebrow="SAMPLE LESSONS"
      title="Preview our cinematic lessons"
      copy="Preview our Netflix-quality educational content - cinematic lessons crafted by India's best educators and filmmakers."
      actions={
        <ButtonLink to="/subscription" size="sm">
          Unlock All Lessons Now
        </ButtonLink>
      }
    >
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SAMPLE_LESSONS.map((l) => (
          <li key={l.title}>
            <button
              type="button"
              onClick={() => setPlaying(l)}
              className="group block w-full rounded-2xl border border-line bg-surface p-3 text-left transition-colors duration-fast hover:border-accent"
            >
              <div className="relative aspect-video overflow-hidden rounded-xl bg-surface-2">
                <img src={l.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-pill bg-accent text-on-accent shadow-2 group-hover:scale-105">
                    <Play className="h-5 w-5" aria-hidden="true" />
                  </span>
                </span>
                <span className="tabular absolute bottom-2 right-2 rounded-pill bg-surface px-2 py-0.5 text-xs font-semibold text-ink">
                  {l.duration}
                </span>
              </div>
              <p className="mt-2 text-sm font-semibold text-ink">
                <span className="sr-only">Play sample lesson: </span>
                {l.title}
              </p>
              <p className="mt-1 line-clamp-2 text-sm text-muted">{l.desc}</p>
            </button>
          </li>
        ))}
      </ul>
      <Modal
        open={!!playing}
        onClose={() => setPlaying(null)}
        title={playing?.title ?? ''}
        size="lg"
      >
        {playing && (
          <video
            src={playing.video}
            poster={playing.image}
            controls
            autoPlay
            className="aspect-video w-full rounded-xl bg-surface-2"
          />
        )}
      </Modal>
    </Section>
  );
};

/* ── Pricing (old pages/Pricing: Basic + live plans + Enterprise) ── */
const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const PlanCard: React.FC<{
  name: string;
  description: string;
  features: string[];
  cta: React.ReactNode;
  price?: React.ReactNode;
  highlight?: boolean;
}> = ({ name, description, features, cta, price, highlight }) => (
  <article
    className={`flex h-full flex-col rounded-2xl border bg-surface p-5 ${highlight ? 'border-accent shadow-2' : 'border-line'}`}
  >
    <h3 className="text-base font-semibold text-ink">{name}</h3>
    <div className="mt-2 min-h-[3.5rem]">
      {price ?? <p className="text-2xl font-semibold text-ink">Free</p>}
    </div>
    <p className="mt-2 text-sm text-muted">{description}</p>
    <ul className="mt-4 flex-1 space-y-2">
      {features.map((f) => (
        <li key={f} className="flex items-start gap-2 text-sm text-ink">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          {f}
        </li>
      ))}
    </ul>
    <div className="mt-5">{cta}</div>
  </article>
);

const PricingSection: React.FC = () => {
  const plans = useQuery({
    queryKey: ['plans', 'marketing'],
    queryFn: () => listMarketingPlans(DEFAULT_PLAN_FEATURES),
    staleTime: 5 * 60_000,
  });
  const { basic, enterprise } = STATIC_PLANS;
  return (
    <Section
      id="pricing"
      eyebrow="Pricing"
      title="Choose the plan that fits your learning"
      copy="All prices in INR. Paid plans exclude 18% GST."
    >
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        <li>
          <PlanCard
            {...basic}
            cta={
              <ButtonLink to={basic.link} variant="outline" fullWidth>
                {basic.ctaLabel}
              </ButtonLink>
            }
          />
        </li>
        {plans.isLoading && (
          <li
            className="min-h-[20rem] animate-pulse rounded-2xl bg-surface-2"
            aria-busy="true"
            aria-label="Loading plans"
          />
        )}
        {plans.isError && (
          <li>
            <ErrorState
              title="Plans could not be loaded"
              onRetry={() => void plans.refetch()}
              className="h-full"
            />
          </li>
        )}
        {plans.data?.map((p, i) => (
          <li key={p.id}>
            <PlanCard
              name={p.name}
              description={p.description}
              features={p.features}
              highlight={i === 0}
              price={
                <p className="flex flex-wrap items-baseline gap-2">
                  <span className="tabular text-2xl font-semibold text-ink">{inr(p.price)}</span>
                  <span className="text-sm text-muted">/ {p.period}</span>
                  {p.discountPercent && (
                    <>
                      <s className="tabular text-sm text-muted">{inr(p.originalPrice)}</s>
                      <span className="rounded-pill bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent">
                        {p.discountPercent}% off
                      </span>
                    </>
                  )}
                </p>
              }
              cta={
                <ButtonLink to="/subscription" fullWidth>
                  Subscribe Now
                </ButtonLink>
              }
            />
          </li>
        ))}
        <li>
          <PlanCard
            {...enterprise}
            price={<p className="text-2xl font-semibold text-ink">Custom</p>}
            cta={
              <ButtonLink to={enterprise.link} variant="outline" fullWidth>
                {enterprise.ctaLabel}
              </ButtonLink>
            }
          />
        </li>
      </ul>
    </Section>
  );
};

/* ── Page ── */
export const HomePage: React.FC<{ initialData?: Partial<SsrPayload> }> = () => {
  const signedIn = useSignedIn();
  const schemas = useMemo(() => [orgSchema(), webSiteSchema()], []);

  return (
    <>
      <Helmet>
        <title>{HOME_META.title}</title>
        <meta name="description" content={HOME_META.description} />
        <link rel="canonical" href={`${SITE_URL}/`} />
        <meta property="og:site_name" content="Ekluvya" />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={HOME_META.title} />
        <meta property="og:description" content={HOME_META.description} />
        <meta property="og:url" content={`${SITE_URL}/`} />
        <meta name="twitter:title" content={HOME_META.title} />
        <meta name="twitter:description" content={HOME_META.description} />
        {schemas.map((s) => (
          <script key={s['@type']} type="application/ld+json">
            {JSON.stringify(s)}
          </script>
        ))}
      </Helmet>

      <div className={`${WRAP} space-y-6 py-6`}>
        <BannerCarousel />

        {/* Stats bar */}
        <ul className="grid gap-3 sm:grid-cols-3" aria-label="Ekluvya in numbers">
          {STATS_BAR.map((s, i) => {
            const Icon = STAT_ICONS[i];
            return (
              <li key={s.label}>
                <StatCard
                  value={s.value}
                  label={s.label}
                  icon={<Icon className="h-5 w-5" aria-hidden="true" />}
                />
              </li>
            );
          })}
        </ul>

        {signedIn && <ContinueWatching />}

        {/* Why choose us (old ChooseUs + FeaturesSection) */}
        <Section
          id="why-ekluvya"
          eyebrow="Why Choose Us"
          title="Why Ekluvya?"
          copy="Master new skills with our engaging and interactive lessons: a complete learning ecosystem built for students, teachers, and schools across India."
        >
          <ul className="mb-4 grid gap-3 sm:grid-cols-3">
            {CHOOSE_US.map((s, i) => {
              const Icon = CHOOSE_ICONS[i];
              return (
                <li key={s.label}>
                  <StatCard
                    value={s.value}
                    label={s.label}
                    icon={<Icon className="h-5 w-5" aria-hidden="true" />}
                  />
                </li>
              );
            })}
          </ul>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, i) => {
              const Icon = FEATURE_ICONS[i];
              return (
                <li key={f.title}>
                  <FeatureCard
                    icon={<Icon className="h-5 w-5" aria-hidden="true" />}
                    title={f.title}
                  >
                    {f.desc}
                  </FeatureCard>
                </li>
              );
            })}
          </ul>
        </Section>

        <CoursesSection />

        {/* Providers + partner badges (old Providers / ProvidersSection) */}
        <Section
          id="providers"
          eyebrow="Partners"
          title="Trusted by students preparing with India's top education providers"
        >
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {PROVIDERS.map((p) => (
              <li
                key={p.name}
                className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-surface p-4 text-center"
              >
                <span className="flex h-14 w-full items-center justify-center rounded-xl bg-plate p-2">
                  <img
                    src={p.logo}
                    alt={p.name}
                    loading="lazy"
                    className="max-h-full max-w-full object-contain"
                  />
                </span>
                {p.sub && <span className="line-clamp-2 text-xs text-muted">{p.sub}</span>}
              </li>
            ))}
            <li className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-surface p-4 text-center">
              <span className="flex h-14 items-center justify-center">
                <Logo variant="horizontal" height={32} />
              </span>
              <span className="text-xs text-muted">Ekluvya Originals</span>
            </li>
          </ul>
        </Section>

        <SampleLessons />
        <PricingSection />

        <Section id="testimonials" eyebrow="Testimonials" title="What Our Community Says">
          <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <li key={t.name}>
                <TestimonialCard quote={t.quote} name={t.name} role={t.role} />
              </li>
            ))}
          </ul>
        </Section>

        <Section id="leadership" eyebrow="FROM THE LEADERSHIP" title="Vision Behind Ekluvya">
          <ul className="grid gap-3 md:grid-cols-2">
            {DIRECTORS.map((d) => (
              <li key={d.name}>
                <figure className="flex h-full flex-col gap-4 rounded-2xl border border-line bg-surface p-5 sm:flex-row sm:items-start">
                  <img
                    src={d.image}
                    alt={d.name}
                    loading="lazy"
                    className="h-24 w-24 shrink-0 rounded-2xl bg-surface-2 object-cover"
                  />
                  <div>
                    <p className="eyebrow">{d.role}</p>
                    <blockquote className="mt-2 text-sm text-ink">“{d.message}”</blockquote>
                    <figcaption className="mt-3 text-sm font-semibold text-ink">
                      {d.name}
                    </figcaption>
                  </div>
                </figure>
              </li>
            ))}
          </ul>
        </Section>

        {/* Newsletter banner (old NewsletterBanner → /subscription) */}
        <CtaBand
          title="Get expert education insights in your inbox."
          copy="Study Tips · Every Week — JEE prep tips, NEET strategies, parenting advice, and learning science - delivered weekly. No spam. Unsubscribe anytime."
          action={
            <ButtonLink to="/subscription" variant="outline">
              <Mail className="h-4 w-4" aria-hidden="true" /> Subscribe Now
            </ButtonLink>
          }
        />

        {/* CTA (old pages/CTA) */}
        <Panel className="lg:p-10">
          <p className="eyebrow">Ekluvya</p>
          <h2 className="type-h2 mt-2 text-ink">One Platform, Every Stage of Learning.</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {['Easy to Access', 'Self-paced Learning', '50,000+ student onboard with us'].map(
              (c) => (
                <li
                  key={c}
                  className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface-2 px-3 py-1 text-sm text-ink"
                >
                  <Check className="h-4 w-4 text-success" aria-hidden="true" /> {c}
                </li>
              ),
            )}
          </ul>
          <div className="mt-6 flex flex-wrap gap-3">
            <ButtonLink to="/subscription" size="lg">
              Subscribe Now <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </ButtonLink>
            <ButtonLink to="/enterprise-contact" size="lg" variant="outline">
              <Building2 className="h-4 w-4" aria-hidden="true" /> For schools
            </ButtonLink>
          </div>
        </Panel>
      </div>
    </>
  );
};
