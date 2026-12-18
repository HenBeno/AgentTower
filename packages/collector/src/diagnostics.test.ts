import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, test } from 'node:test';
import { diagnose } from './diagnostics';

let dir: string;
before(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-diag-')); });
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const write = (name: string, text: string) => { const f = path.join(dir, name); fs.writeFileSync(f, text); return f; };

test('reports which pieces are missing so the widget can say what to run', () => {
  const none = diagnose({ settingsFile: path.join(dir, 'missing.json'), runnerPath: path.join(dir, 'x', 'main.js') });
  assert.deepEqual(none, { hooks: false, permissionHook: false, sdk: false });

  const board = write('board.json', JSON.stringify({ hooks: { Stop: [{ hooks: [{ command: "'/n' '/p/agent-tower-hook.js'" }] }] } }));
  assert.deepEqual(diagnose({ settingsFile: board, runnerPath: path.join(dir, 'x', 'main.js') }), { hooks: true, permissionHook: false, sdk: false });

  const both = write('both.json', "agent-tower-hook.js ... agent-tower-permission-hook.js");
  assert.deepEqual(diagnose({ settingsFile: both, runnerPath: path.join(dir, 'x', 'main.js') }), { hooks: true, permissionHook: true, sdk: false });
});

test('finds the Agent SDK by walking up from the runner like Node would', () => {
  const pkg = path.join(dir, 'node_modules', '@anthropic-ai', 'claude-agent-sdk');
  fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(path.join(pkg, 'package.json'), '{}');
  const runner = path.join(dir, 'packages', 'runner', 'dist', 'main.js');
  assert.equal(diagnose({ settingsFile: path.join(dir, 'none.json'), runnerPath: runner }).sdk, true);
});

test('an unreadable settings file never throws', () => {
  assert.equal(diagnose({ settingsFile: dir, runnerPath: path.join(dir, 'main.js') }).hooks, false);
});
