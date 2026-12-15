import React, { useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, Bookmark, FileDown, MessageCircleQuestion, Route, Users } from 'lucide-react';
import { useSession, useChapterNotes, useChapterProgress, useChapters, useClasses, useProviders, useSubjects, useTeacherComparison, useToggleBookmark, useTracks } from '@/api/hooks';
import { chapterNoteDownload } from '@/api/learner';
import { durationToSec, thumbnailOf } from '@/api/catalog';
import { fxChapterProgress } from '@/api/fixtures/catalog';
import { USE_FIXTURES } from '@/api/http';
import type { ProviderChannel } from '@/api/types';
import { useT } from '@/i18n';
import { AppShell } from '@/layouts/AppShell';
import { ClassSlider } from '@/components/ui/ClassSlider';
import { Tabs, Pills } from '@/components/ui/Tabs';
import { ChapterJourney } from '@/components/ui/ChapterJourney';
import { ProviderRow, ProviderRowSkeleton, type ProviderRowData } from '@/components/ui/ProviderRow';
import { SubjectIcon } from '@/components/ui/Icons';
import { IconButton, Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Skeleton, toast } from '@/components/ui/Toast';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';

const toRow = (c: ProviderChannel, chapterNumber: number): ProviderRowData => ({
  id: c._id,
  name: c.title,
  videoCount: c.totalVideos ?? c.total ?? c.data.length,
  badge: c.is_most_watched ? 'most_watched' : c.is_most_loved ? 'most_loved' : undefined,
  rating: c.rating_avg ?? undefined,
  ratingCount: c.rating_count,
  videos: c.data.map((v) => ({
    id: v._id,
    title: v.title,
    durationSec: durationToSec(v.video_duration),
    // Episode `progress` in the old data is not watch progress; per-user progress comes from F1 (Phase 4).
    progressPct: undefined,
    completed: false,
    thumbnailUrl: thumbnailOf(v),
    provider: c.title,
    href: `/watch/${chapterNumber}/${v._id}`, // old-site watch URL
  })),
});

const TeacherCompareModal: React.FC<{ courseId: string; open: boolean; onClose: () => void }> = ({ courseId, open, onClose }) => {
  const { t } = useT();
  const rows = useTeacherComparison(open ? courseId : undefined);
  return (
    <Modal open={open} onClose={onClose} title={t('learner.compare.title')} description={t('learner.compare.body')}>
      {rows.isLoading && <Skeleton className="h-32 w-full" />}
      {rows.isError && <ErrorState onRetry={() => rows.refetch()} />}
      <ol className="space-y-2">
        {rows.data?.map((r, i) => (
          <li key={r.teacher_id} className="flex items-center gap-3 rounded-2xl border border-line p-3">
            <span className="w-6 text-center text-sm font-semibold text-muted tabular">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-ink">{r.name}</p>
              <p className="text-xs text-muted">
                {r.provider} · {t('learner.compare.ratings')}: {r.rating_avg.toFixed(1)} ({r.rating_count})
              </p>
            </div>
            {r.recommended && <Badge tone="solid">{t('learner.compare.recommended')}</Badge>}
            <span className="text-sm font-semibold text-ink tabular" aria-label={t('learner.compare.score')}>
              {r.bayesian_score.toFixed(2)}
            </span>
          </li>
        ))}
      </ol>
    </Modal>
  );
};

/** /home/courses/... (old-site URLs): the spec screen (tracks · class slider · subjects · chapter journey · provider rows). */
const Explorer: React.FC = () => {
  const { t } = useT();
  // Old-site URLs: /home/courses/:courseSlug/:classSlug/:subjectSlug/:chapterSlug (slug or id per level).
  const path = useParams<{ courseSlug?: string; classSlug?: string; subjectSlug?: string; chapterSlug?: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const signedIn = !!useSession().data;
  const pick = <T extends { _id: string; slug?: string }>(list: T[] | undefined, key: string | null | undefined) =>
    key ? list?.find((x) => x.slug === key || x._id === key) : undefined;

  const tracks = useTracks();
  const allCourses = tracks.data?.flatMap((g) => g.data);
  const course = pick(allCourses, path.courseSlug ?? params.get('course')) ?? tracks.data?.[0]?.data[0];
  const courseId = course?._id;

  const classes = useClasses(courseId);
  const cls = pick(classes.data, path.classSlug ?? params.get('class')) ?? classes.data?.find((c) => c.title === '8') ?? classes.data?.[0];
  const classId = cls?._id;
  const subjects = useSubjects(courseId, classId);
  const subject = pick(subjects.data, path.subjectSlug ?? params.get('subject')) ?? subjects.data?.[0];
  const subjectId = subject?._id;
  const chapters = useChapters(courseId, classId, subjectId);
  const chapterId = (pick(chapters.data, path.chapterSlug ?? params.get('chapter')) ?? chapters.data?.[0])?._id;
  const chapterIndex = Math.max(0, chapters.data?.findIndex((c) => c._id === chapterId) ?? 0);
  const chapter = chapters.data?.[chapterIndex];
  const providers = useProviders({ courseId: course?._id ?? courseId, classId, subjectId, chapterId });
  // Signed-in data only with a session (the explorer itself is public, as on the old site).
  const progress = useChapterProgress(signedIn ? chapterId : undefined);
  const notes = useChapterNotes(signedIn ? chapterId : undefined);
  const bookmark = useToggleBookmark();
  const [provider, setProvider] = useState('all');
  const [compareOpen, setCompareOpen] = useState(false);
  useEffect(() => setProvider('all'), [chapterId]);

  const keyOf = (x?: { _id: string; slug?: string }) => (x ? x.slug || x._id : undefined);
  /** Selecting a level rewrites the old-site path; deeper levels reset to their defaults. */
  const set = (patch: { course?: string | null; class?: string | null; subject?: string | null; chapter?: string | null }) => {
    const keys = [
      'course' in patch ? keyOf(pick(allCourses, patch.course)) ?? patch.course : keyOf(course),
      'class' in patch ? keyOf(pick(classes.data, patch.class)) ?? patch.class : 'course' in patch ? null : keyOf(cls),
      'subject' in patch ? keyOf(pick(subjects.data, patch.subject)) ?? patch.subject : 'course' in patch || 'class' in patch ? null : keyOf(subject),
      'chapter' in patch ? keyOf(pick(chapters.data, patch.chapter)) ?? patch.chapter : null,
    ];
    const segs: string[] = [];
    for (const k of keys) {
      if (!k) break;
      segs.push(encodeURIComponent(k));
    }
    navigate(`/home/courses${segs.length ? `/${segs.join('/')}` : ''}`, { replace: true });
  };

  const chapterNumber = (chapter?.order ?? chapterIndex + 1) || chapterIndex + 1;
  const rows = useMemo(() => (providers.data ?? []).map((c) => toRow(c, chapterNumber)), [providers.data, chapterNumber]);
  const visible = provider === 'all' ? rows : rows.filter((r) => r.id === provider);
  const chapterPct = progress.data?.percent_complete ?? 0;

  const downloadNotes = async (id: string) => {
    try {
      const { url } = await chapterNoteDownload(id);
      window.open(url, '_blank', 'noopener');
    } catch {
      toast(t('common.errorTitle'), 'error');
    }
  };

  return (
    <AppShell tracks={{ activeCourseId: courseId, onSelect: (id) => set({ course: id, class: null, subject: null, chapter: null }) }}>
      <Helmet>
        <title>{`${course?.title ?? t('learner.courses.title')} · Ekluvya`}</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <section className="rounded-3xl border border-line bg-surface p-4 shadow-1 sm:p-6">
        {/* Course header: title + class slider | subjects */}
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <div className="min-w-0 lg:w-[46%]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {tracks.isLoading ? <Skeleton className="h-9 w-64" /> : <h1 className="text-2xl font-semibold text-ink sm:text-3xl">{course?.title ?? t('learner.courses.title')}</h1>}
              {/* MIGRATION-NOTE (audit phase 3): Learning path left the sidebar; it is linked from here and from the Study Planner. */}
              <ButtonLink to="/app/learning-path" variant="ghost" size="sm">
                <Route className="h-4 w-4" aria-hidden="true" />
                {t('frame.learningPath')}
              </ButtonLink>
            </div>
            {classes.data && classId && (
              <ClassSlider
                className="mt-4 max-w-md"
                label={t('learner.courses.class')}
                classes={classes.data.map((c) => ({ id: c._id, label: c.title.replace(/^class\s*/i, '') }))}
                value={classId}
                onChange={(id) => set({ class: id, subject: null, chapter: null })}
              />
            )}
            {classes.isLoading && <Skeleton className="mt-4 h-14 w-full max-w-md" />}
          </div>
          <div className="hidden w-px self-stretch bg-line lg:block" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm text-muted" id="subjects-label">
              {t('learner.courses.subjects')}
            </p>
            {subjects.isLoading && <Skeleton className="mt-3 h-16 w-72" />}
            {subjects.data && subjectId && (
              <Tabs
                className="mt-2"
                idPrefix="subject"
                label={t('learner.courses.subjects')}
                value={subjectId}
                onChange={(id) => set({ subject: id, chapter: null })}
                items={subjects.data.map((s) => ({ id: s._id, label: s.title, icon: <SubjectIcon subject={s.title} fallback={s.slug} /> }))}
              />
            )}
          </div>
        </div>

        {/* Chapter journey */}
        <div className="mt-6" role="tabpanel" id={subjectId ? `subject-panel-${subjectId}` : undefined} aria-labelledby={subjectId ? `subject-${subjectId}` : undefined}>
          {chapters.isLoading && <Skeleton className="h-36 w-full" />}
          {chapters.isError && <ErrorState onRetry={() => chapters.refetch()} />}
          {chapters.data?.length === 0 && <EmptyState title={t('learner.courses.noChapters')} />}
          {!!chapters.data?.length && (
            <ChapterJourney
              label={t('learner.courses.journey')}
              currentId={chapterId}
              onSelect={(id) => set({ chapter: id })}
              chapters={chapters.data.map((c, i) => ({
                id: c._id,
                number: c.chapter_order ?? i + 1,
                title: c.title,
                progressPct: c._id === chapterId ? Math.max(chapterPct, 1) : USE_FIXTURES ? fxChapterProgress[c._id] : undefined,
              }))}
            />
          )}
        </div>

        {/* Chapter header + provider filter */}
        {chapter && (
          <div className="mt-6 flex flex-col gap-4 2xl:flex-row 2xl:items-end 2xl:justify-between">
            <div className="flex items-start gap-4">
              <IconButton
                label={t('learner.courses.back')}
                disabled={chapterIndex === 0}
                onClick={() => chapters.data && set({ chapter: chapters.data[Math.max(0, chapterIndex - 1)]._id })}
                className="mt-1"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              </IconButton>
              <div className="min-w-0">
                <p className="eyebrow">{t('learner.courses.eyebrow', { subject: subject?.title ?? '', n: chapter.chapter_order ?? chapterIndex + 1 })}</p>
                <h2 className="text-2xl font-semibold text-ink sm:text-3xl">{chapter.title}</h2>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  {chapterPct > 0 && <span className="text-muted tabular">{t('learner.courses.chapterDone', { pct: Math.round(chapterPct) })}</span>}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      bookmark.mutate({ kind: 'chapter', id: chapter._id }, { onSuccess: () => toast(t('learner.courses.savedChapter'), 'success') })
                    }
                  >
                    <Bookmark className="h-4 w-4" aria-hidden="true" />
                    {t('learner.courses.saveChapter')}
                  </Button>
                  <ButtonLink variant="ghost" size="sm" to={`/app/doubts?chapter=${chapter._id}`}>
                    <MessageCircleQuestion className="h-4 w-4" aria-hidden="true" />
                    {t('learner.courses.askDoubt')}
                  </ButtonLink>
                  {notes.data?.items[0] && (
                    <Button variant="ghost" size="sm" onClick={() => downloadNotes(notes.data!.items[0].id)}>
                      <FileDown className="h-4 w-4" aria-hidden="true" />
                      {t('learner.courses.notesPdf')}
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => setCompareOpen(true)}>
                    <Users className="h-4 w-4" aria-hidden="true" />
                    {t('learner.courses.compare')}
                  </Button>
                </div>
              </div>
            </div>
            {rows.length > 1 && (
              <Pills
                label={t('learner.courses.providerFilter')}
                value={provider}
                onChange={setProvider}
                options={[{ id: 'all', label: t('learner.courses.allProviders') }, ...rows.map((r) => ({ id: r.id, label: r.name }))]}
              />
            )}
          </div>
        )}

        {/* Provider rows */}
        <div className="mt-4 divide-y divide-line">
          {providers.isLoading && [0, 1, 2].map((i) => <ProviderRowSkeleton key={i} />)}
          {providers.isError && <ErrorState onRetry={() => providers.refetch()} />}
          {providers.data && visible.length === 0 && <EmptyState title={t('learner.courses.noProviders')} body={t('learner.courses.noProvidersBody')} />}
          {visible.map((row) => (
            <ProviderRow key={row.id} provider={row} />
          ))}
        </div>
      </section>
      {courseId && <TeacherCompareModal courseId={course?._id ?? courseId} open={compareOpen} onClose={() => setCompareOpen(false)} />}
    </AppShell>
  );
};

/** Old-site /home/courses family: public browsing (as before); watching a lesson asks for a login. */
export const CoursesExplorerPage: React.FC = () => <Explorer />;
