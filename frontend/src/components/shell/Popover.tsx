import React, { useEffect, useId, useRef, useState } from 'react';

/** Minimal disclosure popover: button toggles, Esc / outside click closes, focus returns to the button. */
export const Popover: React.FC<{
  trigger: (props: { open: boolean; toggle: () => void; id: string; ref: React.Ref<HTMLButtonElement> }) => React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: 'left' | 'right';
  className?: string;
}> = ({ trigger, children, align = 'right', className = 'w-72' }) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={wrap} className="relative">
      {trigger({ open, toggle: () => setOpen((o) => !o), id, ref: btn })}
      {open && (
        <div
          id={id}
          className={`ek-enter absolute top-full z-50 mt-2 overflow-hidden rounded-2xl border border-line bg-surface shadow-3 ${align === 'right' ? 'right-0' : 'left-0'} ${className}`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
};
