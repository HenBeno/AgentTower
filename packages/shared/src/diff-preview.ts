import { asRecord, asString } from './text';

export type DiffOp = 'add' | 'del' | 'ctx';

export interface DiffLine {
  op: DiffOp;
  text: string;
}

/** A short red/green preview of a file change, for the approval card. In memory only. */
export interface DiffPreview {
  path?: string;
  lines: DiffLine[];
  added: number;
  removed: number;
  /** True when lines were left out to keep the preview small. */
  truncated: boolean;
}

export const DIFF_MAX_LINES = 40;
export const DIFF_LINE_CHARS = 200;
/** Above this many lines per side we skip the LCS and show "all removed, all added". */
const LCS_MAX_LINES = 300;
const MAX_EDITS = 5;
const CONTEXT_LINES = 2;

const splitLines = (text: string): string[] => (text === '' ? [] : text.replace(/\r\n/g, '\n').split('\n'));

/** Line diff by longest common subsequence; small inputs only (the hook caps them). */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = splitLines(before);
  const b = splitLines(after);
  if (a.length > LCS_MAX_LINES || b.length > LCS_MAX_LINES) {
    return [...a.map((text) => ({ op: 'del' as const, text })), ...b.map((text) => ({ op: 'add' as const, text }))];
  }
  const table: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i]![j] = a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { out.push({ op: 'ctx', text: a[i]! }); i++; j++; }
    else if (table[i + 1]![j]! >= table[i]![j + 1]!) { out.push({ op: 'del', text: a[i]! }); i++; }
    else { out.push({ op: 'add', text: b[j]! }); j++; }
  }
  for (; i < a.length; i++) out.push({ op: 'del', text: a[i]! });
  for (; j < b.length; j++) out.push({ op: 'add', text: b[j]! });
  return out;
}

/** Keeps changed lines plus a little context around them, so long unchanged runs do not fill the card. */
function trimContext(lines: DiffLine[]): DiffLine[] {
  const near = (idx: number): boolean => {
    for (let k = Math.max(0, idx - CONTEXT_LINES); k <= Math.min(lines.length - 1, idx + CONTEXT_LINES); k++) {
      if (lines[k]!.op !== 'ctx') return true;
    }
    return false;
  };
  return lines.filter((line, idx) => line.op !== 'ctx' || near(idx));
}

function editPairs(toolName: string, input: Record<string, unknown>): Array<[string, string]> | undefined {
  if (toolName === 'Write') {
    const content = typeof input.content === 'string' ? input.content : undefined;
    return content === undefined ? undefined : [['', content]];
  }
  if (toolName === 'Edit') {
    const oldText = typeof input.old_string === 'string' ? input.old_string : undefined;
    const newText = typeof input.new_string === 'string' ? input.new_string : undefined;
    return oldText === undefined || newText === undefined ? undefined : [[oldText, newText]];
  }
  if (toolName === 'MultiEdit' && Array.isArray(input.edits)) {
    const pairs = input.edits.slice(0, MAX_EDITS).map((e) => asRecord(e))
      .filter((e) => typeof e.old_string === 'string' && typeof e.new_string === 'string')
      .map((e) => [e.old_string as string, e.new_string as string] as [string, string]);
    return pairs.length ? pairs : undefined;
  }
  return undefined;
}

/** A capped diff for Edit / Write / MultiEdit approval requests; undefined for every other tool. */
export function diffPreview(toolName: string, toolInput: unknown): DiffPreview | undefined {
  const input = asRecord(toolInput);
  const pairs = editPairs(toolName, input);
  if (!pairs) return undefined;
  const all = pairs.flatMap(([before, after], n) => {
    const lines = trimContext(diffLines(before, after));
    return n > 0 && lines.length ? [{ op: 'ctx' as const, text: '…' }, ...lines] : lines;
  });
  const added = all.filter((l) => l.op === 'add').length;
  const removed = all.filter((l) => l.op === 'del').length;
  const shown = all.slice(0, DIFF_MAX_LINES).map((l) => ({ op: l.op, text: l.text.slice(0, DIFF_LINE_CHARS) }));
  const path = asString(input.file_path);
  return { ...(path ? { path } : {}), lines: shown, added, removed, truncated: all.length > DIFF_MAX_LINES };
}
