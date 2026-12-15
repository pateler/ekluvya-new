import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { couponDiscount, createOrder, getCoupons, getPlans, mockCheckout, verifyPayment, type Checkout, type Order } from '@/api/billing';
import { RolePage } from '@/components/shell/RolePage';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Kit';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Skeleton } from '@/components/ui/Toast';
import { useAppStore } from '@/stores/useAppStore';
import { openRazorpay } from './razorpay';
import { Summary } from './SubscriptionPage';
import { Alert, errText, inr, useL } from './ui';

/** Old create-order → checkout → verify-payment. Every outcome ends on /payment-status. */
export const PaymentPage: React.FC = () => {
  const l = useL();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const user = useAppStore((s) => s.user);
  const code = params.get('coupon') ?? '';
  const plans = useQuery({ queryKey: ['plans-page'], queryFn: getPlans, retry: false });
  const plan = plans.data?.plans.find((p) => p._id === params.get('plan'));
  const coupons = useQuery({ queryKey: ['coupons', plan?._id], queryFn: () => getCoupons(plan!._id), enabled: !!plan && !!code, retry: false });
  const found = plan && code && coupons.data ? couponDiscount(coupons.data, code, plan.price) : null;
  const off = found && 'off' in found ? found.off : 0;
  const [mockOrder, setMockOrder] = useState<Order | null>(null);

  const status = (query: Record<string, string>) => navigate(`/payment-status?${new URLSearchParams(query)}`, { replace: true });
  const done = (paymentId: string, extra: Record<string, string> = {}) => {
    qc.invalidateQueries({ queryKey: ['plans-page'] });
    qc.invalidateQueries({ queryKey: ['transactions'] });
    status({ paymentId, ...extra });
  };
  const verify = useMutation({
    mutationFn: (c: Checkout) => verifyPayment(c),
    onSuccess: (r, c) => done(c.paymentId, /already/i.test(r.message ?? '') ? { status: 'already' } : {}),
    onError: (e, c) => {
      const http = (e as { status?: number }).status ?? 0;
      // Network/5xx after the money moved: the status page re-checks. A 4xx is a rejected payment.
      if (http === 0 || http >= 500) done(c.paymentId, { status: 'pending' });
      else status({ status: 'failed', reason: errText(e, 'Payment verification failed') });
    },
  });
  const start = useMutation({
    mutationFn: async () => {
      const order = await createOrder(plan!._id, code || undefined);
      if (order.mock) return setMockOrder(order);
      const outcome = await openRazorpay(order, { name: user?.name, email: user?.email, contact: user?.phone });
      if (outcome.kind === 'paid') verify.mutate(outcome.checkout);
      else status({ status: outcome.kind, ...(outcome.kind === 'failed' && outcome.reason ? { reason: outcome.reason } : {}), plan: plan!._id });
    },
  });
  const payMock = useMutation({
    mutationFn: () => mockCheckout(mockOrder!.orderId),
    onSuccess: (c) => verify.mutate(c),
  });
  const error = start.error ?? payMock.error;

  return (
    <RolePage roles={['student']} title={l('Payment', 'भुगतान')}>
      {plans.isLoading && <Skeleton className="h-56 max-w-xl" />}
      {plans.isError && <ErrorState onRetry={() => plans.refetch()} />}
      {plans.data && !plan && (
        <EmptyState title={l('Choose a plan first', 'पहले प्लान चुनें')} action={<ButtonLink to="/subscription">{l('View plans', 'प्लान देखें')}</ButtonLink>} />
      )}
      {plan && (
        <Panel className="max-w-xl space-y-4" aria-label={l('Order summary', 'ऑर्डर सारांश')}>
          {plans.data?.subscribed && <Alert tone="info">{l('You already have an active plan. Paying again adds another purchase.', 'आपका प्लान पहले से चालू है। दोबारा भुगतान एक और खरीद होगी।')}</Alert>}
          {found && 'error' in found && <Alert>{l('The coupon is no longer valid and has not been applied.', 'कूपन अब मान्य नहीं है और नहीं लगाया गया।')}</Alert>}
          <Summary plan={plan} off={off} />
          {error && <Alert>{errText(error, l('Could not start the payment.', 'भुगतान शुरू नहीं हो सका।'))}</Alert>}
          {mockOrder ? (
            <div className="space-y-3 rounded-2xl border border-dashed border-line p-4">
              <p className="text-sm font-semibold text-ink">{l('Test checkout (payments are mocked)', 'टेस्ट चेकआउट (भुगतान मॉक है)')}</p>
              <p className="text-sm text-muted">{l('No money moves.', 'कोई पैसा नहीं कटेगा।')} {inr(mockOrder.amount / 100)}</p>
              <div className="flex flex-wrap gap-2">
                <Button isLoading={payMock.isPending || verify.isPending} onClick={() => payMock.mutate()}>{l('Pay now', 'अभी भुगतान करें')}</Button>
                <Button variant="outline" onClick={() => status({ status: 'failed', reason: l('The test payment was declined.', 'टेस्ट भुगतान अस्वीकार हुआ।'), plan: plan._id })}>{l('Simulate failure', 'विफलता आज़माएँ')}</Button>
                <Button variant="ghost" onClick={() => status({ status: 'cancelled', plan: plan._id })}>{l('Cancel payment', 'भुगतान रद्द करें')}</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              <Button size="lg" isLoading={start.isPending || verify.isPending} disabled={!!code && coupons.isLoading} onClick={() => start.mutate()}>{l('Proceed to pay', 'भुगतान करें')}</Button>
              <ButtonLink to="/subscription" variant="ghost">{l('Back to plans', 'प्लान पर लौटें')}</ButtonLink>
            </div>
          )}
        </Panel>
      )}
    </RolePage>
  );
};
