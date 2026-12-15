import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

test("tests refuse a non-local MONGO_URI and never load .env", () => {
  assert.equal(process.env.DOTENV_DISABLE, "true");
  const run = (uri) =>
    execFileSync(process.execPath, ["--import", "./tests/setupGuard.js", "-e", "0"], { env: { ...process.env, MONGO_URI: uri }, stdio: "pipe" });
  assert.throws(() => run("mongodb+srv://u:p@cluster0.example.net/x"), /Refusing to run tests/);
  assert.throws(() => run("mongodb://db.example.net:27017/x"), /Refusing to run tests/);
  run("mongodb://127.0.0.1:27018/ekluvya_test");
});
