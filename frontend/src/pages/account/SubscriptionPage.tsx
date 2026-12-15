import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, CheckCircle2 } from 'lucide-react';
import { couponDiscount, getCoupons, getPlans, priceWithGst, type PlanRow } from '@/api/billing';
import { legacyToken } from '@/api/http';
import { RolePage } from '@/components/shell/RolePage';
import { Button, ButtonLink } from '@/components/ui/Button';
import { FIELD, Field, Panel } from '@/components/ui/Kit';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Skeleton } from '@/components/ui/Toast';
import { Alert, errText, fmtDate, inr, useL } from './ui';

export const planName = (n?: string | { en?: string }) => (typeof n === 'string' ? n : (n?.en ?? ''));

export const Summary: React.FC<{ plan: PlanRow; off: number }> = ({ plan, off }) => {
  const l = useL();
  const p = priceWithGst(plan.price, off);
  return (
    <dl className="space-y-2 text-sm">
      {[
        [plan.name, inr(plan.price)],
        ...(off > 0 ? [[l('Coupon discount', 'कूपन छूट'), `− ${inr(off)}`]] : []),
        [l('GST (18%)', 'GST (18%)'), inr(p.gst)],
      ].map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3">
          <dt className="text-muted">{k}</dt>
          <dd className="tabular text-ink">{v}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-3 border-t border-line pt-2 text-base font-semibold text-ink">
        <dt>{l('Total', 'कुल')}</dt>
        <dd className="tabular">{inr(p.total)}</dd>
      </div>
    </dl>
  );
};

export const SubscriptionPage: React.FC = () => {
  const l = useL();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ['plans-page'], queryFn: getPlans, retry: false });
  const [selected, setSelected] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [applied, setApplied] = useState<{ code: string; off: number } | null>(null);
  const [agree, setAgree] = useState([false, false, false]);
  const plans = q.data?.plans ?? [];
  const plan = plans.find((p) => p._id === selected) ?? plans[0];
  const coupon = useMutation({
    mutationFn: async () => {
      const r = couponDiscount(await getCoupons(plan!._id), code, plan!.price);
      if ('error' in r) throw new Error(r.error === 'expired' ? l('Coupon has expired.', 'कूपन की अवधि समाप्त।') : l('Invalid coupon code', 'अमान्य कूपन कोड'));
      return { code: code.trim(), off: r.off };
    },
    onSuccess: setApplied,
  });
  const choose = (id: string) => {
    setSelected(id);
    setApplied(null);
    setCode('');
    coupon.reset();
  };
  const toggle = (i: number) => setAgree((a) => a.map((v, j) => (j === i ? !v : v)));
  const active = q.data?.active;
  // Read after mount: the server render never has a session.
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => setSignedIn(!!legacyToken()), []);
  const subscribe = () => {
    const to = `/payment?plan=${plan!._id}${applied ? `&coupon=${encodeURIComponent(applied.code)}` : ''}`;
    if (signedIn) return navigate(to);
    window.sessionStorage.setItem('redirectAfterLogin', '/subscription');
    navigate('/login?redirect=%2Fsubscription');
  };

  return (
    <RolePage isPublic title={l('Subscription', 'सदस्यता')} actions={signedIn && <ButtonLink to="/invoices" variant="outline" size="sm">{l('Payment history', 'भुगतान इतिहास')}</ButtonLink>}>
      {q.isLoading && <Skeleton className="h-64" />}
      {q.isError && <ErrorState onRetry={() => q.refetch()} />}
      {q.data && (
        <div className="space-y-6">
          {q.data.subscribed && (
            <Panel className="flex flex-wrap items-center gap-4" aria-label={l('Current plan', 'चालू प्लान')}>
              <CheckCircle2 className="h-8 w-8 text-accent" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">{l('You have an active subscription', 'आपकी सदस्यता चालू है')}</p>
                <p className="text-sm text-muted">
                  {planName(active?.subscription_data?.name)}
                  {active?.end_date && ` · ${l('valid till', 'वैध')} ${fmtDate(active.end_date)}`}
                  {active?.remaining_days != null && ` · ${active.remaining_days} ${l('days left', 'दिन शेष')}`}
                </p>
              </div>
              <ButtonLink to="/home/courses" size="sm">{l('Go to courses', 'कोर्स पर जाएँ')}</ButtonLink>
            </Panel>
          )}
          {!plans.length ? (
            <EmptyState title={l('No plans are available right now.', 'अभी कोई प्लान उपलब्ध नहीं है।')} />
          ) : (
            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
              <div role="radiogroup" aria-label={l('Plans', 'प्लान')} className="grid gap-4 md:grid-cols-2">
                {plans.map((p) => {
                  const on = p._id === plan?._id;
                  return (
                    <button key={p._id} type="button" role="radio" aria-checked={on} onClick={() => choose(p._id)} className={`rounded-3xl border bg-surface p-5 text-left shadow-1 ${on ? 'border-accent ring-1 ring-accent' : 'border-line hover:border-accent/40'}`}>
                      <span className="block text-lg font-semibold text-ink">{p.name}</span>
                      <span className="mt-1 block text-sm text-muted">{p.description}</span>
                      <span className="mt-3 flex flex-wrap items-baseline gap-2">
                        <span className="text-2xl font-bold tabular text-ink">{inr(p.price)}</span>
                        {p.original > p.price && <span className="text-sm text-muted line-through tabular">{inr(p.original)}</span>}
                        {p.discountPercent > 0 && <span className="rounded-pill bg-accent-soft px-2 text-xs font-semibold text-accent">{p.discountPercent}% {l('off', 'छूट')}</span>}
                      </span>
                      {p.days > 0 && <span className="block text-xs text-muted">{p.days} {l('days', 'दिन')} · + GST</span>}
                      {p.features.map((f) => (
                        <span key={f} className="mt-2 flex items-start gap-2 text-sm text-ink">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                          {f}
                        </span>
                      ))}
                    </button>
                  );
                })}
              </div>
              {plan && (
                <Panel className="space-y-4" aria-label={l('Order summary', 'ऑर्डर सारांश')}>
                  {signedIn && (
                  <form
                    className="flex items-end gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      setApplied(null);
                      coupon.mutate();
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <Field id="coupon" label={l('Coupon code', 'कूपन कोड')}>
                        <input className={FIELD} value={code} onChange={(e) => setCode(e.target.value)} />
                      </Field>
                    </div>
                    <Button type="submit" variant="outline" disabled={!code.trim()} isLoading={coupon.isPending}>{l('Apply', 'लगाएँ')}</Button>
                  </form>
                  )}
                  {coupon.isError && <Alert>{errText(coupon.error, l('Invalid coupon code', 'अमान्य कूपन कोड'))}</Alert>}
                  {applied && <Alert tone="success">{applied.code}: {inr(applied.off)} {l('off applied', 'की छूट लगी')}</Alert>}
                  <Summary plan={plan} off={applied?.off ?? 0} />
                  <fieldset className="space-y-2 text-sm text-ink">
                    <legend className="sr-only">{l('Agreements', 'सहमति')}</legend>
                    {[
                      <>{l('I agree to the', 'मैं सहमत हूँ:')} <Link className="font-medium text-accent underline" to="/privacy-policy" target="_blank">{l('Privacy Policy', 'गोपनीयता नीति')}</Link></>,
                      <>{l('I agree to the', 'मैं सहमत हूँ:')} <Link className="font-medium text-accent underline" to="/terms-of-service" target="_blank">{l('Terms & Conditions', 'नियम और शर्तें')}</Link></>,
                      <>{l("I acknowledge that unauthorized recording or sharing of Ekluvya's content is punishable under Section 66E of the IT Act 2000.", 'मैं मानता/मानती हूँ कि Ekluvya की सामग्री की अनधिकृत रिकॉर्डिंग या साझा करना IT अधिनियम 2000 की धारा 66E के तहत दंडनीय है।')}</>,
                    ].map((label, i) => (
                      <label key={i} className="flex min-h-tap items-start gap-3">
                        <input type="checkbox" checked={agree[i]} onChange={() => toggle(i)} className="mt-0.5 h-5 w-5 shrink-0 accent-(--ek-accent)" />
                        <span>{label}</span>
                      </label>
                    ))}
                  </fieldset>
                  <Button
                    fullWidth
                    size="lg"
                    disabled={!agree.every(Boolean)}
                    onClick={subscribe}
                  >
                    {l('Subscribe', 'सदस्यता लें')}
                  </Button>
                  {!agree.every(Boolean) && <p className="text-xs text-muted">{l('Tick all three boxes to continue.', 'आगे बढ़ने के लिए तीनों बॉक्स चुनें।')}</p>}
                </Panel>
              )}
            </div>
          )}
        </div>
      )}
    </RolePage>
  );
};
