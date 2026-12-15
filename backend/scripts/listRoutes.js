// Lists every route the API mounts and checks it against the endpoint tables in docs/backend-handoff.md.
//   node scripts/listRoutes.js            print "METHOD /path" lines
//   node scripts/listRoutes.js --diff     also report handoff endpoints that are not mounted (exit 1 if any)
// Imports server.js without listening (SERVER_AUTOSTART=false); no database connection is made.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.SERVER_AUTOSTART = "false";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { default: app } = await import("../server.js");

function walk(router, prefix, out) {
  for (const { path: p, methods, router: child } of router.listRoutes()) {
    const full = joinPath(prefix, typeof p === "string" ? p : String(p));
    if (child) walk(child, full, out);
    else for (const m of methods || []) if (m !== "_all") out.push({ method: m.toUpperCase(), path: full });
    if (!child && (methods || []).includes("_all")) out.push({ method: "ALL", path: full });
  }
  return out;
}

function joinPath(a, b) {
  const joined = `${a}/${b}`.replace(/\/+/g, "/");
  return joined.length > 1 ? joined.replace(/\/$/, "") : joined;
}

// ":id" and ":chapterId" compare equal; query strings and trailing slashes are ignored.
const normalise = (p) => joinPath("", p.replace(/\[.*?\]/g, "").split("?")[0]).replace(/:[A-Za-z_]\w*/g, ":p");

const routes = walk(app.router, "", []);
const mounted = new Set(routes.map((r) => `${r.method} ${normalise(r.path)}`));

if (!process.argv.includes("--diff")) {
  for (const r of routes) console.log(`${r.method.padEnd(7)}${r.path}`);
  console.log(`\n${routes.length} routes`);
  process.exit(0);
}

const doc = fs.readFileSync(path.join(root, "..", "docs", "backend-handoff.md"), "utf8");
const section = (title) => {
  const start = doc.indexOf(title);
  const end = doc.indexOf("\n### ", start + 1);
  return doc.slice(start, end === -1 ? doc.indexOf("\n---", start) : end);
};
const rows = (text) =>
  text
    .split("\n")
    .filter((l) => l.startsWith("|") && !/^\|\s*-/.test(l))
    .slice(1)
    .map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
const ENDPOINT = /^((?:GET|POST|PUT|PATCH|DELETE)(?:\/(?:GET|POST|PUT|PATCH|DELETE))*)\s+(\/\S*)/;
const endpoints = (cell) =>
  [...cell.matchAll(/`([^`]+)`/g)]
    .map((m) => ENDPOINT.exec(m[1]))
    .filter(Boolean)
    .flatMap(([, methods, p]) => methods.split("/").map((method) => ({ method, path: p })));

const expected = [];
for (const [prefix, cell] of rows(section("### `/api/v1`"))) {
  const mount = prefix.startsWith("`") ? `/api/v1${prefix.replace(/`/g, "")}` : "/api/v1";
  const optional = prefix === "SEO"; // served only with SERVE_V1_SEO=true
  for (const e of endpoints(cell)) expected.push({ ...e, mounts: [mount], label: `v1 ${prefix}`, optional });
}
for (const [f, mountCell, cell] of rows(section("### New features (F1–F17)"))) {
  const mounts = [...mountCell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  for (const e of endpoints(cell)) expected.push({ ...e, mounts, label: f, optional: false });
}

const missing = expected.filter(
  (e) => !e.mounts.some((m) => mounted.has(`${e.method} ${normalise(joinPath(m, e.path))}`)),
);
const oldMounts = [...section("### Old routes").matchAll(/`(\/api[^`\s]*)`/g)].map((m) => m[1]);
const missingMounts = oldMounts.filter((m) => !routes.some((r) => r.path === m || r.path.startsWith(`${m}/`)));

console.log(`${routes.length} routes mounted; ${expected.length} handoff endpoints checked; ${oldMounts.length} old mounts checked.`);
for (const e of missing) {
  console.log(`${e.optional ? "OPTIONAL" : "MISSING "} ${e.method} ${e.mounts.join(" | ")} ${e.path}  (${e.label})`);
}
for (const m of missingMounts) console.log(`MISSING  mount ${m}`);
const hard = missing.filter((e) => !e.optional).length + missingMounts.length;
console.log(hard ? `${hard} missing` : "All handoff endpoints are mounted.");
process.exit(hard ? 1 : 0);
