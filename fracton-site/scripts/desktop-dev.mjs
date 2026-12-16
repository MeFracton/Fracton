import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const astroCli = path.join(projectRoot, 'node_modules/astro/bin/astro.mjs');
const tauriCli = path.join(projectRoot, 'node_modules/@tauri-apps/cli/tauri.js');
const defaultUrl = 'http://127.0.0.1:4322';
const candidates = [defaultUrl, 'http://localhost:4322', 'http://127.0.0.1:4321', 'http://localhost:4321'];
let astro;
let tauri;
let stopping = false;

// Probe the app route so an unrelated service on these ports never opens in the window. Checks IPv4 and IPv6.
async function inspectServer(url) {
 try {
  const response = await fetch(`${url}/substances/`, { signal: AbortSignal.timeout(4000) });
  const html = await response.text();
  return { url, reachable: true, fracton: response.ok && html.includes('data-desktop-v2-root') };
 } catch {
  return { url, reachable: false, fracton: false };
 }
}

function launch(cli, args, extraEnvironment = {}) {
 return spawn(process.execPath, [cli, ...args], {
  cwd: projectRoot,
  env: { ...process.env, ...extraEnvironment },
  stdio: 'inherit',
 });
}

function stop() {
 stopping = true;
 tauri?.kill();
 astro?.kill();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);

async function main() {
 const servers = await Promise.all(candidates.map(inspectServer));
 let url = servers.find(server => server.fracton)?.url;
 if (url) {
  console.log(`[desktop:dev] Reusing Fracton at ${url}. The browser and desktop app share this server.`);
 } else {
  if (servers.slice(0, 2).some(server => server.reachable)) {
   throw new Error('Port 4322 is serving another application. Free that port or start Fracton on port 4321.');
  }
  console.log(`[desktop:dev] Starting Fracton at ${defaultUrl}.`);
  let startupError;
  astro = launch(astroCli, ['dev', '--host', '127.0.0.1', '--port', '4322'], {
   // Keep Astro attached to this terminal instead of its agent-shell daemon.
   ASTRO_DEV_BACKGROUND: '1',
  });
  astro.once('error', error => { startupError = error; });
  astro.once('exit', (code, signal) => {
   startupError ??= new Error(`Astro stopped (${signal || code || 'unknown'}).`);
  });
  const deadline = Date.now() + 90_000;
  while (!stopping && Date.now() < deadline) {
   if (startupError) throw startupError;
   if ((await inspectServer(defaultUrl)).fracton) { url = defaultUrl; break; }
   await delay(500);
  }
  if (stopping) return;
  if (!url) throw new Error('Fracton did not become available on port 4322 within 90 seconds.');
 }
 if (stopping) return;
 console.log(`[desktop:dev] Browser: ${url}/substances/`);
 // The server was already found or started above; running the startup hook again causes a port conflict.
 const savedConfig = JSON.parse(await readFile(path.join(projectRoot, 'src-tauri/tauri.conf.json'), 'utf8'));
 const config = JSON.stringify({
  build: { beforeDevCommand: null, devUrl: url },
  // Astro's dev route uses the directory URL; index.html is the packaged path.
  app: { windows: savedConfig.app.windows.map(window => window.label === 'main'
   ? { ...window, url: '/substances/' } : window) },
 });
 tauri = launch(tauriCli, ['dev', '--config', config, ...process.argv.slice(2)]);
 tauri.once('error', error => {
  console.error(`[desktop:dev] Could not launch Tauri: ${error.message}`);
  process.exitCode = 1;
 });
 tauri.once('exit', code => {
  if (typeof code === 'number' && code !== 0) process.exitCode = code;
  if (astro && !stopping) {
   console.log(`[desktop:dev] Browser server remains available at ${url}. Press Ctrl+C to stop it.`);
  }
 });
}

void main().catch(error => {
 console.error(`[desktop:dev] ${error.message}`);
 process.exitCode = 1;
 stop();
});
