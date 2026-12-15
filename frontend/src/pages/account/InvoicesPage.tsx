import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { getTransactions, type Transaction } from '@/api/billing';
import { RolePage } from '@/components/shell/RolePage';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Logo } from '@/components/brand/Logo';
import { Panel } from '@/components/ui/Kit';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Skeleton } from '@/components/ui/Toast';
import { fmtDate, inr, useL } from './ui';

/** Payment history from the old /api/payment/transaction/user, with a printable receipt per row. */
export const InvoicesPage: React.FC = () => {
  const l = useL();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Transaction | null>(null);
  const q = useQuery({ queryKey: ['transactions', page], queryFn: () => getTransactions(page), retry: false });
  const rows = q.data?.data ?? [];
  const status = (s: string) => (s === 'Success' ? l('Success', 'सफल') : l('Failed', 'विफल'));
  const fields = (t: Transaction): [string, string][] => [
    [l('Date', 'तारीख'), fmtDate(t.created_at)],
    [l('Plan', 'प्लान'), t.subscription_name ?? '—'],
    [l('Type', 'प्रकार'), t.payment_type ?? '—'],
    [l('Plan price', 'प्लान मूल्य'), inr(t.price)],
    ...(t.coupon_applied ? ([[l('Discount', 'छूट'), inr(t.discount_amount ?? 0)]] as [string, string][]) : []),
    [l('Amount paid', 'भुगतान राशि'), inr(t.amount)],
    [l('Mode', 'माध्यम'), t.payment_mode ?? '—'],
    [l('Status', 'स्थिति'), status(t.status)],
    [l('Order ID', 'ऑर्डर आईडी'), t.order_id ?? '—'],
    [l('Reference', 'संदर्भ'), t.payment_id ?? t._id],
  ];
  return (
    <RolePage title={l('Invoices', 'इनवॉइस')} actions={<ButtonLink to="/subscription" variant="outline" size="sm">{l('Plans', 'प्लान')}</ButtonLink>}>
      {q.isLoading && <Skeleton className="h-48" />}
      {q.isError && <ErrorState onRetry={() => q.refetch()} />}
      {q.data && !rows.length && (
        <EmptyState title={l('No payments yet', 'अभी कोई भुगतान नहीं')} action={<ButtonLink to="/subscription">{l('View plans', 'प्लान देखें')}</ButtonLink>} />
      )}
      {rows.length > 0 && (
        <Panel>
          <ul className="divide-y divide-line">
            {rows.map((t) => (
              <li key={t._id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{t.subscription_name}</span>
                  <span className="text-xs text-muted">{fmtDate(t.created_at)} · {t.payment_mode}</span>
                </span>
                <span className={`rounded-pill px-2.5 py-0.5 text-xs font-semibold ${t.status === 'Success' ? 'bg-accent-soft text-accent' : 'bg-surface-2 text-danger'}`}>{status(t.status)}</span>
                <span className="w-24 text-right text-sm font-semibold tabular text-ink">{inr(t.amount)}</span>
                <Button variant="ghost" size="sm" onClick={() => setOpen(t)}>{l('Receipt', 'रसीद')}</Button>
              </li>
            ))}
          </ul>
          {(q.data?.totalPages ?? 0) > 1 && (
            <div className="mt-4 flex items-center justify-center gap-3 text-sm text-muted">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>{l('Previous', 'पिछला')}</Button>
              {page} / {q.data?.totalPages}
              <Button variant="outline" size="sm" disabled={page >= (q.data?.totalPages ?? 1)} onClick={() => setPage(page + 1)}>{l('Next', 'अगला')}</Button>
            </div>
          )}
        </Panel>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={l('Receipt', 'रसीद')}>
        {open && (
          <div className="space-y-4">
            <div id="receipt" className="space-y-3">
              <Logo variant="horizontal" height={32} />
              <dl className="divide-y divide-line text-sm">
                {fields(open).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 py-1.5">
                    <dt className="text-muted">{k}</dt>
                    <dd className="break-all text-right text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <Button onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              {l('Print', 'प्रिंट')}
            </Button>
          </div>
        )}
      </Modal>
    </RolePage>
  );
};
