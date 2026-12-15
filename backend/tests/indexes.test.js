import { test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

test("indexes:plan never includes an old-site collection", async () => {
  const { OLD_COLLECTIONS, plannedIndexes } = await import("../scripts/indexes.js");
  await import("../models/User.js");
  await import("../models/Learning.js");
  const plan = plannedIndexes(mongoose.models);
  assert.ok(plan.length > 0);
  for (const { collection } of plan) assert.equal(OLD_COLLECTIONS.has(collection.toLowerCase()), false, collection);
  assert.ok(!plan.some((p) => p.collection === "users"));
});
