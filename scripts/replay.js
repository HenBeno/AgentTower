#!/usr/bin/env node
'use strict';
// Replays raw hook payloads (JSONL) so the board can be tested without a live session.
//   node scripts/replay.js [file.jsonl] [--via-hook] [--delay=ms] [--pid=N]
// Default: POST straight to the collector. --via-hook pipes each payload through the real
// hook binary (full path: sanitize, pid cache, POST or spool).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawnSync } = require('node:child_process');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : fallback;
};
const file = args.find((a) => !a.startsWith('--')) || path.join(__dirname, 'fixtures', 'two-sessions.jsonl');
const viaHook = args.includes('--via-hook');
const delay = Number(flag('delay', 150));
const homeDir = process.env.AGENT_TOWER_HOME || path.join(os.homedir(), '.agent-tower');
const port = Number(process.env.AGENT_TOWER_PORT) || 47821;
const hookPath = path.resolve(__dirname, '../packages/hook/dist/agent-tower-hook.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function postDirect(payload, token) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ at: Date.now(), pid: process.pid, payload });
    const req = http.request({ host: '127.0.0.1', port, path: '/events', method: 'POST', headers: { 'content-type': 'application/json', 'x-agent-tower-token': token } },
      (res) => { res.resume(); res.on('end', () => (res.statusCode < 300 ? resolve() : reject(new Error(`HTTP ${res.statusCode}`)))); });
    req.on('error', reject);
    req.end(body);
  });
}

(async () => {
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  const token = fs.existsSync(path.join(homeDir, 'token')) ? fs.readFileSync(path.join(homeDir, 'token'), 'utf8').trim() : '';
  for (const line of lines) {
    const payload = JSON.parse(line);
    if (viaHook) spawnSync(process.execPath, [hookPath], { input: line, env: process.env });
    else await postDirect(payload, token);
    await sleep(delay);
  }
  console.log(`replayed ${lines.length} events from ${path.basename(file)} ${viaHook ? 'via hook' : 'directly'}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
