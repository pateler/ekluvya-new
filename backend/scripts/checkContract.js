// npm run check:contract — dev-only. Reads the frontend's parent and teacher API modules AS TEXT (FRONTEND_DIR,
// default ../frontend), extracts every `api(...)` call (method + path) and checks that the backend mounts it.
// Never imported at runtime. Imports server.js without listening (SERVER_AUTOSTART=false) and with env files
// disabled (DOTENV_DISABLE=true), so no database connection is made and no secret is read.
//
// Modules: src/api/parent.ts and src/api/teacher.ts (every call), src/api/roles.ts (calls under /api/parent and
// /api/teacher only). Exit 1 with a list of mismatches; exit 0 when every call is mounted.
// MIGRATION-NOTE (audit 2026-12-14): widened. Every other src/api/*.ts module is checked too (all calls), and every
// literal fetch('/api…') in src/**/*.{ts,tsx} outside tests, because pages kept calling the dropped /api/v1 backend.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const frontend = path.resolve(root, process.env.FRONTEND_DIR || "../frontend");
const MODULES = [
  { file: "src/api/parent.ts", keep: () => true },
  { file: "src/api/teacher.ts", keep: () => true },
  { file: "src/api/roles.ts", keep: (p) => p.startsWith("/api/parent") || p.startsWith("/api/teacher") },
  { file: "src/api/myLearning.ts", keep: () => true },
  { file: "src/api/planner.ts", keep: () => true },
];
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

/** Text of the balanced (...) starting at src[i] === "(", skipping strings and template literals. */
function balanced(src, i) {
  let depth = 0;
  for (let j = i; j < src.length; j += 1) {
    const ch = src[j];
    if (ch === "'" || ch === '"') {
      j = src.indexOf(ch, j + 1);
      continue;
    }
    if (ch === "`") {
      j += 1;
      while (j < src.length && src[j] !== "`") {
        if (src[j] === "\\") j += 1;
        else if (src[j] === "$" && src[j + 1] === "{") j = balancedBrace(src, j + 1);
        j += 1;
      }
      continue;
    }
    if (ch === "(") depth += 1;
    if (ch === ")" && --depth === 0) return src.slice(i + 1, j);
  }
  throw new Error(`unbalanced call at offset ${i}`);
}
function balancedBrace(src, i) {
  let depth = 0;
  for (let j = i; j < src.length; j += 1) {
    if (src[j] === "{") depth += 1;
    if (src[j] === "}" && --depth === 0) return j;
  }
  return src.length;
}

/** Splits the top-level arguments of a call. */
function args(text) {
  const out = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let j = 0; j < text.length; j += 1) {
    const ch = text[j];
    if (quote) {
      if (ch === "\\") j += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") quote = ch;
    else if ("([{".includes(ch)) depth += 1;
    else if (")]}".includes(ch)) depth -= 1;
    else if (ch === "," && depth === 0) {
      out.push(text.slice(start, j));
      start = j + 1;
    }
  }
  out.push(text.slice(start));
  return out.map((a) => a.trim());
}

/** Every path literal in an argument: '...' or `...${x}...` with ${t}-style constants resolved and params as :p. */
function paths(arg, consts) {
  const found = [];
  for (const m of arg.matchAll(/'([^']*)'|"([^"]*)"|`((?:[^`\\]|\\.)*)`/g)) {
    let p = m[1] ?? m[2] ?? m[3];
    p = p.replace(/\$\{\s*([A-Za-z_]\w*)\s*\}/g, (all, name) => (consts.has(name) ? consts.get(name) : all));
    p = p.replace(/\$\{[^}]*\}/g, ":p");
    if (p.startsWith("/api")) found.push(p.split("?")[0]);
  }
  return found;
}

/** fetch('/api/…', { method }) literals (raw fetch outside the api() helper). A leading ${BASE} prefix is ignored. */
export function extractFetches(src) {
  const consts = new Map([...src.matchAll(/const\s+([A-Za-z_]\w*)\s*=\s*'(\/api[^']*)'/g)].map((m) => [m[1], m[2]]));
  const calls = [];
  for (const m of src.matchAll(/\bfetch\s*\(/g)) {
    const [first, ...rest] = args(balanced(src, m.index + m[0].length - 1));
    const ps = paths(first.replace(/^`\$\{[^}]*\}(?=\/api)/, "`"), consts);
    const method = rest.join(",").match(/method:\s*'(GET|POST|PUT|PATCH|DELETE)'/)?.[1] ?? "GET";
    for (const p of ps) calls.push({ method, path: p });
  }
  return calls;
}

const walkFiles = (dir) =>
  fs.existsSync(dir)
    ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return e.name === "fixtures" ? [] : walkFiles(p);
        return /\.(ts|tsx)$/.test(e.name) && !/\.(test|spec)\./.test(e.name) ? [p] : [];
      })
    : [];

export function extractCalls(src) {
  const consts = new Map([...src.matchAll(/const\s+([A-Za-z_]\w*)\s*=\s*'(\/api[^']*)'/g)].map((m) => [m[1], m[2]]));
  const calls = [];
  for (const m of src.matchAll(/\bapi\s*(<)?/g)) {
    let i = m.index + m[0].length;
    if (m[1]) {
      // skip the generic argument: count < and > but not the > of =>
      let depth = 1;
      for (; i < src.length && depth > 0; i += 1) {
        if (src[i] === "<") depth += 1;
        if (src[i] === ">" && src[i - 1] !== "=") depth -= 1;
      }
    }
    while (/\s/.test(src[i] ?? "")) i += 1;
    if (src[i] !== "(") continue;
    const [first, ...rest] = args(balanced(src, i));
    const ps = paths(first, consts);
    if (!ps.length) continue;
    const methods = [...rest.join(",").matchAll(/'(GET|POST|PUT|PATCH|DELETE)'/g)].map((x) => x[1]);
    // `id ? A : B` paths pair with `id ? 'PUT' : 'POST'` methods in order; otherwise one method (or GET) for all.
    ps.forEach((p, k) => calls.push({ method: methods.length === ps.length ? methods[k] : (methods[0] ?? "GET"), path: p }));
  }
  return calls;
}

function walk(router, prefix, out) {
  for (const { path: p, methods, router: child } of router.listRoutes()) {
    const full = `${prefix}/${typeof p === "string" ? p : String(p)}`.replace(/\/+/g, "/").replace(/(.)\/$/, "$1");
    if (child) walk(child, full, out);
    else for (const method of methods || []) out.push({ method: method.toUpperCase(), path: full });
  }
  return out;
}
const normalise = (p) => p.replace(/:[A-Za-z_]\w*/g, ":p").replace(/\/+$/, "");

async function main() {
  process.env.SERVER_AUTOSTART = "false";
  process.env.DOTENV_DISABLE = "true";
  const { default: app } = await import("../server.js");
  const mounted = walk(app.router, "", []);
  const table = new Set(mounted.flatMap((r) => (r.method === "_ALL" ? METHODS : [r.method]).map((m) => `${m} ${normalise(r.path)}`)));
  const problems = [];
  let checked = 0;
  const listed = new Set(MODULES.map((m) => m.file));
  const others = walkFiles(path.join(frontend, "src/api"))
    .map((f) => path.relative(frontend, f).replace(/\\/g, "/"))
    .filter((f) => !listed.has(f) && f.endsWith(".ts"))
    .map((file) => ({ file, keep: () => true }));
  for (const { file, keep } of [...MODULES, ...others]) {
    const full = path.join(frontend, file);
    if (!fs.existsSync(full)) {
      problems.push(`missing frontend module ${file} (FRONTEND_DIR=${frontend})`);
      continue;
    }
    for (const call of extractCalls(fs.readFileSync(full, "utf8")).filter((c) => keep(c.path))) {
      checked += 1;
      if (!table.has(`${call.method} ${normalise(call.path)}`)) problems.push(`${call.method} ${call.path}  (${file})`);
    }
  }
  for (const full of walkFiles(path.join(frontend, "src"))) {
    const file = path.relative(frontend, full).replace(/\\/g, "/");
    for (const call of extractFetches(fs.readFileSync(full, "utf8"))) {
      checked += 1;
      if (!table.has(`${call.method} ${normalise(call.path)}`)) problems.push(`${call.method} ${call.path}  (${file}, raw fetch)`);
    }
  }
  console.log(`check:contract: ${checked} frontend calls checked against ${mounted.length} mounted routes`);
  if (problems.length) {
    console.log(`MISMATCHES (${problems.length}):`);
    for (const p of problems) console.log(`  ${p}`);
    process.exit(1);
  }
  console.log("OK: every frontend API call (api() modules and raw fetch) is mounted");
  process.exit(0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
