import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock, Info, XCircle, Ban } from 'lucide-react';
import { getPaymentStatus } from '@/api/billing';
import { RolePage } from '@/components/shell/RolePage';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Kit';
import { Skeleton } from '@/components/ui/Toast';
import { inr, useL } from './ui';

type State = 'success' | 'already' | 'pending' | 'failed' | 'cancelled' | 'none';
const FROM_GATEWAY: Record<string, State> = { captured: 'success', authorized: 'pending', created: 'pending', failed: 'failed', refunded: 'failed' };

export const PaymentStatusPage: React.FC = () => {
  const l = useL();
  const [params] = useSearchParams();
  const paymentId = params.get('paymentId') ?? params.get('razorpay_payment_id') ?? '';
  const flag = params.get('status');
  const check = useQuery({ queryKey: ['payment-status', paymentId], queryFn: () => getPaymentStatus(paymentId), enabled: !!paymentId, retry: false });
  const server = check.data ? (FROM_GATEWAY[check.data.status] ?? 'pending') : undefined;
  // The server's answer wins over the URL; the URL only describes outcomes that have no payment record.
  let state: State = flag === 'failed' || flag === 'cancelled' ? flag : 'none';
  if (paymentId) state = server === 'success' && flag === 'already' ? 'already' : (server ?? 'pending');

  const view: Record<State, { icon: React.ReactNode; title: string; body: string }> = {
    success: { icon: <CheckCircle2 className="h-14 w-14 text-accent" />, title: l('Payment successful', 'भुगतान सफल'), body: l('Your subscription is active.', 'आपकी सदस्यता चालू हो गई है।') },
    already: { icon: <Info className="h-14 w-14 text-accent" />, title: l('Already paid', 'पहले ही भुगतान हो चुका'), body: l('This payment was recorded earlier. You were not charged twice.', 'यह भुगतान पहले दर्ज हो चुका है। दोबारा शुल्क नहीं कटा।') },
    pending: { icon: <Clock className="h-14 w-14 text-muted" />, title: l('Payment pending', 'भुगतान लंबित'), body: l('We have not had confirmation yet. Do not pay again; check back in a few minutes.', 'अभी पुष्टि नहीं मिली। दोबारा भुगतान न करें; कुछ मिनट बाद देखें।') },
    failed: { icon: <XCircle className="h-14 w-14 text-danger" />, title: l('Payment failed', 'भुगतान विफल'), body: params.get('reason') || l('No amount was confirmed. You can try again.', 'कोई राशि पुष्ट नहीं हुई। आप दोबारा कोशिश कर सकते हैं।') },
    cancelled: { icon: <Ban className="h-14 w-14 text-muted" />, title: l('Payment cancelled', 'भुगतान रद्द'), body: l('You closed the checkout. You can try again anytime.', 'आपने चेकआउट बंद कर दिया। कभी भी दोबारा कोशिश करें।') },
    none: { icon: <Info className="h-14 w-14 text-muted" />, title: l('No payment to show', 'दिखाने को कोई भुगतान नहीं'), body: l('Your past payments are listed under invoices.', 'पुराने भुगतान इनवॉइस में हैं।') },
  };
  const v = view[state];
  const good = state === 'success' || state === 'already';
  // Old behaviour after a purchase: go back to what was locked, and show the walkthrough once.
  const [next, setNext] = useState('/home/courses');
  useEffect(() => {
    if (!good) return;
    const back = window.sessionStorage.getItem('redirectAfterSubscription');
    window.sessionStorage.setItem('ekluvya.walkthrough.pending', '1');
    if (!back?.startsWith('/') || back.startsWith('//')) return;
    setNext(back);
    window.sessionStorage.removeItem('redirectAfterSubscription');
    window.sessionStorage.removeItem('lockedVideoId');
  }, [good]);
  const retry = state === 'failed' || state === 'cancelled';
  return (
    <RolePage title={l('Payment status', 'भुगतान की स्थिति')}>
      <Panel className="mx-auto max-w-lg text-center" aria-live="polite">
        {check.isLoading ? (
          <Skeleton className="h-40" />
        ) : (
          <>
            <span className="flex justify-center" aria-hidden="true">{v.icon}</span>
            <h2 className="mt-3 text-xl font-semibold text-ink">{v.title}</h2>
            <p className="mt-1 text-sm text-muted">{v.body}</p>
            {paymentId && (
              <p className="mt-3 break-all text-xs text-muted">
                {l('Payment ID', 'भुगतान आईडी')}: {paymentId}
                {check.data?.paymentDetails?.amount ? ` · ${inr(check.data.paymentDetails.amount)}` : ''}
              </p>
            )}
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {good && <ButtonLink to={next}>{l('Start learning', 'पढ़ाई शुरू करें')}</ButtonLink>}
              {state === 'pending' && <Button isLoading={check.isFetching} onClick={() => check.refetch()}>{l('Check again', 'फिर जाँचें')}</Button>}
              {retry && <ButtonLink to={params.get('plan') ? `/payment?plan=${params.get('plan')}` : '/subscription'}>{l('Try again', 'दोबारा कोशिश करें')}</ButtonLink>}
              <ButtonLink to="/invoices" variant="outline">{l('Invoices', 'इनवॉइस')}</ButtonLink>
              {!good && <ButtonLink to="/contact-us" variant="ghost">{l('Contact support', 'सपोर्ट से संपर्क')}</ButtonLink>}
            </div>
          </>
        )}
      </Panel>
    </RolePage>
  );
};
