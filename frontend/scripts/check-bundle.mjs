// Public-page JS budget: the entry script plus every modulepreload in dist/client/index.html, gzipped.
// Lazy chunks (authenticated app, hls.js) load later and are not counted. Usage: node scripts/check-bundle.mjs [limitKB]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const dist = path.resolve(import.meta.dirname, '../dist/client');
const limitKb = Number(process.argv[2] ?? 200);
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const files = [...html.matchAll(/<(?:script[^>]*\bsrc|link[^>]*rel="modulepreload"[^>]*\bhref)="\/([^"]+\.js)"/g)].map((m) => m[1]);
if (files.length === 0) throw new Error('No scripts found in dist/client/index.html: build first');

let total = 0;
for (const file of files) {
  const kb = zlib.gzipSync(fs.readFileSync(path.join(dist, file)), { level: 9 }).length / 1024;
  total += kb;
  console.log(`${kb.toFixed(1).padStart(7)} KB  ${file}`);
}
console.log(`${total.toFixed(1).padStart(7)} KB  total (budget ${limitKb} KB gzip)`);
if (total > limitKb) {
  console.error('Public JS is over budget.');
  process.exit(1);
}
