import { test } from "node:test";
import assert from "node:assert/strict";
import { providerMode } from "../lib/providerMode.js";
import { isHostAllowed } from "../lib/networkGuard.js";
import { assertLocalMongo, describeMongoUri } from "../lib/localDb.js";
import { getRazorpay, razorpaySigningSecret, MOCK_KEY_SECRET } from "../lib/razorpayClient.js";

function withEnv(vars, fn) {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  const apply = (values) => {
    for (const [k, v] of Object.entries(values)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  };
  apply(vars);
  let result;
  try {
    result = fn();
  } catch (error) {
    apply(saved);
    throw error;
  }
  // Async callbacks keep the overrides until they settle.
  if (result && typeof result.then === "function") return result.finally(() => apply(saved));
  apply(saved);
  return result;
}

test("providers are mock unless DEPLOY_ENV=production and the mode is explicitly live", () => {
  withEnv({ NODE_ENV: "development", DEPLOY_ENV: undefined, PROVIDERS_MODE: undefined, PAYMENT_MODE: undefined }, () => {
    assert.equal(providerMode("payment"), "mock");
  });
  // live flags outside a production deploy are ignored (staging with real keys stays mocked)
  withEnv({ NODE_ENV: "production", DEPLOY_ENV: undefined, PROVIDERS_MODE: "live", SMS_MODE: "live" }, () => {
    assert.equal(providerMode("payment"), "mock");
    assert.equal(providerMode("sms"), "mock");
  });
  withEnv({ DEPLOY_ENV: "production", PROVIDERS_MODE: "live", SMS_MODE: "mock" }, () => {
    assert.equal(providerMode("payment"), "live");
    assert.equal(providerMode("sms"), "mock");
  });
});

test("network guard allows loopback and the allowlist only", () => {
  withEnv({ NETWORK_ALLOWLIST: "example.test" }, () => {
    assert.equal(isHostAllowed("http://127.0.0.1:27018/x").allowed, true);
    assert.equal(isHostAllowed("http://localhost:5000/api").allowed, true);
    assert.equal(isHostAllowed("https://example.test/a").allowed, true);
    assert.deepEqual(isHostAllowed("https://api.razorpay.com/v1/orders"), { allowed: false, host: "api.razorpay.com" });
    assert.equal(isHostAllowed("https://control.msg91.com/api").allowed, false);
  });
});

test("local DB guard accepts loopback URIs and refuses remote ones", () => {
  assert.deepEqual(describeMongoUri("mongodb://127.0.0.1:27018/ekluvya_dev"), {
    hosts: ["127.0.0.1"],
    dbName: "ekluvya_dev",
    local: true,
  });
  assert.equal(assertLocalMongo("mongodb://user:pw@localhost:27017/db?authSource=admin", { label: "t" }), "db");
  assert.throws(() => assertLocalMongo("mongodb+srv://u:p@cluster0.example.net/prod", { label: "t" }), /not a local/);
  assert.throws(() => assertLocalMongo("mongodb://127.0.0.1,db.example.net/x", { label: "t" }), /not a local/);
});

test("payment mocks: sandbox signature only in mock mode, never in production", () => {
  withEnv({ NODE_ENV: "test", PAYMENT_MODE: "mock", RAZORPAY_KEY_SECRET: undefined }, () => {
    assert.equal(razorpaySigningSecret(), MOCK_KEY_SECRET);
    assert.equal(getRazorpay().mock, true);
  });
  // a production deploy never accepts the sandbox signature: payments are off rather than mocked
  withEnv({ NODE_ENV: "production", DEPLOY_ENV: "production", PAYMENT_MODE: "mock", RAZORPAY_KEY_SECRET: undefined, RAZORPAY_KEY_ID: undefined }, () => {
    assert.equal(razorpaySigningSecret(), "");
    assert.equal(getRazorpay(), null);
  });
});

test("mock Razorpay reports a mock payment captured for its order", async () => {
  await withEnv({ NODE_ENV: "test", PAYMENT_MODE: "mock" }, async () => {
    const rzp = getRazorpay();
    const order = await rzp.orders.create({ amount: 49900, currency: "INR", receipt: "r1" });
    const payment = await rzp.payments.fetch(`pay_mock_${order.id}`);
    assert.equal(payment.status, "captured");
    assert.equal(payment.amount, 49900);
    await assert.rejects(rzp.payments.fetch("pay_real_123"), /does not exist/);
  });
});
