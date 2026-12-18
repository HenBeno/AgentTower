import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { hookCommand } from './hook-command';

const NODE = { exe: '/usr/local/bin/node', runAsNode: false };
const MAC_APP = { exe: '/Applications/Agent Tower.app/Contents/MacOS/Agent Tower', runAsNode: true };
const WIN_APP = { exe: "C:\\Users\\O'Neil\\AppData\\Local\\Programs\\agent-tower\\Agent Tower.exe", runAsNode: true };

test('posix + node: both paths single-quoted, no shell field', () => {
  const c = hookCommand(NODE, '/a b/agent-tower-hook.js', 'darwin');
  assert.deepEqual(c, { command: `'/usr/local/bin/node' '/a b/agent-tower-hook.js'` });
});

test('posix + app runtime: ELECTRON_RUN_AS_NODE prefix so the app binary acts as node', () => {
  const c = hookCommand(MAC_APP, "/x/it's/agent-tower-hook.js", 'darwin');
  assert.equal(c.command, `ELECTRON_RUN_AS_NODE=1 '/Applications/Agent Tower.app/Contents/MacOS/Agent Tower' '/x/it'\\''s/agent-tower-hook.js'`);
  assert.equal(c.shell, undefined);
});

test('windows: PowerShell, stdin piped explicitly as UTF-8, quotes doubled, never blocks on failure', () => {
  const c = hookCommand(WIN_APP, 'C:\\p q\\agent-tower-hook.js', 'win32');
  assert.equal(c.shell, 'powershell');
  assert.equal(c.onFailure, 'continue');
  assert.match(c.command, /^\$OutputEncoding = \[Console\]::OutputEncoding = \[Text\.UTF8Encoding\]::new\(\$false\); /);
  assert.ok(c.command.includes(`$env:ELECTRON_RUN_AS_NODE = '1'; `));
  assert.ok(c.command.endsWith(`[Console]::In.ReadToEnd() | & 'C:\\Users\\O''Neil\\AppData\\Local\\Programs\\agent-tower\\Agent Tower.exe' 'C:\\p q\\agent-tower-hook.js'`));
});

test('windows + node runtime: no ELECTRON_RUN_AS_NODE', () => {
  const c = hookCommand({ exe: 'C:\\node\\node.exe', runAsNode: false }, 'C:\\h\\agent-tower-hook.js', 'win32');
  assert.ok(!c.command.includes('ELECTRON_RUN_AS_NODE'));
});

test('the command always contains the hook script path, so uninstall can find it by marker', () => {
  for (const platform of ['darwin', 'win32'] as const) {
    assert.ok(hookCommand(MAC_APP, '/p/agent-tower-permission-hook.js', platform).command.includes('agent-tower-permission-hook.js'));
  }
});
