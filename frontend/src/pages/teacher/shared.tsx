/** Small pieces shared by the teacher sections. */
import React, { useState } from 'react';
import { StatusBadge } from '@/components/ui/KitTeacher';
import { AiSummaryCard } from '@/components/ui/KitCharts';
import { ErrorState, EmptyState } from '@/components/ui/States';
import { Skeleton } from '@/components/ui/Toast';
import { Button } from '@/components/ui/Button';
import { ApiError } from '@/api/http';
import type { Status, SummaryMeta } from '@/api/teacher';
import { formatDay, locale } from '@/lib/chart';
import { STATUS_LABEL, type Lang } from '@/lib/teacher';
import { useAppStore } from '@/stores/useAppStore';
import { useL } from '@/pages/account/ui';

export const useLang = (): Lang => (useAppStore((s) => s.language) === 'hi' ? 'hi' : 'en');
const SUPPORT_URL = 'https://wa.me/917815997070';

export const Loading = () => (
  <div className="space-y-4" aria-busy="true">
    <Skeleton className="h-28" />
    <Skeleton className="h-72" />
  </div>
);

export const LoadError: React.FC<{ error: unknown; onRetry: () => void }> = ({ error, onRetry }) => {
  const L = useL();
  const status = error instanceof ApiError ? error.status : 0;
  if (status === 403) return <EmptyState title={L('Teacher accounts only', 'केवल शिक्षक खातों के लिए')} body={L('Sign in with a teacher account to see class data.', 'कक्षा का डेटा देखने के लिए शिक्षक खाते से साइन इन करें।')} />;
  if (status === 404) return <EmptyState title={L('Not found in your classes', 'आपकी कक्षाओं में नहीं मिला')} />;
  return <ErrorState onRetry={onRetry} />;
};

export const Status_: React.FC<{ status: Status }> = ({ status }) => {
  const lang = useLang();
  return <StatusBadge tone={status} text={STATUS_LABEL[status][lang === 'hi' ? 1 : 0]} />;
};

export const DemoBadge = () => {
  const L = useL();
  return <StatusBadge tone="neutral" text={L('Demo data', 'डेमो डेटा')} />;
};

/** Collapsible frame of the weekly analysis, with its sources and the verify-before-acting note. */
export const Analysis: React.FC<{ title: string; summary: SummaryMeta; children: React.ReactNode }> = ({ title, summary, children }) => {
  const L = useL();
  const lang = useLang();
  const [open, setOpen] = useState(true);
  const sources: Record<string, string> = {
    exam_results: L('Exam results', 'परीक्षा परिणाम'),
    activity_7_days: L('Activity in the last 7 days', 'पिछले 7 दिनों की गतिविधि'),
    chapter_progress: L('Chapter progress', 'अध्याय प्रगति'),
    topic_mastery: L('Topic practice results', 'विषय अभ्यास परिणाम'),
  };
  return (
    <AiSummaryCard
      title={title}
      subtitle={`${L('Week of', 'सप्ताह')} ${formatDay(summary.week, lang)} · ${L('generated', 'तैयार')} ${new Date(summary.generated_at).toLocaleString(locale(lang), { dateStyle: 'medium', timeStyle: 'short' })}`}
      footer={
        <div className="space-y-1.5 text-sm">
          <p className="text-muted">
            <span className="font-semibold text-ink">{L('Based on:', 'आधार:')}</span> {summary.based_on.map((k) => sources[k] ?? k).join(' · ')}
          </p>
          <p className="font-medium text-warning">{L('AI-generated summary. Please verify before acting.', 'AI से तैयार सारांश। कार्रवाई से पहले जाँच लें।')}</p>
          <a href={SUPPORT_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-tap items-center font-semibold text-accent underline">
            {L('Report a problem', 'समस्या बताएँ')}
          </a>
        </div>
      }
    >
      <div className="py-3">
        <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? L('Hide analysis', 'विश्लेषण छिपाएँ') : L('Show analysis', 'विश्लेषण दिखाएँ')}
        </Button>
      </div>
      {open && children}
    </AiSummaryCard>
  );
};
