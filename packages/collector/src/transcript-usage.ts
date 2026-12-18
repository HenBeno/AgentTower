import * as fs from 'node:fs';
import * as path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { estimateCost, type Usage, type UsageTokens } from '@agent-tower/shared';

// Token usage per session, read locally from Claude Code's transcript (.jsonl). Nothing leaves the machine.
// We read only `message.id`, `message.model` and `message.usage` from each line; text is never kept.

const CHUNK_BYTES = 8 * 1024 * 1024;
const MIN_INTERVAL_MS = 3000;
const MAX_LINE_CHARS = 4 * 1024 * 1024;

interface MessageUsage { model?: string; tokens: UsageTokens }

export interface UsageAccumulator {
  /** Last usage seen per assistant message id (streamed messages repeat it; the last line wins). */
  messages: Map<string, MessageUsage>;
  model?: string;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const rec = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {});

function tokensOf(usage: Record<string, unknown>): UsageTokens {
  const created = num(usage.cache_creation_input_tokens);
  const split = rec(usage.cache_creation);
  const oneHour = num(split.ephemeral_1h_input_tokens);
  return {
    input: num(usage.input_tokens),
    output: num(usage.output_tokens),
    cacheWrite1h: Math.min(oneHour, created),
    cacheWrite5m: created - Math.min(oneHour, created),
    cacheRead: num(usage.cache_read_input_tokens),
  };
}

/** Adds one transcript line to the accumulator (returns a new accumulator only when something changed). */
export function addLine(acc: UsageAccumulator, line: string): UsageAccumulator {
  if (!line.includes('"usage"') || line.length > MAX_LINE_CHARS) return acc;
  let parsed: unknown;
  try { parsed = JSON.parse(line); } catch { return acc; }
  const message = rec(rec(parsed).message);
  const usage = rec(message.usage);
  const id = typeof message.id === 'string' ? message.id : undefined;
  if (!id || Object.keys(usage).length === 0) return acc;
  const model = typeof message.model === 'string' && message.model !== '<synthetic>' ? message.model : undefined;
  const messages = new Map(acc.messages);
  messages.set(id, { ...(model ? { model } : {}), tokens: tokensOf(usage) });
  return { messages, model: model ?? acc.model };
}

/** Totals and an estimated cost (only when every message has a known price). */
export function summarize(acc: UsageAccumulator): Usage | undefined {
  if (acc.messages.size === 0) return undefined;
  let input = 0; let output = 0; let cacheWrite = 0; let cacheRead = 0; let cost: number | undefined = 0;
  for (const { model, tokens } of acc.messages.values()) {
    input += tokens.input; output += tokens.output; cacheRead += tokens.cacheRead;
    cacheWrite += tokens.cacheWrite5m + tokens.cacheWrite1h;
    const c = estimateCost(model ?? acc.model, tokens);
    cost = cost === undefined || c === undefined ? undefined : cost + c;
  }
  return { input, output, cacheWrite, cacheRead, ...(cost !== undefined ? { costUsd: cost } : {}), ...(acc.model ? { model: acc.model } : {}) };
}

/** True only for a .jsonl inside one of Claude's projects folders (the hook payload is external data). */
export function isTranscriptPath(file: string, claudeDirs: readonly string[]): boolean {
  if (!path.isAbsolute(file) || path.extname(file) !== '.jsonl') return false;
  let real: string;
  try { real = fs.realpathSync(file); } catch { return false; }
  return claudeDirs.some((dir) => {
    try { return real.startsWith(path.join(fs.realpathSync(dir), 'projects') + path.sep); } catch { return false; }
  });
}

interface Tracked { file: string; offset: number; rest: string; decoder: StringDecoder; acc: UsageAccumulator; busy: boolean; dirty: boolean; lastRead: number; timer?: NodeJS.Timeout }

/** Follows each session's transcript incrementally and reports totals through `onUsage`. */
export class UsageTracker {
  private readonly sessions = new Map<string, Tracked>();

  constructor(
    private readonly claudeDirs: readonly string[],
    private readonly onUsage: (sessionId: string, usage: Usage) => void,
    private readonly minIntervalMs = MIN_INTERVAL_MS,
  ) {}

  note(sessionId: string, file: string | undefined, now = Date.now()): void {
    const known = this.sessions.get(sessionId);
    if (!file && !known) return;
    if (file && (!known || known.file !== file)) {
      if (!isTranscriptPath(file, this.claudeDirs)) return;
      if (known?.timer) clearTimeout(known.timer);
      this.sessions.set(sessionId, { file, offset: 0, rest: '', decoder: new StringDecoder('utf8'), acc: { messages: new Map() }, busy: false, dirty: false, lastRead: Number.NEGATIVE_INFINITY });
    }
    this.schedule(sessionId, now);
  }

  forget(sessionId: string): void {
    const t = this.sessions.get(sessionId);
    if (t?.timer) clearTimeout(t.timer);
    this.sessions.delete(sessionId);
  }

  stop(): void {
    for (const id of [...this.sessions.keys()]) this.forget(id);
  }

  private schedule(sessionId: string, now: number): void {
    const t = this.sessions.get(sessionId);
    if (!t) return;
    if (t.busy) { t.dirty = true; return; }
    if (t.timer) return;
    const wait = Math.max(0, t.lastRead + this.minIntervalMs - now);
    t.timer = setTimeout(() => { t.timer = undefined; void this.read(sessionId); }, wait);
    t.timer.unref?.();
  }

  private async read(sessionId: string): Promise<void> {
    const t = this.sessions.get(sessionId);
    if (!t) return;
    t.busy = true;
    try {
      await this.catchUp(t);
      const usage = summarize(t.acc);
      if (usage && this.sessions.get(sessionId) === t) this.onUsage(sessionId, usage);
    } catch {
      /* transcript moved or unreadable: keep what we have */
    } finally {
      t.busy = false;
      t.lastRead = Date.now();
      if (t.dirty) { t.dirty = false; this.schedule(sessionId, Date.now()); }
    }
  }

  private async catchUp(t: Tracked): Promise<void> {
    const handle = await fs.promises.open(t.file, 'r');
    try {
      const { size } = await handle.stat();
      if (size < t.offset) Object.assign(t, { offset: 0, rest: '', decoder: new StringDecoder('utf8'), acc: { messages: new Map() } }); // rewritten
      while (t.offset < size) {
        const length = Math.min(CHUNK_BYTES, size - t.offset);
        const buffer = Buffer.alloc(length);
        const { bytesRead } = await handle.read(buffer, 0, length, t.offset);
        if (bytesRead === 0) break;
        t.offset += bytesRead;
        const lines = (t.rest + t.decoder.write(buffer.subarray(0, bytesRead))).split('\n');
        t.rest = (lines.pop() ?? '').slice(-MAX_LINE_CHARS);
        t.acc = lines.reduce(addLine, t.acc);
      }
    } finally {
      await handle.close();
    }
  }
}
