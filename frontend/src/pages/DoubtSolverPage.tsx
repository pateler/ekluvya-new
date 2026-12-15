import React, { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useParams } from 'react-router';
import { Camera, Share2, Sparkles } from 'lucide-react';
import { Badge, Button, ChatBubble, Toast } from '@/components/ui';

export const DoubtSolverPage: React.FC = () => {
  const { shareSlug } = useParams();
  const [question, setQuestion] = useState('');
  const [language, setLanguage] = useState<'en' | 'hi' | 'hinglish'>('en');
  const [imageBase64, setImageBase64] = useState<string | undefined>();
  const [answer, setAnswer] = useState<string | null>(null);
  const [citations, setCitations] = useState<Array<{ label: string; courseSlug?: string }>>([]);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number>(3);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!shareSlug) return;
    fetch(`/api/ai/doubt-solver/shared/${shareSlug}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setQuestion(d.question);
          setAnswer(d.answer);
        }
      })
      .catch(() => {});
  }, [shareSlug]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImageBase64(String(reader.result));
    reader.readAsDataURL(file);
  };

  // MIGRATION-NOTE: /api/ai/doubt-solver (the /api/v1 copy was dropped; same request and response shape).
  const solve = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/ai/doubt-solver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, language, imageBase64 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not solve doubt');
      setAnswer(data.answer);
      setCitations(data.citations || []);
      setShareUrl(data.shareUrl);
      setRemaining(data.remainingToday ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error solving doubt');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Helmet>
        <title>Free AI Doubt Solver (Maths, Physics, Chemistry, Biology) — Ekluvya</title>
        <meta
          name="description"
          content="Type or upload a question photo in English or Hindi to get a step-by-step explanation linked to Ekluvya video lessons."
        />
        <link rel="canonical" href="https://ekluvya.guru/doubt-solver" />
      </Helmet>

      <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
        <div className="text-center space-y-2">
          <Badge tone="accent">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Free AI Doubt Solver • {remaining}/3 Free Doubts Left Today
          </Badge>
          <h1 className="type-display text-ink">Get Instant Step-by-Step Explanations</h1>
          <p className="text-sm text-ink-muted">
            Grounded in Ekluvya’s NCERT, JEE &amp; NEET curriculum — every answer cites the exact
            video lesson.
          </p>
        </div>

        {error && <Toast tone="error" message={error} />}

        <form onSubmit={solve} className="space-y-4 rounded-card border border-borderc bg-surface p-6 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-ink">Explanation Language:</span>
            <div className="flex gap-1.5">
              {(['en', 'hi', 'hinglish'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLanguage(l)}
                  className={`rounded-pill px-3 py-1 text-xs font-bold uppercase ${
                    language === l ? 'bg-primary text-on-accent' : 'bg-surface-muted text-ink-muted'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <label htmlFor="ds-input" className="sr-only">Enter your doubt question</label>
          <textarea
            id="ds-input"
            required
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g., Find the zeroes of x² - 5x + 6 and verify the coefficient relation..."
            className="w-full rounded-lg border border-borderc p-3 text-sm text-ink"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-pill border border-borderc bg-surface-bg px-3.5 py-2 text-xs font-semibold text-ink hover:border-primary/40">
              <Camera className="h-4 w-4 text-primary" aria-hidden="true" />
              {imageBase64 ? 'Photo attached ✓' : 'Attach Question Photo (OCR)'}
              <input type="file" accept="image/*" onChange={handleFile} className="hidden" />
            </label>

            <Button type="submit" isLoading={loading}>Solve Doubt Now</Button>
          </div>
        </form>

        {answer && (
          <div className="space-y-4 rounded-card border border-borderc bg-surface p-6 shadow-card">
            <ChatBubble
              role="assistant"
              content={answer}
              citations={citations}
            />
            {citations[0]?.courseSlug && (
              <Link
                to={`/courses/${citations[0].courseSlug}`}
                className="inline-block text-xs font-bold text-primary hover:underline"
              >
                Watch matching Ekluvya lesson: {citations[0].label} →
              </Link>
            )}
            {shareUrl && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borderc pt-3 text-xs">
                <span className="text-ink-muted">Shareable link: <code>{shareUrl}</code></span>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`Check this Ekluvya doubt solution: https://ekluvya.guru${shareUrl}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-pill bg-success px-3 py-1.5 font-bold text-on-accent"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share on WhatsApp
                </a>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
};
