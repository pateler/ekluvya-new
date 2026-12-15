import { test } from "node:test";
import assert from "node:assert/strict";
import { validateRules } from "../lib/ruleValidator.js";
import schemas from "../config/validator.js";

test("required / sometimes / types / in", () => {
  assert.equal(validateRules({ email: "a@b.co", password: "x" }, schemas.user.login), null);
  assert.match(validateRules({ password: "x" }, schemas.user.login).message, /email field is mandatory/);
  assert.match(validateRules({ email: "nope", password: "x" }, schemas.user.login).message, /valid email/);
  assert.equal(validateRules({ email: "a@b.co" }, { studio_id: "required|sometimes|mongoId" }), null);
  assert.match(validateRules({ studio_id: "123" }, { studio_id: "required|sometimes|mongoId" }).message, /not a valid mongo id/);
  assert.equal(validateRules({ d: "Web" }, { d: "required|in:Web,Android,iOS,Tv,Others" }), null);
  assert.match(validateRules({ d: "Fax" }, { d: "required|in:Web,Android" }).message, /selected d is invalid/);
  assert.match(validateRules({ n: "abc" }, { n: "required|numeric" }).message, /must be a number/);
  assert.equal(validateRules({ n: "12" }, { n: "required|numeric" }), null);
  assert.equal(validateRules({}, { opt: "string" }), null);
});

test("every rule used in config/validator.js is supported", () => {
  const walk = (o) => Object.values(o).forEach((v) => (typeof v === "string" ? validateRules({}, { f: v.replace("required", "sometimes") }) : walk(v)));
  assert.doesNotThrow(() => walk(schemas));
});
