import React, { useRef } from 'react';

interface ClassSliderProps {
  classes: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  className?: string;
}

/**
 * Class stepper from the spec: a track filled up to the selected node with an accent knob.
 * Semantics: radiogroup (arrow keys move and select), so it works without a pointer.
 */
export const ClassSlider: React.FC<ClassSliderProps> = ({ classes, value, onChange, label, className = '' }) => {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = Math.max(0, classes.findIndex((c) => c.id === value));
  const pct = classes.length > 1 ? (index / (classes.length - 1)) * 100 : 0;

  const move = (e: React.KeyboardEvent, i: number) => {
    let next: number;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(classes.length - 1, i + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(0, i - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = classes.length - 1;
    else return;
    e.preventDefault();
    refs.current[next]?.focus();
    onChange(classes[next].id);
  };

  return (
    <div className={className}>
      <p id="class-slider-label" className="text-sm text-muted">
        {label}
      </p>
      <div role="radiogroup" aria-labelledby="class-slider-label" className="relative mt-3 px-3">
        {/* track */}
        <div className="absolute left-3 right-3 top-[22px] h-1 rounded-pill bg-line" aria-hidden="true" />
        <div
          className="absolute left-3 top-[22px] h-1 rounded-pill bg-accent-vivid transition-[width] duration-slow ease-ek"
          style={{ width: `calc((100% - 1.5rem) * ${pct / 100})` }}
          aria-hidden="true"
        />
        <div className="relative flex justify-between">
          {classes.map((c, i) => {
            const active = i === index;
            return (
              <button
                key={c.id}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                onClick={() => onChange(c.id)}
                onKeyDown={(e) => move(e, i)}
                className="group relative -mx-3 flex min-w-tap flex-col items-center gap-2 rounded-xl pt-2.5"
              >
                <span className="relative flex h-6 items-center justify-center" aria-hidden="true">
                  {active ? (
                    <span className="h-5 w-5 rounded-pill bg-accent-vivid shadow-2 ring-4 ring-accent-soft" />
                  ) : (
                    <span className={`h-3 w-0.5 rounded-pill ${i < index ? 'bg-accent-vivid' : 'bg-muted/50'} group-hover:h-4`} />
                  )}
                </span>
                <span className={`text-sm tabular ${active ? 'font-semibold text-accent' : 'text-muted group-hover:text-ink'}`}>{c.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
