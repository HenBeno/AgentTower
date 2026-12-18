import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { Usage } from '@agent-tower/shared';
import { addLine, isTranscriptPath, summarize, UsageTracker } from './transcript-usage';

const line = (id: string, usage: Record<string, unknown>, model = 'claude-opus-5-5'): string =>
  JSON.stringify({ type: 'assistant', message: { id, model, role: 'assistant', content: [{ type: 'text', text: 'secret text' }], usage } });

test('streamed lines of one message count once (the last one wins)', () => {
  const acc = [line('m1', { input_tokens: 10, output_tokens: 1 }), line('m1', { input_tokens: 10, output_tokens: 50 }), line('m2', { input_tokens: 5, output_tokens: 5, cache_read_input_tokens: 100 })]
    .reduce(addLine, { messages: new Map() });
  const u = summarize(acc);
  assert.equal(u?.input, 15);
  assert.equal(u?.output, 55);
  assert.equal(u?.cacheRead, 100);
  assert.equal(u?.model, 'claude-opus-5-5');
  assert.ok((u?.costUsd ?? 0) > 0);
});

test('unknown model gives tokens but no cost; junk lines are ignored', () => {
  const acc = ['not json', '{"usage": 1}', line('x', { input_tokens: 3, output_tokens: 4 }, 'mystery-model')].reduce(addLine, { messages: new Map() });
  const u = summarize(acc);
  assert.equal(u?.input, 3);
  assert.equal(u?.costUsd, undefined);
});

test('only .jsonl files inside <claude dir>/projects are read', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-usage-'));
  fs.mkdirSync(path.join(dir, 'projects', 'p'), { recursive: true });
  const good = path.join(dir, 'projects', 'p', 's.jsonl');
  fs.writeFileSync(good, '');
  fs.writeFileSync(path.join(dir, 'token.jsonl'), '');
  assert.equal(isTranscriptPath(good, [dir]), true);
  assert.equal(isTranscriptPath(path.join(dir, 'token.jsonl'), [dir]), false);
  assert.equal(isTranscriptPath(path.join(dir, 'projects', 'p', '..', '..', 'token.jsonl'), [dir]), false);
  assert.equal(isTranscriptPath('relative/s.jsonl', [dir]), false);
});

test('the tracker follows a growing transcript', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-usage-'));
  fs.mkdirSync(path.join(dir, 'projects', 'p'), { recursive: true });
  const file = path.join(dir, 'projects', 'p', 's.jsonl');
  fs.writeFileSync(file, `${line('m1', { input_tokens: 10, output_tokens: 10 })}\n`);
  const seen: Usage[] = [];
  const tracker = new UsageTracker([dir], (_id, u) => seen.push(u), 0);
  tracker.note('s', file);
  await new Promise((r) => setTimeout(r, 50));
  fs.appendFileSync(file, `${line('m2', { input_tokens: 1, output_tokens: 1 })}\n`);
  tracker.note('s', file);
  await new Promise((r) => setTimeout(r, 50));
  tracker.stop();
  assert.equal(seen[0]?.output, 10);
  assert.equal(seen.at(-1)?.output, 11);
});
