// Runs Vitest without the npm_* variables npm injects: they break Vitest 5's worker startup on Windows
// ("failed to find the runner" / "Cannot read properties of undefined (reading 'config')").
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^npm_/i.test(k)));
const r = spawnSync(process.execPath, [path.join(root, 'node_modules/vitest/vitest.mjs'), ...process.argv.slice(2)], { cwd: root, env, stdio: 'inherit' });
process.exit(r.status ?? 1);
