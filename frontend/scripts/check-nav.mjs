// npm run check:nav (audit phase 3): src/layouts/navConfig.ts is the ONLY navigation definition.
//  a. the old menu files (layouts/nav.ts, components/shell/roleNav.ts) are gone and nothing imports them
//  b. no other source file declares a menu (an object literal with to + label + icon)
//  c. the frame parts (Sidebar, AppFrame, CommandPalette, MlKit) read navConfig
//  d. the pages that replaced removed entries still link them: Progress -> continue watching,
//     Courses + Study Planner -> learning path
//  e. src/routes/navConfig.test.tsx + myLearningNav.test.tsx: per-role duplicates, real targets, exact student menu,
//     bottom tab bar, redirects of the removed entries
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
    else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) files.push(rel);
  }
};
walk('src');
const problems = [];
const CONFIG = 'src/layouts/navConfig.ts';

if (!fs.existsSync(path.join(root, CONFIG))) problems.push(`${CONFIG} is missing`);
for (const old of ['src/layouts/nav.ts', 'src/components/shell/roleNav.ts'])
  if (fs.existsSync(path.join(root, old))) problems.push(`${old}: old menu file still present`);

const MENU_ITEM = /\{\s*to:\s*['"`][^'"`]+['"`]\s*,\s*label:[^{}]*?\bicon:\s*[A-Z]\w*/;
for (const rel of files) {
  const text = read(rel);
  if (/from ['"][^'"]*\/(layouts\/nav|roleNav)['"]/.test(text)) problems.push(`${rel}: imports a removed menu file`);
  if (rel !== CONFIG && MENU_ITEM.test(text)) problems.push(`${rel}: declares menu items (move them to ${CONFIG})`);
}

for (const rel of ['src/layouts/Sidebar.tsx', 'src/components/shell/CommandPalette.tsx', 'src/components/my-learning/MlKit.tsx'])
  if (!/from ['"](\.\/|@\/layouts\/)navConfig['"]/.test(read(rel))) problems.push(`${rel}: does not read navConfig`);

const linked = [
  ['src/pages/my-learning/ProgressPages.tsx', '/continue-watching/all'],
  ['src/pages/app/CoursesExplorerPage.tsx', '/app/learning-path'],
  ['src/pages/my-learning/PlannerPages.tsx', '/app/learning-path'],
];
for (const [rel, href] of linked) if (!read(rel).includes(`to="${href}"`)) problems.push(`${rel}: no link to ${href}`);

for (const p of problems) console.error(`✖ ${p}`);
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^npm_/i.test(k)));
const run = spawnSync(process.execPath, [path.join(root, 'node_modules/vitest/vitest.mjs'), 'run', 'src/routes/navConfig.test.tsx', 'src/routes/myLearningNav.test.tsx'], {
  cwd: root,
  encoding: 'utf8',
  env: cleanEnv,
});
process.stdout.write(`${run.stdout}`.split('\n').filter((l) => /Test Files|Tests |FAIL|×|Error|expected/.test(l)).slice(0, 60).join('\n') + '\n');
if (problems.length || run.status !== 0) {
  console.error(`check:nav failed (${problems.length} static problem(s)${run.status !== 0 ? ', nav tests failed' : ''})`);
  process.exit(1);
}
console.log('check:nav passed');
