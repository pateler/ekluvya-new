// Dev-only audit inventory (AUDIT-LEDGER.md). Lists every file of one app with size, lines, content hash,
// normalised hash (comments + whitespace stripped, for near-duplicates), first export, and who imports it.
// Static parser: import/export ... from, import(), require(), new URL(..., import.meta.url), CSS @import/url(),
// HTML src/href. Aliases: '@/' -> src/. Never reads .env*, keys or token files.
//   node scripts/auditInventory.mjs            -> writes _archive/docs/old-new-switch/audit/frontend-inventory.json
// The backend script (backend/scripts/auditInventory.js) imports inventory() from here and writes the ledger.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', 'test-results', 'playwright-report', '.local-mongo', '.git', '.vite']);
const SKIP_FILE = /^(\.env(\..*)?|private_key\.pem|\.local-dev-tokens\.json)$/;
const CODE = /\.(m?[jt]sx?|cjs|mts|cts)$/;
const TEXT = /\.(m?[jt]sx?|cjs|json|md|css|html|txt|ya?ml|svg|xml|sh|ps1|cjs|example)$|^[^.]+$|^\.[a-z]+rc$/i;
const EXTS = ['', '.ts', '.tsx', '.js', '.mjs', '.cjs', '.jsx', '.json', '.css', '/index.ts', '/index.tsx', '/index.js', '/index.mjs'];

export function walk(root, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) out.push(...walk(root, r));
    } else if (!SKIP_FILE.test(e.name)) out.push(r);
  }
  return out;
}

const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

/** Module specifiers referenced by one file. */
export function specifiers(file, src) {
  const out = new Set();
  const add = (s) => s && out.add(s);
  if (CODE.test(file)) {
    const s = stripComments(src);
    for (const m of s.matchAll(/(?:import|export)\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"]+)['"]/g)) add(m[1]);
    for (const m of s.matchAll(/(?:import|require)\s*\(\s*['"`]([^'"`$]+)['"`]\s*\)/g)) add(m[1]);
    for (const m of s.matchAll(/new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url/g)) add(m[1]);
    // path.join(root|dir|__dirname, 'x', 'y.js') style script/entry references
    for (const m of s.matchAll(/path\.(?:join|resolve)\([^)]*?['"]((?:\.{1,2}\/)?[\w./-]+\.(?:m?[jt]sx?|json|css|html))['"]/g)) add(`./${m[1].replace(/^\.\//, '')}`);
  } else if (/\.css$/.test(file)) {
    for (const m of src.matchAll(/@import\s+(?:url\()?['"]?([^'")\s;]+)/g)) add(m[1]);
    for (const m of src.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) if (!/^(data:|https?:|#)/.test(m[1])) add(m[1]);
  } else if (/\.html$/.test(file)) {
    for (const m of src.matchAll(/(?:src|href)=["']([^"'#?]+)["']/g)) if (!/^(https?:|mailto:|data:)/.test(m[1])) add(m[1]);
  }
  return [...out];
}

function resolveSpec(fromRel, spec, files, { alias = {}, publicDir } = {}) {
  let base;
  for (const [a, target] of Object.entries(alias)) if (spec === a || spec.startsWith(`${a}/`)) base = target + spec.slice(a.length);
  if (!base) {
    if (spec.startsWith('/')) base = publicDir && files.has(`${publicDir}${spec}`) ? `${publicDir}${spec}` : spec.slice(1);
    else if (spec.startsWith('.')) base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
    else return null; // package
  }
  base = base.replace(/\.js$/, (m) => (files.has(base) ? m : '')); // TS ESM: './x.js' may mean './x.ts'
  for (const ext of EXTS) if (files.has(base + ext)) return base + ext;
  for (const ext of EXTS) if (files.has(`${base}.js${ext}`)) return `${base}.js${ext}`;
  return null;
}

const firstExport = (src) => {
  const m = src.match(/export\s+(default\s+)?(?:async\s+)?(?:function\*?|const|let|class|interface|type|enum)\s+([\w$]+)/);
  if (m) return `${m[1] ? 'default ' : ''}${m[2]}`;
  if (/export\s+default\b/.test(src)) return 'default';
  if (/module\.exports/.test(src)) return 'module.exports';
  return '';
};

/** Inventory rows for one app root. Paths are relative to the repo root (prefix, e.g. "frontend/"). */
export function inventory(root, prefix, opts = {}) {
  const rels = walk(root).sort();
  const files = new Set(rels);
  const rows = new Map();
  const packages = new Map();
  for (const rel of rels) {
    const abs = path.join(root, rel);
    const buf = fs.readFileSync(abs);
    const isText = TEXT.test(path.basename(rel)) && !buf.subarray(0, 4000).includes(0);
    const src = isText ? buf.toString('utf8') : '';
    const norm = isText ? stripComments(src).replace(/\s+/g, '') : '';
    rows.set(rel, {
      path: prefix + rel,
      size: buf.length,
      lines: isText ? src.split('\n').length : 0,
      hash: crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12),
      normHash: norm ? crypto.createHash('sha1').update(norm).digest('hex').slice(0, 12) : '',
      export: isText ? firstExport(src) : '',
      imports: [],
      importedBy: [],
      unresolved: [],
    });
    if (!isText) continue;
    for (const spec of specifiers(rel, src)) {
      const target = resolveSpec(rel, spec, files, opts);
      if (target && target !== rel) rows.get(rel).imports.push(target);
      else if (!target && (spec.startsWith('.') || spec.startsWith('@/'))) rows.get(rel).unresolved.push(spec);
      else if (!target && !spec.startsWith('/')) {
        const pkg = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
        if (!pkg.startsWith('node:')) packages.set(pkg, (packages.get(pkg) || 0) + 1);
      }
    }
  }
  for (const [rel, row] of rows) for (const t of row.imports) rows.get(t)?.importedBy.push(rel);
  // package.json scripts and html entries count as importers ("pkg:script" / "entry").
  const pkgPath = path.join(root, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    for (const [name, cmd] of Object.entries(pkg.scripts || {})) {
      for (const m of String(cmd).matchAll(/(?:^|\s)((?:\.\/)?[\w./-]+\.(?:m?[jt]sx?|cjs))/g)) {
        const t = resolveSpec('package.json', `./${m[1].replace(/^\.\//, '')}`, files, opts);
        if (t) rows.get(t).importedBy.push(`pkg:${name}`);
      }
    }
    if (pkg.main && rows.has(pkg.main)) rows.get(pkg.main).importedBy.push('pkg:main');
  }
  return { rows: [...rows.values()].map((r) => ({ ...r, imports: r.imports.map((i) => prefix + i), importedBy: r.importedBy.map((i) => (i.includes(':') ? i : prefix + i)) })), packages: Object.fromEntries([...packages].sort()) };
}

export const AUDIT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../_archive/docs/old-new-switch/audit');

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const inv = inventory(root, 'frontend/', { alias: { '@': 'src' }, publicDir: 'public' });
  fs.mkdirSync(AUDIT_DIR, { recursive: true });
  fs.writeFileSync(path.join(AUDIT_DIR, 'frontend-inventory.json'), JSON.stringify(inv, null, 1));
  console.log(`frontend: ${inv.rows.length} files, ${Object.keys(inv.packages).length} packages imported`);
}
