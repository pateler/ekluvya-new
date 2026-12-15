// Guards for running against a shared database (staging): nothing here ever prints a value from the env.
//   - production deploy = DEPLOY_ENV=production (the only place live providers, workers and index builds may run)
//   - the Mongo target is described by host kind and database name only
//   - test OTP works only for E2E_TEST_USERS, never in production
import mongoose from "mongoose";

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const truthy = (v) => ["true", "1", "yes", "on"].includes(String(v ?? "").trim().toLowerCase());

export const isProductionDeploy = () => String(process.env.DEPLOY_ENV || "").trim().toLowerCase() === "production";

/** { dbName, local, srv } for MONGO_URI. No credentials, no host names. */
export function mongoTarget(uri = process.env.MONGO_URI) {
  const raw = String(uri || "");
  const srv = raw.startsWith("mongodb+srv://");
  const m = raw.match(/^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]*)(?:\/([^?]*))?/);
  const hosts = m ? m[1].split(",").map((h) => h.replace(/:\d+$/, "").toLowerCase()) : [];
  // DB_NAME wins (the URI may name no database); otherwise the URI's path, else the driver default "test".
  const dbName = String(process.env.DB_NAME || "").trim() || decodeURIComponent(m?.[2] || "") || "test";
  return { dbName, srv, local: !srv && hosts.length > 0 && hosts.every((h) => LOOPBACK.has(h)) };
}

/** Index builds and collection creation at boot: only on a local database, and only when asked. */
export function autoIndexAllowed() {
  return truthy(process.env.DB_AUTO_INDEX) && mongoTarget().local;
}

/** Background workers (subscription mails, reminders, digests) message real users: production only. */
export function workersEnabled() {
  return truthy(process.env.WORKERS_ENABLED) && isProductionDeploy();
}

/** Phones / emails that may sign in with the fixed test OTP (E2E accounts). Never in production. */
export function isE2eTestUser(identifier) {
  if (isProductionDeploy()) return false;
  const norm = (s) => String(s || "").trim().toLowerCase().replace(/^\+?91(?=\d{10}$)/, "");
  const list = String(process.env.E2E_TEST_USERS || "").split(",").map(norm).filter(Boolean);
  return list.length > 0 && list.includes(norm(identifier));
}

/** Connect options for a remote cluster. autoIndex/autoCreate stay off on shared databases. */
export function mongoConnectOptions() {
  const auto = autoIndexAllowed();
  const dbName = String(process.env.DB_NAME || "").trim();
  return {
    ...(dbName ? { dbName } : {}),
    autoIndex: auto,
    autoCreate: auto,
    serverSelectionTimeoutMS: 15000,
    socketTimeoutMS: 45000,
    maxPoolSize: 10,
    retryWrites: true,
  };
}

/** Value-free summary for the boot log. */
export function bootSummary(providerModes) {
  const t = mongoTarget();
  return [
    `environment: ${isProductionDeploy() ? "production" : process.env.DEPLOY_ENV || process.env.NODE_ENV || "development"}`,
    `database: ${t.dbName} (${t.local ? "local" : t.srv ? "remote cluster" : "remote"})`,
    `index builds at boot: ${autoIndexAllowed() ? "on" : "off"}`,
    `workers: ${workersEnabled() ? "enabled" : "disabled"}`,
    `providers: ${Object.entries(providerModes).map(([k, v]) => `${k}=${v}`).join(" ")}`,
  ];
}

// Mongoose builds indexes on model compile unless told otherwise: make "off" the global default.
mongoose.set("autoIndex", false);
mongoose.set("autoCreate", false);
