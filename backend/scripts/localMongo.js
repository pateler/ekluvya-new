// Local MongoDB for development when mongod/Docker are not installed: runs mongodb-memory-server's
// mongod on 127.0.0.1:27018 with data kept in backend/.local-mongo (git-ignored). Ctrl+C stops it.
//   node scripts/localMongo.js [--port 27018] [--ephemeral]
// 27018, not 27017, so it never collides with (or writes into) a mongod you already run locally.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryServer } from "mongodb-memory-server";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const portArg = process.argv.indexOf("--port");
const port = portArg > -1 ? Number(process.argv[portArg + 1]) : 27018;
const ephemeral = process.argv.includes("--ephemeral");
const dbPath = path.join(root, ".local-mongo");
if (!ephemeral) fs.mkdirSync(dbPath, { recursive: true });

const server = await MongoMemoryServer.create({
  instance: { ip: "127.0.0.1", port, ...(ephemeral ? {} : { dbPath, storageEngine: "wiredTiger" }) },
});
if (new URL(server.getUri()).port !== String(port)) {
  await server.stop({ doCleanup: ephemeral });
  throw new Error(`[local-mongo] port ${port} is busy; pass --port <free port> and update MONGO_URI`);
}
console.log(`[local-mongo] listening on ${server.getUri()} (${ephemeral ? "in memory" : dbPath})`);

async function stop() {
  await server.stop({ doCleanup: ephemeral });
  process.exit(0);
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
