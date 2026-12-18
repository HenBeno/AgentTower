#!/usr/bin/env node
'use strict';
// Launches the widget: Electron if it is installed, otherwise a Chrome --app window.
// Also makes sure a collector is running. The access token is read from the 600 token
// file here and handed to the UI in the URL fragment; it is never printed.
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const homeDir = process.env.AGENT_TOWER_HOME || path.join(os.homedir(), '.agent-tower');
const port = Number(process.env.AGENT_TOWER_PORT) || 47821;
const root = path.resolve(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function healthy() {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/health', timeout: 800 }, (res) => { res.resume(); resolve(res.statusCode === 200); });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

async function ensureCollector() {
  if (await healthy()) return;
  console.log('collector not running: starting it in the background (install the LaunchAgent to keep it always on)');
  const child = spawn(process.execPath, [path.join(root, 'packages/collector/dist/index.js')], { detached: true, stdio: 'ignore', env: process.env });
  child.unref();
  for (let i = 0; i < 20 && !(await healthy()); i++) await sleep(250);
}

function electronBinary() {
  try { return require(path.join(root, 'node_modules', 'electron')); } catch { return undefined; }
}

(async () => {
  await ensureCollector();
  const electron = electronBinary();
  if (electron && !process.argv.includes('--chrome')) {
    spawn(electron, [path.join(root, 'packages/widget/electron/main.js')], { detached: true, stdio: 'ignore', env: process.env }).unref();
    console.log('widget started (Electron)');
    return;
  }
  const token = fs.readFileSync(path.join(homeDir, 'token'), 'utf8').trim();
  const url = `http://127.0.0.1:${port}/ui#token=${token}`;
  spawn('/usr/bin/open', ['-na', 'Google Chrome', '--args', `--app=${url}`, '--window-size=380,600', '--window-position=40,40'], { stdio: 'ignore' }).unref();
  console.log('widget started (Chrome --app window; Electron not installed, so no always-on-top)');
})().catch((e) => { console.error(e.message); process.exit(1); });
