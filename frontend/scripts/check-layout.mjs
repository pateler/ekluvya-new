// npm run check:layout: one common frame, by construction.
//  a. every route is a child of <Route element={<AppFrame />}>   b. no header/sidebar/footer outside src/layouts
//  c. the frame has <header>, <nav aria-label="Main">, <footer>   d. no "Start Free Trial"
//  e. the expanded sidebar uses the full horizontal logo; then the per-route landmark test
//  f. the student's My Learning group has its 7 children and is absent for other roles (src/routes/myLearningNav.test.tsx).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) walk(rel);
    else if (/\.(tsx?|html)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) files.push(rel);
  }
};
walk('src');
walk('server');
const problems = [];

// a. one <Routes>, and its only direct child is the AppFrame layout route
const app = read('src/App.tsx');
if ((app.match(/<Routes>/g) ?? []).length !== 1) problems.push('src/App.tsx: expected exactly one <Routes>');
if (!/<Routes>\s*(?:\{\/\*[\s\S]*?\*\/\}\s*)?<Route element=\{<AppFrame \/>\}>/.test(app) || !/<\/Route>\s*<\/Routes>/.test(app))
  problems.push('src/App.tsx: routes must all be children of <Route element={<AppFrame />}>');

for (const rel of files) {
  const text = read(rel);
  if (rel !== 'src/App.tsx' && /<Routes[\s>]/.test(text)) problems.push(`${rel}: declares its own <Routes> (outside the frame table)`);
  // b. frame parts only in src/layouts
  if (!rel.startsWith('src/layouts/') && rel.endsWith('.tsx')) {
    if (/<(header|footer)[\s>]/.test(text)) problems.push(`${rel}: renders its own <header>/<footer>`);
    if (/<main[\s>]/.test(text)) problems.push(`${rel}: renders its own <main>`);
    if (/from ['"][^'"]*(AppHeader|AppFooter|AppFrame|Sidebar|Navbar|\/Header|\/Footer)['"]/.test(text) && rel !== 'src/App.tsx')
      problems.push(`${rel}: imports a frame part`);
    if (/<(Header|Sidebar|Navbar|Footer|AppHeader|AppFooter)[\s/>]/.test(text)) problems.push(`${rel}: renders its own header/sidebar/footer`);
  }
  // d. no trial buttons
  if (/Start (7-Day )?Free Trial/i.test(text)) problems.push(`${rel}: contains "Start Free Trial"`);
}

// c + e
const layouts = files.filter((f) => f.startsWith('src/layouts/')).map(read).join('\n');
for (const [what, re] of [['<header>', /<header[\s>]/], ['<nav aria-label="Main">', /label="Main"/], ['<footer>', /<footer[\s>]/]])
  if (!re.test(layouts)) problems.push(`src/layouts: frame lacks ${what}`);
const frame = read('src/layouts/AppFrame.tsx');
for (const part of ['<Sidebar', '<AppHeader', '<AppFooter', '<main', '<Outlet'])
  if (!frame.includes(part)) problems.push(`AppFrame.tsx: does not render ${part}`);
if (!read('src/layouts/Sidebar.tsx').includes('variant="horizontal"')) problems.push('Sidebar.tsx: full horizontal Logo missing');

for (const p of problems) console.error(`✖ ${p}`);
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^npm_/i.test(k)));
const routes = spawnSync(process.execPath, [path.join(root, 'node_modules/vitest/vitest.mjs'), 'run', 'src/routes/frame.test.tsx', 'src/routes/myLearningNav.test.tsx'], {
  cwd: root,
  encoding: 'utf8',
  env: cleanEnv,
});
process.stdout.write(routes.stdout.split('\n').filter((l) => /Test Files|Tests |FAIL|×|Error|expected/.test(l)).slice(0, 60).join('\n') + '\n');
if (problems.length || routes.status !== 0) {
  console.error(`check:layout failed (${problems.length} static problem(s)${routes.status !== 0 ? ', route frame test failed' : ''})`);
  process.exit(1);
}
console.log('check:layout passed');
