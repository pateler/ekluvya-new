/** /teacher/doubts: questions from the teacher's students, with answers, verification and review requests. */
import React, { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, BadgeCheck, Flag } from 'lucide-react';
import { answerDoubt, flagDoubt, getDoubts, verifyDoubtAnswer, type Doubts, type DoubtStatus, type TeacherDoubt } from '@/api/teacher';
import { Button } from '@/components/ui/Button';
import { Panel, SectionHeading } from '@/components/ui/Kit';
import { ConfirmDialog, Select, StatusBadge, TextArea } from '@/components/ui/KitTeacher';
import { EmptyState } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { locale } from '@/lib/chart';
import { linkParts } from '@/lib/teacher';
import { errText, useL } from '@/pages/account/ui';
import { LoadError, Loading, useLang } from './shared';

const MAX = 2000;
const KEY = ['teacher-doubts'];

/** Plain text with https links; formulas are shown as typed. */
const Body: React.FC<{ text: string }> = ({ text }) => (
  <p className="whitespace-pre-wrap text-sm text-ink [overflow-wrap:anywhere]">
    {linkParts(text).map((part, i) =>
      part.startsWith('https://') ? (
        <a key={i} href={part} target="_blank" rel="noreferrer noopener" className="text-accent underline">
          {part}
        </a>
      ) : (
        part
      ),
    )}
  </p>
);

const Thread: React.FC<{ doubt: TeacherDoubt }> = ({ doubt }) => {
  const L = useL();
  const lang = useLang();
  const qc = useQueryClient();
  const [draft, setDraft] = useState('');
  const [reason, setReason] = useState<string | null>(null);
  const when = (iso: string) => new Date(iso).toLocaleDateString(locale(lang), { dateStyle: 'medium' });

  // Optimistic: show the change at once, put the old list back if the server refuses.
  const optimistic = async (change: (d: TeacherDoubt) => TeacherDoubt) => {
    await qc.cancelQueries({ queryKey: KEY });
    const before = qc.getQueryData<Doubts>(KEY);
    if (before) qc.setQueryData<Doubts>(KEY, { ...before, items: before.items.map((d) => (d.id === doubt.id ? change(d) : d)) });
    return { before };
  };
  const rollback = (context?: { before?: Doubts }) => context?.before && qc.setQueryData(KEY, context.before);
  const settle = () => qc.invalidateQueries({ queryKey: KEY });

  const answer = useMutation({
    mutationFn: (body: string) => answerDoubt(doubt.id, body),
    onMutate: (body) =>
      optimistic((d) => ({
        ...d,
        answered: true,
        answers: [...d.answers, { id: 'sending', body, author_name: L('You', 'आप'), role: 'teacher', mine: true, is_teacher_verified: true, created_at: new Date().toISOString() }],
      })),
    onSuccess: () => setDraft(''),
    onError: (e, _body, context) => {
      rollback(context);
      toast(errText(e, L('Could not post the answer.', 'उत्तर पोस्ट नहीं हुआ।')), 'error');
    },
    onSettled: settle,
  });
  const verify = useMutation({
    mutationFn: (id: string) => verifyDoubtAnswer(doubt.id, id),
    onMutate: (id) => optimistic((d) => ({ ...d, answered: true, answers: d.answers.map((a) => (a.id === id ? { ...a, is_teacher_verified: true } : a)) })),
    onSuccess: () => toast(L('Answer verified', 'उत्तर सत्यापित'), 'success'),
    onError: (e, _id, context) => {
      rollback(context);
      toast(errText(e, L('Could not verify.', 'सत्यापन नहीं हुआ।')), 'error');
    },
    onSettled: settle,
  });
  const flag = useMutation({
    mutationFn: (text: string) => flagDoubt(doubt.id, text),
    onSuccess: () => {
      setReason(null);
      toast(L('Sent to the admin for review', 'समीक्षा के लिए एडमिन को भेजा'), 'success');
      void settle();
    },
    onError: (e) => toast(errText(e, L('Could not send the request.', 'अनुरोध नहीं भेजा गया।')), 'error'),
  });
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.trim().length >= 5 && !answer.isPending) answer.mutate(draft.trim());
  };
  const hidden = doubt.moderation_status !== 'approved';

  return (
    <Panel aria-label={doubt.title}>
      <SectionHeading
        title={doubt.title}
        actions={
          !hidden && (
            <Button variant="ghost" size="sm" onClick={() => setReason('')}>
              <Flag className="h-4 w-4" aria-hidden="true" />
              {L('Flag or hide', 'फ़्लैग या छिपाएँ')}
            </Button>
          )
        }
      />
      <p className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span>{[doubt.author_name, doubt.subject, doubt.chapter, when(doubt.created_at)].filter(Boolean).join(' · ')}</span>
        <span className="inline-flex items-center gap-1">
          <ArrowUp className="h-3 w-3" aria-hidden="true" />
          {L(`${doubt.upvote_count} ${doubt.upvote_count === 1 ? 'upvote' : 'upvotes'}`, `${doubt.upvote_count} अपवोट`)}
        </span>
        {hidden && <StatusBadge tone="attention" text={L('Hidden, waiting for admin review', 'छिपा, एडमिन समीक्षा लंबित')} />}
      </p>
      <Body text={doubt.body} />
      <ul aria-label={L('Answers', 'उत्तर')} className="mt-4 space-y-3">
        {doubt.answers.map((a) => (
          <li key={a.id} className="rounded-2xl bg-surface-2 p-3">
            <p className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="font-semibold text-ink">{a.author_name}</span>
              <span>{when(a.created_at)}</span>
              {a.is_teacher_verified && (
                <span className="inline-flex items-center gap-1 rounded-pill bg-success-soft px-2 py-0.5 font-semibold text-success">
                  <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {L('Teacher verified', 'शिक्षक द्वारा सत्यापित')}
                </span>
              )}
            </p>
            <Body text={a.body} />
            {!a.is_teacher_verified && (
              <Button variant="outline" size="sm" className="mt-2" onClick={() => verify.mutate(a.id)}>
                {L('Mark as verified answer', 'सत्यापित उत्तर चिह्नित करें')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!hidden && (
        <form onSubmit={send} className="mt-4 space-y-2">
          <label htmlFor="doubt-answer" className="text-sm font-semibold text-ink">
            {L('Your answer', 'आपका उत्तर')}
          </label>
          <TextArea
            id="doubt-answer"
            value={draft}
            maxLength={MAX}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && send(e)}
            aria-describedby="doubt-help"
          />
          <p id="doubt-help" className="text-xs text-muted">
            {L(`Plain text, formulas and https links. ${draft.length}/${MAX}. Ctrl+Enter sends.`, `सादा पाठ, सूत्र और https लिंक। ${draft.length}/${MAX}। Ctrl+Enter से भेजें।`)}
          </p>
          <Button type="submit" disabled={draft.trim().length < 5} isLoading={answer.isPending}>
            {L('Post answer', 'उत्तर पोस्ट करें')}
          </Button>
        </form>
      )}
      <ConfirmDialog
        open={reason !== null}
        title={L('Hide this question?', 'यह प्रश्न छिपाएँ?')}
        body={L('Other students stop seeing it and an admin reviews it.', 'अन्य विद्यार्थियों को यह नहीं दिखेगा और एडमिन इसकी समीक्षा करेंगे।')}
        confirmLabel={L('Send for review', 'समीक्षा के लिए भेजें')}
        cancelLabel={L('Cancel', 'रद्द करें')}
        busy={flag.isPending}
        disabled={(reason ?? '').trim().length < 3}
        onClose={() => setReason(null)}
        onConfirm={() => flag.mutate(reason!.trim())}
      >
        <label htmlFor="flag-reason" className="text-sm font-semibold text-ink">
          {L('Reason', 'कारण')}
        </label>
        <TextArea id="flag-reason" value={reason ?? ''} maxLength={300} onChange={(e) => setReason(e.target.value)} />
      </ConfirmDialog>
    </Panel>
  );
};

export default function DoubtsPage() {
  const L = useL();
  const [params, setParams] = useSearchParams();
  const q = useQuery({ queryKey: KEY, queryFn: getDoubts });
  if (q.isError) return <LoadError error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Loading />;

  const status = (['unanswered', 'answered', 'flagged'] as const).find((s) => s === params.get('status')) ?? '';
  const chapter = params.get('chapter') ?? '';
  const subject = params.get('subject') ?? '';
  const set = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: !('doubt' in changes) });
  };
  const matches = (d: TeacherDoubt, s: DoubtStatus) => (s === 'flagged' ? d.moderation_status !== 'approved' : d.moderation_status === 'approved' && d.answered === (s === 'answered'));
  const items = q.data.items.filter((d) => (!status || matches(d, status)) && (!chapter || d.chapter_id === chapter) && (!subject || d.subject === subject));
  // The open thread stays open even when answering moves it out of the current filter.
  const open = q.data.items.find((d) => d.id === params.get('doubt')) ?? items[0];
  const unique = (pairs: [string, string][]) => [...new Map(pairs)] as [string, string][];
  const labels: Record<DoubtStatus, string> = { unanswered: L('Unanswered', 'अनुत्तरित'), answered: L('Answered', 'उत्तर दिए गए'), flagged: L('Flagged', 'फ़्लैग किए गए') };

  return (
    <>
      <div className="flex flex-wrap gap-3">
        <Select
          label={L('Status', 'स्थिति')}
          value={status}
          onChange={(v) => set({ status: v, doubt: '' })}
          options={[['', `${L('All', 'सभी')} (${q.data.items.length})`], ...(Object.keys(labels) as DoubtStatus[]).map((s) => [s, `${labels[s]} (${q.data.items.filter((d) => matches(d, s)).length})`] as [string, string])]}
        />
        <Select
          label={L('Subject', 'विषय')}
          value={subject}
          onChange={(v) => set({ subject: v, doubt: '' })}
          options={[['', L('All subjects', 'सभी विषय')], ...unique(q.data.items.filter((d) => d.subject).map((d) => [d.subject!, d.subject!]))]}
        />
        <Select
          label={L('Chapter', 'अध्याय')}
          value={chapter}
          onChange={(v) => set({ chapter: v, doubt: '' })}
          options={[['', L('All chapters', 'सभी अध्याय')], ...unique(q.data.items.filter((d) => d.chapter).map((d) => [d.chapter_id, d.chapter!]))]}
        />
      </div>
      {!items.length && !open ? (
        <EmptyState title={L('No doubts here', 'यहाँ कोई प्रश्न नहीं')} body={L('Questions from your students appear in this inbox.', 'आपके विद्यार्थियों के प्रश्न यहाँ दिखेंगे।')} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <ul aria-label={L('Doubts', 'प्रश्न')} className="space-y-2 lg:col-span-5">
            {items.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  aria-current={open?.id === d.id}
                  onClick={() => set({ doubt: d.id })}
                  className={`w-full rounded-2xl border bg-surface p-4 text-left ${open?.id === d.id ? 'border-accent bg-accent-soft' : 'border-line hover:border-accent'}`}
                >
                  <span className="block text-sm font-semibold text-ink">{d.title}</span>
                  <span className="mt-1 block text-xs text-muted">
                    {[d.author_name, d.chapter, d.moderation_status !== 'approved' ? labels.flagged : d.answered ? labels.answered : labels.unanswered, L(`${d.upvote_count} ${d.upvote_count === 1 ? 'upvote' : 'upvotes'}`, `${d.upvote_count} अपवोट`)]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="min-w-0 lg:col-span-7">{open && <Thread key={open.id} doubt={open} />}</div>
        </div>
      )}
    </>
  );
}
