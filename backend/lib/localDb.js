// Safety S1/S5: scripts that write data (seed, migrate --commit) must only touch a local throwaway DB.
// assertLocalMongo prints the database name and host, then throws unless the host is loopback.
const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function describeMongoUri(uri) {
  const raw = String(uri || "");
  if (!raw) throw new Error("MONGO_URI is not set");
  if (raw.startsWith("mongodb+srv://")) return { hosts: ["(srv record)"], dbName: "", local: false };
  const match = /^mongodb:\/\/(?:[^@/]*@)?([^/?]+)(?:\/([^?]*))?/.exec(raw);
  if (!match) throw new Error("MONGO_URI is not a mongodb:// URI");
  const hosts = match[1].split(",").map((h) => h.replace(/:\d+$/, "").toLowerCase());
  const dbName = decodeURIComponent(match[2] || "");
  return { hosts, dbName, local: hosts.every((h) => LOOPBACK.has(h)) };
}

export function assertLocalMongo(uri, { label = "script" } = {}) {
  const { hosts, dbName, local } = describeMongoUri(uri);
  // Host and DB name only: never the credentials.
  console.log(`[${label}] target database "${dbName || "(default)"}" on ${hosts.join(", ")}`);
  if (!local) throw new Error(`[${label}] refusing to run: MONGO_URI is not a local database`);
  return dbName;
}
