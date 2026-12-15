import React from 'react';
import { Check } from 'lucide-react';

export interface JourneyChapter {
  id: string;
  number: number;
  title: string;
  /** 0–100 */
  progressPct?: number;
}

interface ChapterJourneyProps {
  chapters: JourneyChapter[];
  currentId?: string;
  onSelect: (id: string) => void;
  label: string;
}

const STEP = 168; // px between nodes
const HEIGHT = 132;
// Alternating heights give the dashed wave from the spec.
const yFor = (i: number) => (i % 2 === 0 ? [62, 74, 70, 66][(i / 2) % 4] : [26, 30, 24, 28][((i - 1) / 2) % 4]);

/**
 * Chapter journey: dashed wavy path with numbered nodes. Current = ring + progress arc, completed = filled
 * with a tick, upcoming = hollow. Horizontally scrollable on small screens. Semantics: an ordered list of buttons.
 */
export const ChapterJourney: React.FC<ChapterJourneyProps> = ({ chapters, currentId, onSelect, label }) => {
  const width = Math.max(1, chapters.length) * STEP;
  const pts = chapters.map((_, i) => ({ x: STEP / 2 + i * STEP, y: yFor(i) }));
  const path = pts.reduce((d, p, i) => {
    if (i === 0) return `M ${p.x} ${p.y}`;
    const prev = pts[i - 1];
    const mid = (prev.x + p.x) / 2;
    return `${d} C ${mid} ${prev.y}, ${mid} ${p.y}, ${p.x} ${p.y}`;
  }, '');

  return (
    <nav aria-label={label} className="no-scrollbar -mx-2 overflow-x-auto px-2">
      <div className="relative" style={{ width, minWidth: '100%', height: HEIGHT + 34 }}>
        <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${width} ${HEIGHT + 34}`} preserveAspectRatio="none" aria-hidden="true">
          <path d={path} fill="none" stroke="var(--ek-muted)" strokeOpacity="0.55" strokeWidth="1.5" strokeDasharray="5 6" />
        </svg>
        <ol className="absolute inset-0">
          {chapters.map((ch, i) => {
            const pct = Math.max(0, Math.min(100, ch.progressPct ?? 0));
            const current = ch.id === currentId;
            const done = pct >= 100 && !current;
            const r = 15;
            const circ = 2 * Math.PI * r;
            const num = String(ch.number).padStart(2, '0');
            return (
              <li
                key={ch.id}
                className="absolute flex w-[150px] -translate-x-1/2 flex-col items-center"
                style={{ left: `${(pts[i].x / width) * 100}%`, top: pts[i].y - 20 }}
              >
                <button
                  type="button"
                  onClick={() => onSelect(ch.id)}
                  aria-current={current ? 'step' : undefined}
                  aria-label={`${num} ${ch.title}${pct ? `, ${Math.round(pct)}%` : ''}`}
                  className="group flex flex-col items-center rounded-2xl px-1 pb-1"
                >
                  <span className="relative flex h-10 w-10 items-center justify-center" aria-hidden="true">
                    {current ? (
                      <>
                        <span className="absolute inset-0 rounded-pill bg-accent-soft" />
                        <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90">
                          <circle cx="20" cy="20" r={r} fill="none" stroke="var(--ek-line)" strokeWidth="5" />
                          <circle
                            cx="20"
                            cy="20"
                            r={r}
                            fill="none"
                            stroke="var(--ek-accent-vivid)"
                            strokeWidth="5"
                            strokeLinecap="round"
                            strokeDasharray={circ}
                            strokeDashoffset={circ - (Math.max(pct, 8) / 100) * circ}
                          />
                        </svg>
                        <span className="relative h-3 w-3 rounded-pill bg-surface" />
                      </>
                    ) : done ? (
                      <span className="flex h-8 w-8 items-center justify-center rounded-pill bg-accent-vivid text-on-accent">
                        <Check className="h-4 w-4" strokeWidth={3} />
                      </span>
                    ) : (
                      <span className="h-8 w-8 rounded-pill border-[3px] border-muted bg-surface transition-colors group-hover:border-accent" />
                    )}
                  </span>
                  <span className="mt-1 text-xs font-medium text-ink tabular">{num}</span>
                  <span className={`line-clamp-2 text-center text-xs leading-tight ${current ? 'font-semibold text-ink' : 'text-ink/85 group-hover:text-accent'}`}>
                    {ch.title}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
};
