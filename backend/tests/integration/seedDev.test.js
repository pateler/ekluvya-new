// P7/P8: the dev seed produces a catalogue the old /api/home endpoints serve, and every demo role can sign in.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { TEST_OTP, bearer, startApp } from "./helpers.js";

const PHONES = ["9000000001", "9000000002", "9000000003", "9000000004", "9000000005"];
let ctx;
let DEMO;

before(async () => {
  ctx = await startApp();
  const seed = await import("../../scripts/seedDev.js");
  DEMO = seed.DEMO;
  await seed.seedDev();
  await seed.seedDev(); // idempotent
});
after(() => ctx?.stop());

const get = (path, query) => request(ctx.app).get(path).query(query ?? {});
const body = (res) => res.body.response ?? res.body;

describe("dev seed catalogue", () => {
  test("track → class → subject → chapter → three providers with episodes", async () => {
    const home = body(await get("/api/home/get-home-data", { limit: 10 }));
    const school = home.data.find((s) => s.title === "School");
    assert.ok(school, "School stream collection");
    const courseId = String(DEMO.course);
    assert.ok(JSON.stringify(school).includes("IIT JEE Foundation"));

    const classes = body(await get("/api/home/classes", { courseId, page: 1, limit: 50 })).data;
    assert.deepEqual(classes.map((c) => c.title), ["8"]);
    const subjects = body(await get("/api/home/subjects", { courseId, classId: String(DEMO.class8), page: 1, limit: 50 })).data;
    assert.deepEqual(subjects.map((s) => s.title), ["Maths"]);
    const { chapterList } = body(
      await get("/api/home/all/chapterlist", { courseId, classId: String(DEMO.class8), subjectId: String(DEMO.maths) }),
    );
    assert.deepEqual(chapterList.map((c) => c.title), ["Mathematical Tools"]);

    const channels = body(
      await get("/api/home/channel-list", {
        courseId,
        classId: String(DEMO.class8),
        subjectId: String(DEMO.maths),
        chapterId: String(DEMO.chapter),
        limit: 10,
        inside_limit: 12,
        page: 1,
      }),
    ).data;
    assert.deepEqual(channels.map((c) => c.title).sort(), ["AhaGuru", "Ekluvya", "Tutorix"]);
    for (const c of channels) {
      assert.equal(c.data.length, 3);
      assert.equal(c.data[0].is_free_preview, true);
      assert.equal(c.data[1].is_locked, true);
    }
  });
});

describe("dev seed logins (old OTP + Bearer)", () => {
  const login = async (i) => {
    const mobile = PHONES[i];
    assert.equal((await request(ctx.app).post("/api/auth/send-otp").send({ mobile })).status, 200);
    return request(ctx.app).post("/api/auth/verify-otp").send({ mobile, otp: TEST_OTP, deviceId: `seed-${i}`, deviceName: "test" });
  };

  test("the seeded student signs in with the test OTP and keeps the seeded account", async () => {
    const res = await login(0);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.isNewUser, false);
    assert.equal((await request(ctx.app).get("/api/auth/profile").set(bearer(res.body.token))).status, 200);
  });

  // The old site's rule: the test OTP signs in students only; other roles need the real OTP.
  for (const [i, role] of [[1, "parent"], [2, "teacher"], [3, "school_admin"], [4, "admin"]]) {
    test(`a seeded ${role} cannot use the test OTP`, async () => {
      assert.equal((await login(i)).status, 400);
    });
  }
});
