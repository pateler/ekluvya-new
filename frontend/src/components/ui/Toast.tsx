import React, { useEffect } from 'react';
import { create } from 'zustand';
import { CheckCircle2, AlertCircle, Info, Award, X } from 'lucide-react';

type ToastTone = 'info' | 'success' | 'error' | 'reward';

export interface ToastAction {
  label: string;
  run: () => void;
}
export interface ToastProps {
  tone?: ToastTone;
  message: string;
  onClose?: () => void;
  action?: ToastAction;
}

const STYLES: Record<ToastTone, string> = {
  info: 'border-line bg-surface text-ink',
  success: 'border-transparent bg-success-soft text-success',
  error: 'border-transparent bg-danger-soft text-danger',
  reward: 'border-transparent bg-accent-soft text-accent',
};
const ICONS = { info: Info, success: CheckCircle2, error: AlertCircle, reward: Award };

export const Toast: React.FC<ToastProps> = ({ tone = 'info', message, onClose, action }) => {
  const Icon = ICONS[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
      className={`ek-enter pointer-events-auto inline-flex max-w-md items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-medium shadow-3 ${STYLES[tone]}`}
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span className="flex-1">{message}</span>
      {action && (
        <button
          type="button"
          onClick={() => {
            action.run();
            onClose?.();
          }}
          className="min-h-tap rounded-pill px-3 font-semibold underline underline-offset-4"
        >
          {action.label}
        </button>
      )}
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Dismiss" className="-mr-1 rounded-pill p-1 opacity-70 hover:opacity-100">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
  action?: ToastAction;
}

interface ToastState {
  items: ToastItem[];
  push: (message: string, tone?: ToastTone, action?: ToastAction) => void;
  dismiss: (id: number) => void;
}

let nextId = 1;
export const useToast = create<ToastState>((set) => ({
  items: [],
  push: (message, tone = 'info', action) => set((s) => ({ items: [...s.items.slice(-2), { id: nextId++, tone, message, action }] })),
  dismiss: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));

/** Shorthand outside React: toast('Saved', 'success'). */
export const toast = (message: string, tone?: ToastTone, action?: ToastAction) => useToast.getState().push(message, tone, action);

const ToastTimer: React.FC<{ item: ToastItem }> = ({ item }) => {
  const dismiss = useToast((s) => s.dismiss);
  useEffect(() => {
    const id = window.setTimeout(() => dismiss(item.id), item.tone === 'error' || item.action ? 7000 : 4500);
    return () => window.clearTimeout(id);
  }, [item, dismiss]);
  return <Toast tone={item.tone} message={item.message} action={item.action} onClose={() => dismiss(item.id)} />;
};

/** Mounted once per layout; bottom-centre on mobile (above the tab bar), bottom-right on desktop. */
export const ToastViewport: React.FC = () => {
  const items = useToast((s) => s.items);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-70 flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:items-end lg:px-6">
      {items.map((item) => (
        <ToastTimer key={item.id} item={item} />
      ))}
    </div>
  );
};

export const Skeleton: React.FC<{ className?: string }> = ({ className = 'h-6 w-full' }) => (
  <div className={`ek-skeleton rounded-xl ${className}`} aria-hidden="true" />
);
