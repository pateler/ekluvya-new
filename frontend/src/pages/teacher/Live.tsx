/** /teacher/live: schedule, edit and cancel live sessions. Times are India time. */
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cancelLive, getLive, saveLive, type LiveList, type LiveSession } from '@/api/teacher';
import { Button } from '@/components/ui/Button';
import { FIELD, Field, Panel, SectionHeading } from '@/components/ui/Kit';
import { ConfirmDialog, StatusBadge, TextArea } from '@/components/ui/KitTeacher';
import { toast } from '@/components/ui/Toast';
import { isoToIst, istDateTime, istToIso } from '@/lib/teacher';
import { errText, useL } from '@/pages/account/ui';
import { LoadError, Loading, useLang } from './shared';

const KEY = ['teacher-live'];

const Form: React.FC<{ data: LiveList; editing: LiveSession | null; onDone: () => void }> = ({ data, editing, onDone }) => {
  const L = useL();
  const qc = useQueryClient();
  const [form, setForm] = useState(() => ({
    title: editing?.title ?? '',
    class_key: data.classes.find((c) => c.class === editing?.class && c.section === editing?.section)?.key ?? data.classes[0]?.key ?? '',
    subject: editing?.subject ?? '',
    chapter: editing?.chapter ?? '',
    when: editing ? isoToIst(editing.scheduled_at) : '',
    duration: String(editing?.duration_min ?? 45),
    join_url: editing?.join_url ?? '',
    description: editing?.description ?? '',
  }));
  const [tried, setTried] = useState(false);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value });
  const errors = {
    title: form.title.trim().length < 3 ? L('Give the session a title.', 'सत्र का शीर्षक लिखें।') : '',
    when: !form.when || Date.parse(istToIso(form.when)) <= Date.now() ? L('Choose a date and time in the future.', 'भविष्य की तारीख़ और समय चुनें।') : '',
    duration: Number(form.duration) >= 10 && Number(form.duration) <= 240 ? '' : L('Between 10 and 240 minutes.', '10 से 240 मिनट के बीच।'),
    join_url: /^https:\/\/\S+\.\S+/.test(form.join_url) ? '' : L('Enter a link starting with https://', 'https:// से शुरू होने वाला लिंक दें'),
  };
  const error = (key: keyof typeof errors) => (tried ? errors[key] || undefined : undefined);
  const save = useMutation({
    mutationFn: () =>
      saveLive(
        {
          title: form.title.trim(),
          class_key: form.class_key,
          subject: form.subject.trim() || undefined,
          chapter: form.chapter.trim() || undefined,
          description: form.description.trim() || undefined,
          scheduled_at: istToIso(form.when),
          duration_min: Number(form.duration),
          join_url: form.join_url.trim(),
        },
        editing?.id,
      ),
    onSuccess: () => {
      toast(editing ? L('Session updated', 'सत्र अपडेट हुआ') : L('Session scheduled', 'सत्र शेड्यूल हुआ'), 'success');
      void qc.invalidateQueries({ queryKey: KEY });
      onDone();
    },
    onError: (e) => toast(errText(e, L('Could not save the session.', 'सत्र सहेजा नहीं गया।')), 'error'),
  });

  return (
    <Panel aria-label={L('Session form', 'सत्र फ़ॉर्म')}>
      <SectionHeading title={editing ? L('Edit session', 'सत्र संपादित करें') : L('Schedule a session', 'सत्र शेड्यूल करें')} />
      <form
        noValidate
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!Object.values(errors).some(Boolean)) save.mutate();
        }}
      >
        <Field id="live-title" label={L('Title', 'शीर्षक')} error={error('title')}>
          <input className={FIELD} value={form.title} maxLength={150} onChange={set('title')} />
        </Field>
        <Field id="live-class" label={L('Class', 'कक्षा')}>
          <select className={FIELD} value={form.class_key} onChange={set('class_key')}>
            {data.classes.map((c) => (
              <option key={c.key} value={c.key}>
                {L(`Class ${c.class} · Section ${c.section}`, `कक्षा ${c.class} · सेक्शन ${c.section}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field id="live-subject" label={L('Subject (optional)', 'विषय (वैकल्पिक)')}>
          <input className={FIELD} value={form.subject} maxLength={100} onChange={set('subject')} />
        </Field>
        <Field id="live-chapter" label={L('Chapter (optional)', 'अध्याय (वैकल्पिक)')}>
          <input className={FIELD} value={form.chapter} maxLength={150} onChange={set('chapter')} />
        </Field>
        <Field id="live-when" label={L('Date and time (India, IST)', 'तारीख़ और समय (भारत, IST)')} error={error('when')}>
          <input type="datetime-local" className={FIELD} value={form.when} onChange={set('when')} />
        </Field>
        <Field id="live-duration" label={L('Duration (minutes)', 'अवधि (मिनट)')} error={error('duration')}>
          <input type="number" min={10} max={240} className={FIELD} value={form.duration} onChange={set('duration')} />
        </Field>
        <div className="md:col-span-2">
          <Field id="live-url" label={L('Join link', 'जुड़ने का लिंक')} error={error('join_url')}>
            <input type="url" className={FIELD} value={form.join_url} placeholder="https://" onChange={set('join_url')} />
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field id="live-description" label={L('Description (optional)', 'विवरण (वैकल्पिक)')}>
            <TextArea value={form.description} maxLength={1000} onChange={set('description')} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-2 md:col-span-2">
          <Button type="submit" isLoading={save.isPending}>
            {editing ? L('Save changes', 'बदलाव सहेजें') : L('Schedule', 'शेड्यूल करें')}
          </Button>
          {editing && (
            <Button variant="outline" onClick={onDone}>
              {L('Stop editing', 'संपादन बंद करें')}
            </Button>
          )}
        </div>
      </form>
    </Panel>
  );
};

export default function LivePage() {
  const L = useL();
  const lang = useLang();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: getLive });
  const [editing, setEditing] = useState<LiveSession | null>(null);
  const [cancelling, setCancelling] = useState<LiveSession | null>(null);
  const [round, setRound] = useState(0);
  const cancel = useMutation({
    mutationFn: (id: string) => cancelLive(id),
    onSuccess: () => {
      setCancelling(null);
      toast(L('Session cancelled', 'सत्र रद्द हुआ'), 'success');
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => toast(errText(e, L('Could not cancel.', 'रद्द नहीं हुआ।')), 'error'),
  });
  if (q.isError) return <LoadError error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Loading />;
  const data = q.data;
  const groups: [string, LiveSession[]][] = [
    [L('Upcoming', 'आगामी'), data.items.filter((s) => s.status === 'upcoming').reverse()],
    [L('Past and cancelled', 'पिछले और रद्द'), data.items.filter((s) => s.status !== 'upcoming')],
  ];

  return (
    <>
      <Form
        key={`${editing?.id ?? 'new'}-${round}`}
        data={data}
        editing={editing}
        onDone={() => {
          setEditing(null);
          setRound((r) => r + 1);
        }}
      />
      <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">
        {data.reminders === 'scheduled'
          ? L('Reminders are sent to registered students.', 'पंजीकृत विद्यार्थियों को रिमाइंडर भेजे जाते हैं।')
          : L('Reminders are off in this environment; they are sent only from the live service.', 'इस परिवेश में रिमाइंडर बंद हैं; वे केवल लाइव सेवा से भेजे जाते हैं।')}
      </p>
      {groups.map(([title, items]) => (
        <Panel key={title} aria-label={title}>
          <SectionHeading title={title} count={String(items.length)} />
          {items.length ? (
            <ul className="space-y-3">
              {items.map((s) => (
                <li key={s.id} className="rounded-2xl border border-line p-4">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                    {s.title}
                    {s.status === 'cancelled' && <StatusBadge tone="attention" text={L('Cancelled', 'रद्द')} />}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {[
                      istDateTime(s.scheduled_at, lang),
                      L(`${s.duration_min} min`, `${s.duration_min} मिनट`),
                      s.class && L(`Class ${s.class} ${s.section ?? ''}`, `कक्षा ${s.class} ${s.section ?? ''}`),
                      s.subject,
                      s.chapter,
                      L(`${s.registrations} registered`, `${s.registrations} पंजीकृत`),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {s.status === 'upcoming' && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <a href={s.join_url} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-tap items-center px-2 text-sm font-semibold text-accent underline">
                        {L('Join link', 'जुड़ने का लिंक')}
                      </a>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditing(s);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                      >
                        {L('Edit', 'संपादित करें')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setCancelling(s)}>
                        {L('Cancel session', 'सत्र रद्द करें')}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{L('Nothing here yet.', 'अभी यहाँ कुछ नहीं।')}</p>
          )}
        </Panel>
      ))}
      <ConfirmDialog
        open={!!cancelling}
        title={L('Cancel this session?', 'यह सत्र रद्द करें?')}
        body={cancelling?.title}
        confirmLabel={L('Cancel session', 'सत्र रद्द करें')}
        cancelLabel={L('Keep it', 'रखें')}
        busy={cancel.isPending}
        onClose={() => setCancelling(null)}
        onConfirm={() => cancel.mutate(cancelling!.id)}
      />
    </>
  );
}
