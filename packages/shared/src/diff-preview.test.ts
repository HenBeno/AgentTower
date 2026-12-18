import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { DIFF_MAX_LINES, diffLines, diffPreview } from './diff-preview';

test('diffLines marks removed, added and unchanged lines', () => {
  const lines = diffLines('a\nb\nc', 'a\nB\nc');
  assert.deepEqual(lines, [
    { op: 'ctx', text: 'a' }, { op: 'del', text: 'b' }, { op: 'add', text: 'B' }, { op: 'ctx', text: 'c' },
  ]);
});

test('Edit preview counts changes and keeps the path', () => {
  const p = diffPreview('Edit', { file_path: '/x/a.ts', old_string: 'const a = 1;', new_string: 'const a = 2;\nconst b = 3;' });
  assert.equal(p?.path, '/x/a.ts');
  assert.equal(p?.added, 2);
  assert.equal(p?.removed, 1);
  assert.equal(p?.truncated, false);
});

test('Write preview shows the new content as added lines', () => {
  const p = diffPreview('Write', { file_path: '/x/new.md', content: '# Title\nbody' });
  assert.deepEqual(p?.lines.map((l) => l.op), ['add', 'add']);
});

test('long previews are capped and flagged', () => {
  const content = Array.from({ length: 100 }, (_, i) => `line ${i}`).join('\n');
  const p = diffPreview('Write', { content });
  assert.equal(p?.lines.length, DIFF_MAX_LINES);
  assert.equal(p?.added, 100);
  assert.equal(p?.truncated, true);
});

test('long unchanged runs are trimmed to a little context', () => {
  const before = Array.from({ length: 20 }, (_, i) => `l${i}`).join('\n');
  const after = before.replace('l10', 'L10');
  const p = diffPreview('Edit', { old_string: before, new_string: after });
  assert.equal(p?.lines.filter((l) => l.op === 'ctx').length, 4);
});

test('MultiEdit joins edits with a separator', () => {
  const p = diffPreview('MultiEdit', { edits: [{ old_string: 'a', new_string: 'b' }, { old_string: 'c', new_string: 'd' }] });
  assert.deepEqual(p?.lines.map((l) => l.op), ['del', 'add', 'ctx', 'del', 'add']);
});

test('other tools and missing fields give no preview', () => {
  assert.equal(diffPreview('Bash', { command: 'ls' }), undefined);
  assert.equal(diffPreview('Edit', { file_path: '/a' }), undefined);
});
