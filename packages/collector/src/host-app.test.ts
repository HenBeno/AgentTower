import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectHost, focusHost, focusScript, type ProcInfo } from './host-app';

function table(rows: Record<number, ProcInfo>) {
  return async (pid: number) => rows[pid];
}

test('detects the Claude desktop app as the host and ignores a missing tty', async () => {
  const lookup = table({
    10: { ppid: 20, tty: '??', command: 'claude --output-format stream-json' },
    20: { ppid: 30, tty: '??', command: '/Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper' },
  });
  assert.deepEqual(await detectHost(10, lookup), { kind: 'claude-app' });
});

test('detects Terminal.app and keeps the tty of the claude process', async () => {
  const lookup = table({
    10: { ppid: 20, tty: 'ttys004', command: 'claude' },
    20: { ppid: 30, tty: 'ttys004', command: '-zsh' },
    30: { ppid: 1, tty: 'ttys004', command: '/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal' },
  });
  assert.deepEqual(await detectHost(10, lookup), { kind: 'terminal', tty: 'ttys004' });
});

test('detects iTerm2 and returns undefined for an unknown parent chain', async () => {
  const iterm = table({
    10: { ppid: 20, tty: 'ttys009', command: 'claude' },
    20: { ppid: 1, tty: '??', command: '/Applications/iTerm.app/Contents/MacOS/iTerm2' },
  });
  assert.deepEqual(await detectHost(10, iterm), { kind: 'iterm', tty: 'ttys009' });

  const unknown = table({ 10: { ppid: 20, tty: 'ttys001', command: 'claude' }, 20: { ppid: 1, tty: '??', command: '/usr/bin/tmux' } });
  assert.equal(await detectHost(10, unknown), undefined);
  assert.equal(await detectHost(99, unknown), undefined);
});

test('focus script only accepts a plain ttysNNN name', () => {
  assert.ok(focusScript('terminal', 'ttys004')?.includes('"/dev/ttys004"'));
  assert.equal(focusScript('terminal', 'ttys1" & (do shell script "x")'), undefined);
  assert.equal(focusScript('iterm', '../etc'), undefined);
});

test('focusHost activates the app, selects the tab, and falls back to open when the tab is gone', async () => {
  const calls: string[][] = [];
  const ok = async (bin: string, args: string[]) => { calls.push([bin, ...args]); return 'ok'; };
  assert.equal(await focusHost({ kind: 'claude-app' }, ok), true);
  assert.deepEqual(calls[0], ['/usr/bin/open', '-a', 'Claude']);

  assert.equal(await focusHost({ kind: 'terminal', tty: 'ttys004' }, ok), true);
  assert.equal(calls[1]?.[0], '/usr/bin/osascript');

  const none = async (bin: string, args: string[]) => { calls.push([bin, ...args]); return 'none'; };
  assert.equal(await focusHost({ kind: 'iterm', tty: 'ttys009' }, none), true);
  assert.deepEqual(calls.at(-1), ['/usr/bin/open', '-a', 'iTerm']);

  const boom = async () => { throw new Error('denied'); };
  assert.equal(await focusHost({ kind: 'terminal', tty: 'ttys004' }, boom), false);
});
