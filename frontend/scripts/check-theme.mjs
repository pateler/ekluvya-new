// npm run check:theme: fails on anything that would break the single theme.
//  1. MUI / emotion / styled-components imports   2. hex/rgb/hsl colours outside src/styles/tokens.css
//  3. a font-family other than Poppins             4. a known route without the ThemeToggle or the real Logo
//  5. brand: logo files used outside components/brand/Logo.tsx; index.html missing favicon/manifest/og/twitter tags
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(tsx?|css|html)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) files.push(p);
  }
};
walk(path.join(root, 'src'));
walk(path.join(root, 'server'));

const problems = [];
for (const file of files) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const text = fs.readFileSync(file, 'utf8');
  if (/from ['"](@mui\/|@emotion\/|styled-components)/.test(text)) problems.push(`${rel}: imports MUI/emotion/styled-components`);
  if (rel !== 'src/styles/tokens.css') {
    const colours = text.match(/#[0-9a-fA-F]{3,8}\b(?![\w-])|\b(?:rgba?|hsla?)\(\s*\d/g) ?? [];
    // hex inside URLs/anchors (#main, #resources) are not colours: only 3/4/6/8-digit hex values count
    const real = colours.filter((c) => !c.startsWith('#') || /^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(c));
    if (real.length) problems.push(`${rel}: colour literal(s) ${[...new Set(real)].slice(0, 4).join(', ')}`);
  }
  for (const m of text.matchAll(/font-family\s*:\s*([^;}]+)|fontFamily\s*:\s*['"`]([^'"`]+)/g)) {
    const value = (m[1] ?? m[2]).trim().replace(/^['"]/, '');
    if (!/^(Poppins|var\(--font|inherit)/i.test(value)) problems.push(`${rel}: font-family ${value}`);
  }
}
// Brand: logo files only through components/brand/Logo.tsx (absolute https URLs in JSON-LD/meta are fine).
for (const file of files) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  if (rel === 'src/components/brand/Logo.tsx') continue;
  const text = fs.readFileSync(file, 'utf8');
  if (/['"`(]\/(?:images\/ekluvya-logo|brand\/ekluvya-mark|brand\/icon-|images\/ekluvya_logo)/.test(text)) problems.push(`${rel}: references a logo file directly (use <Logo>)`);
}
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const [what, re] of [
  ['favicon', /rel="icon"/],
  ['apple-touch-icon', /rel="apple-touch-icon"/],
  ['manifest', /rel="manifest"/],
  ['og:image', /property="og:image"/],
  ['twitter:image', /name="twitter:image"/],
]) if (!re.test(indexHtml)) problems.push(`index.html: missing ${what}`);
const html = indexHtml.replace(/<meta name="theme-color"[^>]*>/g, '');
if (/#[0-9a-fA-F]{6}\b/.test(html)) problems.push('index.html: colour literal outside the theme-color meta tags');

for (const p of problems) console.error(`✖ ${p}`);
// npm injects npm_* variables that break Vitest 5's worker startup on Windows ("failed to find the runner" /
// "reading 'config'"); run the route test with them removed.
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^npm_/i.test(k)));
const routes = spawnSync(process.execPath, [path.join(root, 'node_modules/vitest/vitest.mjs'), 'run', 'src/routes/themeToggle.test.tsx'], {
  cwd: root,
  encoding: 'utf8',
  env: cleanEnv,
});
process.stdout.write(routes.stdout.split('\n').filter((l) => /Test Files|Tests |FAIL|×/.test(l)).join('\n') + '\n');
if (problems.length || routes.status !== 0) {
  console.error(`check:theme failed (${problems.length} static problem(s)${routes.status !== 0 ? ', route toggle test failed' : ''})`);
  process.exit(1);
}
console.log('check:theme passed');
