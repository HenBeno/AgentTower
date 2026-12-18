import type { Usage } from './types';

/** USD per million tokens. Anthropic first-party list prices (Claude API skill table, cached 2026-11-03). */
interface Price {
  input: number;
  output: number;
  /** Cache read; defaults to 0.1x input when a model has no special rate. */
  cacheRead?: number;
}

const CACHE_READ_DEFAULT = 0.1;
const CACHE_WRITE_5M = 1.25;
const CACHE_WRITE_1H = 2;
const PER_MILLION = 1_000_000;

/** Longest prefix first, so "claude-opus-5-5" never matches the "claude-opus-5" row. */
const PRICES: ReadonlyArray<readonly [string, Price]> = [
  ['claude-fable-5-2', { input: 8, output: 40, cacheRead: 0.2 }],
  ['claude-mythos-5-2', { input: 8, output: 40, cacheRead: 0.2 }],
  ['claude-fable-5-1', { input: 10, output: 50, cacheRead: 0.25 }],
  ['claude-mythos-5-1', { input: 10, output: 50, cacheRead: 0.25 }],
  ['claude-fable-5', { input: 10, output: 50, cacheRead: 1 }],
  ['claude-mythos-5', { input: 10, output: 50, cacheRead: 1 }],
  ['claude-opus-5-5', { input: 4, output: 20, cacheRead: 0.2 }],
  ['claude-opus-5', { input: 5, output: 25 }],
  ['claude-opus-4-8', { input: 5, output: 25 }],
  ['claude-opus-4-7', { input: 5, output: 25 }],
  ['claude-opus-4-6', { input: 5, output: 25 }],
  ['claude-sonnet-5-5', { input: 2, output: 10, cacheRead: 0.1 }],
  ['claude-sonnet-5', { input: 2, output: 10 }],
  ['claude-sonnet-4-6', { input: 3, output: 15 }],
  ['claude-haiku-5-5', { input: 0.1, output: 0.5 }],
  ['claude-haiku-4-5', { input: 1, output: 5 }],
];

/** Model ids in transcripts may carry a date or "[1m]" suffix: match by prefix at a word boundary. */
export function priceFor(model: string | undefined): Price | undefined {
  if (!model) return undefined;
  const id = model.toLowerCase();
  const hit = PRICES.find(([prefix]) => id === prefix || id.startsWith(`${prefix}-`) || id.startsWith(`${prefix}[`) || id.startsWith(`${prefix}@`));
  return hit?.[1];
}

export interface UsageTokens {
  input: number;
  output: number;
  /** 5-minute cache writes (or all writes when the transcript has no TTL breakdown). */
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
}

/** Estimated list-price cost; undefined for a model we have no price for (we never guess). */
export function estimateCost(model: string | undefined, t: UsageTokens): number | undefined {
  const p = priceFor(model);
  if (!p) return undefined;
  const read = p.cacheRead ?? p.input * CACHE_READ_DEFAULT;
  const dollars = t.input * p.input + t.output * p.output + t.cacheWrite5m * p.input * CACHE_WRITE_5M
    + t.cacheWrite1h * p.input * CACHE_WRITE_1H + t.cacheRead * read;
  return dollars / PER_MILLION;
}

export const sumUsage = (a: Usage | undefined, b: Usage | undefined): Usage | undefined => {
  if (!a) return b;
  if (!b) return a;
  const cost = a.costUsd === undefined && b.costUsd === undefined ? undefined : (a.costUsd ?? 0) + (b.costUsd ?? 0);
  return {
    input: a.input + b.input, output: a.output + b.output, cacheWrite: a.cacheWrite + b.cacheWrite, cacheRead: a.cacheRead + b.cacheRead,
    ...(cost !== undefined ? { costUsd: cost } : {}),
  };
};
