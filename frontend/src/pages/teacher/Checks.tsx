/** /teacher/checks: write quick checks for videos of the teacher's classes and see how students did. */
import React, { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { getChecks, getContent, removeCheck, saveCheck, type Check, type CheckInput, type Content } from '@/api/teacher';
import { QuickCheckCard } from '@/components/learner/LearnerWidgets';
import { Button } from '@/components/ui/Button';
import { FIELD, Field, Panel, SectionHeading } from '@/components/ui/Kit';
import { ConfirmDialog, Select, TextArea } from '@/components/ui/KitTeacher';
import { EmptyState } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { errText, useL } from '@/pages/account/ui';
import { LoadError, Loading } from './shared';

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const toSeconds = (value: string) => {
  const m = value.trim().match(/^(?:(\d{1,3}):)?(\d{1,2})$/);
  return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : null;
};

const Form: React.FC<{ content: Content; editing: Check | null; chapterId: string; onChapter: (id: string) => void; onDone: () => void }> = ({
  content,
  editing,
  chapterId,
  onChapter,
  onDone,
}) => {
  const L = useL();
  const qc = useQueryClient();
  const withVideos = content.chapters.filter((c) => c.videos.length);
  const chapter = withVideos.find((c) => c.id === (editing?.chapter_id ?? chapterId)) ?? withVideos[0];
  const classes = [...new Set(withVideos.map((c) => c.class))];
  const [videoId, setVideoId] = useState(editing?.video_id ?? '');
  const video = chapter?.videos.find((v) => v.id === videoId) ?? chapter?.videos[0];
  const [type, setType] = useState<CheckInput['trigger_type']>(editing?.trigger_type ?? 'end_of_video');
  const [time, setTime] = useState(editing?.trigger_sec ? clock(editing.trigger_sec) : '');
  const [prompt, setPrompt] = useState(editing?.prompt ?? '');
  const [options, setOptions] = useState<string[]>(editing?.options ?? ['', '']);
  const [correct, setCorrect] = useState(editing ? editing.options.indexOf(editing.correct_answer) : 0);
  const [explanation, setExplanation] = useState(editing?.explanation ?? '');
  const [tags, setTags] = useState(editing?.topic_tags.join(', ') ?? chapter?.title ?? '');
  const [tried, setTried] = useState(false);

  const filled = options.map((o) => o.trim()).filter(Boolean);
  const seconds = type === 'timestamp' ? toSeconds(time) : 0;
  const errors = {
    prompt: prompt.trim().length < 3 ? L('Write the question.', 'प्रश्न लिखें।') : '',
    options:
      filled.length < 2
        ? L('Add at least two options.', 'कम से कम दो विकल्प जोड़ें।')
        : new Set(filled.map((o) => o.toLowerCase())).size !== filled.length
          ? L('Options must be different.', 'विकल्प अलग होने चाहिए।')
          : !options[correct]?.trim()
            ? L('Mark one filled option as correct.', 'एक भरे विकल्प को सही चुनें।')
            : '',
    explanation: explanation.trim() ? '' : L('Add a short explanation.', 'छोटी व्याख्या जोड़ें।'),
    time:
      seconds === null
        ? L('Enter the time as minutes:seconds.', 'समय मिनट:सेकंड में लिखें।')
        : video?.duration_sec && seconds > video.duration_sec
          ? L(`The video is ${clock(video.duration_sec)} long.`, `वीडियो ${clock(video.duration_sec)} का है।`)
          : '',
  };
  const valid = !Object.values(errors).some(Boolean) && !!video;
  const save = useMutation({
    mutationFn: () =>
      saveCheck(
        {
          video_id: video!.id,
          trigger_type: type,
          trigger_sec: seconds ?? 0,
          prompt: prompt.trim(),
          options: filled,
          correct_answer: options[correct].trim(),
          explanation: explanation.trim(),
          topic_tags: tags.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 10),
        },
        editing?.id,
      ),
    onSuccess: () => {
      toast(L('Quick check saved', 'क्विक चेक सहेजा गया'), 'success');
      void qc.invalidateQueries({ queryKey: ['teacher-checks'] });
      onDone();
    },
    onError: (e) => toast(errText(e, L('Could not save.', 'सहेजा नहीं गया।')), 'error'),
  });

  if (!chapter || !video) {
    return <EmptyState title={L('No videos yet', 'अभी कोई वीडियो नहीं')} body={L('Videos of your classes’ chapters appear here.', 'आपकी कक्षाओं के अध्यायों के वीडियो यहाँ दिखेंगे।')} />;
  }
  const error = (key: keyof typeof errors) => (tried ? errors[key] || undefined : undefined);

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <Panel aria-label={L('Quick check form', 'क्विक चेक फ़ॉर्म')} className="lg:col-span-7">
        <SectionHeading title={editing ? L('Edit quick check', 'क्विक चेक संपादित करें') : L('New quick check', 'नया क्विक चेक')} />
        <form
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (valid) save.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="qc-class" label={L('Class', 'कक्षा')}>
              <select className={FIELD} value={chapter.class} disabled={!!editing} onChange={(e) => onChapter(withVideos.find((c) => c.class === e.target.value)!.id)}>
                {classes.map((c) => (
                  <option key={c} value={c}>
                    {L(`Class ${c}`, `कक्षा ${c}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="qc-chapter" label={L('Chapter', 'अध्याय')}>
              <select className={FIELD} value={chapter.id} disabled={!!editing} onChange={(e) => onChapter(e.target.value)}>
                {withVideos
                  .filter((c) => c.class === chapter.class)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.subject ? `${c.subject} · ${c.title}` : c.title}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
          <Field id="qc-video" label={L('Video', 'वीडियो')}>
            <select className={FIELD} value={video.id} disabled={!!editing} onChange={(e) => setVideoId(e.target.value)}>
              {chapter.videos.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title}
                  {v.duration_sec ? ` (${clock(v.duration_sec)})` : ''}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="qc-when" label={L('Show the question', 'प्रश्न कब दिखाएँ')}>
              <select className={FIELD} value={type} onChange={(e) => setType(e.target.value as CheckInput['trigger_type'])}>
                <option value="end_of_video">{L('At the end of the video', 'वीडियो के अंत में')}</option>
                <option value="timestamp">{L('At a time in the video', 'वीडियो के किसी समय पर')}</option>
              </select>
            </Field>
            {type === 'timestamp' && (
              <Field id="qc-time" label={L('Time (minutes:seconds)', 'समय (मिनट:सेकंड)')} error={error('time')}>
                <input className={FIELD} value={time} inputMode="numeric" placeholder="2:30" onChange={(e) => setTime(e.target.value)} />
              </Field>
            )}
          </div>
          <Field id="qc-prompt" label={L('Question', 'प्रश्न')} error={error('prompt')}>
            <TextArea value={prompt} maxLength={1000} onChange={(e) => setPrompt(e.target.value)} />
          </Field>
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-ink">{L('Options (choose the correct one)', 'विकल्प (सही विकल्प चुनें)')}</legend>
            {options.map((option, i) => (
              <div key={i} className="flex items-center gap-2">
                <label className="grid h-11 w-11 shrink-0 place-items-center">
                  <input type="radio" name="qc-correct" className="h-5 w-5 accent-[var(--ek-accent)]" checked={correct === i} onChange={() => setCorrect(i)} aria-label={L(`Option ${i + 1} is correct`, `विकल्प ${i + 1} सही है`)} />
                </label>
                <input
                  className={FIELD}
                  value={option}
                  maxLength={300}
                  aria-label={L(`Option ${i + 1}`, `विकल्प ${i + 1}`)}
                  onChange={(e) => setOptions(options.map((o, j) => (j === i ? e.target.value : o)))}
                />
                {options.length > 2 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={L(`Remove option ${i + 1}`, `विकल्प ${i + 1} हटाएँ`)}
                    onClick={() => {
                      setOptions(options.filter((_, j) => j !== i));
                      setCorrect(correct > i ? correct - 1 : correct === i ? 0 : correct);
                    }}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            ))}
            {options.length < 5 && (
              <Button variant="outline" size="sm" onClick={() => setOptions([...options, ''])}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                {L('Add option', 'विकल्प जोड़ें')}
              </Button>
            )}
            {error('options') && (
              <p role="alert" className="text-sm text-danger">
                {error('options')}
              </p>
            )}
          </fieldset>
          <Field id="qc-explanation" label={L('Explanation', 'व्याख्या')} error={error('explanation')}>
            <TextArea value={explanation} maxLength={2000} onChange={(e) => setExplanation(e.target.value)} />
          </Field>
          <Field id="qc-tags" label={L('Topic tags', 'विषय टैग')} hint={L('Comma separated', 'कॉमा से अलग करें')}>
            <input className={FIELD} value={tags} onChange={(e) => setTags(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" isLoading={save.isPending}>
              {editing ? L('Save changes', 'बदलाव सहेजें') : L('Create quick check', 'क्विक चेक बनाएँ')}
            </Button>
            {editing && (
              <Button variant="outline" onClick={onDone}>
                {L('Cancel', 'रद्द करें')}
              </Button>
            )}
          </div>
        </form>
      </Panel>
      <Panel aria-label={L('Student preview', 'विद्यार्थी पूर्वावलोकन')} className="lg:col-span-5">
        <SectionHeading title={L('Student preview', 'विद्यार्थी पूर्वावलोकन')} />
        <p className="mb-3 text-sm text-muted">{L('Try it as a student would. Nothing is recorded.', 'विद्यार्थी की तरह आज़माएँ। कुछ दर्ज नहीं होता।')}</p>
        {filled.length >= 2 && prompt.trim() ? (
          <QuickCheckCard
            key={`${prompt}|${options.join('|')}|${correct}`}
            check={{ _id: 'preview', triggerSec: seconds ?? 0, prompt: prompt.trim(), options: [...new Set(filled)] }}
            preview={{ correct_answer: options[correct]?.trim() ?? '' }}
            onDone={() => toast(L('Preview closed: the video would continue here.', 'पूर्वावलोकन: यहाँ वीडियो आगे चलता।'), 'success')}
          />
        ) : (
          <p className="rounded-2xl bg-surface-2 p-4 text-sm text-muted">{L('Write a question and two options to see the preview.', 'पूर्वावलोकन के लिए प्रश्न और दो विकल्प लिखें।')}</p>
        )}
      </Panel>
    </div>
  );
};

export default function ChecksPage() {
  const L = useL();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const content = useQuery({ queryKey: ['teacher-content'], queryFn: getContent });
  const checks = useQuery({ queryKey: ['teacher-checks'], queryFn: getChecks });
  const [editing, setEditing] = useState<Check | null>(null);
  const [removing, setRemoving] = useState<Check | null>(null);
  const [round, setRound] = useState(0);
  const remove = useMutation({
    mutationFn: (id: string) => removeCheck(id),
    onSuccess: () => {
      setRemoving(null);
      toast(L('Quick check removed', 'क्विक चेक हटाया गया'), 'success');
      void qc.invalidateQueries({ queryKey: ['teacher-checks'] });
    },
    onError: (e) => toast(errText(e, L('Could not remove.', 'हटाया नहीं गया।')), 'error'),
  });
  if (content.isError) return <LoadError error={content.error} onRetry={() => content.refetch()} />;
  if (!content.data) return <Loading />;
  const chapterId = params.get('chapter') ?? '';
  const items = checks.data?.items ?? [];

  return (
    <>
      <Form
        key={`${editing?.id ?? 'new'}-${chapterId}-${round}`}
        content={content.data}
        editing={editing}
        chapterId={chapterId}
        onChapter={(id) => setParams({ chapter: id }, { replace: true })}
        onDone={() => {
          setEditing(null);
          setRound((r) => r + 1);
        }}
      />
      <Panel aria-label={L('Your quick checks', 'आपके क्विक चेक')}>
        <SectionHeading title={L('Quick checks', 'क्विक चेक')} count={String(items.length)} />
        {checks.isError ? (
          <LoadError error={checks.error} onRetry={() => checks.refetch()} />
        ) : !items.length ? (
          <p className="text-sm text-muted">{L('No quick checks yet.', 'अभी कोई क्विक चेक नहीं।')}</p>
        ) : (
          <>
            <Select
              label={L('Chapter filter', 'अध्याय फ़िल्टर')}
              value={params.get('list') ?? ''}
              onChange={(v) => setParams(v ? { list: v } : {}, { replace: true })}
              options={[['', L('All chapters', 'सभी अध्याय')], ...([...new Map(items.filter((c) => c.chapter).map((c) => [c.chapter_id!, c.chapter!]))] as [string, string][])]}
              className="mb-3"
            />
            <ul className="space-y-3">
              {items
                .filter((c) => !params.get('list') || c.chapter_id === params.get('list'))
                .map((c) => (
                  <li key={c.id} className="rounded-2xl border border-line p-4">
                    <p className="text-sm font-semibold text-ink">{c.prompt}</p>
                    <p className="mt-1 text-xs text-muted">
                      {[c.chapter, c.video_title, c.trigger_type === 'timestamp' ? L(`at ${clock(c.trigger_sec)}`, `${clock(c.trigger_sec)} पर`) : L('end of video', 'वीडियो के अंत में')].filter(Boolean).join(' · ')}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {L('Answer', 'उत्तर')}: <span className="font-semibold text-success">{c.correct_answer}</span> · {L(`${c.attempts} attempts`, `${c.attempts} प्रयास`)}
                      {c.percent_correct !== null && ` · ${L(`${c.percent_correct}% correct`, `${c.percent_correct}% सही`)}`}
                    </p>
                    {c.mine && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditing(c);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                        >
                          {L('Edit', 'संपादित करें')}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setRemoving(c)}>
                          {L('Delete', 'हटाएँ')}
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
            </ul>
          </>
        )}
      </Panel>
      <ConfirmDialog
        open={!!removing}
        title={L('Delete this quick check?', 'यह क्विक चेक हटाएँ?')}
        body={removing?.prompt}
        confirmLabel={L('Delete', 'हटाएँ')}
        cancelLabel={L('Keep it', 'रखें')}
        busy={remove.isPending}
        onClose={() => setRemoving(null)}
        onConfirm={() => remove.mutate(removing!.id)}
      />
    </>
  );
}
