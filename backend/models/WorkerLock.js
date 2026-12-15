// new model. Single-instance lock for background workers (subscription emails,
// reminders, weekly digest), so running several API containers never sends a message twice.
// A lock is held until locked_until; the holder renews it on every tick (lib/workerLock.js).
import mongoose from "mongoose";

const { Schema } = mongoose;

const workerLockSchema = new Schema(
  {
    _id: { type: String }, // worker name
    owner: { type: String, required: true },
    locked_until: { type: Date, required: true },
  },
  { collection: "worker_locks", timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

export default mongoose.models.WorkerLock || mongoose.model("WorkerLock", workerLockSchema);
