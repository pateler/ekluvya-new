import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import request from "supertest";
import { bearer, cookie, createUser, legacyToken, startApp, v1Token } from "./helpers.js";

let ctx;
let models;
before(async () => {
  ctx = await startApp();
  models = {
    Subscription: (await import("../../models/Subscription.js")).default,
    PaymentOrder: (await import("../../models/PaymentOrder.js")).default,
    UserSubscriptionTransaction: (await import("../../models/UserSubscriptionTransaction.js")).default,
  };
});
after(() => ctx?.stop());

const hmac = (secret, data) => crypto.createHmac("sha256", secret).update(data).digest("hex");
const { getEntitlement } = await import("../../services/entitlementService.js");

describe("old checkout (/api/create-order, /api/verify-payment, /api/webhook)", () => {
  let plan;
  before(async () => {
    plan = await models.Subscription.create({
      name: { en: "Yearly" },
      slug: "yearly",
      prices: [{ currency: "INR", currency_type: 1, amount: 1000, discounted_price: 0, is_active: true, is_archived: false }],
      days: 365,
      status: true,
      is_active: true,
      is_archived: false,
      category: 1,
    });
  });

  test("mock order → signed verify activates exactly once and grants entitlement", async () => {
    const { MOCK_KEY_SECRET } = await import("../../lib/razorpayClient.js");
    const user = await createUser();
    const auth = bearer(await legacyToken(user));

    const order = await request(ctx.app).post("/api/create-order").set(auth).send({ subscriptionId: String(plan._id) });
    assert.equal(order.status, 200, JSON.stringify(order.body));
    const orderId = order.body.order?.id || order.body.orderId || order.body.id;
    assert.match(String(orderId), /^order_mock_/);

    const paymentId = `pay_mock_${orderId}`;
    const signature = hmac(MOCK_KEY_SECRET, `${orderId}|${paymentId}`);
    const forged = await request(ctx.app).post("/api/verify-payment").set(auth).send({ orderId, paymentId, signature: "0".repeat(64) });
    assert.equal(forged.status, 400);

    const verified = await request(ctx.app).post("/api/verify-payment").set(auth).send({ orderId, paymentId, signature });
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
    const again = await request(ctx.app).post("/api/verify-payment").set(auth).send({ orderId, paymentId, signature });
    assert.equal(again.status, 200);

    assert.equal(await models.UserSubscriptionTransaction.countDocuments({ user_id: { $in: [user._id, String(user._id)] } }), 1);
    const ent = await getEntitlement(user._id);
    assert.equal(ent.entitled, true);
    assert.equal(ent.source, "legacy");
  });

  test("another user cannot verify someone else's order", async () => {
    const { MOCK_KEY_SECRET } = await import("../../lib/razorpayClient.js");
    const owner = await createUser();
    const order = await request(ctx.app).post("/api/create-order").set(bearer(await legacyToken(owner))).send({ subscriptionId: String(plan._id) });
    const orderId = order.body.order?.id || order.body.orderId || order.body.id;
    const paymentId = `pay_mock_${orderId}`;
    const intruder = await createUser();
    const res = await request(ctx.app)
      .post("/api/verify-payment")
      .set(bearer(await legacyToken(intruder)))
      .send({ orderId, paymentId, signature: hmac(MOCK_KEY_SECRET, `${orderId}|${paymentId}`) });
    assert.equal(res.status, 403);
  });

  test("/api/webhook checks the HMAC over the raw body", async () => {
    const raw = '{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_1","order_id":"order_none"}}}}';
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const ok = await request(ctx.app).post("/api/webhook").set("Content-Type", "application/json").set("x-razorpay-signature", hmac(secret, raw)).send(raw);
    assert.equal(ok.status, 200);
    const bad = await request(ctx.app).post("/api/webhook").set("Content-Type", "application/json").set("x-razorpay-signature", hmac("wrong", raw)).send(raw);
    assert.equal(bad.status, 400);
  });
});
