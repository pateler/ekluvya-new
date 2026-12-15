// one place that loads env files, imported first by server.js (ESM hoists imports, so a
// dotenv.config() call in the module body ran after every other module had already read process.env).
// Order: backend/.env.local (dev, git-ignored), then backend/.env. Values already in process.env win,
// so tests and the deploy platform can set everything without a file.
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { installNetworkGuard } from "./networkGuard.js";
import "./safety.js"; // global Mongoose defaults: no index builds / collection creation unless allowed

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

if (process.env.DOTENV_DISABLE !== "true") {
  dotenv.config({ path: [path.join(root, ".env.local"), path.join(root, ".env")], quiet: true });
}

// Runs after the env files so PROVIDERS_MODE / *_MODE from .env.local count.
installNetworkGuard();
