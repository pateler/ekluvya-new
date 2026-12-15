import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Navigate, useNavigate, useParams } from 'react-router';
import { CheckCircle2, Clock, ExternalLink, Flag, XCircle } from 'lucide-react';
import { getExamQuestions, getExamSsoUrl, saveExamResult, type ExamQuestion } from '@/api/learner';
import { RoleGuard } from '@/auth/RoleGuard';
import { AppShell } from '@/layouts/AppShell';
import { Button } from '@/components/ui/Button';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { ErrorState } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useT } from '@/i18n';

interface ExamState {
  id: string;
  examClass: string;
  questions: ExamQuestion[];
  answers: Record<number, number>;
  flagged: number[];
  endsAt: number;
  finished: boolean;
}
const KEY = 'ek-exam-state';
const CLASSES = Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`);

const load = (): ExamState | null => {
  try {
    return JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
};
const store = (s: ExamState | null) => {
  try {
    if (s) window.sessionStorage.setItem(KEY, JSON.stringify(s));
    else window.sessionStorage.removeItem(KEY);
  } catch {
    /* private mode: state lives in memory only */
  }
};

function score(s: ExamState) {
  const total = s.questions.length;
  const attempted = Object.keys(s.answers).length;
  const correct = s.questions.filter((q, i) => s.answers[i] === q.correctIndex).length;
  const wrong = attempted - correct;
  return { total, attempted, unattempted: total - attempted, correct, wrong, percentage: Math.round((correct / Math.max(1, total)) * 100), score: correct };
}

const Setup: React.FC<{ onStart: (s: ExamState) => void }> = ({ onStart }) => {
  const { t } = useT();
  const [cls, setCls] = useState('Class 8');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const questions = await getExamQuestions(cls);
      if (!questions.length) throw new Error('empty');
      onStart({ id: `${Date.now()}`, examClass: cls, questions, answers: {}, flagged: [], endsAt: Date.now() + questions.length * 60_000, finished: false });
    } catch {
      setError(t('learner.exam.loadError'));
    } finally {
      setBusy(false);
    }
  };
  const sso = async (type: 'mains' | 'neet') => {
    try {
      const r = await getExamSsoUrl(type);
      if (r.redirect_url) window.open(r.redirect_url, '_blank', 'noopener');
      else toast(t('common.comingSoon'), 'info');
    } catch {
      toast(t('common.errorTitle'), 'error');
    }
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="rounded-3xl border border-line bg-surface p-6 shadow-1" aria-labelledby="exam-setup">
        <h2 id="exam-setup" className="type-h3 text-ink">
          {t('learner.exam.details')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('learner.exam.rulesSimple')}</p>
        <label htmlFor="exam-class" className="mt-5 block text-sm font-medium text-ink">
          {t('learner.courses.class')}
        </label>
        <select id="exam-class" value={cls} onChange={(e) => setCls(e.target.value)} className="mt-1 min-h-tap w-full max-w-xs rounded-2xl border border-line bg-canvas px-4 text-sm text-ink">
          {CLASSES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        {error && (
          <p role="alert" className="mt-3 rounded-2xl bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <Button className="mt-5" onClick={start} isLoading={busy}>
          {t('learner.exam.begin')}
        </Button>
      </section>
      <section className="rounded-3xl border border-line bg-surface p-6 shadow-1" aria-labelledby="exam-mock">
        <h2 id="exam-mock" className="text-base font-semibold text-ink">
          {t('learner.exam.mocks')}
        </h2>
        <div className="mt-4 grid gap-2">
          <Button variant="outline" onClick={() => sso('mains')}>
            JEE Mains <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button variant="outline" onClick={() => sso('neet')}>
            NEET <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </section>
    </div>
  );
};

const Question: React.FC<{ state: ExamState; update: (s: ExamState) => void; onFinish: () => void }> = ({ state, update, onFinish }) => {
  const { t } = useT();
  const [i, setI] = useState(0);
  const [now, setNow] = useState(Date.now());
  const finished = useRef(false);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = Math.max(0, Math.round((state.endsAt - now) / 1000));
  useEffect(() => {
    if (left === 0 && !finished.current) {
      finished.current = true;
      onFinish();
    }
  }, [left, onFinish]);
  const q = state.questions[i];
  const flagged = state.flagged.includes(i);
  const mm = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section className="rounded-3xl border border-line bg-surface p-6 shadow-1" aria-labelledby="exam-q">
        <div className="flex items-center justify-between gap-2">
          <p className="eyebrow">{t('learner.exam.qOf', { n: i + 1, total: state.questions.length })}</p>
          <p className={`inline-flex items-center gap-1 rounded-pill px-3 py-1 text-sm font-semibold tabular ${left < 60 ? 'bg-danger-soft text-danger' : 'bg-surface-2 text-ink'}`} role="timer" aria-live="off">
            <Clock className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">{t('learner.exam.timeLeft')}</span> {mm}
          </p>
        </div>
        <h2 id="exam-q" className="mt-3 text-lg font-semibold text-ink">
          {q.question}
        </h2>
        <div role="radiogroup" aria-labelledby="exam-q" className="mt-5 grid gap-2">
          {q.options.map((opt, oi) => {
            const chosen = state.answers[i] === oi;
            return (
              <button
                key={oi}
                type="button"
                role="radio"
                aria-checked={chosen}
                onClick={() => update({ ...state, answers: { ...state.answers, [i]: oi } })}
                className={`flex min-h-tap items-center gap-3 rounded-2xl border px-4 py-3 text-left text-sm ${chosen ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink hover:border-accent'}`}
              >
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-pill text-xs font-semibold ${chosen ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted'}`}>{String.fromCharCode(65 + oi)}</span>
                {opt}
              </button>
            );
          })}
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={flagged}
            onClick={() => update({ ...state, flagged: flagged ? state.flagged.filter((x) => x !== i) : [...state.flagged, i] })}
          >
            <Flag className={`h-4 w-4 ${flagged ? 'text-warning' : ''}`} aria-hidden="true" />
            {t('learner.exam.mark')}
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={i === 0} onClick={() => setI(i - 1)}>
              {t('common.previous')}
            </Button>
            {i < state.questions.length - 1 ? (
              <Button size="sm" onClick={() => setI(i + 1)}>
                {t('common.next')}
              </Button>
            ) : (
              <Button size="sm" onClick={onFinish}>
                {t('learner.exam.finish')}
              </Button>
            )}
          </div>
        </div>
      </section>
      <nav aria-label={t('learner.exam.palette')} className="rounded-3xl border border-line bg-surface p-5 shadow-1 self-start">
        <h2 className="text-sm font-semibold text-ink">{t('learner.exam.palette')}</h2>
        <ol className="mt-3 grid grid-cols-5 gap-2">
          {state.questions.map((_, qi) => {
            const answered = state.answers[qi] !== undefined;
            const isFlag = state.flagged.includes(qi);
            return (
              <li key={qi}>
                <button
                  type="button"
                  onClick={() => setI(qi)}
                  aria-current={qi === i ? 'step' : undefined}
                  aria-label={`${qi + 1}${answered ? ` · ${t('learner.exam.answered')}` : ''}${isFlag ? ` · ${t('learner.exam.mark')}` : ''}`}
                  className={`h-11 w-full rounded-xl text-sm font-semibold tabular ring-offset-2 ${qi === i ? 'ring-2 ring-accent' : ''} ${
                    isFlag ? 'bg-warning-soft text-warning' : answered ? 'bg-success-soft text-success' : 'bg-surface-2 text-muted'
                  }`}
                >
                  {qi + 1}
                </button>
              </li>
            );
          })}
        </ol>
        <Button variant="secondary" size="sm" className="mt-4 w-full" onClick={onFinish}>
          {t('learner.exam.finish')}
        </Button>
      </nav>
    </div>
  );
};

const Result: React.FC<{ state: ExamState; onReview: () => void; onRestart: () => void }> = ({ state, onReview, onRestart }) => {
  const { t } = useT();
  const r = useMemo(() => score(state), [state]);
  const saved = useRef(false);
  useEffect(() => {
    if (saved.current) return;
    saved.current = true;
    saveExamResult({ examClass: state.examClass, totalQuestions: r.total, attempted: r.attempted, unattempted: r.unattempted, correct: r.correct, wrong: r.wrong, percentage: r.percentage, score: r.score }).catch(() => undefined);
    // Lets /app/reports/:id show this attempt.
    try {
      window.sessionStorage.setItem(
        `ek-exam-${state.id}`,
        JSON.stringify({ title: `${state.examClass} · ${t('learner.tests.exam')}`, correct: r.correct, total: r.total, perSection: [
          { label: t('learner.exam.correct'), correct: r.correct, total: r.total },
          { label: t('learner.exam.wrong'), correct: r.wrong, total: r.total },
          { label: t('learner.exam.unanswered'), correct: r.unattempted, total: r.total },
        ] }),
      );
    } catch {
      /* ignore */
    }
  }, [state, r, t]);
  return (
    <section className="rounded-3xl border border-line bg-surface p-6 shadow-1" aria-labelledby="exam-result">
      <h2 id="exam-result" className="type-h3 text-ink">
        {t('learner.exam.result')}
      </h2>
      <div className="mt-6 flex flex-wrap items-center gap-8">
        <ProgressRing percent={r.percentage} size={132} strokeWidth={10} label={t('learner.exam.score')} tone={r.percentage >= 60 ? 'success' : 'accent'}>
          <span className="text-3xl font-semibold tabular text-ink">{r.percentage}%</span>
        </ProgressRing>
        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          {[
            ['learner.exam.correct', r.correct, 'text-success'],
            ['learner.exam.wrong', r.wrong, 'text-danger'],
            ['learner.exam.unanswered', r.unattempted, 'text-muted'],
            ['learner.exam.total', r.total, 'text-ink'],
          ].map(([k, v, tone]) => (
            <div key={k as string} className="rounded-2xl bg-surface-2 px-4 py-3">
              <dt className="text-muted">{t(k as 'learner.exam.correct')}</dt>
              <dd className={`text-2xl font-semibold tabular ${tone}`}>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button onClick={onReview}>{t('learner.exam.review')}</Button>
        <Button variant="outline" onClick={onRestart}>
          {t('learner.exam.retake')}
        </Button>
      </div>
    </section>
  );
};

const Review: React.FC<{ state: ExamState }> = ({ state }) => {
  const { t } = useT();
  return (
    <ol className="space-y-4">
      {state.questions.map((q, i) => {
        const a = state.answers[i];
        const ok = a === q.correctIndex;
        return (
          <li key={q.id} className="rounded-3xl border border-line bg-surface p-5 shadow-1">
            <p className="flex items-start gap-2 font-medium text-ink">
              {ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-label={t('learner.exam.correct')} /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-label={t('learner.exam.wrong')} />}
              {i + 1}. {q.question}
            </p>
            <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
              {q.options.map((o, oi) => (
                <li
                  key={oi}
                  className={`rounded-xl px-3 py-2 ${oi === q.correctIndex ? 'bg-success-soft text-success' : oi === a ? 'bg-danger-soft text-danger' : 'text-muted'}`}
                >
                  {String.fromCharCode(65 + oi)}. {o}
                  {oi === a && <span className="sr-only"> ({t('learner.exam.yourAnswer')})</span>}
                </li>
              ))}
            </ul>
            {q.explanation && <p className="mt-3 rounded-2xl bg-surface-2 px-3 py-2 text-sm text-ink">{q.explanation}</p>}
          </li>
        );
      })}
    </ol>
  );
};

const ExamScreen: React.FC = () => {
  const { t } = useT();
  const { step } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState<ExamState | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setState(load());
    setReady(true);
  }, []);
  const update = (s: ExamState | null) => {
    setState(s);
    store(s);
  };
  const finish = React.useCallback(() => {
    setState((s) => {
      if (!s) return s;
      const done = { ...s, finished: true };
      store(done);
      return done;
    });
    navigate('/exam/result', { replace: true });
  }, [navigate]);

  if (!ready) return null;
  if (step && !['question', 'result', 'review'].includes(step)) return <ErrorState title={t('common.notFoundTitle')} />;
  if (step && !state) return <Navigate to="/app/exam" replace />;
  if (step === 'question' && state?.finished) return <Navigate to="/app/exam/result" replace />;

  const title = step === 'result' ? t('learner.exam.result') : step === 'review' ? t('learner.exam.review') : t('learner.tests.exam');
  return (
    <div className="mx-auto max-w-[1100px] ek-enter">
      <Helmet>
        <title>{`${title} | Ekluvya`}</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <div className="mb-6">
        {state && step && <p className="eyebrow">{state.examClass}</p>}
        <h1 className="type-h2 text-ink">{title}</h1>
      </div>
      {!step && (
        <Setup
          onStart={(s) => {
            update(s);
            navigate('/exam/question');
          }}
        />
      )}
      {step === 'question' && state && <Question state={state} update={update} onFinish={finish} />}
      {step === 'result' && state && (
        <Result
          state={state}
          onReview={() => navigate('/exam/review')}
          onRestart={() => {
            update(null);
            navigate('/exam');
          }}
        />
      )}
      {step === 'review' && state && <Review state={state} />}
    </div>
  );
};

/** /exam(/question|result|review): ports the old /exam flow (class test from /api/exam/questions/:class). */
export const ExamPage: React.FC = () => (
  <RoleGuard roles={['student']}>
    <AppShell>
      <ExamScreen />
    </AppShell>
  </RoleGuard>
);
