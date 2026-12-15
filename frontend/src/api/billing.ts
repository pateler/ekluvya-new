/** Old-site subscription and payment routes. Imported only by lazy account chunks. */
import { api } from './http';

export interface PlanRow {
  _id: string;
  name: string;
  description: string;
  features: string[];
  days: number;
  original: number;
  discountPercent: number;
  /** Selling price before coupon and GST (old rule: amount − discounted_price). */
  price: number;
}
export interface ActiveSubscription {
  end_date?: string;
  start_date?: string;
  remaining_days?: number;
  price?: number;
  subscription_id?: string;
  subscription_data?: { name?: string | { en?: string } };
}
interface RawPlan {
  _id: string;
  name?: string;
  description?: string;
  features?: string[];
  days?: number;
  prices?: { amount?: number; discounted_price?: number; discounted_percentage?: number };
}
export const getPlans = () =>
  api<{
    subscriptionList?: {
      subscriptions?: RawPlan[];
      user_subscription?: { is_user_subscribed?: boolean | number; active_subscription?: ActiveSubscription };
    };
  }>('/api/subscriptions').then((r) => {
    const user = r.subscriptionList?.user_subscription;
    return {
      subscribed: user?.is_user_subscribed === true || user?.is_user_subscribed === 1,
      active: user?.active_subscription,
      plans: (r.subscriptionList?.subscriptions ?? []).map((p): PlanRow => {
        const x = p.prices ?? {};
        return {
          _id: p._id,
          name: p.name ?? 'Plan',
          description: p.description ?? '',
          features: p.features ?? [],
          days: p.days ?? 0,
          original: x.amount ?? 0,
          discountPercent: x.discounted_percentage ?? 0,
          price: (x.amount ?? 0) - (x.discounted_price ?? 0),
        };
      }),
    };
  });

export interface Coupon {
  coupon_text: string;
  offer_type?: number;
  offer_percentage?: number;
  offer_amount?: number;
  offer_value?: { amount?: number; currency?: string }[];
  is_valid_period?: boolean;
  validity_period?: { start: string; end: string };
}
export const getCoupons = (subscriptionId: string) =>
  api<{ couponData?: Coupon[] }>('/api/coupons', { query: { subscription_id: subscriptionId } }).then((r) => r.couponData ?? []);

/** Old matching rule: code (case-insensitive), inside its validity period; flat (1) or percent (2) off. */
export function couponDiscount(list: Coupon[], code: string, base: number): { off: number } | { error: 'invalid' | 'expired' } {
  const c = list.find((x) => x.coupon_text?.toLowerCase() === code.trim().toLowerCase());
  if (!c) return { error: 'invalid' };
  if (c.is_valid_period && c.validity_period) {
    const now = Date.now();
    if (now < Date.parse(c.validity_period.start) || now > Date.parse(c.validity_period.end)) return { error: 'expired' };
  }
  const flat = (c.offer_value?.find((v) => v.currency === 'INR') ?? c.offer_value?.[0])?.amount ?? c.offer_amount ?? 0;
  const off = c.offer_type === 1 ? flat : (base * (c.offer_percentage ?? 0)) / 100;
  return { off: Math.min(base, off) };
}
/** 18% GST on the discounted price, total rounded to rupees (same as the old page and create-order). */
export const priceWithGst = (base: number, off: number) => {
  const after = Math.max(0, base - off);
  return { after, gst: after * 0.18, total: Math.round(after * 1.18) };
};

export interface Order {
  orderId: string;
  amount: number;
  currency?: string;
  key?: string;
  mock?: boolean;
}
export const createOrder = (subscriptionId: string, couponCode?: string) =>
  api<Order>('/api/create-order', { method: 'POST', body: { subscriptionId, couponCode } });
export interface Checkout {
  orderId: string;
  paymentId: string;
  signature: string;
}
/** Dev/test only: stands in for Razorpay's modal when the backend runs with mocked payments. */
export const mockCheckout = (orderId: string) =>
  api<Checkout>('/api/payments/mock-checkout', { method: 'POST', body: { orderId } });
export const verifyPayment = (body: Checkout) =>
  api<{ message?: string }>('/api/verify-payment', { method: 'POST', body, raw: true });
export const getPaymentStatus = (paymentId: string) =>
  api<{ status: string; paymentDetails?: { amount?: number; order_id?: string } }>(
    `/api/payment-status/${encodeURIComponent(paymentId)}`,
    { raw: true },
  );

export interface Transaction {
  _id: string;
  created_at: string;
  subscription_name?: string;
  payment_type?: string;
  amount: number;
  price: number;
  currency: string;
  currency_sign?: string;
  payment_mode?: string;
  status: string;
  order_id?: string;
  payment_id?: string;
  coupon_applied?: boolean;
  discount_amount?: number;
}
export const getTransactions = (page = 1) =>
  api<{ data: Transaction[]; total: number; totalPages: number }>('/api/payment/transaction/user', {
    query: { page, limit: 10 },
  });
