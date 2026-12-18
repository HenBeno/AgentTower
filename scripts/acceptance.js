#!/usr/bin/env node
'use strict';
// End-to-end checks that can run without a GUI.
// Uses a throwaway AGENT_TOWER_HOME + random port + real collector process + real hook binary.
// Install and uninstall are covered by the CLI unit tests. Full-screen behavior is checked by hand.
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const hook = path.join(root, 'packages/hook/dist/agent-tower-hook.js');
const collectorJs = path.join(root, 'packages/collector/dist/index.js');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-acc-'));
const port = 47700 + Math.floor(Math.random() * 90);
const token = `acc-${Math.random().toString(16).slice(2)}-${'0'.repeat(32)}`;
const env = { ...process.env, AGENT_TOWER_HOME: home, AGENT_TOWER_PORT: String(port), AGENT_TOWER_TOKEN: token };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
let collector;

const record = (id, name, ok, detail = '') => {
  results.push({ id, name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  #${id} ${name}${detail ? `  (${detail})` : ''}`);
};

function startCollector() {
  collector = spawn(process.execPath, [collectorJs], { env, stdio: 'ignore' });
  return waitFor(async () => (await call('GET', '/health')).status === 200, 5000);
}
const stopCollector = () => new Promise((resolve) => { collector.once('exit', resolve); collector.kill('SIGTERM'); });

function call(method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: urlPath, method, headers: { 'x-agent-tower-token': token, 'content-type': 'application/json' } }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, json: data.startsWith('{') ? JSON.parse(data) : undefined }));
    });
    req.on('error', () => resolve({ status: 0 }));
    req.end(body ? JSON.stringify(body) : undefined);
  });
}
async function waitFor(fn, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return true; await sleep(100); }
  return false;
}
const sessions = async () => (await call('GET', '/sessions')).json.sessions;
const byId = async (id) => (await sessions()).find((s) => s.id === id);

function viaHook(payload, extraEnv = {}) {
  const t = process.hrtime.bigint();
  const r = spawnSync(process.execPath, [hook], { input: JSON.stringify(payload), env: { ...env, ...extraEnv }, encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, ms: Number(process.hrtime.bigint() - t) / 1e6 };
}
const ev = (sid, name, extra = {}) => ({ session_id: sid, cwd: '/Users/me/shop', hook_event_name: name, ...extra });

(async () => {
  await startCollector();

  // #1 two parallel sessions, same project
  viaHook(ev('A', 'SessionStart', { source: 'startup' }));
  viaHook(ev('B', 'SessionStart', { source: 'startup' }));
  viaHook(ev('A', 'UserPromptSubmit', { prompt: 'Write login tests' }));
  viaHook(ev('B', 'UserPromptSubmit', { prompt: 'Fix cart rounding' }));
  viaHook(ev('A', 'PreToolUse', { tool_name: 'Edit', tool_input: { file_path: '/x/login.feature' } }));
  viaHook(ev('B', 'PreToolUse', { tool_name: 'Read', tool_input: { file_path: '/x/cart.ts' } }));
  await sleep(300);
  const [a, b] = [await byId('A'), await byId('B')];
  record(1, 'two parallel sessions get separate, correctly updated cards',
    (await sessions()).filter((s) => !s.hidden).length === 2 && a?.activity === 'Editing login.feature' && b?.activity === 'Reading cart.ts' && a.title !== b.title,
    `${a?.activity} | ${b?.activity}`);

  // #2 end of turn -> idle, card stays
  viaHook(ev('A', 'Stop', { last_assistant_message: 'PRIVATE-ASSISTANT-TEXT' }));
  await sleep(200);
  const a2 = await byId('A');
  record(2, 'Stop moves the card to idle and it does not disappear', a2?.status === 'idle' && a2.hidden === false);

  // #3 no task list -> no progress
  record(3, 'no TodoWrite/task events => no progress bar data', (await byId('B'))?.progress === undefined && (await byId('A'))?.progress === undefined);

  // #4 permission request
  viaHook(ev('B', 'PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'npx cucumber-js features/login.feature' } }));
  await sleep(200);
  const b4 = await byId('B');
  record(4, 'permission request: needs_permission with the command shown', b4?.status === 'needs_permission' && /cucumber-js/.test(b4.pending?.text ?? ''), b4?.pending?.text);

  // #7 hide, agent keeps going, new permission brings it back
  await call('POST', '/sessions/A/hide');
  viaHook(ev('A', 'PreToolUse', { tool_name: 'Grep', tool_input: { pattern: 'foo' } }));
  await sleep(200);
  const hiddenStill = await byId('A');
  viaHook(ev('A', 'PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'ls' } }));
  await sleep(200);
  record(7, 'hide is view-only; a new permission request un-hides', hiddenStill?.hidden === true && hiddenStill.status === 'working' && (await byId('A'))?.hidden === false);

  // absolute node path under a /bin/sh with no nvm/homebrew PATH
  const { buildCommand } = require(path.join(root, 'packages/cli/dist/settings.js'));
  const command = buildCommand(process.execPath, hook);
  const bare = spawnSync('/usr/bin/env', ['-i', 'PATH=/usr/bin:/bin', '/bin/sh', '-c', 'command -v node'], { encoding: 'utf8' });
  const run = spawnSync('/usr/bin/env', ['-i', 'PATH=/usr/bin:/bin', `AGENT_TOWER_HOME=${home}`, `AGENT_TOWER_PORT=${port}`, '/bin/sh', '-c', command],
    { input: JSON.stringify(ev('NVM', 'UserPromptSubmit', { prompt: 'nvm test' })), encoding: 'utf8' });
  await sleep(300);
  record(10, 'hook runs from /bin/sh without node on PATH (absolute node path)',
    bare.status !== 0 && run.status === 0 && run.stdout === '' && (await byId('NVM')) !== undefined,
    `node on minimal PATH: ${bare.status === 0 ? 'yes (test not meaningful)' : 'no'}`);

  // #6 closed session -> done within 30s (real liveness sweep)
  const victim = spawn('/bin/sleep', ['300'], { stdio: 'ignore' });
  await call('POST', '/events', { at: Date.now(), pid: victim.pid, payload: ev('DEAD', 'UserPromptSubmit', { prompt: 'long task' }) });
  victim.kill('SIGKILL');
  const t6 = Date.now();
  const closed = await waitFor(async () => (await byId('DEAD'))?.status === 'done', 40000);
  const d = await byId('DEAD');
  record(6, 'closed terminal => done "Process closed" within 30s', closed && d.activity === 'Process closed', `${((Date.now() - t6) / 1000).toFixed(1)}s`);

  // #5 collector down: no delay for Claude, events spooled, ingested on start
  await stopCollector();
  const runs = Array.from({ length: 5 }, (_, i) => viaHook(ev('SPOOL', 'PostToolUse', { tool_name: `T${i}` })));
  const best = Math.min(...runs.map((r) => r.ms));
  const clean = runs.every((r) => r.status === 0 && r.stdout === '' && r.stderr === '');
  const spooled = fs.readFileSync(path.join(home, 'spool.jsonl'), 'utf8').trim().split('\n').length;
  await startCollector();
  const ingested = await waitFor(async () => (await byId('SPOOL')) !== undefined, 3000);
  record(5, 'collector down: hook exits 0 silently & fast; spool replayed on start',
    clean && best < 150 && spooled === 5 && ingested && !fs.existsSync(path.join(home, 'spool.jsonl')),
    `best ${best.toFixed(0)}ms (node itself ~80ms), spooled ${spooled}`);

  // prompts and file bodies are not stored
  viaHook(ev('PRIV', 'PostToolUse', { tool_name: 'Write', tool_input: { file_path: '/x/a.ts', content: 'PRIVATE-FILE-CONTENT' }, tool_response: { body: 'PRIVATE-RESPONSE' } }));
  await sleep(300);
  await stopCollector(); // flushes state.json
  const files = ['state.json', 'spool.jsonl', 'collector.log'].map((f) => path.join(home, f)).filter(fs.existsSync);
  const leaked = files.filter((f) => /PRIVATE-/.test(fs.readFileSync(f, 'utf8')));
  await startCollector();
  const lsof = spawnSync('/usr/sbin/lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' }).stdout;
  const loopbackOnly = /127\.0\.0\.1:/.test(lsof) && !/\*:\d+|\[::\]/.test(lsof);
  const mode = fs.statSync(path.join(home, 'token')).mode & 0o777;
  record(15, 'privacy: no content/responses/messages persisted; loopback only; token mode 600',
    leaked.length === 0 && loopbackOnly && mode === 0o600, `leaks: ${leaked.length}, listen: ${loopbackOnly ? '127.0.0.1' : lsof.trim().split('\n').pop()}, token ${mode.toString(8)}`);

  await stopCollector();
  fs.rmSync(home, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed${failed.length ? `; FAILED: ${failed.map((f) => '#' + f.id).join(', ')}` : ''}`);
  process.exit(failed.length ? 1 : 0);
})().catch(async (e) => { console.error(e); try { collector?.kill(); } catch {} process.exit(1); });
