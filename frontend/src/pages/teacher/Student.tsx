/** /teacher/students/:id: one student's progress, results, activity and weekly analysis. */
import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BookOpenCheck, CalendarClock, CircleCheck, FileText, Flame, PlayCircle, Target, TrendingUp } from 'lucide-react';
import { getStudent, getStudentSummary, type StudentDetail, type TopicRow } from '@/api/teacher';
import { Panel, SectionHeading } from '@/components/ui/Kit';
import { BarChart, DigestSection, LineChart, ProgressStat } from '@/components/ui/KitCharts';
import { MarkerBar, Timeline } from '@/components/ui/KitTeacher';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';
import { duration, formatDay, locale, niceTicks, SCORE_TICKS, weekday } from '@/lib/chart';
import { lastActive } from '@/lib/teacher';
import { useL } from '@/pages/account/ui';
import { Analysis, DemoBadge, LoadError, Loading, Status_, useLang } from './shared';

const Topics: React.FC<{ title: string; rows: TopicRow[]; icon: React.ReactNode; empty: string }> = ({ title, rows, icon, empty }) => (
  <Panel aria-label={title}>
    <SectionHeading title={title} />
    {rows.length ? (
      <ul className="space-y-2 text-sm">
        {rows.map((t) => {
          const text = `${t.subject ? `${t.subject}: ` : ''}${t.title} (${t.score}%)`;
          return (
            <li key={t.title} className="flex gap-2 text-ink">
              <span aria-hidden="true" className="mt-0.5 shrink-0">
                {icon}
              </span>
              {t.chapter_id ? (
                <Link to={`/teacher/checks?chapter=${t.chapter_id}`} className="min-h-6 underline hover:text-accent">
                  {text}
                </Link>
              ) : (
                <span>{text}</span>
              )}
            </li>
          );
        })}
      </ul>
    ) : (
      <p className="text-sm text-muted">{empty}</p>
    )}
  </Panel>
);

const StudentAnalysis: React.FC<{ id: string }> = ({ id }) => {
  const L = useL();
  const lang = useLang();
  const q = useQuery({ queryKey: ['teacher-student-summary', id, lang], queryFn: () => getStudentSummary(id, lang) });
  if (q.isError) return <LoadError error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Loading />;
  const s = q.data.summary;
  if (!s) return <EmptyState title={L('No analysis yet', 'अभी कोई विश्लेषण नहीं')} body={L('It appears once there are results or study time.', 'परिणाम या पढ़ाई का समय होने पर दिखेगा।')} />;
  return (
    <Analysis title={L('AI analysis of this student', 'इस विद्यार्थी का AI विश्लेषण')} summary={s}>
      <DigestSection title={L('How the week went', 'सप्ताह कैसा रहा')}>
        <p>{s.sections.week}</p>
      </DigestSection>
      <DigestSection title={L('What improved', 'क्या बेहतर हुआ')}>
        <p>{s.sections.improved}</p>
      </DigestSection>
      <DigestSection title={L('What needs attention', 'किस पर ध्यान दें')}>
        <p>{s.sections.attention}</p>
      </DigestSection>
      <DigestSection title={L('Suggested teacher actions', 'शिक्षक के लिए सुझाव')}>
        <ul className="list-disc space-y-1 pl-5">
          {s.sections.actions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </DigestSection>
    </Analysis>
  );
};

const Report: React.FC<{ data: StudentDetail; id: string }> = ({ data, id }) => {
  const L = useL();
  const lang = useLang();
  const [all, setAll] = useState(false);
  const { stats, student } = data;
  const exams = all ? data.exams : data.exams.slice(0, 5);
  const trend = [...data.exams].slice(0, 8).reverse();
  // One of each weekday from the last seven days, shown Monday to Sunday.
  const week = [...data.week].sort((a, b) => weekday(a.day) - weekday(b.day));
  const ticks = niceTicks(Math.max(...week.map((d) => d.minutes), 0));
  const subjectChip = (name: string | null) => name && <span className="ml-2 rounded-pill bg-surface-2 px-2 py-0.5 text-xs text-muted">{name}</span>;
  const activity = data.activity.map((a, i) => {
    const subject = a.subject ?? '';
    const title =
      a.type === 'watched'
        ? L(`Watched ${subject ? `a ${subject} ` : 'a '}video`, `${subject} वीडियो देखा`)
        : a.type === 'test'
          ? L(`Scored ${a.score}% in ${a.chapter ?? 'a test'}`, `${a.chapter ?? 'परीक्षा'} में ${a.score}% अंक`)
          : L('Practised a topic', 'एक विषय का अभ्यास किया');
    const Icon = a.type === 'watched' ? PlayCircle : a.type === 'test' ? FileText : BookOpenCheck;
    return {
      key: `${a.at}-${i}`,
      icon: <Icon className="h-4 w-4" />,
      title,
      meta: [new Intl.RelativeTimeFormat(locale(lang), { numeric: 'auto' }).format(-Math.max(0, Math.round((Date.parse(data.today) - Date.parse(a.at.slice(0, 10))) / 86400000)), 'day'), a.chapter]
        .filter(Boolean)
        .join(' · '),
    };
  });

  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <ProgressStat icon={<TrendingUp className="h-5 w-5" />} value={stats.average === null ? '—' : `${stats.average}%`} label={L('Average score', 'औसत अंक')} />
        <ProgressStat icon={<Target className="h-5 w-5" />} value={stats.syllabus === null ? '—' : `${stats.syllabus}%`} label={L('Syllabus progress', 'पाठ्यक्रम प्रगति')} />
        <ProgressStat icon={<Flame className="h-5 w-5" />} value={L(`${stats.streak} days`, `${stats.streak} दिन`)} label={L('Study streak', 'पढ़ाई का सिलसिला')} />
        <ProgressStat icon={<CalendarClock className="h-5 w-5" />} value={duration(stats.week_minutes, lang)} label={L('Study time this week', 'इस सप्ताह पढ़ाई')} />
        <ProgressStat
          className="col-span-2 md:col-span-1"
          icon={<BookOpenCheck className="h-5 w-5" />}
          value={L(`${stats.chapters_completed} of ${stats.chapters_total}`, `${stats.chapters_total} में से ${stats.chapters_completed}`)}
          label={L('Chapters completed', 'पूरे हुए अध्याय')}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <Panel aria-label={L('Subject performance', 'विषय प्रदर्शन')} className="lg:col-span-6">
          <SectionHeading title={L('Subject performance', 'विषय प्रदर्शन')} />
          <p className="mb-4 text-sm text-muted">
            {L(
              `The bar is the student; the thin line across it is the class average (shown when ${data.min_cohort} or more students have a score).`,
              `पट्टी विद्यार्थी की है; उस पर बनी पतली रेखा कक्षा औसत है (${data.min_cohort} या अधिक विद्यार्थियों के अंक होने पर)।`,
            )}
          </p>
          {data.subjects.length ? (
            <div className="space-y-4">
              {data.subjects.map((s) => (
                <MarkerBar
                  key={s.name}
                  title={s.name}
                  value={s.average}
                  marker={s.class_average}
                  text={
                    s.class_average === null
                      ? L(`student ${s.average}%`, `विद्यार्थी ${s.average}%`)
                      : L(`student ${s.average}% · class ${s.class_average}%`, `विद्यार्थी ${s.average}% · कक्षा ${s.class_average}%`)
                  }
                  markerLabel={L(`Class average in ${s.name}: ${s.class_average}%`, `${s.name} में कक्षा औसत: ${s.class_average}%`)}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">{L('No subject results yet.', 'अभी विषय परिणाम नहीं।')}</p>
          )}
        </Panel>

        <Panel aria-label={L('Exam results', 'परीक्षा परिणाम')} className="lg:col-span-6">
          <SectionHeading title={L('Exam results', 'परीक्षा परिणाम')} />
          {exams.length ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">{L('Exam results', 'परीक्षा परिणाम')}</caption>
                  <thead>
                    <tr className="border-b border-line text-xs uppercase tracking-wider text-muted">
                      <th scope="col" className="py-2 pr-3 font-medium">{L('Date', 'तारीख़')}</th>
                      <th scope="col" className="py-2 pr-3 font-medium">{L('Chapter', 'अध्याय')}</th>
                      <th scope="col" className="py-2 text-right font-medium">{L('Score', 'अंक')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exams.map((e, i) => (
                      <tr key={`${e.day}-${i}`} className="border-b border-line last:border-0">
                        <td className="whitespace-nowrap py-2 pr-3 text-muted">{formatDay(e.day, lang)}</td>
                        <td className="py-2 pr-3 text-ink">
                          {e.chapter ?? '—'}
                          {subjectChip(e.subject)}
                        </td>
                        <td className="py-2 text-right font-semibold tabular text-ink">{e.score}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.exams.length > 5 && (
                <Button variant="ghost" size="sm" onClick={() => setAll(!all)} aria-expanded={all}>
                  {all ? L('Show fewer', 'कम दिखाएँ') : L('View all', 'सभी देखें')}
                </Button>
              )}
            </>
          ) : (
            <p className="text-sm text-muted">{L('No exam results yet.', 'अभी कोई परीक्षा परिणाम नहीं।')}</p>
          )}
        </Panel>

        <Panel aria-label={L('Score trend', 'अंक रुझान')} className="lg:col-span-6">
          <SectionHeading title={L('Score trend', 'अंक रुझान')} />
          {trend.length ? (
            <LineChart
              label={L('Scores of recent tests', 'हाल की परीक्षाओं के अंक')}
              ticks={SCORE_TICKS}
              points={trend.map((e, i) => ({ label: trend.length > 4 ? String(i + 1) : formatDay(e.day, lang), value: e.score }))}
              caption={L(`Last ${trend.length} tests, oldest first.`, `पिछली ${trend.length} परीक्षाएँ, पुरानी पहले।`)}
              emptyLabel={L('no test', 'परीक्षा नहीं')}
            />
          ) : (
            <p className="text-sm text-muted">{L('No tests to chart yet.', 'चार्ट के लिए अभी परीक्षा नहीं।')}</p>
          )}
        </Panel>

        <Panel aria-label={L('Weekly activity', 'साप्ताहिक गतिविधि')} className="lg:col-span-6">
          <SectionHeading title={L('Weekly activity', 'साप्ताहिक गतिविधि')} count={duration(stats.week_minutes, lang)} />
          <BarChart
            caption={L('Minutes studied in the last 7 days', 'पिछले 7 दिनों में पढ़ाई के मिनट')}
            ticks={ticks}
            data={week.map((d) => ({ label: formatDay(d.day, lang, { weekday: 'short' }), value: d.minutes, text: duration(d.minutes, lang) }))}
            zeroLabel={L('0 min', '0 मिनट')}
          />
        </Panel>

        <div className="grid gap-4 md:grid-cols-3 lg:col-span-12">
          <Topics title={L('Strengths', 'मज़बूत पक्ष')} rows={data.strengths} icon={<CircleCheck className="h-4 w-4 text-success" />} empty={L('Not enough practice data yet.', 'अभी पर्याप्त अभ्यास डेटा नहीं।')} />
          <Topics title={L('Topics needing revision', 'दोहराने योग्य विषय')} rows={data.revision} icon={<Target className="h-4 w-4 text-warning" />} empty={L('Nothing flagged for revision.', 'दोहराव के लिए कुछ नहीं।')} />
          <Panel aria-label={L('Recent activity', 'हाल की गतिविधि')}>
            <SectionHeading title={L('Recent activity', 'हाल की गतिविधि')} />
            {activity.length ? <Timeline label={L('Recent activity', 'हाल की गतिविधि')} items={activity} /> : <p className="text-sm text-muted">{L('No recent activity.', 'हाल में कोई गतिविधि नहीं।')}</p>}
          </Panel>
        </div>
      </div>

      <StudentAnalysis id={id} />
      <p className="text-xs text-muted">
        {L(
          `${student.name}'s private notes, bookmarks, tutor chats and contact details are not shown to teachers.`,
          `${student.name} के निजी नोट्स, बुकमार्क, ट्यूटर चैट और संपर्क विवरण शिक्षकों को नहीं दिखते।`,
        )}
      </p>
    </>
  );
};

export default function Student({ id, onTitle }: { id: string; onTitle: (title: string | null) => void }) {
  const L = useL();
  const lang = useLang();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const q = useQuery({ queryKey: ['teacher-student', id], queryFn: () => getStudent(id) });
  const name = q.data?.student.name ?? null;
  useEffect(() => {
    onTitle(name);
    return () => onTitle(null);
  }, [name, onTitle]);
  const s = q.data?.student;
  // Return to the same filters and sort; a deep link goes back to the student's class.
  const back = `/teacher${from ? `?${from}` : s ? `?class=${encodeURIComponent(s.class_key)}` : ''}`;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to={back} className="inline-flex min-h-tap items-center gap-2 text-sm font-semibold text-muted hover:text-accent">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {L('Back to the class', 'कक्षा पर लौटें')}
        </Link>
        {q.data?.sample && <DemoBadge />}
      </div>
      {q.isError ? (
        <LoadError error={q.error} onRetry={() => q.refetch()} />
      ) : !q.data || !s ? (
        <Loading />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
            <Status_ status={s.status} />
            <span>
              {[L(`Class ${s.school_class}`, `कक्षा ${s.school_class}`), s.school_section && L(`Section ${s.school_section}`, `सेक्शन ${s.school_section}`), `${L('Last active', 'आख़िरी बार सक्रिय')}: ${lastActive(s, lang)}`]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>
          <Report data={q.data} id={id} />
        </>
      )}
    </>
  );
}
