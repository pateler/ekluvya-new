/** The five report tabs of the parent dashboard. Data comes from one dashboard query plus the weekly summary. */
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CircleCheck, Clock, Flame, GraduationCap, TrendingUp, TriangleAlert, Video } from 'lucide-react';
import { getSummary, type Dashboard, type Mastery, type Summary } from '@/api/parent';
import { Panel, SectionHeading } from '@/components/ui/Kit';
import { AiSummaryCard, BarChart, CalendarHeatmap, ComparisonBar, DigestSection, LineChart, MasteryBadge, ProgressRow, ProgressStat, StatDelta } from '@/components/ui/KitCharts';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Skeleton } from '@/components/ui/Toast';
import { duration, formatDay, hourRange, locale, niceTicks, SCORE_TICKS, signed } from '@/lib/chart';
import { useAppStore } from '@/stores/useAppStore';
import { useL } from '@/pages/account/ui';

export const useLang = () => (useAppStore((s) => s.language) === 'hi' ? 'hi' : 'en') as 'en' | 'hi';

const pill = (active: boolean) =>
  `min-h-tap rounded-pill border px-4 text-sm font-semibold ${active ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-muted hover:text-ink'}`;

const Chips: React.FC<{ label: string; options: { id: string; label: string }[]; value: string; onChange: (id: string) => void }> = ({ label, options, value, onChange }) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-2 print:hidden">
    {options.map((o) => (
      <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)} className={pill(o.id === value)}>
        {o.label}
      </button>
    ))}
  </div>
);

export const OverviewTab: React.FC<{ data: Dashboard }> = ({ data }) => {
  const L = useL();
  const lang = useLang();
  const o = data.overview;
  const [which, setWhich] = useState<'current' | 'previous'>('current');
  const week = o.weeks[which];
  const delta = (value: number | null, text: (v: string) => string) => (value === null ? undefined : <StatDelta value={value} text={text(signed(value))} />);
  const vs = L('vs last week', 'पिछले सप्ताह से');
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <ProgressStat icon={<Video className="h-5 w-5" />} value={String(o.videos_watched)} label={L('Videos watched', 'देखे गए वीडियो')} delta={delta(o.delta.videos_watched, (v) => `${v} ${vs}`)} />
        <ProgressStat icon={<Clock className="h-5 w-5" />} value={duration(o.study_minutes, lang)} label={L('Study time', 'पढ़ाई का समय')} delta={delta(o.delta.study_minutes, (v) => `${v} ${L('min', 'मिनट')} ${vs}`)} />
        <ProgressStat icon={<Flame className="h-5 w-5" />} value={`${o.day_streak} ${L(o.day_streak === 1 ? 'day' : 'days', 'दिन')}`} label={L('Day streak', 'लगातार दिन')} />
        <ProgressStat icon={<GraduationCap className="h-5 w-5" />} value={o.average_score === null ? '—' : `${o.average_score}%`} label={L('Average score', 'औसत अंक')} delta={delta(o.delta.average_score, (v) => `${v}% ${vs}`)} />
        <ProgressStat icon={<CircleCheck className="h-5 w-5" />} value={String(o.chapters_completed)} label={L('Chapters completed', 'पूरे अध्याय')} className="col-span-2 md:col-span-1" />
      </div>
      <Panel aria-labelledby="pa-minutes">
        <SectionHeading
          id="pa-minutes"
          title={L('Daily study minutes', 'रोज़ की पढ़ाई (मिनट)')}
          actions={
            <Chips
              label={L('Week', 'सप्ताह')}
              value={which}
              onChange={(id) => setWhich(id as 'current' | 'previous')}
              options={[
                { id: 'current', label: L('This week', 'इस सप्ताह') },
                { id: 'previous', label: L('Last week', 'पिछला सप्ताह') },
              ]}
            />
          }
        />
        <BarChart
          caption={L('Study minutes by day', 'दिन के अनुसार पढ़ाई के मिनट')}
          ticks={niceTicks(Math.max(0, ...week.days.map((d) => d.minutes ?? 0)))}
          zeroLabel={L('no study', 'पढ़ाई नहीं')}
          data={week.days.map((d) => ({
            label: formatDay(d.day, lang, { weekday: 'short' }),
            value: d.minutes,
            text: d.minutes === null ? L('not yet', 'अभी नहीं') : d.minutes === 0 ? L('no study', 'पढ़ाई नहीं') : duration(d.minutes, lang),
          }))}
        />
      </Panel>
    </div>
  );
};

export const useMasteryText = () => {
  const L = useL();
  return (m: Mastery): { stars: 0 | 1 | 2 | 3; text: string } =>
    m === 'strong'
      ? { stars: 3, text: L('Mastery: Strong', 'महारत: मज़बूत') }
      : m === 'developing'
        ? { stars: 2, text: L('Mastery: Developing', 'महारत: बन रही है') }
        : m === 'needs_work'
          ? { stars: 1, text: L('Mastery: Needs work', 'महारत: अभ्यास चाहिए') }
          : { stars: 0, text: L('Mastery: Not assessed', 'महारत: जाँच बाकी') };
};

export const ProgressTab: React.FC<{ data: Dashboard }> = ({ data }) => {
  const L = useL();
  const mastery = useMasteryText();
  const [subject, setSubject] = useState('');
  const [ascending, setAscending] = useState(false);
  const { subjects, chapters } = data.progress;
  if (!chapters.length) return <EmptyState title={L('No chapter progress yet', 'अभी कोई अध्याय प्रगति नहीं')} body={L('It appears after your child watches lessons.', 'बच्चे के पाठ देखने के बाद यहाँ दिखेगी।')} />;
  const rows = chapters.filter((c) => !subject || c.subject === subject).sort((a, b) => (ascending ? a.percent - b.percent : b.percent - a.percent));
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel aria-labelledby="pa-subjects">
        <SectionHeading id="pa-subjects" title={L('Subject progress', 'विषय प्रगति')} />
        {subjects.map((s) => (
          <ProgressRow key={s.name} title={s.name} percent={s.percent} />
        ))}
        <p className="mt-2 text-xs text-muted">{L('Average of the chapters your child has started.', 'बच्चे द्वारा शुरू किए गए अध्यायों का औसत।')}</p>
      </Panel>
      <Panel aria-labelledby="pa-chapters">
        <SectionHeading
          id="pa-chapters"
          title={L('Chapters', 'अध्याय')}
          actions={
            <button type="button" className={pill(false)} onClick={() => setAscending((v) => !v)}>
              {ascending ? L('Least complete first', 'कम पूरे पहले') : L('Most complete first', 'ज़्यादा पूरे पहले')}
            </button>
          }
        />
        <Chips
          label={L('Subject', 'विषय')}
          value={subject}
          onChange={setSubject}
          options={[{ id: '', label: L('All subjects', 'सभी विषय') }, ...subjects.map((s) => ({ id: s.name, label: s.name }))]}
        />
        <ul className="mt-2 divide-y divide-line">
          {rows.map((c) => (
            <li key={`${c.subject}-${c.title}`}>
              <ProgressRow title={c.title} eyebrow={c.subject} percent={c.percent} aside={<MasteryBadge {...mastery(c.mastery)} />} />
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
};

export const ResultsTab: React.FC<{ data: Dashboard }> = ({ data }) => {
  const L = useL();
  const lang = useLang();
  const [subject, setSubject] = useState('');
  const { exams, trend } = data.results;
  if (!exams.length) return <EmptyState title={L('No exam results yet', 'अभी कोई परीक्षा परिणाम नहीं')} body={L('Results appear after your child takes a test.', 'बच्चे के टेस्ट देने के बाद परिणाम दिखेंगे।')} />;
  const subjects = [...new Set(exams.map((e) => e.subject).filter((s): s is string => !!s))];
  const rows = exams.filter((e) => !subject || e.subject === subject);
  const name = (e: (typeof exams)[number]) => e.chapter ?? `${L('Class test', 'कक्षा टेस्ट')} ${e.exam_class ?? ''}`.trim();
  const date = (day: string) => formatDay(day, lang, { day: 'numeric', month: 'short', year: 'numeric' });
  const counted = trend.reduce((sum, t) => sum + t.results, 0);
  const weekLabel = (ago: number) => (ago === 0 ? L('This week', 'इस सप्ताह') : L(`${ago} wk ago`, `${ago} सप्ताह पहले`));
  const heads = [L('Date', 'तारीख'), L('Chapter', 'अध्याय'), L('Score', 'अंक'), L('Percentage', 'प्रतिशत')];
  return (
    <div className="space-y-4">
      <Panel aria-labelledby="pa-exams">
        <SectionHeading
          id="pa-exams"
          title={L('Exam results', 'परीक्षा परिणाम')}
          actions={
            subjects.length ? (
              <Chips label={L('Subject', 'विषय')} value={subject} onChange={setSubject} options={[{ id: '', label: L('All subjects', 'सभी विषय') }, ...subjects.map((s) => ({ id: s, label: s }))]} />
            ) : undefined
          }
        />
        <table className="hidden w-full text-sm sm:table print:table">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase text-muted">
              {heads.map((h, i) => (
                <th key={h} scope="col" className={`py-2 font-semibold ${i > 1 ? 'text-right' : ''}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((e, i) => (
              <tr key={i} className="border-b border-line last:border-0">
                <td className="py-3 text-muted">{date(e.day)}</td>
                <td className="py-3 font-medium text-ink">{name(e)}</td>
                <td className="py-3 text-right tabular text-ink">
                  {e.correct}/{e.total}
                </td>
                <td className="py-3 text-right font-semibold tabular text-ink">{e.percent}%</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="space-y-2 sm:hidden print:hidden">
          {rows.map((e, i) => (
            <li key={i} className="rounded-2xl border border-line bg-canvas p-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-medium text-ink">{name(e)}</p>
                <p className="text-sm font-semibold tabular text-ink">{e.percent}%</p>
              </div>
              <p className="text-xs text-muted">
                {date(e.day)} · {L('Score', 'अंक')} {e.correct}/{e.total}
              </p>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel aria-labelledby="pa-trend">
        <SectionHeading id="pa-trend" title={L('Score trend', 'अंकों का रुझान')} badge={L('Last 4 weeks', 'पिछले 4 सप्ताह')} />
        <LineChart
          label={L('Average score by week', 'सप्ताह के अनुसार औसत अंक')}
          ticks={SCORE_TICKS}
          points={trend.map((t) => ({ label: weekLabel(t.weeks_ago), value: t.average }))}
          caption={L(`Based on ${counted} results, all subjects.`, `${counted} परिणामों पर आधारित, सभी विषय।`)}
          emptyLabel={L('no results', 'कोई परिणाम नहीं')}
        />
      </Panel>
    </div>
  );
};

const ChipList: React.FC<{ items: string[]; tone: string; empty: string }> = ({ items, tone, empty }) =>
  items.length ? (
    <ul className="flex flex-wrap gap-2">
      {items.map((s) => (
        <li key={s} className={`rounded-2xl px-4 py-2 text-sm font-medium ${tone}`}>
          {s}
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-sm text-muted">{empty}</p>
  );

export const PerformanceTab: React.FC<{ data: Dashboard }> = ({ data }) => {
  const L = useL();
  const lang = useLang();
  const p = data.performance;
  const c = p.comparison;
  const first = data.child.first_name ?? data.child.name;
  const weekdays = Array.from({ length: 7 }, (_, i) => formatDay(`2024-01-0${i + 1}`, lang, { weekday: 'short' }));
  const none = L('Nothing to show yet.', 'अभी दिखाने को कुछ नहीं।');
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel aria-labelledby="pa-strong">
        <h2 id="pa-strong" className="mb-3 flex items-center gap-2 text-base font-semibold text-ink">
          <TrendingUp className="h-5 w-5 text-success" aria-hidden="true" />
          {L('Strengths', 'मज़बूत पक्ष')}
        </h2>
        <ChipList items={p.strengths} tone="bg-success-soft text-success" empty={none} />
      </Panel>
      <Panel aria-labelledby="pa-weak">
        <h2 id="pa-weak" className="mb-3 flex items-center gap-2 text-base font-semibold text-ink">
          <TriangleAlert className="h-5 w-5 text-warning" aria-hidden="true" />
          {L('Needs revision', 'दोहराने की ज़रूरत')}
        </h2>
        <ChipList items={p.needs_revision} tone="bg-warning-soft text-warning" empty={none} />
      </Panel>
      <Panel aria-labelledby="pa-class">
        <SectionHeading id="pa-class" title={L('Against the class', 'कक्षा के मुकाबले')} />
        {c.available ? (
          <>
            <ComparisonBar title={first} percent={c.child_average ?? 0} />
            <ComparisonBar title={L('Class average', 'कक्षा का औसत')} percent={c.class_average ?? 0} muted />
            <p className="mt-2 text-xs text-muted">{L('Only the class average is shown, never another student’s result.', 'केवल कक्षा का औसत दिखता है, किसी दूसरे छात्र का परिणाम कभी नहीं।')}</p>
          </>
        ) : (
          <p className="text-sm text-muted">
            {L(
              `A class average is shown only when at least ${c.min_cohort} students in the class, including your child, have results. This protects other students’ privacy.`,
              `कक्षा का औसत तभी दिखता है जब आपके बच्चे सहित कक्षा के कम से कम ${c.min_cohort} छात्रों के परिणाम हों। इससे दूसरे छात्रों की निजता बनी रहती है।`,
            )}
          </p>
        )}
      </Panel>
      <Panel aria-labelledby="pa-time">
        <h2 id="pa-time" className="mb-3 flex items-center gap-2 text-base font-semibold text-ink">
          <Clock className="h-5 w-5 text-accent" aria-hidden="true" />
          {L('Usual study time', 'पढ़ाई का सामान्य समय')}
        </h2>
        {p.study_time ? (
          <>
            <p className="text-2xl font-semibold text-ink">{hourRange(p.study_time.from_hour, p.study_time.to_hour, lang)}</p>
            <p className="mt-1 text-sm text-muted">{L(`${p.study_time.share}% of recent study was saved in this window (IST).`, `हाल की ${p.study_time.share}% पढ़ाई इसी समय में दर्ज हुई (IST)।`)}</p>
          </>
        ) : (
          <p className="text-sm text-muted">{L('Not enough activity yet to tell.', 'अभी बताने लायक गतिविधि नहीं है।')}</p>
        )}
      </Panel>
      <Panel aria-labelledby="pa-days" className="lg:col-span-2">
        <SectionHeading id="pa-days" title={L('Last 30 days', 'पिछले 30 दिन')} badge={L(`${p.active_days} active days`, `${p.active_days} सक्रिय दिन`)} />
        <CalendarHeatmap
          weekdays={weekdays}
          listLabel={L('Active days', 'सक्रिय दिन')}
          legend={[L('No study', 'पढ़ाई नहीं'), L('Under 20 min', '20 मिनट से कम'), L('20–39 min', '20–39 मिनट'), L('40 min or more', '40 मिनट या अधिक')]}
          days={p.activity.map((d) => ({ ...d, text: `${formatDay(d.day, lang)}: ${duration(d.minutes, lang)}` }))}
        />
      </Panel>
    </div>
  );
};

const SUPPORT_URL = 'https://wa.me/917815997070';

export const useSummary = (childId: string) => {
  const lang = useLang();
  return useQuery({ queryKey: ['parent-summary', childId, lang], queryFn: () => getSummary(childId, lang) });
};

export const AiTab: React.FC<{ data: Dashboard }> = ({ data }) => {
  const L = useL();
  const lang = useLang();
  const q = useSummary(data.child.id);
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-72" />;
  const s: Summary | null = q.data.summary;
  if (!s) return <EmptyState title={L('No summary yet', 'अभी कोई सारांश नहीं')} body={L('A weekly summary appears once your child has some activity this week.', 'इस सप्ताह बच्चे की कुछ गतिविधि होने पर सारांश दिखेगा।')} />;
  const sources: Record<string, string> = {
    activity_7_days: L('Daily activity for the last 7 days', 'पिछले 7 दिनों की रोज़ की गतिविधि'),
    exam_results: L('Exam results', 'परीक्षा परिणाम'),
    score_trend: L('4-week score trend', '4 सप्ताह का अंक रुझान'),
    chapter_progress: L('Chapter progress', 'अध्याय प्रगति'),
  };
  return (
    <AiSummaryCard
      title={L('Weekly AI summary', 'साप्ताहिक AI सारांश')}
      subtitle={`${L('Week of', 'सप्ताह')} ${formatDay(s.week, lang)} · ${L('generated', 'तैयार')} ${new Date(s.generated_at).toLocaleString(locale(lang), { dateStyle: 'medium', timeStyle: 'short' })}`}
      footer={
        <div className="space-y-1.5 text-sm">
          <p className="text-muted">
            <span className="font-semibold text-ink">{L('Based on:', 'आधार:')}</span> {s.based_on.map((k) => sources[k] ?? k).join(' · ')}
          </p>
          <p className="font-medium text-warning">{L('AI-generated summary. Please confirm with the school or teacher.', 'AI से तैयार सारांश। कृपया स्कूल या शिक्षक से पुष्टि करें।')}</p>
          <a href={SUPPORT_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-tap items-center font-semibold text-accent underline print:hidden">
            {L('Report a problem', 'समस्या बताएँ')}
          </a>
        </div>
      }
    >
      <DigestSection title={L('How the week went', 'सप्ताह कैसा रहा')}>{s.sections.week}</DigestSection>
      <DigestSection title={L('What improved', 'क्या बेहतर हुआ')}>{s.sections.improved}</DigestSection>
      <DigestSection title={L('Needs attention', 'किस पर ध्यान दें')}>{s.sections.attention}</DigestSection>
      <DigestSection title={L('How you can help', 'आप कैसे मदद करें')}>{s.sections.help}</DigestSection>
    </AiSummaryCard>
  );
};
