/** /teacher/resources: chapter-note PDFs for the teacher's chapters. Deleting archives; nothing is erased. */
import React, { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getContent, getNotes, noteLink, removeNote, replaceNote, uploadNote, type Content, type Note } from '@/api/teacher';
import { Button } from '@/components/ui/Button';
import { FIELD, Field, Panel, SectionHeading } from '@/components/ui/Kit';
import { ConfirmDialog } from '@/components/ui/KitTeacher';
import { toast } from '@/components/ui/Toast';
import { API_BASE } from '@/api/http';
import { locale } from '@/lib/chart';
import { errText, useL } from '@/pages/account/ui';
import { LoadError, Loading, useLang } from './shared';

const KEY = ['teacher-notes'];
const MAX_MB = 20;

const Upload: React.FC<{ content: Content }> = ({ content }) => {
  const L = useL();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [chapterId, setChapterId] = useState(content.chapters[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('en');
  const [file, setFile] = useState<File | null>(null);
  const [tried, setTried] = useState(false);
  const fileError = !file
    ? L('Choose a PDF file.', 'PDF फ़ाइल चुनें।')
    : file.type !== 'application/pdf'
      ? L('Only PDF files are accepted.', 'केवल PDF फ़ाइलें मान्य हैं।')
      : file.size > MAX_MB * 1024 * 1024
        ? L(`The file is larger than ${MAX_MB} MB.`, `फ़ाइल ${MAX_MB} MB से बड़ी है।`)
        : '';
  const titleError = title.trim().length < 2 ? L('Give the notes a title.', 'नोट्स का शीर्षक लिखें।') : '';
  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.set('chapter_id', chapterId);
      form.set('content_type', 'lesson');
      form.set('title', title.trim());
      form.set('language', language);
      form.set('file', file!);
      return uploadNote(form);
    },
    onSuccess: () => {
      toast(L('Notes uploaded', 'नोट्स अपलोड हुए'), 'success');
      setTitle('');
      setFile(null);
      setTried(false);
      if (input.current) input.current.value = '';
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => toast(errText(e, L('Could not upload the notes.', 'नोट्स अपलोड नहीं हुए।')), 'error'),
  });

  return (
    <Panel aria-label={L('Upload chapter notes', 'अध्याय नोट्स अपलोड करें')}>
      <SectionHeading title={L('Upload chapter notes', 'अध्याय नोट्स अपलोड करें')} />
      <form
        noValidate
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!fileError && !titleError && chapterId) upload.mutate();
        }}
      >
        <Field id="note-chapter" label={L('Chapter', 'अध्याय')}>
          <select className={FIELD} value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
            {content.chapters.map((c) => (
              <option key={c.id} value={c.id}>
                {[L(`Class ${c.class}`, `कक्षा ${c.class}`), c.subject, c.title].filter(Boolean).join(' · ')}
              </option>
            ))}
          </select>
        </Field>
        <Field id="note-title" label={L('Title', 'शीर्षक')} error={tried ? titleError || undefined : undefined}>
          <input className={FIELD} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field id="note-language" label={L('Language', 'भाषा')}>
          <select className={FIELD} value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option value="en">English</option>
            <option value="hi">हिन्दी</option>
          </select>
        </Field>
        <Field id="note-file" label={L('PDF file', 'PDF फ़ाइल')} hint={L(`Up to ${MAX_MB} MB`, `${MAX_MB} MB तक`)} error={tried ? fileError || undefined : undefined}>
          <input ref={input} type="file" accept="application/pdf" className={`${FIELD} py-2.5`} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </Field>
        <div className="md:col-span-2">
          <Button type="submit" isLoading={upload.isPending}>
            {L('Upload', 'अपलोड करें')}
          </Button>
        </div>
      </form>
    </Panel>
  );
};

export default function ResourcesPage() {
  const L = useL();
  const lang = useLang();
  const qc = useQueryClient();
  const content = useQuery({ queryKey: ['teacher-content'], queryFn: getContent });
  const notes = useQuery({ queryKey: KEY, queryFn: getNotes });
  const [removing, setRemoving] = useState<Note | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: KEY });
  const preview = useMutation({
    mutationFn: (id: string) => noteLink(id),
    onSuccess: ({ url }) => window.open(url.startsWith('http') ? url : `${API_BASE}${url}`, '_blank', 'noopener'),
    onError: (e) => toast(errText(e, L('Could not open the file.', 'फ़ाइल नहीं खुली।')), 'error'),
  });
  const replace = useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) => {
      const form = new FormData();
      form.set('file', file);
      return replaceNote(id, form);
    },
    onSuccess: () => {
      toast(L('File replaced', 'फ़ाइल बदली गई'), 'success');
      void refresh();
    },
    onError: (e) => toast(errText(e, L('Could not replace the file.', 'फ़ाइल नहीं बदली।')), 'error'),
  });
  const remove = useMutation({
    mutationFn: (id: string) => removeNote(id),
    onSuccess: () => {
      setRemoving(null);
      toast(L('Notes removed', 'नोट्स हटाए गए'), 'success');
      void refresh();
    },
    onError: (e) => toast(errText(e, L('Could not remove.', 'हटाया नहीं गया।')), 'error'),
  });
  if (content.isError) return <LoadError error={content.error} onRetry={() => content.refetch()} />;
  if (!content.data) return <Loading />;
  const items = notes.data?.items ?? [];

  return (
    <>
      <Upload content={content.data} />
      <Panel aria-label={L('Notes for your chapters', 'आपके अध्यायों के नोट्स')}>
        <SectionHeading title={L('Notes for your chapters', 'आपके अध्यायों के नोट्स')} count={String(items.length)} />
        {notes.isError ? (
          <LoadError error={notes.error} onRetry={() => notes.refetch()} />
        ) : !items.length ? (
          <p className="text-sm text-muted">{L('No notes yet.', 'अभी कोई नोट्स नहीं।')}</p>
        ) : (
          <ul className="space-y-3">
            {items.map((n) => (
              <li key={n.id} className="rounded-2xl border border-line p-4">
                <p className="text-sm font-semibold text-ink [overflow-wrap:anywhere]">{n.title}</p>
                <p className="mt-1 text-xs text-muted">
                  {[n.chapter, n.language === 'hi' ? 'हिन्दी' : 'English', n.file_size_bytes && `${Math.max(1, Math.round(n.file_size_bytes / 1024))} KB`, new Date(n.created_at).toLocaleDateString(locale(lang), { dateStyle: 'medium' })]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {n.mine && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => preview.mutate(n.id)}>
                      {L('Preview', 'देखें')}
                    </Button>
                    <label className="inline-flex min-h-tap cursor-pointer items-center rounded-pill px-3 text-sm font-semibold text-accent focus-within:outline-2 focus-within:outline-accent">
                      {L('Replace file', 'फ़ाइल बदलें')}
                      <input
                        type="file"
                        accept="application/pdf"
                        className="sr-only"
                        aria-label={L(`Replace file of ${n.title}`, `${n.title} की फ़ाइल बदलें`)}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) replace.mutate({ id: n.id, file });
                        }}
                      />
                    </label>
                    <Button variant="ghost" size="sm" onClick={() => setRemoving(n)}>
                      {L('Delete', 'हटाएँ')}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <ConfirmDialog
        open={!!removing}
        title={L('Delete these notes?', 'ये नोट्स हटाएँ?')}
        body={L('Students will no longer see them.', 'विद्यार्थियों को ये नहीं दिखेंगे।')}
        confirmLabel={L('Delete', 'हटाएँ')}
        cancelLabel={L('Keep it', 'रखें')}
        busy={remove.isPending}
        onClose={() => setRemoving(null)}
        onConfirm={() => remove.mutate(removing!.id)}
      />
    </>
  );
}
