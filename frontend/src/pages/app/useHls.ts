import { useEffect, useState } from 'react';
import { legacyToken } from '@/api/http';

export interface HlsLike {
  destroy(): void;
  audioTracks: { name?: string; lang?: string }[];
  audioTrack: number;
  levels: { height?: number; bitrate?: number }[];
  currentLevel: number;
}
export type PlayFailure = 'signin' | 'locked' | 'unavailable';
export const failureFor = (status?: number): PlayFailure => (status === 401 ? 'signin' : status === 403 ? 'locked' : 'unavailable');

/** Only our own origin gets the session token; signed CDN URLs must never see it. */
export const isOwnOrigin = (url: string, origin: string) => new URL(url, origin).origin === origin;

/**
 * Attaches the stream with hls.js (loaded on demand) because /api/videos/stream needs a Bearer header,
 * which a plain <video src> cannot send. Native HLS is the fallback where MSE is missing (older iOS).
 */
export function useHls(video: React.RefObject<HTMLVideoElement | null>, src: string | null, onError: (f: PlayFailure) => void) {
  const [hls, setHls] = useState<HlsLike | null>(null);
  useEffect(() => {
    const el = video.current;
    if (!el || !src) return;
    let instance: HlsLike | null = null;
    let cancelled = false;
    import('hls.js')
      .then(({ default: Hls }) => {
        if (cancelled) return;
        if (!Hls.isSupported()) {
          if (!el.canPlayType('application/vnd.apple.mpegurl')) return onError('unavailable');
          el.src = src;
          return;
        }
        const h = new Hls({
          capLevelToPlayerSize: true,
          xhrSetup: (xhr, url) => {
            const token = legacyToken();
            if (token && isOwnOrigin(url, window.location.origin)) {
              if (xhr.readyState === 0) xhr.open('GET', url, true);
              xhr.setRequestHeader('Authorization', `Bearer ${token}`);
            }
          },
        });
        h.on(Hls.Events.ERROR, (_e, data) => {
          if (data.fatal) onError(failureFor(data.response?.code));
        });
        h.on(Hls.Events.MANIFEST_PARSED, () => setHls(h as unknown as HlsLike));
        h.loadSource(src);
        h.attachMedia(el);
        instance = h as unknown as HlsLike;
      })
      .catch(() => onError('unavailable'));
    return () => {
      cancelled = true;
      instance?.destroy();
      setHls(null);
    };
  }, [video, src, onError]);
  return hls;
}
