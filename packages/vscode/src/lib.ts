import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';

const MAX_ANCESTORS = 12;
const PS_TIMEOUT_MS = 1500;

export interface TerminalRef<T> {
  /** Shell process id of the integrated terminal. */
  pid: number;
  terminal: T;
}

export type ParentLookup = (pid: number) => Promise<number | undefined>;

/** Parent pid via `ps`; undefined when the process is gone. */
export const psParentLookup: ParentLookup = (pid) =>
  new Promise((resolve) => {
    execFile('/bin/ps', ['-o', 'ppid=', '-p', String(pid)], { timeout: PS_TIMEOUT_MS }, (error, stdout) => {
      const ppid = Number(stdout.trim());
      resolve(error || !Number.isInteger(ppid) || ppid < 1 ? undefined : ppid);
    });
  });

/**
 * Finds the terminal whose shell is an ancestor of the claude process.
 * Walks claude -> parent -> ... and returns the first terminal shell it meets.
 */
export async function findTerminalForClaude<T>(
  terminals: readonly TerminalRef<T>[],
  claudePid: number,
  parentOf: ParentLookup,
): Promise<T | undefined> {
  const byPid = new Map(terminals.map((t) => [t.pid, t.terminal]));
  let pid: number | undefined = claudePid;
  for (let i = 0; i < MAX_ANCESTORS && pid !== undefined && pid > 1; i++) {
    const hit = byPid.get(pid);
    if (hit !== undefined) return hit;
    pid = await parentOf(pid);
  }
  return undefined;
}

export function resolveHome(override: string): string {
  return override || process.env.AGENT_TOWER_HOME || path.join(os.homedir(), '.agent-tower');
}

export function readToken(home: string): string | undefined {
  try {
    return fs.readFileSync(path.join(home, 'token'), 'utf8').trim() || undefined;
  } catch {
    return undefined;
  }
}

/** Incremental SSE parser: feed chunks, get the `data:` payloads of complete events. */
export class SseParser {
  private buffer = '';

  push(chunk: string): string[] {
    this.buffer += chunk;
    const out: string[] = [];
    let split: number;
    while ((split = this.buffer.indexOf('\n\n')) >= 0) {
      const frame = this.buffer.slice(0, split);
      this.buffer = this.buffer.slice(split + 2);
      const data = frame.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6));
      if (data.length > 0) out.push(data.join('\n'));
    }
    return out;
  }
}

export interface FocusCommand {
  id: string;
  type: 'focus';
  claudePid?: number;
  cwd?: string;
}

export function parseCommand(raw: string): FocusCommand | undefined {
  try {
    const value = JSON.parse(raw) as Partial<FocusCommand>;
    return value.type === 'focus' && typeof value.id === 'string' ? (value as FocusCommand) : undefined;
  } catch {
    return undefined;
  }
}

export interface Registration {
  windowId: string;
  folders: string[];
  terminals: { name: string; pid: number }[];
}

/** Minimal client for the collector's window API (loopback + token). */
export class CollectorClient {
  constructor(private readonly port: number, private readonly token: () => string | undefined) {}

  private request(method: string, urlPath: string, body?: unknown): Promise<number> {
    return new Promise((resolve) => {
      const token = this.token();
      if (!token) return resolve(0);
      const req = http.request(
        { host: '127.0.0.1', port: this.port, path: urlPath, method, timeout: 3000, headers: { 'x-agent-tower-token': token, 'content-type': 'application/json' } },
        (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode ?? 0));
        },
      );
      req.on('timeout', () => req.destroy());
      req.on('error', () => resolve(0));
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  }

  register(info: Registration): Promise<number> {
    return this.request('POST', '/windows', info);
  }

  unregister(windowId: string): Promise<number> {
    return this.request('DELETE', `/windows/${encodeURIComponent(windowId)}`);
  }

  ack(windowId: string, commandId: string, ok: boolean): Promise<number> {
    return this.request('POST', `/windows/${encodeURIComponent(windowId)}/ack`, { commandId, ok });
  }

  /** Opens the command stream. Returns a stop function. Reconnects with backoff until stopped. */
  listen(windowId: string, onCommand: (command: FocusCommand) => void): () => void {
    let stopped = false;
    let req: http.ClientRequest | undefined;
    let delay = 1000;
    const connect = (): void => {
      const token = this.token();
      if (stopped) return;
      if (!token) return void setTimeout(connect, 5000);
      const parser = new SseParser();
      req = http.get(
        { host: '127.0.0.1', port: this.port, path: `/windows/${encodeURIComponent(windowId)}/commands`, headers: { 'x-agent-tower-token': token } },
        (res) => {
          if (res.statusCode !== 200) return void res.resume();
          delay = 1000;
          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            for (const raw of parser.push(chunk)) {
              const command = parseCommand(raw);
              if (command) onCommand(command);
            }
          });
        },
      );
      const retry = (): void => {
        if (stopped) return;
        delay = Math.min(delay * 2, 15000);
        setTimeout(connect, delay);
      };
      req.on('close', retry);
      req.on('error', () => undefined);
    };
    connect();
    return () => {
      stopped = true;
      req?.destroy();
    };
  }
}
