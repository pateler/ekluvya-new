import React, { useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Navigate, useLocation } from 'react-router';
import { Skeleton } from '@/components/ui/Toast';
import { useThemeStore } from '@/theme/theme';
import { useL } from '@/pages/account/ui';

const MIN_HEIGHT = 530;
const trustedHost = (origin: string) => {
  try {
    const h = new URL(origin).hostname;
    return h === 'onesaz.com' || h.endsWith('.onesaz.com');
  } catch {
    return false;
  }
};

/** Old /practice: the partner's test, embedded. Theme goes in, content height comes back. */
export const PracticePage: React.FC = () => {
  const l = useL();
  const launchUrl = (useLocation().state as { launchUrl?: string } | null)?.launchUrl;
  const theme = useThemeStore((s) => s.resolved);
  const frame = useRef<HTMLIFrameElement>(null);
  const [src] = useState(() => {
    if (!launchUrl) return '';
    const u = new URL(launchUrl, 'https://ekluvya.onesaz.com');
    u.searchParams.set('theme', theme);
    return u.toString();
  });
  const [loaded, setLoaded] = useState(false);
  const [height, setHeight] = useState<number | null>(null);

  const post = (message: object) => frame.current?.contentWindow?.postMessage(message, '*');
  useEffect(() => {
    post({ type: 'THEME_CHANGE', theme });
  }, [theme, loaded]);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow && !trustedHost(e.origin)) return;
      const data = e.data as { type?: string; height?: number } | null;
      const h = Number(data?.height);
      if (data?.type === 'CONTENT_HEIGHT' && Number.isFinite(h) && h > 0) setHeight(Math.ceil(h));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  if (!launchUrl) return <Navigate to="/landing" replace />;
  const full = 'calc(100svh - var(--ek-topbar) - 1rem)';
  const title = l('Practice test', 'अभ्यास टेस्ट');
  return (
    <div className="relative px-2 py-2 sm:px-4">
      <Helmet>
        <title>{`${title} | Ekluvya`}</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <h1 className="sr-only">{title}</h1>
      {!loaded && <Skeleton className="absolute inset-2 h-64" />}
      <iframe
        ref={frame}
        src={src}
        title={title}
        className="w-full rounded-2xl border border-line bg-surface"
        style={{ height: height === null ? full : `min(${Math.max(height, MIN_HEIGHT)}px, ${full})` }}
        allow="fullscreen"
        onLoad={() => {
          setLoaded(true);
          post({ type: 'REQUEST_HEIGHT' });
        }}
      />
    </div>
  );
};
