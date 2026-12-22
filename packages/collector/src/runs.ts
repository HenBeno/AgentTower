import * as crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { TITLE_MAX_CHARS, truncate, type Run } from '@agent-tower/shared';

const MAX_PROMPT_CHARS = 20_000;
const KEEP_RUNS = 20;

export interface RunHandle {
  stop(): void;
}

/** Starts the runner process for a run. Injectable so tests never spawn Claude. */
export interface RunSpawner {
  start(run: { id: string; cwd: string; prompt: string }, onExit: (code: number | null) => void): RunHandle;
}

export function processSpawner(runnerPath: string, env: NodeJS.ProcessEnv): RunSpawner {
  return {
    start(run, onExit) {
      const child = spawn(process.execPath, [runnerPath], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true, env: { ...env, AGENT_TOWER_RUNNER: '1' } });
      // The prompt travels over stdin so it never shows up in `ps` output.
      // A runner can exit before reading stdin. The exit/error handlers own the result.
      child.stdin.on('error', () => undefined);
      child.stdin.end(JSON.stringify({ runId: run.id, cwd: run.cwd, prompt: run.prompt }));
      child.on('exit', onExit);
      child.on('error', () => onExit(null));
      return { stop: () => void child.kill('SIGTERM') };
    },
  };
}

export type ReportPatch = Partial<Pick<Run, 'sessionId' | 'status' | 'error'>>;

/** Tracks sessions started from the widget ("New session"). */
export class RunManager {
  private runs: Run[] = [];
  private readonly handles = new Map<string, RunHandle>();
  private readonly listeners = new Set<() => void>();
  private readonly queues = new Map<string, string[]>();
  private readonly wakers = new Map<string, Set<() => void>>();

  constructor(private readonly spawner: RunSpawner, private readonly onRunEnded: (run: Run) => void = () => undefined) {}

  list(): Run[] {
    return this.runs;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start(cwd: string, prompt: string, now: number): Run {
    if (prompt.length > MAX_PROMPT_CHARS) throw new Error('prompt too long');
    const run: Run = { id: crypto.randomUUID(), cwd, title: truncate(prompt, TITLE_MAX_CHARS), status: 'starting', startedAt: now };
    this.runs = [...this.runs, run].slice(-KEEP_RUNS);
    this.handles.set(run.id, this.spawner.start({ id: run.id, cwd, prompt }, (code) => this.exited(run.id, code)));
    this.changed();
    return run;
  }

  report(id: string, patch: ReportPatch): Run | undefined {
    const current = this.runs.find((r) => r.id === id);
    if (!current) return undefined;
    const next: Run = { ...current, ...patch };
    this.runs = this.runs.map((r) => (r.id === id ? next : r));
    this.changed();
    return next;
  }

  /** Queues a follow-up message for a live run. */
  post(id: string, text: string): 'ok' | 'not_found' | 'ended' {
    const run = this.runs.find((r) => r.id === id);
    if (!run) return 'not_found';
    if (run.status !== 'starting' && run.status !== 'running' && run.status !== 'idle') return 'ended';
    this.queues.set(id, [...(this.queues.get(id) ?? []), text]);
    for (const wake of this.wakers.get(id) ?? []) wake();
    if (run.status === 'idle') this.report(id, { status: 'running' });
    return 'ok';
  }

  /** Long-poll for the runner: waits up to `waitMs` for queued messages, then returns (possibly none). */
  async take(id: string, waitMs: number): Promise<string[]> {
    if (!this.queues.get(id)?.length && waitMs > 0) {
      await new Promise<void>((resolve) => {
        const wake = (): void => { clearTimeout(timer); this.wakers.get(id)?.delete(wake); resolve(); };
        const timer = setTimeout(wake, waitMs);
        this.wakers.set(id, (this.wakers.get(id) ?? new Set()).add(wake));
      });
    }
    const messages = this.queues.get(id) ?? [];
    this.queues.delete(id);
    return messages;
  }

  stop(id: string): boolean {
    const handle = this.handles.get(id);
    const run = this.runs.find((r) => r.id === id);
    if (!handle || !run) return false;
    this.report(id, { status: 'stopped' });
    handle.stop();
    return true;
  }

  private exited(id: string, code: number | null): void {
    this.handles.delete(id);
    const run = this.runs.find((r) => r.id === id);
    if (!run) return;
    this.queues.delete(id);
    const active = run.status === 'starting' || run.status === 'running' || run.status === 'idle';
    const ended = active ? this.report(id, code === 0 ? { status: 'finished' } : { status: 'failed', error: `runner exited (code ${code ?? 'unknown'})` }) : run;
    if (ended) this.onRunEnded(ended);
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}
