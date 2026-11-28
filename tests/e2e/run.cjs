// Startet die gebaute App (vite preview), führt den E2E-Test aus und beendet den Server sauber.
const { spawn, spawnSync } = require('node:child_process');
const http = require('node:http');
const port = 4173;
const srv = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true });
const stop = () => { try { process.kill(-srv.pid); } catch {} };
const wait = (n) => new Promise((res, rej) => {
  const tryOnce = (left) => http.get(`http://localhost:${port}/`, (r) => { r.resume(); res(); }).on('error', () => (left ? setTimeout(() => tryOnce(left - 1), 250) : rej(new Error('Server nicht erreichbar'))));
  tryOnce(n);
});
wait(40).then(() => {
  const r = spawnSync('node', ['tests/e2e/e2e.cjs', `http://localhost:${port}/`], { stdio: 'inherit' });
  stop();
  process.exit(r.status ?? 1);
}).catch((e) => { console.error(e.message); stop(); process.exit(1); });
