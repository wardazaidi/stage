/**
 * Démarre le frontend Vite (npm run index → index.html) et l’API en parallèle.
 * Usage : npm run dev:pg
 */
import { spawn } from 'node:child_process';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
function run(label, args) {
  const child = spawn('npm', args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env },
  });
  child.on('error', (err) => {
    console.error(`[${label}]`, err.message);
  });
  return child;
}

function freePort(port) {
  const child = spawn(process.execPath, [path.join(root, 'scripts', 'free-port.mjs'), String(port)], {
    cwd: root,
    stdio: 'inherit',
    shell: false,
    env: { ...process.env },
  });
  return new Promise((resolve) => {
    child.on('exit', () => resolve());
    child.on('error', () => resolve());
  });
}

await freePort(5176);
await freePort(3001);

const vite = run('vite', ['run', 'index']);
const api = run('api', ['run', 'dev', '--prefix', 'server']);

function shutdown(code = 0) {
  try {
    vite.kill();
  } catch (_) {}
  try {
    api.kill();
  } catch (_) {}
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

function onChildExit(name, code) {
  if (code !== 0 && code !== null) {
    console.error(`[dev-stack] ${name} s’est arrêté (code ${code}).`);
    shutdown(code);
  }
}

vite.on('exit', (c) => onChildExit('vite', c));
api.on('exit', (c) => onChildExit('api', c));
