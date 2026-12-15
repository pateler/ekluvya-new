// 429: limiters are skipped under NODE_ENV=test, so this file runs the app as "development"
// (still mock providers, still the in-memory DB) with a write limit low enough to hit.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { cookie, createUser, createVideo, startApp, v1Token } from "./helpers.js";

let ctx;
before(async () => {
  ctx = await startApp({ NODE_ENV: "development", RATE_LIMIT_WRITE_PER_MIN: "3" });
});
after(() => ctx?.stop());

test("feature writes past the per-minute limit answer 429", async () => {
  const auth = cookie(v1Token(await createUser()));
  const { videoId } = await createVideo();
  const statuses = [];
  for (let i = 0; i < 5; i += 1) {
    const res = await request(ctx.app)
      .post("/api/notes")
      .set(auth)
      .send({ video_id: videoId, timestamp_sec: i, content: `n${i}` });
    statuses.push(res.status);
  }
  assert.deepEqual(statuses.slice(0, 3), [200, 200, 200]);
  assert.equal(statuses[4], 429);
});

test("old OTP sends past the limit answer 429", async () => {
  const statuses = [];
  for (let i = 0; i < 7; i += 1) {
    statuses.push((await request(ctx.app).post("/api/auth/send-otp").send({ mobile: "9811100000" })).status);
  }
  assert.equal(statuses.at(-1), 429);
});
