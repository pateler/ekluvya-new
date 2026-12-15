/**
 * Contract suite setup: the real backend on an in-memory MongoDB (loopback only, S1) with every provider
 * mocked (S2), seeded with scripts/seedDev.js. Client API functions then run against it unchanged.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { TestProject } from 'vitest/node';

export const APP_ORIGIN = 'http://app.ekluvya.test';
// The sibling backend/ checkout (override with BACKEND_DIR). Spawned as a process, never imported.
const BACKEND_DIR = path.resolve(process.env.BACKEND_DIR ?? path.join(import.meta.dirname, '../../backend'));

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const srv = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as net.AddressInfo;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });

let mongod: MongoMemoryServer | undefined;
let backend: ChildProcess | undefined;

export async function setup(project: TestProject) {
  mongod = await MongoMemoryServer.create({ instance: { ip: '127.0.0.1' } });
  const uri = mongod.getUri('ekluvya_contract');
  const port = await freePort();
  const secret = () => crypto.randomBytes(32).toString('hex');
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    DOTENV_DISABLE: 'true',
    PORT: String(port),
    MONGO_URI: uri,
    JWT_SECRET: secret(),
    JWT_ACCESS_SECRET: secret(),
    JWT_REFRESH_SECRET: secret(),
    RAZORPAY_WEBHOOK_SECRET: secret(),
    PROVIDERS_MODE: 'mock',
    ALLOWED_ORIGINS: APP_ORIGIN,
    STORAGE_MODE: 'local',
    E2E_TEST_USERS: '9000000001,9000000002,9000000003,9000000004,9000000005,9000000066,9000000077',
    // Uploaded test PDFs go to a temp dir, not the backend's uploads-private/.
    LOCAL_PRIVATE_DIR: path.join(os.tmpdir(), `ek-contract-${process.pid}`),
    LOCAL_UPLOAD_DIR: path.join(os.tmpdir(), `ek-contract-uploads-${process.pid}`),
    REMINDER_WORKER_ENABLED: 'false',
    WEEKLY_DIGEST_WORKER_ENABLED: 'false',
  };
  // Async on purpose: a sync child blocks this event loop, the in-memory mongod's log pipe fills and both stall.
  await new Promise<void>((resolve, reject) => {
    let out = '';
    const seed = spawn(process.execPath, ['scripts/seedDev.js', '--uri', uri], { cwd: BACKEND_DIR, env, stdio: ['ignore', 'pipe', 'pipe'] });
    seed.stdout?.on('data', (d: Buffer) => (out += d.toString()));
    seed.stderr?.on('data', (d: Buffer) => (out += d.toString()));
    seed.on('error', reject);
    seed.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`seed:dev failed (${code}):\n${out}`))));
  });
  backend = spawn(process.execPath, ['server.js'], { cwd: BACKEND_DIR, env, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  backend.stderr?.on('data', (d: Buffer) => (stderr = (stderr + d.toString()).slice(-4000)));

  const origin = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i += 1) {
    const ready = await fetch(`${origin}/api/ready`).then((r) => r.ok, () => false);
    if (ready) break;
    if (i > 120 || backend.exitCode !== null) throw new Error(`backend did not become ready:\n${stderr}`);
    await new Promise((r) => setTimeout(r, 250));
  }
  project.provide('backendOrigin', origin);
}

export async function teardown() {
  backend?.kill();
  await mongod?.stop();
}

declare module 'vitest' {
  export interface ProvidedContext {
    backendOrigin: string;
  }
}
