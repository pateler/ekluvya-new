// allowResponse middleware (deny-by-default replies) and the check:contract call extractor.
import assert from "node:assert/strict";
import { test } from "node:test";
import { allowResponse } from "../middleware/allowResponse.js";
import { allowParentDashboard, allowTeacherDashboard } from "../lib/portalTemplates.js";
import { extractCalls } from "../scripts/checkContract.js";

const fakeRes = () => {
  const res = { statusCode: 200, sent: null };
  res.json = (b) => { res.sent = b; return res; };
  return res;
};

test("allowResponse keeps only allow-listed fields of a success reply and passes errors through", () => {
  const res = fakeRes();
  allowResponse(allowParentDashboard, "preferences")({}, res, () => {});
  res.json({ success: true, data: { digest_enabled: true, language: "en", email: "x@y.z", phone: "9", internal: 1, quiet_hours: { start: "21:30", end: "07:30", tz: "x" } } });
  assert.deepEqual(res.sent, { success: true, data: { digest_enabled: true, language: "en", quiet_hours: { start: "21:30", end: "07:30" } } });
  const err = fakeRes();
  err.statusCode = 404;
  allowResponse(allowParentDashboard, "preferences")({}, err, () => {});
  err.json({ success: false, message: "Child not found" });
  assert.deepEqual(err.sent, { success: false, message: "Child not found" });
});

test("teacher templates drop contact data nested in student rows", () => {
  const out = allowTeacherDashboard("overview", { students: [{ id: "1", name: "Meera P", phone: "9", email: "a@b", dob: "2010", notes: ["x"], status: "on_track" }], classes: [] });
  assert.deepEqual(out.students, [{ id: "1", name: "Meera P", status: "on_track" }]);
});

test("extractCalls: generics, template constants, ternary paths paired with ternary methods", () => {
  const src = `const t = '/api/teacher';
export const a = () => api<{ x: Record<string, number> }>(\`\${t}/overview\`, { query: { class: k } });
export const b = (body, id?: string) => api<{ id: string }>(id ? \`\${t}/live/\${id}\` : \`\${t}/live\`, { method: id ? 'PUT' : 'POST', body });
export const c = (id) => api<unknown>(\`/api/parent/children/\${encodeURIComponent(id)}\`, { method: 'DELETE' });
const notACall = apiBase('/api/nope');`;
  assert.deepEqual(extractCalls(src), [
    { method: "GET", path: "/api/teacher/overview" },
    { method: "PUT", path: "/api/teacher/live/:p" },
    { method: "POST", path: "/api/teacher/live" },
    { method: "DELETE", path: "/api/parent/children/:p" },
  ]);
});
