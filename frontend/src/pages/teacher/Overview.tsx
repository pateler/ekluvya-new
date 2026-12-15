/** /teacher: stat cards, the student table and the weekly class analysis. Filters live in the address. */
import React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Activity, CalendarClock, ChevronRight, Download, Info, TrendingUp, Users } from 'lucide-react';
import { getClassSummary, getOverview, type Overview as Data, type StudentRow } from '@/api/teacher';
import { DataTable, downloadCsv, type Column } from '@/components/ui/DataTable';
import { Panel } from '@/components/ui/Kit';
import { DigestSection, ProgressRow, ProgressStat, StatDelta } from '@/components/ui/KitCharts';
import { FilterBar, PriorityList, Select, StatusBadge } from '@/components/ui/KitTeacher';
import { EmptyState } from '@/components/ui/States';
import { duration, signed } from '@/lib/chart';
import {
  averageFor, csvFilename, filterStudents, lastActive, parseSort, sortParam, sortStudents, STATUS_LABEL, studentsCsv,
} from '@/lib/teacher';
import { useL } from '@/pages/account/ui';
import { Analysis, DemoBadge, LoadError, Loading, Status_, useLang } from './shared';

const Syllabus: React.FC<{ percent: number | null; label: string }> = ({ percent, label }) =>
  percent === null ? (
    <span className="text-muted">—</span>
  ) : (
    <span className="flex items-center gap-2">
      <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2 w-20 overflow-hidden rounded-pill bg-surface-2">
        <span className="block h-full rounded-pill bg-accent-vivid" style={{ width: `${percent}%` }} />
      </span>
      <span className="tabular text-muted">{percent}%</span>
    </span>
  );

const ClassAnalysis: React.FC<{ classKey: string }> = ({ classKey }) => {
  const L = useL();
  const lang = useLang();
  const q = useQuery({ queryKey: ['teacher-class-summary', classKey, lang], queryFn: () => getClassSummary(classKey, lang) });
  if (q.isError) return <LoadError error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Loading />;
  const s = q.data.summary;
  if (!s) return <EmptyState title={L('No analysis yet', 'अभी कोई विश्लेषण नहीं')} body={L('It appears once students have results or study time.', 'विद्यार्थियों के परिणाम या पढ़ाई का समय होने पर दिखेगा।')} />;
  return (
    <Analysis title={L('AI analysis of the class', 'कक्षा का AI विश्लेषण')} summary={s}>
      <DigestSection title={L('Where students are weak', 'विद्यार्थी कहाँ कमज़ोर हैं')}>
        {s.weak.length ? (
          <ul className="space-y-1">
            {s.weak.map((w) => (
              <li key={w.subject}>
                <span className="font-semibold">{w.subject}:</span> {w.students.map((x) => `${x.name} ${x.score}%`).join(', ')}
              </li>
            ))}
          </ul>
        ) : (
          <p>{L(`No subject score is under ${s.threshold}%.`, `किसी विषय में अंक ${s.threshold}% से कम नहीं।`)}</p>
        )}
      </DigestSection>
      <DigestSection title={L('Where students focus', 'विद्यार्थी कहाँ समय देते हैं')}>
        {s.focus.length ? (
          <ul className="space-y-3">
            {s.focus.map((f) => (
              <li key={f.subject}>
                <ProgressRow
                  title={f.subject}
                  percent={Math.round((f.students.length / s.focus.reduce((n, x) => n + x.students.length, 0)) * 100)}
                  aside={L(`${f.students.length} students · ${duration(f.minutes, lang)}`, `${f.students.length} विद्यार्थी · ${duration(f.minutes, lang)}`)}
                />
                <p className="mt-1 text-xs text-muted">{f.students.map((x) => x.name).join(', ')}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p>{L('No study time recorded this week.', 'इस सप्ताह पढ़ाई का समय दर्ज नहीं।')}</p>
        )}
      </DigestSection>
      <DigestSection title={L('Teacher priority list', 'शिक्षक प्राथमिकता सूची')}>
        {s.priority.length ? (
          <PriorityList
            label={L('Teacher priority list', 'शिक्षक प्राथमिकता सूची')}
            items={s.priority.map((p) => ({
              key: p.id,
              title: (
                <Link className="underline hover:text-accent" to={`/teacher/students/${p.id}`}>
                  {p.name}
                </Link>
              ),
              detail: [
                p.average === null ? L('no tests yet', 'अभी कोई परीक्षा नहीं') : L(`${p.average}% average`, `औसत ${p.average}%`),
                p.weakest && L(`${p.weakest.name} weakest at ${p.weakest.average}%`, `${p.weakest.name} सबसे कमज़ोर ${p.weakest.average}%`),
                p.days_away ? L(`away for ${p.days_away} days`, `${p.days_away} दिन से अनुपस्थित`) : null,
              ]
                .filter(Boolean)
                .join(', '),
            }))}
          />
        ) : (
          <p>{L('No student needs attention right now.', 'अभी किसी विद्यार्थी को ध्यान की ज़रूरत नहीं।')}</p>
        )}
      </DigestSection>
      <DigestSection title={L('Strong students who could help as peer mentors', 'सहपाठियों की मदद कर सकने वाले विद्यार्थी')}>
        {s.mentors.length ? (
          <ul className="flex flex-wrap gap-2">
            {s.mentors.map((m) => (
              <li key={m.id}>
                <StatusBadge tone="excelling" text={`${m.name} · ${m.subject} ${m.score}%`} />
              </li>
            ))}
          </ul>
        ) : (
          <p>{L('No one is in the excelling group yet.', 'अभी कोई उत्कृष्ट समूह में नहीं।')}</p>
        )}
      </DigestSection>
      <DigestSection title={L('Suggested actions', 'सुझाए गए कदम')}>
        <ul className="list-disc space-y-1 pl-5">
          {s.actions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </DigestSection>
    </Analysis>
  );
};

const Board: React.FC<{ data: Data; classKey: string }> = ({ data, classKey }) => {
  const L = useL();
  const lang = useLang();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '';
  const status = params.get('status') ?? '';
  const subject = data.subjects.includes(params.get('subject') ?? '') ? params.get('subject')! : '';
  const activeToday = params.get('today') === '1';
  const sort = parseSort(params.get('sort'));
  const klass = data.classes.find((c) => c.key === classKey)!;
  const hi = lang === 'hi' ? 1 : 0;

  const set = (changes: Record<string, string>, replace = true) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace });
  };
  const rows = sortStudents(filterStudents(data.students, { search, status, subject, activeToday, today: data.today }), sort, subject);
  const open = (r: StudentRow) => navigate(`/teacher/students/${r.id}`, { state: { from: params.toString() } });
  const streak = (r: StudentRow) => L(`${r.streak} d`, `${r.streak} दिन`);
  const average = (r: StudentRow) => {
    const value = averageFor(r, subject);
    return value === null ? '—' : `${value}%`;
  };
  const name = (r: StudentRow) => (
    <Link to={`/teacher/students/${r.id}`} state={{ from: params.toString() }} onClick={(e) => e.stopPropagation()} className="font-semibold text-ink hover:text-accent">
      {r.name} <span className="text-xs font-normal text-muted">{L(`Class ${r.class}`, `कक्षा ${r.class}`)}</span>
    </Link>
  );
  const columns: Column<StudentRow>[] = [
    { key: 'name', header: L('Name', 'नाम'), render: name },
    { key: 'average', header: subject ? `${L('Average', 'औसत')} · ${subject}` : L('Average', 'औसत'), numeric: true, render: (r) => <span className="font-semibold">{average(r)}</span> },
    { key: 'syllabus', header: L('Syllabus progress', 'पाठ्यक्रम प्रगति'), render: (r) => <Syllabus percent={r.syllabus} label={`${r.name} ${L('syllabus progress', 'पाठ्यक्रम प्रगति')}`} /> },
    { key: 'streak', header: L('Streak', 'सिलसिला'), numeric: true, render: streak },
    { key: 'last', header: L('Last active', 'आख़िरी बार'), render: (r) => <span className="text-muted">{lastActive(r, lang)}</span> },
    { key: 'week', header: L('This week', 'इस सप्ताह'), numeric: true, render: (r) => duration(r.week_minutes, lang) },
    { key: 'status', header: L('Status', 'स्थिति'), render: (r) => <Status_ status={r.status} /> },
    {
      key: 'open',
      header: '',
      sortable: false,
      render: (r) => (
        <Link
          to={`/teacher/students/${r.id}`}
          state={{ from: params.toString() }}
          aria-label={L(`Open ${r.name}`, `${r.name} खोलें`)}
          onClick={(e) => e.stopPropagation()}
          className="grid h-11 w-11 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-accent"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      ),
    },
  ];

  const { stats, rules } = data;
  const delta = (value: number | null, text: (v: string) => string, format: (v: number) => string = signed) =>
    value === null ? undefined : <StatDelta value={value} text={text(value < 0 ? `−${format(Math.abs(value)).replace(/^[+±−]/, '')}` : format(value))} />;
  const card = (to: Record<string, string>, label: string, content: React.ReactNode) => (
    <button type="button" aria-label={label} onClick={() => set(to, false)} className="h-full rounded-3xl text-left hover:-translate-y-0.5 motion-safe:transition-transform">
      {content}
    </button>
  );

  return (
    <>
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">
        {card(
          { status: '', today: '', sort: 'average.desc' },
          L('Sort the table by average', 'तालिका औसत से क्रम में लगाएँ'),
          <ProgressStat
            className="h-full"
            icon={<TrendingUp className="h-5 w-5" />}
            value={stats.class_average === null ? '—' : `${stats.class_average}%`}
            label={L('Class average', 'कक्षा औसत')}
            delta={delta(stats.delta.class_average, (v) => L(`${v} pts vs last week`, `${v} अंक, पिछले सप्ताह से`))}
          />,
        )}
        {card(
          { status: 'attention', today: '' },
          L('Show students needing attention', 'ध्यान चाहने वाले विद्यार्थी दिखाएँ'),
          <ProgressStat className="h-full" icon={<Activity className="h-5 w-5" />} value={String(stats.needs_attention)} label={L('Students needing attention', 'ध्यान चाहने वाले विद्यार्थी')} />,
        )}
        {card(
          { status: '', today: '', sort: 'week.desc' },
          L('Sort the table by study time', 'तालिका पढ़ाई के समय से क्रम में लगाएँ'),
          <ProgressStat
            className="h-full"
            icon={<CalendarClock className="h-5 w-5" />}
            value={stats.avg_week_minutes === null ? '—' : duration(stats.avg_week_minutes, lang)}
            label={L('Average study time a week', 'औसत साप्ताहिक पढ़ाई')}
            delta={delta(stats.delta.avg_week_minutes, (v) => L(`${v} min vs last week`, `${v} मिनट, पिछले सप्ताह से`))}
          />,
        )}
        {card(
          { status: '', today: '1' },
          L('Show students active today', 'आज सक्रिय विद्यार्थी दिखाएँ'),
          <ProgressStat
            className="h-full"
            icon={<Users className="h-5 w-5" />}
            value={String(stats.active_today)}
            label={L('Students active today', 'आज सक्रिय विद्यार्थी')}
            delta={delta(stats.delta.active_today, (v) => L(`${v} vs a week ago`, `${v}, एक सप्ताह पहले से`))}
          />,
        )}
      </div>

      <details className="rounded-2xl border border-line bg-surface px-4 text-sm text-muted">
        <summary className="flex min-h-tap cursor-pointer items-center gap-2 font-semibold text-ink">
          <Info className="h-4 w-4 text-accent" aria-hidden="true" />
          {L('How is the status decided?', 'स्थिति कैसे तय होती है?')}
        </summary>
        <ul className="list-disc space-y-1 pb-3 pl-6">
          <li>
            {STATUS_LABEL.attention[hi]}: {L(`average under ${rules.attention_below}% or inactive ${rules.inactive_days}+ days.`, `औसत ${rules.attention_below}% से कम या ${rules.inactive_days}+ दिन से निष्क्रिय।`)}
          </li>
          <li>
            {STATUS_LABEL.excelling[hi]}: {L(`average ${rules.excelling_from}% or more and recently active.`, `औसत ${rules.excelling_from}% या अधिक और हाल में सक्रिय।`)}
          </li>
          <li>
            {STATUS_LABEL.on_track[hi]}: {L('everyone else.', 'बाकी सभी।')}
          </li>
        </ul>
      </details>

      {activeToday && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
          {L('Showing students active today.', 'आज सक्रिय विद्यार्थी दिख रहे हैं।')}
          <button type="button" className="min-h-tap font-semibold text-accent underline" onClick={() => set({ today: '' })}>
            {L('Show everyone', 'सभी दिखाएँ')}
          </button>
        </p>
      )}

      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.id}
        caption={L('Students', 'विद्यार्थी')}
        pageSize={50}
        // A scroll box (for the sticky header) only once the list is long.
        stickyHeader={rows.length > 20}
        sort={sort}
        onSort={(s) => set({ sort: sortParam(s as typeof sort) })}
        onRowClick={open}
        card={(r) => (
          <Link to={`/teacher/students/${r.id}`} state={{ from: params.toString() }} className="block rounded-2xl border border-line p-4 hover:border-accent">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-ink">
                {r.name} <span className="text-xs font-normal text-muted">{L(`Class ${r.class}`, `कक्षा ${r.class}`)}</span>
              </span>
              <Status_ status={r.status} />
            </span>
            <span className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
              {(
                [
                  [L('Average', 'औसत'), average(r)],
                  [L('Streak', 'सिलसिला'), streak(r)],
                  [L('Last active', 'आख़िरी बार'), lastActive(r, lang)],
                  [L('This week', 'इस सप्ताह'), duration(r.week_minutes, lang)],
                ] as const
              ).map(([k, v]) => (
                <span key={k}>
                  <span className="text-muted">{k}: </span>
                  <span className="tabular text-ink">{v}</span>
                </span>
              ))}
              <span className="col-span-2 flex items-center gap-2">
                <span className="text-muted">{L('Syllabus', 'पाठ्यक्रम')}:</span>
                <Syllabus percent={r.syllabus} label={`${r.name} ${L('syllabus progress', 'पाठ्यक्रम प्रगति')}`} />
              </span>
            </span>
          </Link>
        )}
        toolbar={
          <FilterBar search={search} onSearch={(v) => set({ q: v })} searchLabel={L('Search a student', 'विद्यार्थी खोजें')}>
            <Select
              label={L('Status', 'स्थिति')}
              value={status}
              onChange={(v) => set({ status: v })}
              options={[['', L('All statuses', 'सभी स्थितियाँ')], ...Object.entries(STATUS_LABEL).map(([k, v]) => [k, v[hi]] as [string, string])]}
            />
            <Select
              label={L('Subject', 'विषय')}
              value={subject}
              onChange={(v) => set({ subject: v })}
              options={[['', L('All subjects', 'सभी विषय')], ...data.subjects.map((s) => [s, s] as [string, string])]}
            />
            <button
              type="button"
              disabled={!rows.length}
              onClick={() => downloadCsv(csvFilename(klass.class, klass.section, data.today), studentsCsv(rows, subject, lang))}
              className="inline-flex min-h-tap items-center gap-2 rounded-pill border border-line px-4 text-sm font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-40"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {L('Export CSV', 'CSV निर्यात')}
            </button>
          </FilterBar>
        }
      />

      <ClassAnalysis classKey={classKey} />
    </>
  );
};

export default function Overview() {
  const L = useL();
  const [params, setParams] = useSearchParams();
  const wanted = params.get('class') ?? undefined;
  const q = useQuery({ queryKey: ['teacher-overview', wanted ?? ''], queryFn: () => getOverview(wanted) });
  if (q.isError) return <LoadError error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Loading />;
  const data = q.data;
  if (!data.selected) {
    return <EmptyState title={L('No class assigned yet', 'अभी कोई कक्षा नहीं')} body={L('Your school admin links students to your account.', 'आपके स्कूल एडमिन विद्यार्थियों को आपके खाते से जोड़ते हैं।')} />;
  }
  const label = (c: Data['classes'][number]) =>
    [
      L(`Class ${c.class}`, `कक्षा ${c.class}`),
      c.section && L(`Section ${c.section}`, `सेक्शन ${c.section}`),
      L(`${c.student_count} students`, `${c.student_count} विद्यार्थी`),
    ]
      .filter(Boolean)
      .join(' · ');
  return (
    <>
      <Panel aria-label={L('Class selection', 'कक्षा चयन')} className="!p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Select
            label={L('Class', 'कक्षा')}
            value={data.selected}
            onChange={(key) => setParams({ class: key })}
            options={data.classes.map((c) => [c.key, label(c)])}
            className="!font-semibold"
          />
          {data.sample && <DemoBadge />}
        </div>
      </Panel>
      <Board key={data.selected} data={data} classKey={data.selected} />
    </>
  );
}
