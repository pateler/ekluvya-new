// Loaded before every test run (node --import ./tests/setupGuard.js). Tests must never touch a shared
// database: .env (which may point at staging) is not loaded, and a non-local MONGO_URI from the shell is refused.
process.env.DOTENV_DISABLE = "true";
const uri = String(process.env.MONGO_URI || "");
if (uri) {
  const m = uri.match(/^mongodb:\/\/(?:[^@/]*@)?([^/?]*)/);
  const hosts = m ? m[1].split(",").map((h) => h.replace(/:\d+$/, "").toLowerCase()) : [];
  const local = hosts.length > 0 && hosts.every((h) => ["127.0.0.1", "localhost", "::1"].includes(h));
  if (!local) throw new Error("Refusing to run tests: MONGO_URI is not a local/in-memory database. Unset it.");
}
