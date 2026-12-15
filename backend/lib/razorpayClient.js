// the old checkout routes in server.js built the Razorpay SDK client at import
// time, which threw without RAZORPAY_KEY_ID and stopped the API from booting. getRazorpay() now returns:
//   PAYMENT_MODE=mock (dev/test default; never in production): an in-process fake. orders.create keeps the
//     order in memory; payments.fetch("pay_mock_<orderId>") reports it captured for the full amount.
//   live with keys: the real SDK client, created once.
//   live without keys: null (callers answer 503).
import crypto from "node:crypto";
import Razorpay from "razorpay";
import { isProviderMock } from "./providerMode.js";
import { isProductionDeploy } from "./safety.js";

// Signs checkout callbacks in mock mode when no RAZORPAY_KEY_SECRET is set (tests compute it the same way).
export const MOCK_KEY_SECRET = "rzp_mock_key_secret";

function createMockRazorpay() {
  const orders = new Map();
  return {
    mock: true,
    orders: {
      async create(params) {
        const id = `order_mock_${crypto.randomBytes(7).toString("hex")}`;
        const order = {
          id,
          entity: "order",
          amount: params.amount,
          currency: params.currency,
          receipt: params.receipt,
          notes: params.notes,
          status: "created",
        };
        orders.set(id, order);
        return order;
      },
    },
    payments: {
      async fetch(paymentId) {
        const match = /^pay_mock_(order_mock_[0-9a-f]+)$/.exec(String(paymentId));
        const order = match && orders.get(match[1]);
        if (!order) {
          const error = new Error("The id provided does not exist");
          error.statusCode = 400;
          throw error;
        }
        return {
          id: String(paymentId),
          entity: "payment",
          order_id: order.id,
          amount: order.amount,
          currency: order.currency,
          status: "captured",
        };
      },
    },
  };
}

let mockClient = null;
let liveClient = null;

export function getRazorpay() {
  // A production deploy never takes mock payments: without an explicit live mode, payments are off (503).
  if (isProviderMock("payment") && isProductionDeploy()) return null;
  if (isProviderMock("payment")) return (mockClient ||= createMockRazorpay());
  const { RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: keySecret } = process.env;
  if (!keyId || !keySecret) return null;
  return (liveClient ||= new Razorpay({ key_id: keyId, key_secret: keySecret }));
}

/** The secret checkout signatures are checked against, or "" when payments are not configured. */
export function razorpaySigningSecret() {
  const secret = process.env.RAZORPAY_KEY_SECRET || "";
  if (isProviderMock("payment") && isProductionDeploy()) return "";
  if (isProviderMock("payment")) return secret || MOCK_KEY_SECRET;
  return secret;
}

export class PaymentsNotConfiguredError extends Error {
  constructor() {
    super("Payments are not configured");
    this.statusCode = 503;
  }
}

export function requireRazorpay() {
  const client = getRazorpay();
  if (!client) throw new PaymentsNotConfiguredError();
  return client;
}
