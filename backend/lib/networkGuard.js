// when providers run as mocks (lib/providerMode.js), no request may leave the
// machine. This wraps fetch, the shared axios adapter and nodemailer before any service module loads
// (lib/loadEnv.js installs it), so a provider call that slips past a service's own sandbox check fails
// closed with EPROVIDERMOCK instead of reaching MSG91, Razorpay, Gemini, LeadSquared, Meta or SMTP.
// Loopback hosts stay reachable (local Mongo, the app itself). NETWORK_ALLOWLIST=host1,host2 adds hosts.
// Logs name the host only, never the URL, headers or body.
import axios from "axios";
import nodemailer from "nodemailer";
import { anyProviderMock, isProviderMock } from "./providerMode.js";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "0.0.0.0"]);
const realCreateTransport = nodemailer.createTransport.bind(nodemailer);
let installed = false;

export class ProviderMockError extends Error {
  constructor(host) {
    super(`Outbound call to ${host} blocked: providers are in mock mode`);
    this.name = "ProviderMockError";
    this.code = "EPROVIDERMOCK";
  }
}

function allowlist() {
  return new Set(
    String(process.env.NETWORK_ALLOWLIST || "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isHostAllowed(rawUrl) {
  let host;
  try {
    host = new URL(String(rawUrl)).hostname.toLowerCase();
  } catch {
    return { allowed: true, host: "" }; // relative URL: not an outbound call
  }
  if (LOOPBACK.has(host) || host.endsWith(".localhost")) return { allowed: true, host };
  return { allowed: allowlist().has(host), host };
}

function urlOf(input) {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input?.url ?? "";
}

export function installNetworkGuard() {
  if (installed || !anyProviderMock()) return false;
  installed = true;

  const realFetch = globalThis.fetch;
  globalThis.fetch = async function guardedFetch(input, init) {
    const { allowed, host } = isHostAllowed(urlOf(input));
    if (!allowed) {
      console.warn(`[provider-mock] blocked fetch to ${host}`);
      throw new ProviderMockError(host);
    }
    return realFetch(input, init);
  };

  const realAdapter = axios.getAdapter(axios.defaults.adapter);
  axios.defaults.adapter = async function guardedAdapter(config) {
    const { allowed, host } = isHostAllowed(axios.getUri(config));
    if (!allowed) {
      console.warn(`[provider-mock] blocked axios call to ${host}`);
      throw new ProviderMockError(host);
    }
    return realAdapter(config);
  };

  if (isProviderMock("email")) {
    // jsonTransport renders the message and resolves without opening a socket.
    nodemailer.createTransport = () => {
      const transport = realCreateTransport({ jsonTransport: true });
      // jsonTransport has no verify(); answer it so boot-time checks neither hang nor fail.
      transport.verify = (callback) => {
        if (typeof callback === "function") return void callback(null, true);
        return Promise.resolve(true);
      };
      return transport;
    };
  }
  return true;
}
