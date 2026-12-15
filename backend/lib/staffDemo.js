// new file (audit phase 4). The demo teacher/parent logins exist ONLY in local throwaway databases.
//   demoSeedAllowed()      the seed may run: Mongo is in-memory/loopback AND DEPLOY_ENV is not production
//   demoLoginProblem()     startup guard (server.js): a production deploy refuses to run while a demo username exists
import mongoose from "mongoose";
import { describeMongoUri } from "./localDb.js";
import { isProductionDeploy } from "./safety.js";
import { DEMO_USERNAMES } from "./staffPassword.js";

export function demoSeedAllowed(uri = process.env.MONGO_URI) {
  if (isProductionDeploy()) return { ok: false, reason: "DEPLOY_ENV is production" };
  let local;
  try {
    local = describeMongoUri(uri).local;
  } catch {
    local = false;
  }
  return local ? { ok: true } : { ok: false, reason: "MONGO_URI is not an in-memory or localhost database" };
}

/** Read-only check (one findOne on users). Returns the error message, or null when the server may run. */
export async function demoLoginProblem() {
  if (!isProductionDeploy()) return null;
  const found = await mongoose.connection.collection("users").findOne({ username: { $in: DEMO_USERNAMES } }, { projection: { _id: 1 } });
  return found ? "Demo logins (demo.teacher / demo.parent) exist in this database: a production server refuses to start. Remove them first." : null;
}
