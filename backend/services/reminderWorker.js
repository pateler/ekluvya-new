// new file (F3). Runs reminderService.runReminderScan every REMINDER_SCAN_MS
// (default 5 min), in one process at a time (lib/workerLock.js). Same start / stop shape as
// subscriptionNotificationWorker. Off unless REMINDER_WORKER_ENABLED=true.
import { createWorkerLock } from "../lib/workerLock.js";
import { runReminderScan } from "./reminderService.js";
import { runLiveReminderScan } from "./liveService.js";

const SCAN_MS = Number(process.env.REMINDER_SCAN_MS) || 5 * 60 * 1000;
const lock = createWorkerLock("reminderScan", 10 * 60 * 1000);

let timer = null;
let active = null;
let stopping = false;

export const isReminderWorkerEnabled = () =>
  String(process.env.REMINDER_WORKER_ENABLED || "false").trim().toLowerCase() === "true";

const tick = () => {
  if (stopping || active) return active;
  active = (async () => {
    try {
      if (await lock.acquire()) {
        const stats = await runReminderScan();
        if (stats.scanned) console.log("[reminders] scan", stats);
        const live = await runLiveReminderScan();
        if (live.sessions) console.log("[reminders] live sessions", live);
      }
    } catch (error) {
      console.error("[reminders] scan failed:", error.message);
    } finally {
      active = null;
    }
  })();
  return active;
};

export const startReminderWorker = () => {
  if (timer || !isReminderWorkerEnabled()) return;
  stopping = false;
  timer = setInterval(tick, SCAN_MS);
  timer.unref();
  console.log("[reminders] worker started");
};

export const stopReminderWorker = async () => {
  stopping = true;
  clearInterval(timer);
  timer = null;
  if (active) await active;
  await lock.release().catch(() => {});
};
