import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bookmark, BookmarkCheck, Captions, Clock, Lock, Star, Trash2 } from 'lucide-react';
import { useContinue, useNotes, useQuickChecks, useToggleBookmark, useVideo } from '@/api/hooks';
import { createNote, deleteNote, saveProgress } from '@/api/learner';
import { getActiveProfile } from '@/api/account';
import { durationToSec, getChapterRows, streamUrl, thumbnailOf } from '@/api/catalog';
import { USE_FIXTURES } from '@/api/http';
import type { QuickCheck } from '@/api/types';
import { RoleGuard } from '@/auth/RoleGuard';
import { AppShell } from '@/layouts/AppShell';
import { DoubtsPanel, QuickCheckCard, RatingModal, TutorPanel } from '@/components/learner/LearnerWidgets';
import { Button, IconButton } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Tabs } from '@/components/ui/Tabs';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Skeleton, toast } from '@/components/ui/Toast';
import { formatDuration } from '@/components/ui/VideoCard';
import { useT } from '@/i18n';
import { getWatchHistory, saveWatchHistory } from '@/api/history';
import { useL } from '@/pages/account/ui';
import { useHls, type PlayFailure } from './useHls';
import { ChapterPlaylist, nextAfter, rowFor } from './ChapterPlaylist';

// My Learning planner: opened from a plan (?plan=&session=) the player shows the session bar. Lazy (planner chunk),
// loaded only when those params are present.
const PlanSessionBar = React.lazy(() => import('@/pages/my-learning/PlannerPages').then((m) => ({ default: m.PlanSessionBar })));
const PLAN_PARAM = /^[a-f\d]{24}$/i;
const SESSION_PARAM = /^\d{8}-\d{1,4}$/;

type Panel = 'notes' | 'doubts' | 'tutor' | 'about';
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const SAVE_EVERY_SEC = 10;

const NotesPanel: React.FC<{ videoId: string; currentSec: number; onSeek: (s: number) => void }> = ({ videoId, currentSec, onSeek }) => {
  const { t } = useT();
  const qc = useQueryClient();
  const notes = useNotes({ video_id: videoId });
  const [text, setText] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['notes'] });
  const add = useMutation({
    mutationFn: () => createNote({ video_id: videoId, timestamp_sec: Math.round(currentSec), content: text.trim() }),
    onSuccess: () => {
      setText('');
      refresh();
    },
    onError: () => toast(t('common.errorTitle'), 'error'),
  });
  const remove = useMutation({ mutationFn: deleteNote, onSuccess: refresh });
  const items = notes.data?.items ?? [];
  return (
    <div className="space-y-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) add.mutate();
        }}
      >
        <label htmlFor="note-input" className="sr-only">
          {t('learner.watch.notePlaceholder')}
        </label>
        <input
          id="note-input"
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('learner.watch.notePlaceholder')}
          className="min-h-tap w-full rounded-2xl border border-line bg-canvas px-4 text-sm text-ink placeholder:text-muted"
        />
        <Button type="submit" size="sm" isLoading={add.isPending} disabled={!text.trim()}>
          {t('learner.watch.addNote', { time: formatDuration(currentSec) })}
        </Button>
      </form>
      {notes.isLoading && <Skeleton className="h-20 w-full" />}
      {notes.isError && <ErrorState onRetry={() => notes.refetch()} />}
      {notes.data && items.length === 0 && <EmptyState title={t('learner.watch.notesEmpty')} />}
      <ul className="space-y-2">
        {[...items]
          .sort((a, b) => a.timestamp_sec - b.timestamp_sec)
          .map((n) => (
            <li key={n.id} className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-3">
              <button
                type="button"
                onClick={() => onSeek(n.timestamp_sec)}
                aria-label={t('learner.watch.seekTo', { time: formatDuration(n.timestamp_sec) })}
                className="inline-flex min-h-tap shrink-0 items-center gap-1 rounded-pill bg-accent-soft px-3 text-xs font-semibold text-accent tabular"
              >
                <Clock className="h-3 w-3" aria-hidden="true" />
                {formatDuration(n.timestamp_sec)}
              </button>
              <p className="min-w-0 flex-1 whitespace-pre-line py-2 text-sm text-ink">{n.content}</p>
              <IconButton label={t('common.delete')} onClick={() => remove.mutate(n.id)}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </IconButton>
            </li>
          ))}
      </ul>
    </div>
  );
};

const WatchScreen: React.FC = () => {
  const { videoId = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useT();
  const video = useVideo(videoId);
  const checks = useQuickChecks(videoId);
  const cont = useContinue();
  const profile = useQuery({ queryKey: ['active-profile'], queryFn: getActiveProfile, retry: false });
  const bookmark = useToggleBookmark();

  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState<PlayFailure | null>(null);
  const l = useL();
  const [currentSec, setCurrentSec] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [captions, setCaptions] = useState(false);
  const [panel, setPanel] = useState<Panel>('notes');
  const [activeCheck, setActiveCheck] = useState<QuickCheck | null>(null);
  const [seenChecks, setSeenChecks] = useState<Set<string>>(new Set());
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [rateOpen, setRateOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const lastSaved = useRef(0);

  const onError = useCallback((f: PlayFailure) => setFailed(f), []);
  const locked = !!video.data?.is_locked && !video.data?.is_free_preview;
  const src = video.data && !locked && !USE_FIXTURES ? streamUrl(videoId) : null;
  const hls = useHls(ref, src, onError);
  const duration = durationToSec(video.data?.video_duration);
  const profileId = profile.data?._id;
  const history = useQuery({ queryKey: ['watch-history', profileId], queryFn: () => getWatchHistory(profileId!), enabled: !!profileId, retry: false });
  const old = Number(history.data?.find((h) => String(h.media_id) === videoId)?.watched_duration ?? 0);
  // ?t=<seconds> (My List note timestamps, "Resume at") wins over the saved position.
  const startAt = Number(params.get('t'));
  const resumeAt = Number.isFinite(startAt) && startAt > 0 ? startAt : (cont.data?.items.find((c) => c.video_id === videoId)?.position_sec ?? old);
  const [resumed, setResumed] = useState(false);
  const chapterId = params.get('chapter') ?? video.data?.chapter_id;

  const rows = useQuery({ queryKey: ['chapter-rows', chapterId], queryFn: () => getChapterRows(chapterId!), enabled: !!chapterId && !USE_FIXTURES, retry: false });
  const row = rowFor(rows.data ?? [], videoId);

  const persist = useCallback(() => {
    const el = ref.current;
    if (!el || !el.duration || Math.abs(el.currentTime - lastSaved.current) < 1) return;
    lastSaved.current = el.currentTime;
    saveProgress(videoId, el.currentTime, Math.round(el.duration)).catch(() => undefined);
    if (profileId && el.currentTime >= 3)
      saveWatchHistory({
        profile_id: profileId,
        media_id: videoId,
        watched_duration: Math.floor(el.currentTime),
        video_duration: Math.floor(el.duration),
        play_time: Math.floor(el.currentTime),
        title: video.data?.title ?? 'Untitled Video',
        chapter_title: video.data?.chapter_title,
        provider_name: video.data?.provider,
      });
  }, [videoId, profileId, video.data?.title, video.data?.chapter_title, video.data?.provider]);

  // Save on leave/tab hide so a closed tab keeps its position.
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && persist();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      persist();
    };
  }, [persist]);

  useEffect(() => {
    if (ref.current) ref.current.playbackRate = speed;
  }, [speed]);
  useEffect(() => {
    const tracks = ref.current?.textTracks;
    if (tracks) for (let i = 0; i < tracks.length; i++) tracks[i].mode = captions ? 'showing' : 'hidden';
  }, [captions]);

  // The saved position can arrive after the video metadata: apply it once, whichever comes last.
  const resume = useCallback(() => {
    const el = ref.current;
    if (!el || !el.duration || resumed || resumeAt <= (startAt > 0 ? 0 : 5) || el.currentTime > 5) return;
    el.currentTime = resumeAt;
    setResumed(true);
  }, [resumeAt, resumed, startAt]);
  useEffect(() => resume(), [resume]);

  const seek = (sec: number) => {
    const el = ref.current;
    if (el) el.currentTime = sec;
    setCurrentSec(sec);
  };

  const onTime = () => {
    const el = ref.current;
    if (!el) return;
    setCurrentSec(el.currentTime);
    if (Math.abs(el.currentTime - lastSaved.current) >= SAVE_EVERY_SEC) persist();
    const due = checks.data?.find((q) => !seenChecks.has(q._id) && el.currentTime >= q.triggerSec);
    if (due && !activeCheck) {
      el.pause();
      setActiveCheck(due);
    }
  };

  const finishCheck = (correct: boolean | null) => {
    if (!activeCheck) return;
    setSeenChecks((s) => new Set(s).add(activeCheck._id));
    if (correct !== null) setScore((s) => ({ correct: s.correct + (correct ? 1 : 0), total: s.total + 1 }));
    setActiveCheck(null);
    ref.current?.play().catch(() => undefined);
  };

  const toggleSave = () =>
    bookmark.mutate(
      { kind: 'video', id: videoId },
      {
        onSuccess: () => {
          setSaved((s) => !s);
          if (!saved) toast(t('learner.watch.bookmarked'), 'success');
        },
      },
    );

  // Old behaviour: after subscribing, come back to the video that was locked.
  const rememberLock = (id: string = videoId) => {
    window.sessionStorage.setItem('redirectAfterSubscription', `/app/watch/v/${id}`);
    window.sessionStorage.setItem('lockedVideoId', id);
  };

  if (video.isError) return <ErrorState onRetry={() => video.refetch()} />;
  if (!video.data) return <Skeleton className="aspect-video w-full rounded-3xl" />;
  const v = video.data;
  const poster = thumbnailOf(v);

  return (
    <div className="mx-auto grid max-w-[1400px] gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      <Helmet>
        <title>{`${v.title} | Ekluvya`}</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <section aria-labelledby="watch-title" className="min-w-0">
        <div className="mb-3 flex items-center gap-2">
          <IconButton label={t('common.back')} onClick={() => navigate(-1)}>
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </IconButton>
          <p className="eyebrow truncate">
            {v.provider ?? row?.title}
            {v.chapter_title ? ` · ${v.chapter_title}` : ''}
          </p>
        </div>
        {PLAN_PARAM.test(params.get('plan') ?? '') && SESSION_PARAM.test(params.get('session') ?? '') && (
          <div className="mb-3">
            <React.Suspense fallback={null}>
              <PlanSessionBar planId={params.get('plan')!} sessionId={params.get('session')!} videoId={videoId} />
            </React.Suspense>
          </div>
        )}

        <div className="relative overflow-hidden rounded-3xl bg-media shadow-2">
          {locked ? (
            <div className="flex aspect-video flex-col items-center justify-center gap-3 bg-media p-6 text-center text-on-media">
              <Lock className="h-8 w-8" aria-hidden="true" />
              <p className="font-semibold">{t('learner.watch.locked')}</p>
              <Link to="/subscription" onClick={() => rememberLock()} className="rounded-pill bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent">
                {l('View plans', 'प्लान देखें')}
              </Link>
            </div>
          ) : failed || USE_FIXTURES ? (
            <div role="alert" className="flex aspect-video flex-col items-center justify-center gap-3 bg-media p-6 text-center text-on-media">
              {failed === 'locked' || failed === 'signin' ? <Lock className="h-8 w-8" aria-hidden="true" /> : null}
              <p className="font-semibold">
                {USE_FIXTURES
                  ? t('common.previewData')
                  : failed === 'signin'
                    ? l('Please sign in again to watch this video.', 'यह वीडियो देखने के लिए फिर से लॉग इन करें।')
                    : failed === 'locked'
                      ? t('learner.watch.locked')
                      : l('Playback is unavailable in this environment.', 'इस परिवेश में वीडियो नहीं चल सकता।')}
              </p>
              {failed === 'signin' && <Link to={`/login?redirect=${encodeURIComponent(`/app/watch/v/${videoId}`)}`} className="rounded-pill bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent">{l('Login', 'लॉग इन')}</Link>}
              {failed === 'locked' && <Link to="/subscription" onClick={() => rememberLock()} className="rounded-pill bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent">{l('View plans', 'प्लान देखें')}</Link>}
              {failed === 'unavailable' && (
                <Button variant="secondary" size="sm" onClick={() => window.location.reload()}>
                  {t('common.retry')}
                </Button>
              )}
            </div>
          ) : (
            <video
              ref={ref}
              className="aspect-video w-full bg-media"
              controls
              playsInline
              preload="metadata"
              poster={poster}
              aria-label={v.title}
              onTimeUpdate={onTime}
              onPause={persist}
              onEnded={() => {
                persist();
                const next = row && nextAfter(row.data, videoId);
                if (next) navigate(`/app/watch/v/${next._id}`);
              }}
              onLoadedMetadata={() => {
                if (ref.current) ref.current.playbackRate = speed;
                resume();
              }}
            />
          )}
          {activeCheck && (
            <div className="absolute inset-0 flex items-center justify-center bg-scrim p-4">
              <QuickCheckCard check={activeCheck} onDone={finishCheck} />
            </div>
          )}
        </div>

        {resumed && (
          <div role="status" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-accent-soft px-4 py-2 text-sm text-ink">
            {t('learner.watch.resumeBanner', { time: formatDuration(resumeAt) })}
            <Button variant="ghost" size="sm" onClick={() => seek(0)}>
              {t('learner.watch.startOver')}
            </Button>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 id="watch-title" className="text-xl font-semibold text-ink sm:text-2xl">
              {v.title}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted tabular">
              {formatDuration(duration)}
              {score.total > 0 && <Badge tone="indigo">{t('learner.qc.summary', score)}</Badge>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-ink">
              <span className="sr-only sm:not-sr-only">{t('learner.watch.speed')}</span>
              <select
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="min-h-tap rounded-xl border border-line bg-surface px-3 text-sm text-ink"
              >
                {SPEEDS.map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
            </label>
            {hls && hls.audioTracks.length > 1 && (
              <label className="flex items-center gap-2 text-sm text-ink">
                <span className="sr-only sm:not-sr-only">{t('learner.watch.audio')}</span>
                <select
                  defaultValue={hls.audioTrack}
                  onChange={(e) => (hls.audioTrack = Number(e.target.value))}
                  className="min-h-tap rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                >
                  {hls.audioTracks.map((a, i) => (
                    <option key={i} value={i}>
                      {a.name ?? a.lang ?? i + 1}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {hls && hls.levels.length > 1 && (
              <label className="flex items-center gap-2 text-sm text-ink">
                <span className="sr-only sm:not-sr-only">{l('Quality', 'क्वालिटी')}</span>
                <select defaultValue={-1} onChange={(e) => (hls.currentLevel = Number(e.target.value))} className="min-h-tap rounded-xl border border-line bg-surface px-3 text-sm text-ink">
                  <option value={-1}>{l('Auto', 'ऑटो')}</option>
                  {hls.levels.map((lv, i) => (
                    <option key={i} value={i}>
                      {lv.height ? `${lv.height}p` : `${Math.round((lv.bitrate ?? 0) / 1000)} kbps`}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <IconButton label={t('learner.watch.subtitles')} aria-pressed={captions} tone={captions ? 'accent' : 'surface'} onClick={() => setCaptions((c) => !c)}>
              <Captions className="h-5 w-5" aria-hidden="true" />
            </IconButton>
            <IconButton label={saved ? t('learner.watch.bookmarked') : t('learner.watch.bookmark')} aria-pressed={saved} tone={saved ? 'accent' : 'surface'} onClick={toggleSave}>
              {saved ? <BookmarkCheck className="h-5 w-5" aria-hidden="true" /> : <Bookmark className="h-5 w-5" aria-hidden="true" />}
            </IconButton>
            <Button variant="outline" size="sm" onClick={() => setRateOpen(true)} disabled={!profile.data?._id}>
              <Star className="h-4 w-4" aria-hidden="true" />
              {t('learner.watch.rate')}
            </Button>
          </div>
        </div>

        {row && row.data.length > 1 && <ChapterPlaylist title={row.title} videos={row.data} current={videoId} onLocked={rememberLock} />}
      </section>

      <aside aria-label={t('learner.watch.notes')} className="min-w-0 rounded-3xl border border-line bg-surface p-4 xl:sticky xl:top-[calc(var(--ek-topbar)+1rem)] xl:max-h-[calc(100vh-var(--ek-topbar)-2rem)] xl:overflow-y-auto">
        <Tabs<Panel>
          idPrefix="watch"
          variant="segment"
          label={t('learner.watch.notes')}
          value={panel}
          onChange={setPanel}
          items={[
            { id: 'notes', label: t('learner.watch.notes') },
            { id: 'doubts', label: t('learner.watch.doubts') },
            { id: 'tutor', label: t('learner.watch.tutor') },
            { id: 'about', label: t('learner.watch.about') },
          ]}
        />
        <div role="tabpanel" id={`watch-panel-${panel}`} aria-labelledby={`watch-${panel}`} className="mt-4">
          {panel === 'notes' && <NotesPanel videoId={videoId} currentSec={currentSec} onSeek={seek} />}
          {panel === 'doubts' && <DoubtsPanel chapterId={chapterId} videoId={videoId} currentSec={currentSec} onSeek={seek} />}
          {panel === 'tutor' && (
            <div className="h-112">
              <TutorPanel videoId={videoId} chapterId={chapterId} currentSec={currentSec} onSeek={seek} />
            </div>
          )}
          {panel === 'about' && <p className="whitespace-pre-line text-sm text-muted">{v.description || v.title}</p>}
        </div>
      </aside>

      {profile.data?._id && <RatingModal open={rateOpen} onClose={() => setRateOpen(false)} mediaId={videoId} profileId={profile.data._id} />}
    </div>
  );
};

/** A new video starts from a clean player state (errors, resume, bookmark, quick checks). */
const KeyedWatch: React.FC = () => <WatchScreen key={useParams().videoId} />;

/** /app/watch/v/:videoId — F1 progress, F4 quick checks, F6 notes, F7 bookmark, F8 doubts, F10 rating, F12 tutor; speed/captions/audio controls. */
export const WatchPage: React.FC = () => (
  <RoleGuard roles={['student']}>
    <AppShell>
      <KeyedWatch />
    </AppShell>
  </RoleGuard>
);
