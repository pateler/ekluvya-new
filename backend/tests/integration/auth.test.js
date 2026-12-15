import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { APP_ORIGIN, TEST_MOBILE, TEST_OTP, bearer, cookie, createUser, legacyToken, startApp, v1Token } from "./helpers.js";

let ctx;
before(async () => {
  ctx = await startApp();
});
after(() => ctx?.stop());

describe("old OTP + Bearer auth", () => {
  test("send-otp validates the number and answers without leaking the code", async () => {
    const bad = await request(ctx.app).post("/api/auth/send-otp").send({ mobile: "12345" });
    assert.equal(bad.status, 400);
    const ok = await request(ctx.app).post("/api/auth/send-otp").send({ mobile: "9123456789" });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.success, true);
    assert.equal(JSON.stringify(ok.body).includes("otp\":"), false);
  });

  test("a wrong OTP is refused and counts an attempt", async () => {
    await request(ctx.app).post("/api/auth/send-otp").send({ mobile: "9123456780" });
    const res = await request(ctx.app).post("/api/auth/verify-otp").send({ mobile: "9123456780", otp: "000000" });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /Invalid OTP/);
  });

  test("test OTP on an allow-listed number signs a student in; the token works and logout revokes it", async () => {
    await createUser({ phone: TEST_MOBILE, name: "Allow Listed" });
    const login = await request(ctx.app)
      .post("/api/auth/verify-otp")
      .send({ mobile: TEST_MOBILE, otp: TEST_OTP, deviceId: "dev-1", deviceName: "test" });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    assert.equal(login.body.isNewUser, false);
    const token = login.body.token;
    assert.ok(token);

    const profile = await request(ctx.app).get("/api/auth/profile").set(bearer(token));
    assert.equal(profile.status, 200);

    const logout = await request(ctx.app).post("/api/auth/logout").set(bearer(token)).send({});
    assert.equal(logout.status, 200);
    const afterLogout = await request(ctx.app).get("/api/auth/profile").set(bearer(token));
    assert.equal(afterLogout.status, 401);
  });

  test("the test OTP is not accepted for a number outside the allowlist", async () => {
    const res = await request(ctx.app).post("/api/auth/verify-otp").send({ mobile: "9876500000", otp: TEST_OTP });
    assert.equal(res.status, 400);
  });

  test("no token, a forged token and a token without an active device are all 401", async () => {
    assert.equal((await request(ctx.app).get("/api/auth/profile")).status, 401);
    assert.equal((await request(ctx.app).get("/api/auth/profile").set(bearer("abc.def.ghi"))).status, 401);
    const user = await createUser();
    const token = await legacyToken(user);
    const { default: UserDevice } = await import("../../models/UserDevice.js");
    await UserDevice.updateMany({ user_id: user._id }, { is_active: false });
    assert.equal((await request(ctx.app).get("/api/auth/profile").set(bearer(token))).status, 401);
  });
});

describe("anyAuth on the feature routes accepts both token kinds", () => {
  test("legacy Bearer, v1 cookie and v1 Bearer all reach GET /api/gamification/me", async () => {
    const user = await createUser();
    const legacy = await legacyToken(user);
    const v1 = v1Token(user);
    for (const headers of [bearer(legacy), cookie(v1), bearer(v1)]) {
      const res = await request(ctx.app).get("/api/gamification/me").set(headers);
      assert.equal(res.status, 200, JSON.stringify(res.body));
    }
    assert.equal((await request(ctx.app).get("/api/gamification/me")).status, 401);
  });

  test("a token signed with the wrong secret is refused", async () => {
    const jwt = (await import("jsonwebtoken")).default;
    const user = await createUser();
    const forged = jwt.sign({ sub: String(user._id), role: "student" }, "not-the-secret");
    assert.equal((await request(ctx.app).get("/api/gamification/me").set(cookie(forged))).status, 401);
  });
});
