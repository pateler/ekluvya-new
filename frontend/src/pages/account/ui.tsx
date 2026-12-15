/** Shared bits of the account/billing screens. Strings are inline [en, hi] pairs so they stay in these lazy chunks. */
import React, { useCallback } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import { Panel, SectionHeading } from '@/components/ui/Kit';

export function useL() {
  const lang = useAppStore((s) => s.language);
  return useCallback((en: string, hi: string) => (lang === 'hi' ? hi : en), [lang]);
}
export const inr = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const errText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export const Section: React.FC<{ id: string; title: string; actions?: React.ReactNode; children: React.ReactNode }> = ({ id, title, actions, children }) => (
  <Panel aria-labelledby={id} id={`${id}-section`}>
    <SectionHeading id={id} title={title} actions={actions} />
    {children}
  </Panel>
);

export const Alert: React.FC<{ tone?: 'danger' | 'info' | 'success'; children: React.ReactNode }> = ({ tone = 'danger', children }) => (
  <p
    role={tone === 'danger' ? 'alert' : 'status'}
    className={`rounded-2xl border px-4 py-3 text-sm ${tone === 'danger' ? 'border-danger text-danger' : tone === 'success' ? 'border-line bg-accent-soft text-ink' : 'border-line bg-surface-2 text-ink'}`}
  >
    {children}
  </p>
);
