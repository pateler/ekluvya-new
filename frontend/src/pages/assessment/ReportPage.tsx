import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { getAssessment, splitAnalysis, streamAnalysis, type ReportAnswer } from '@/api/assessment';
import { RolePage } from '@/components/shell/RolePage';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Kit';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { EmptyState } from '@/components/ui/States';
import { Skeleton } from '@/components/ui/Toast';
import { Alert, Section, useL } from '@/pages/account/ui';

const group = (answers: ReportAnswer[], key: 'subject' | 'chapter') => {
  const out = new Map<string, { correct: number; wrong: number; skipped: number }>();
  for (const a of answers) {
    const s = out.get(a[key]) ?? { correct: 0, wrong: 0, skipped: 0 };
    if (a.isCorrect) s.correct++;
    else if (a.skipped) s.skipped++;
    else s.wrong++;
    out.set(a[key], s);
  }
  return [...out].map(([name, s]) => ({ name, ...s, accuracy: Math.round((s.correct / (s.correct + s.wrong + s.skipped)) * 100) }));
};
const letter = (i: number | null) => (i == null ? '—' : String.fromCharCode(65 + i));

const Analysis: React.FC<{ id: string; foundation: boolean }> = ({ id, foundation }) => {
  const l = useL();
  const [text, setText] = useState('');
  const [state, setState] = useState<'busy' | 'done' | 'error'>('busy');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    setText('');
    setState('busy');
    streamAnalysis(id, setText, ctrl.signal)
      .then(() => setState('done'))
      .catch(() => {
        if (!ctrl.signal.aborted) setState('error');
      });
    return () => ctrl.abort();
  }, [id, attempt]);
  const { insights, plan } = splitAnalysis(text);
  const parts = [
    [l('Diagnostic insights', 'डायग्नोस्टिक जानकारी'), insights],
    [foundation ? l('Foundation study plan', 'फ़ाउंडेशन स्टडी प्लान') : l('4-week study plan', '4 हफ़्ते का स्टडी प्लान'), plan],
  ];
  return (
    <Section id="rp-ai" title={l('Assessment analysis', 'आकलन विश्लेषण')}>
      {state === 'busy' && <p role="status" className="text-sm text-muted">{l('Generating insights…', 'विश्लेषण बन रहा है…')}</p>}
      {state === 'error' && (
        <div className="space-y-2">
          <Alert>{l('Could not load the analysis.', 'विश्लेषण लोड नहीं हो सका।')}</Alert>
          <Button size="sm" variant="outline" onClick={() => setAttempt(attempt + 1)}>{l('Try again', 'दोबारा कोशिश करें')}</Button>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {parts.map(
          ([title, body]) =>
            body && (
              <article key={title} className="min-w-0 rounded-2xl border border-line bg-canvas p-4">
                <h3 className="text-sm font-semibold text-ink">{title}</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm text-muted [overflow-wrap:anywhere]">{body}</p>
              </article>
            ),
        )}
      </div>
    </Section>
  );
};

/** Old /report/:id: score, subject and chapter breakdown, question-wise answers, analysis and study plan. */
export const ReportPage: React.FC = () => {
  const l = useL();
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['assessment', id], queryFn: () => getAssessment(id), retry: false });
  const a = q.data;
  const answers = a?.answers ?? [];
  const score = a?.scorePct ?? 0;
  const band = score >= 75 ? l('Excellent', 'उत्कृष्ट') : score >= 50 ? l('Good', 'अच्छा') : score >= 30 ? l('Average', 'औसत') : l('Needs work', 'मेहनत चाहिए');
  const perf = (s: number) => (s >= 75 ? l('Strong', 'मज़बूत') : s >= 50 ? l('Average', 'औसत') : s >= 25 ? l('Below average', 'औसत से कम') : l('Weak', 'कमज़ोर'));
  return (
    <RolePage isPublic title={l('Assessment report', 'आकलन रिपोर्ट')}>
      {q.isLoading && <Skeleton className="h-64" />}
      {q.isError && <EmptyState title={l('Report not found', 'रिपोर्ट नहीं मिली')} action={<ButtonLink to="/landing">{l('Take a test', 'टेस्ट दें')}</ButtonLink>} />}
      {a && (
        <div className="space-y-6">
          <p className="text-sm text-muted">
            {a.userName} · {l('Class', 'कक्षा')} {a.userClass} · {a.exam}
          </p>
          <Panel className="flex flex-wrap items-center gap-6">
            <ProgressRing percent={score} size={132} strokeWidth={10} label={l('Score', 'स्कोर')}>
              <span className="text-3xl font-semibold tabular text-ink">{score}%</span>
            </ProgressRing>
            <p className="text-lg font-semibold text-ink">{band}</p>
            <dl className="grid min-w-64 flex-1 grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                [l('Correct', 'सही'), a.correct],
                [l('Wrong', 'गलत'), a.wrong],
                [l('Skipped', 'छोड़े'), a.skipped],
                [l('Avg time', 'औसत समय'), `${a.avgTimeSec ?? 0}s`],
                [l('Proficiency', 'दक्षता'), `${a.level ?? 0}%`],
                [l('Total questions', 'कुल प्रश्न'), (a.correct ?? 0) + (a.wrong ?? 0) + (a.skipped ?? 0)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-2xl bg-surface-2 px-4 py-3">
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="text-xl font-semibold tabular text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          {answers.length > 0 && (
            <>
              <Section id="rp-subjects" title={l('Subject breakdown', 'विषयवार')}>
                <ul className="grid gap-3 sm:grid-cols-3">
                  {group(answers, 'subject').map((s) => (
                    <li key={s.name} className="rounded-2xl border border-line p-4">
                      <p className="text-sm font-semibold text-ink">{s.name}</p>
                      <p className="text-2xl font-semibold tabular text-accent">{s.accuracy}%</p>
                      <p className="text-xs text-muted">
                        {s.correct} {l('correct', 'सही')} · {s.wrong} {l('wrong', 'गलत')} · {s.skipped} {l('skipped', 'छोड़े')}
                      </p>
                    </li>
                  ))}
                </ul>
              </Section>
              <Section id="rp-chapters" title={l('Chapter analysis', 'अध्यायवार')}>
                <ul className="divide-y divide-line">
                  {group(answers, 'chapter').map((c) => (
                    <li key={c.name} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                      <span className="min-w-0 flex-1 text-ink">{c.name}</span>
                      <span className="tabular text-muted">{c.correct}/{c.correct + c.wrong + c.skipped}</span>
                      <span className="w-12 text-right font-semibold tabular text-ink">{c.accuracy}%</span>
                      <span className="w-28 text-right text-xs text-muted">{perf(c.accuracy)}</span>
                    </li>
                  ))}
                </ul>
              </Section>
              <Section id="rp-questions" title={l('Question-wise analysis', 'प्रश्नवार')}>
                <ol className="divide-y divide-line">
                  {answers.map((x, i) => (
                    <li key={i}>
                      <details className="py-2">
                        <summary className="flex min-h-tap cursor-pointer flex-wrap items-center gap-3 text-sm">
                          <span className="min-w-0 flex-1 text-ink">{i + 1}. {x.questionText || x.question}</span>
                          <span className="text-muted">{letter(x.selected)} · {x.timeSec}s</span>
                          <span className={`font-semibold ${x.isCorrect ? 'text-success' : 'text-danger'}`}>
                            {x.skipped ? l('Skipped', 'छोड़ा') : x.isCorrect ? l('Correct', 'सही') : l('Wrong', 'गलत')}
                          </span>
                        </summary>
                        <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                          {(x.options ?? []).map((o, oi) => (
                            <li key={oi} className={`rounded-xl px-3 py-2 ${oi === x.correct ? 'bg-success-soft text-success' : oi === x.selected ? 'bg-danger-soft text-danger' : 'text-muted'}`}>
                              {letter(oi)}. {o}
                            </li>
                          ))}
                        </ul>
                      </details>
                    </li>
                  ))}
                </ol>
              </Section>
            </>
          )}
          <Analysis id={id} foundation={a.exam === 'FOUNDATION'} />
        </div>
      )}
    </RolePage>
  );
};
