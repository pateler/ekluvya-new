import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Bot, Clock, Send, Star, ThumbsUp } from 'lucide-react';
import { answerDoubt, askDoubt, askTutor, submitQuickCheck, submitRating, upvoteDoubt } from '@/api/learner';
import { useDoubts, useTutorHistory } from '@/api/hooks';
import { ApiError } from '@/api/http';
import type { Doubt, QuickCheck, TutorMessage } from '@/api/types';
import { useT } from '@/i18n';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Skeleton, toast } from '@/components/ui/Toast';
import { formatDuration } from '@/components/ui/VideoCard';

const field = 'w-full rounded-2xl border border-line bg-canvas px-4 py-3 text-sm text-ink placeholder:text-muted';

/** F8: one doubt with upvote, answers and the teacher-verified badge. */
export const DoubtItem: React.FC<{ doubt: Doubt; onSeek?: (sec: number) => void; canAnswer?: boolean }> = ({ doubt, onSeek, canAnswer = true }) => {
  const { t } = useT();
  const qc = useQueryClient();
  const [votes, setVotes] = useState({ upvoted: doubt.upvoted, count: doubt.upvote_count });
  const [answer, setAnswer] = useState('');
  const upvote = useMutation({ mutationFn: () => upvoteDoubt(doubt.id), onSuccess: (r) => setVotes({ upvoted: r.upvoted, count: r.upvote_count }) });
  const reply = useMutation({
    mutationFn: () => answerDoubt(doubt.id, answer.trim()),
    onSuccess: () => {
      setAnswer('');
      qc.invalidateQueries({ queryKey: ['doubts'] });
    },
  });
  return (
    <article className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => upvote.mutate()}
          aria-pressed={votes.upvoted}
          aria-label={`${t('learner.doubt.upvote')} (${votes.count})`}
          className={`flex min-h-tap min-w-tap flex-col items-center justify-center rounded-xl text-xs font-semibold tabular ${votes.upvoted ? 'bg-accent-soft text-accent' : 'bg-surface-2 text-muted hover:text-ink'}`}
        >
          <ThumbsUp className="h-4 w-4" aria-hidden="true" />
          {votes.count}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium text-ink">{doubt.title}</h3>
            {doubt.moderation_status === 'pending' && <Badge tone="warning">{t('learner.doubt.pending')}</Badge>}
            {doubt.moderation_status === 'rejected' && <Badge tone="danger">{t('learner.doubt.rejected')}</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted">{doubt.body}</p>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
            {doubt.author_name}
            {doubt.timestamp_sec != null && (
              <button
                type="button"
                disabled={!onSeek}
                onClick={() => onSeek?.(doubt.timestamp_sec!)}
                className="inline-flex items-center gap-1 rounded-pill bg-surface-2 px-2 py-0.5 text-ink enabled:hover:text-accent"
              >
                <Clock className="h-3 w-3" aria-hidden="true" />
                {formatDuration(doubt.timestamp_sec)}
              </button>
            )}
            <span>· {t('learner.doubt.answers', { n: doubt.answers.length })}</span>
          </p>
          {doubt.answers.length > 0 && (
            <ul className="mt-3 space-y-2 border-l-2 border-line pl-3">
              {doubt.answers.map((a) => (
                <li key={a.id} className="text-sm text-ink">
                  <p>{a.body}</p>
                  <p className="mt-1 flex items-center gap-2 text-xs text-muted">
                    {a.author_name}
                    {a.is_teacher_verified && (
                      <span className="inline-flex items-center gap-1 font-medium text-success">
                        <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('learner.doubt.verified')}
                      </span>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {canAnswer && doubt.moderation_status === 'approved' && (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (answer.trim()) reply.mutate();
              }}
            >
              <label className="sr-only" htmlFor={`ans-${doubt.id}`}>
                {t('learner.doubt.answer')}
              </label>
              <input id={`ans-${doubt.id}`} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={t('learner.doubt.answer')} className={`${field} min-h-tap py-2`} />
              <Button type="submit" size="sm" variant="outline" isLoading={reply.isPending} disabled={!answer.trim()}>
                {t('common.submit')}
              </Button>
            </form>
          )}
        </div>
      </div>
    </article>
  );
};

/** F8: doubts for a chapter / video with an "ask" form (timestamp optional). */
export const DoubtsPanel: React.FC<{ chapterId?: string; videoId?: string; currentSec?: number; onSeek?: (sec: number) => void }> = ({
  chapterId,
  videoId,
  currentSec,
  onSeek,
}) => {
  const { t } = useT();
  const qc = useQueryClient();
  const doubts = useDoubts({ chapter_id: chapterId, video_id: videoId });
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [withTime, setWithTime] = useState(true);
  const ask = useMutation({
    mutationFn: () =>
      askDoubt({
        chapter_id: chapterId ?? '',
        video_id: videoId,
        title: title.trim(),
        body: body.trim(),
        timestamp_sec: withTime && currentSec !== undefined ? Math.round(currentSec) : undefined,
      }),
    onSuccess: () => {
      setTitle('');
      setBody('');
      toast(t('learner.doubt.posted'), 'success');
      qc.invalidateQueries({ queryKey: ['doubts'] });
    },
    onError: () => toast(t('common.errorTitle'), 'error'),
  });

  return (
    <div className="space-y-4">
      <form
        className="space-y-2 rounded-2xl border border-line bg-surface-2 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim().length >= 5) ask.mutate();
        }}
      >
        <h3 className="text-sm font-semibold text-ink">{t('learner.doubt.ask')}</h3>
        <label className="sr-only" htmlFor="doubt-title">
          {t('learner.doubt.titleLabel')}
        </label>
        <input id="doubt-title" required minLength={5} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('learner.doubt.titleLabel')} className={field} />
        <label className="sr-only" htmlFor="doubt-body">
          {t('learner.doubt.bodyLabel')}
        </label>
        <textarea id="doubt-body" rows={2} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t('learner.doubt.bodyLabel')} className={field} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          {currentSec !== undefined ? (
            <label className="flex min-h-tap items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={withTime} onChange={(e) => setWithTime(e.target.checked)} className="h-4 w-4 accent-(--ek-accent)" />
              {t('learner.doubt.attachTime', { time: formatDuration(currentSec) })}
            </label>
          ) : (
            <span />
          )}
          <Button type="submit" size="sm" isLoading={ask.isPending} disabled={title.trim().length < 5 || !chapterId}>
            {t('learner.doubt.post')}
          </Button>
        </div>
      </form>
      {doubts.isLoading && <Skeleton className="h-28 w-full" />}
      {doubts.isError && <ErrorState onRetry={() => doubts.refetch()} />}
      {doubts.data?.items.length === 0 && <EmptyState title={t('learner.doubt.empty')} />}
      <div className="space-y-3">
        {doubts.data?.items.map((d) => (
          <DoubtItem key={d.id} doubt={d} onSeek={onSeek} />
        ))}
      </div>
    </div>
  );
};

/** F12: AI tutor chat with timestamp citations and safety/limit messaging. */
export const TutorPanel: React.FC<{ videoId?: string; chapterId?: string; currentSec?: number; onSeek?: (sec: number) => void }> = ({
  videoId,
  chapterId,
  currentSec,
  onSeek,
}) => {
  const { t } = useT();
  const history = useTutorHistory();
  const [messages, setMessages] = useState<TutorMessage[] | null>(null);
  const [input, setInput] = useState('');
  const [remaining, setRemaining] = useState<number | null>(null);
  const [notice, setNotice] = useState<'limit' | 'blocked' | null>(null);
  const list = messages ?? history.data?.items ?? [];
  const ask = useMutation({
    mutationFn: (message: string) => askTutor({ message, video_id: videoId, chapter_id: chapterId, timestamp_sec: currentSec && Math.round(currentSec) }),
    onSuccess: (r) => {
      setMessages((m) => [...(m ?? list), r.reply]);
      if (r.remaining !== undefined) setRemaining(r.remaining);
    },
    onError: (err) => {
      if (err instanceof ApiError && (err.status === 429 || err.code === 'AI_QUOTA')) setNotice('limit');
      else if (err instanceof ApiError && (err.status === 422 || err.code === 'UNSAFE')) setNotice('blocked');
      else toast(t('common.errorTitle'), 'error');
    },
  });
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setNotice(null);
    setMessages((m) => [...(m ?? list), { role: 'user', content: text }]);
    setInput('');
    ask.mutate(text);
  };

  return (
    <div className="flex h-full flex-col">
      <p className="rounded-2xl bg-indigo-soft px-3 py-2 text-xs text-indigo">{t('learner.tutor.safety')}</p>
      <ol className="mt-3 flex-1 space-y-3 overflow-y-auto" aria-live="polite">
        {history.isLoading && <Skeleton className="h-20 w-full" />}
        {list.map((m, i) => (
          <li key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${m.role === 'user' ? 'bg-accent text-on-accent' : 'border border-line bg-surface text-ink'}`}>
              {m.role === 'assistant' && <Bot className="mb-1 h-4 w-4 text-indigo" aria-label="Ekluvya AI" />}
              <p className="whitespace-pre-line">{m.content}</p>
              {m.citations?.map((c, ci) =>
                c.timestamp_sec != null ? (
                  <button
                    key={ci}
                    type="button"
                    onClick={() => onSeek?.(c.timestamp_sec!)}
                    disabled={!onSeek || (c.video_id !== undefined && c.video_id !== videoId)}
                    className="mt-2 inline-flex items-center gap-1 rounded-pill bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent"
                  >
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {t('learner.tutor.cite', { time: formatDuration(c.timestamp_sec) })}
                    {c.title ? ` · ${c.title}` : ''}
                  </button>
                ) : null,
              )}
            </div>
          </li>
        ))}
        {ask.isPending && (
          <li>
            <Skeleton className="h-10 w-2/3" />
          </li>
        )}
      </ol>
      {notice && (
        <p role="alert" className="mt-2 rounded-2xl bg-warning-soft px-3 py-2 text-sm text-warning">
          {notice === 'limit' ? t('learner.tutor.limitReached') : t('learner.tutor.blocked')}
        </p>
      )}
      <form onSubmit={send} className="mt-3 flex gap-2">
        <label htmlFor="tutor-input" className="sr-only">
          {t('learner.tutor.placeholder')}
        </label>
        <input id="tutor-input" value={input} maxLength={1000} onChange={(e) => setInput(e.target.value)} placeholder={t('learner.tutor.placeholder')} className={`${field} min-h-tap`} />
        <Button type="submit" size="icon" aria-label={t('learner.tutor.send')} disabled={!input.trim() || ask.isPending || notice === 'limit'}>
          <Send className="h-4 w-4" aria-hidden="true" />
        </Button>
      </form>
      {remaining !== null && <p className="mt-1 text-xs text-muted tabular">{t('learner.tutor.limit', { n: remaining })}</p>}
    </div>
  );
};

/** F10: 1–5 star rating with optional feedback (old /api/ratings). */
export const RatingModal: React.FC<{ open: boolean; onClose: () => void; mediaId: string; profileId: string }> = ({ open, onClose, mediaId, profileId }) => {
  const { t } = useT();
  const [stars, setStars] = useState(0);
  const [feedback, setFeedback] = useState('');
  const save = useMutation({
    mutationFn: () => submitRating({ mediaId, profileId, ratingPoints: stars, feedBack: feedback.trim() }),
    onSuccess: () => {
      toast(t('learner.rating.thanks'), 'success');
      onClose();
    },
    onError: () => toast(t('common.errorTitle'), 'error'),
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('learner.rating.title')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => save.mutate()} disabled={!stars} isLoading={save.isPending}>
            {t('common.submit')}
          </Button>
        </>
      }
    >
      <div role="radiogroup" aria-label={t('learner.rating.title')} className="flex justify-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={stars === n}
            aria-label={t('learner.rating.star', { n })}
            onClick={() => setStars(n)}
            className="flex h-12 w-12 items-center justify-center rounded-xl hover:bg-surface-2"
          >
            <Star className={`h-8 w-8 ${n <= stars ? 'fill-current text-accent-vivid' : 'text-muted'}`} aria-hidden="true" />
          </button>
        ))}
      </div>
      <label htmlFor="rating-feedback" className="mt-4 block text-sm font-medium text-ink">
        {t('learner.rating.feedback')}
      </label>
      <textarea id="rating-feedback" rows={3} maxLength={500} value={feedback} onChange={(e) => setFeedback(e.target.value)} className={`${field} mt-1`} />
    </Modal>
  );
};

/** F4: quick-check question card (used as the in-player overlay). */
export const QuickCheckCard: React.FC<{
  check: QuickCheck;
  onDone: (correct: boolean | null) => void;
  /** Authoring preview: graded here, nothing is sent. */
  preview?: { correct_answer: string };
}> = ({ check, onDone, preview }) => {
  const { t } = useT();
  const [selected, setSelected] = useState<string | null>(null);
  const submit = useMutation({
    mutationFn: () =>
      preview ? Promise.resolve({ correct: selected === preview.correct_answer, correct_answer: preview.correct_answer, xp_awarded: 10 }) : submitQuickCheck(check._id, selected!),
  });
  const result = submit.data;
  return (
    <div className="w-full max-w-lg rounded-3xl border border-line bg-surface p-5 text-ink shadow-3" role="dialog" aria-modal="false" aria-labelledby={`qc-${check._id}`}>
      <p className="eyebrow">{t('learner.qc.title')}</p>
      <h3 id={`qc-${check._id}`} className="mt-1 text-base font-semibold">
        {check.prompt}
      </h3>
      <div role="radiogroup" aria-labelledby={`qc-${check._id}`} className="mt-4 grid gap-2 sm:grid-cols-2">
        {check.options.map((opt) => {
          const chosen = selected === opt;
          const state = result ? (opt === result.correct_answer ? 'right' : chosen ? 'wrong' : '') : '';
          return (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={chosen}
              disabled={!!result}
              onClick={() => setSelected(opt)}
              className={`min-h-tap rounded-2xl border px-4 py-2 text-left text-sm transition-colors ${
                state === 'right'
                  ? 'border-success bg-success-soft text-success'
                  : state === 'wrong'
                    ? 'border-danger bg-danger-soft text-danger'
                    : chosen
                      ? 'border-accent bg-accent-soft text-ink'
                      : 'border-line hover:border-accent'
              }`}
            >
              {opt}
            </button>
          );
        })}
      </div>
      {result && (
        <p role="status" className={`mt-3 text-sm font-medium ${result.correct ? 'text-success' : 'text-danger'}`}>
          {result.correct ? t('learner.qc.correct', { xp: result.xp_awarded ?? 10 }) : t('learner.qc.wrong', { answer: result.correct_answer ?? '' })}
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        {!result ? (
          <>
            <Button variant="ghost" size="sm" onClick={() => onDone(null)}>
              {t('learner.qc.skip')}
            </Button>
            <Button size="sm" disabled={!selected} isLoading={submit.isPending} onClick={() => submit.mutate()}>
              {t('learner.qc.submit')}
            </Button>
          </>
        ) : (
          <Button size="sm" onClick={() => onDone(result.correct)}>
            {t('learner.qc.continue')}
          </Button>
        )}
      </div>
    </div>
  );
};
