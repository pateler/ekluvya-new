import { describe, expect, it } from 'vitest';
import * as A from '@/api/account';
import * as B from '@/api/billing';
import * as M from '@/api/me';
import { ApiError } from '@/api/http';
import { signIn, signInPhone } from './session';

describe('account: profiles, password, coupons, leads', () => {
  it('profile switcher: list → active → switch → PIN', async () => {
    await signIn('student');
    const profiles = await A.listProfiles();
    expect(profiles.length).toBeGreaterThan(0);
    const active = await A.getActiveProfile();
    expect(active?._id).toBe(profiles[0]._id);
    expect(profiles[0].name).toBe('Ananya Demo');
    await A.setActiveProfile(profiles[0]._id);
    await A.setProfilePin(profiles[0]._id, '4321');
    expect((await A.verifyProfilePin(profiles[0]._id, '4321')).verified).toBe(true);
  });

  it('OTP-only accounts get a clear refusal from change-password', async () => {
    await signIn('student');
    const err = await M.changeMyPassword('whatever1', 'NewPassw0rd!').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(409);
  });

  it('coupons for a plan and public leads', async () => {
    await signIn('student');
    const [plan] = (await B.getPlans()).plans;
    expect(Array.isArray(await B.getCoupons(plan._id))).toBe(true);
    // MIGRATION-NOTE (audit 2026-12-14): public leads go to the old /api/leads/create (/api/v1/public/leads was dropped).
    await A.createLegacyLead({ name: 'Contract Test', phone: '9000000099', contactSource: 'contract-test' });
  });
});

describe('old-site payment in mock mode', () => {
  it('order → mock checkout → verify → status success', async () => {
    await signIn('student');
    const [plan] = (await B.getPlans()).plans;
    const order = await B.createOrder(plan._id);
    expect(order.mock).toBe(true);
    // Plan price + 18% GST, in paise (backend create-order arithmetic).
    expect(order.amount).toBe(B.priceWithGst(plan.price, 0).total * 100);
    const callback = await B.mockCheckout(order.orderId);
    await B.verifyPayment(callback);
    expect((await B.getPaymentStatus(callback.paymentId)).status).toBe('captured');
    expect((await B.verifyPayment(callback)).message).toMatch(/already verified/i);
    expect((await B.getPlans()).subscribed).toBe(true);
    expect((await B.getTransactions()).data[0].status).toBe('Success');
  });
});

describe('DPDP', () => {
  it('account deletion request is accepted and ends access', async () => {
    await signInPhone('9000000077'); // a throwaway sign-up: the seeded demo accounts must survive
    await expect(M.deleteMyAccount()).resolves.toBeDefined();
    await expect(A.getMe()).rejects.toMatchObject({ status: 401 });
  });
});
