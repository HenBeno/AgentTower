import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeTool, parseEnvelope } from './index';

test('Read / Edit / Write use the file basename', () => {
  assert.equal(describeTool('Read', { file_path: '/x/transcript.md' }), 'Reading transcript.md');
  assert.equal(describeTool('Edit', { file_path: '/x/login.feature' }), 'Editing login.feature');
  assert.equal(describeTool('Write', { file_path: '/x/a.ts' }), 'Writing a.ts');
});

test('Bash command is truncated to 50 chars', () => {
  assert.equal(describeTool('Bash', { command: 'npm test' }), 'Running: npm test');
  const out = describeTool('Bash', { command: 'a'.repeat(200) });
  assert.equal(out.length, 'Running: '.length + 50);
  assert.ok(out.endsWith('…'));
});

test('Grep, Glob, WebFetch, WebSearch', () => {
  assert.equal(describeTool('Grep', { pattern: 'foo' }), 'Searching: foo');
  assert.equal(describeTool('Glob', { pattern: '**/*.ts' }), 'Finding files: **/*.ts');
  assert.equal(describeTool('WebFetch', { url: 'https://example.com/a?b=1' }), 'Fetching example.com');
  assert.equal(describeTool('WebSearch', { query: 'q' }), 'Searching the web');
});

test('Task / Agent delegate to the subagent type', () => {
  assert.equal(describeTool('Task', { subagent_type: 'Explore' }), 'Delegating to Explore');
  assert.equal(describeTool('Agent', {}), 'Delegating to a subagent');
});

test('task tools and MCP tools and default', () => {
  assert.equal(describeTool('TodoWrite', {}), 'Updating tasks');
  assert.equal(describeTool('mcp__github__create_issue', {}), 'github: create_issue');
  assert.equal(describeTool('Weird'), 'Using Weird');
});

test('garbage input never throws', () => {
  assert.equal(describeTool('Read', null), 'Reading file');
  assert.equal(describeTool('Bash', 42), 'Running a command');
});

test('parseEnvelope validates untrusted input', () => {
  assert.equal(parseEnvelope(null), null);
  assert.equal(parseEnvelope({ payload: {} }), null);
  const ok = parseEnvelope({ at: 5, pid: 1234, payload: { session_id: 's', hook_event_name: 'Stop' } });
  assert.equal(ok?.pid, 1234);
  assert.equal(parseEnvelope({ at: 5, pid: -3, payload: { session_id: 's', hook_event_name: 'Stop' } })?.pid, undefined);
});

test('parseEnvelope keeps a valid windowId and drops a malformed one', () => {
  const base = { at: 1, payload: { session_id: 's', hook_event_name: 'Stop' } };
  assert.equal(parseEnvelope({ ...base, windowId: 'win-1_A' })?.windowId, 'win-1_A');
  assert.equal(parseEnvelope({ ...base, windowId: '../etc' })?.windowId, undefined);
});
