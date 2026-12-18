#!/usr/bin/env node
'use strict';
// Measures wall-clock latency of the hook (collector down) vs. a bare `node -e 0` baseline.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const hook = path.resolve(__dirname, '../packages/hook/dist/agent-tower-hook.js');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-bench-'));
const env = { ...process.env, AGENT_TOWER_HOME: home, AGENT_TOWER_PORT: '47998' };
const N = 15;
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
function time(args, input, e) {
  const t = process.hrtime.bigint();
  spawnSync(process.execPath, args, { input, env: e });
  return Number(process.hrtime.bigint() - t) / 1e6;
}
const payload = (id, name) => JSON.stringify({ session_id: id, hook_event_name: name, cwd: '/x' });
const base = Array.from({ length: N }, () => time(['-e', '0'], '', env));
time([hook], payload('warm', 'Stop'), env);
const cached = Array.from({ length: N }, () => time([hook], payload('warm', 'Stop'), env));
const fresh = Array.from({ length: N }, (_, i) => time([hook], payload(`new-${i}`, 'Stop'), env));
console.log(`node baseline  median ${median(base).toFixed(0)}ms`);
console.log(`hook (cached)  median ${median(cached).toFixed(0)}ms  (+${(median(cached) - median(base)).toFixed(0)}ms over baseline)`);
console.log(`hook (new sid) median ${median(fresh).toFixed(0)}ms  (+${(median(fresh) - median(base)).toFixed(0)}ms over baseline; includes one ps)`);
fs.rmSync(home, { recursive: true, force: true });
