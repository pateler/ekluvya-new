/** /teacher/feedback: ratings and moderated reviews of the videos in the teacher's chapters. */
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { MessageSquare, Star } from 'lucide-react';
import { getFeedback } from '@/api/teacher';
import { Panel, SectionHeading } from '@/components/ui/Kit';
import { LineChart, ProgressRow, ProgressStat } from '@/components/ui/KitCharts';
import { EmptyState } from '@/components/ui/States';
import { formatDay, locale } from '@/lib/chart';
import { useL } from '@/pages/account/ui';
import { LoadError, Loading, useLang } from './shared';

export default function FeedbackPage() {
  const L = useL();
  const lang = useLang();
  const q = useQuery({ queryKey: ['teacher-feedback'], queryFn: getFeedback });
  if (q.isError) return <LoadError error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Loading />;
  const d = q.data;
  if (!d.count) return <EmptyState title={L('No ratings yet', 'अभी कोई रेटिंग नहीं')} body={L('Ratings of videos in your chapters appear here.', 'आपके अध्यायों के वीडियो की रेटिंग यहाँ दिखेगी।')} />;

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <ProgressStat icon={<Star className="h-5 w-5" />} value={L(`${d.average} of 5`, `5 में से ${d.average}`)} label={L('Average rating', 'औसत रेटिंग')} />
        <ProgressStat icon={<MessageSquare className="h-5 w-5" />} value={String(d.count)} label={L('Ratings', 'रेटिंग')} />
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        <Panel aria-label={L('Distribution', 'वितरण')} className="lg:col-span-6">
          <SectionHeading title={L('Distribution', 'वितरण')} />
          <ul className="space-y-3">
            {d.distribution.map((row) => (
              <li key={row.stars}>
                <ProgressRow title={L(`${row.stars} ${row.stars === 1 ? 'star' : 'stars'}`, `${row.stars} सितारे`)} percent={Math.round((row.count / d.count) * 100)} aside={String(row.count)} />
              </li>
            ))}
          </ul>
        </Panel>
        <Panel aria-label={L('Trend', 'रुझान')} className="lg:col-span-6">
          <SectionHeading title={L('Trend', 'रुझान')} />
          <LineChart
            label={L('Average rating by month, as a percentage of five stars', 'महीने के अनुसार औसत रेटिंग, पाँच सितारों के प्रतिशत में')}
            ticks={[0, 25, 50, 75, 100]}
            points={d.trend.map((t) => ({ label: formatDay(`${t.month}-01`, lang, { month: 'short' }), value: Math.round((t.average / 5) * 100) }))}
            caption={L('Monthly average as a share of five stars.', 'पाँच सितारों के हिस्से के रूप में मासिक औसत।')}
            emptyLabel={L('no ratings', 'कोई रेटिंग नहीं')}
          />
        </Panel>
      </div>
      <Panel aria-label={L('By video', 'वीडियो अनुसार')}>
        <SectionHeading title={L('By video', 'वीडियो अनुसार')} count={String(d.videos.length)} />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">{L('Ratings by video', 'वीडियो अनुसार रेटिंग')}</caption>
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wider text-muted">
                <th scope="col" className="py-2 pr-3 font-medium">{L('Video', 'वीडियो')}</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">{L('Average', 'औसत')}</th>
                <th scope="col" className="py-2 text-right font-medium">{L('Ratings', 'रेटिंग')}</th>
              </tr>
            </thead>
            <tbody>
              {d.videos.map((v) => (
                <tr key={v.id} className="border-b border-line last:border-0">
                  <td className="py-2 pr-3 text-ink">{v.title}</td>
                  <td className="py-2 pr-3 text-right tabular text-ink">{v.average}</td>
                  <td className="py-2 text-right tabular text-ink">{v.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel aria-label={L('Recent reviews', 'हाल की समीक्षाएँ')}>
        <SectionHeading title={L('Recent reviews', 'हाल की समीक्षाएँ')} />
        {d.reviews.length ? (
          <ul className="space-y-3">
            {d.reviews.map((r, i) => (
              <li key={i} className="rounded-2xl bg-surface-2 p-4">
                <p className="text-sm text-ink [overflow-wrap:anywhere]">{r.text}</p>
                <p className="mt-1 text-xs text-muted">
                  {r.name} · {L(`${r.stars} of 5`, `5 में से ${r.stars}`)} · {r.video}
                  {r.at && ` · ${new Date(r.at).toLocaleDateString(locale(lang), { dateStyle: 'medium' })}`}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{L('No written reviews yet.', 'अभी कोई लिखित समीक्षा नहीं।')}</p>
        )}
      </Panel>
    </>
  );
}
