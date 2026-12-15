// new file. Mongo-backed single-instance lock for workers.
//   const lock = createWorkerLock("reminderWorker", 5 * 60 * 1000);
//   if (await lock.acquire()) { ...do one tick...; }   // re-acquire every tick to renew
//   await lock.release();                                // on shutdown
// acquire() succeeds when the lock is free, expired, or already ours. It relies on the unique _id:
// two processes racing for a free lock cannot both insert it.
import crypto from "crypto";
import os from "os";
import WorkerLock from "../models/WorkerLock.js";

const OWNER = `${os.hostname()}:${process.pid}:${crypto.randomBytes(4).toString("hex")}`;

export const createWorkerLock = (name, ttlMs) => ({
  name,
  owner: OWNER,
  async acquire() {
    const now = new Date();
    try {
      const doc = await WorkerLock.findOneAndUpdate(
        { _id: name, $or: [{ locked_until: { $lt: now } }, { owner: OWNER }] },
        { $set: { owner: OWNER, locked_until: new Date(now.getTime() + ttlMs) } },
        { upsert: true, new: true },
      ).lean();
      return doc?.owner === OWNER;
    } catch (error) {
      // Duplicate key: another process holds a live lock and the upsert raced it.
      if (error?.code === 11000) return false;
      throw error;
    }
  },
  async release() {
    await WorkerLock.deleteOne({ _id: name, owner: OWNER }).catch(() => {});
  },
});
