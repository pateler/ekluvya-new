/** Razorpay's hosted checkout, loaded only when a real (non-mock) order needs it. */
import type { Checkout, Order } from '@/api/billing';

interface RzpResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
interface RzpInstance {
  open: () => void;
  on: (event: 'payment.failed', cb: (r: { error?: { description?: string } }) => void) => void;
}
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RzpInstance;
  }
}

const load = () =>
  new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Failed to load Razorpay SDK'));
    document.body.appendChild(s);
  });

export type CheckoutOutcome = { kind: 'paid'; checkout: Checkout } | { kind: 'cancelled' } | { kind: 'failed'; reason?: string };

export async function openRazorpay(order: Order, prefill: { name?: string; email?: string; contact?: string }): Promise<CheckoutOutcome> {
  await load();
  return new Promise((resolve) => {
    let failure: string | undefined;
    const rzp = new window.Razorpay!({
      key: order.key,
      amount: order.amount,
      currency: order.currency,
      name: 'Ekluvya Learning',
      order_id: order.orderId,
      prefill,
      handler: (r: RzpResponse) =>
        resolve({ kind: 'paid', checkout: { orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature } }),
      // Razorpay keeps its modal open after a failure so the customer can retry; report once it closes.
      modal: { ondismiss: () => resolve(failure ? { kind: 'failed', reason: failure } : { kind: 'cancelled' }) },
    });
    rzp.on('payment.failed', (r) => {
      failure = r.error?.description ?? 'Payment failed';
    });
    rzp.open();
  });
}
