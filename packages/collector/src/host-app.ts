import { execFile } from 'node:child_process';

/** Which desktop app hosts a Claude Code process: found by walking its parent processes. */
export type HostKind = 'claude-app' | 'terminal' | 'iterm';
export interface Host {
  kind: HostKind;
  /** Controlling tty of the claude process (e.g. "ttys003"), when it has one. */
  tty?: string;
}

export interface ProcInfo {
  ppid: number;
  tty: string;
  command: string;
}
/** Looks up one process; undefined when it is gone. Injectable for tests. */
export type ProcLookup = (pid: number) => Promise<ProcInfo | undefined>;

const MAX_HOPS = 12;
const PS_BIN = '/bin/ps';
const TTY_PATTERN = /^ttys\d{1,4}$/;
const HOST_MARKERS: ReadonlyArray<readonly [string, HostKind]> = [
  ['/Claude.app/Contents/', 'claude-app'],
  ['/iTerm.app/Contents/', 'iterm'],
  ['/Terminal.app/Contents/', 'terminal'],
];

export const psLookup: ProcLookup = (pid) =>
  new Promise((resolve) => {
    execFile(PS_BIN, ['-o', 'ppid=,tty=,command=', '-p', String(pid)], { timeout: 1000 }, (error, stdout) => {
      const m = error ? null : /^\s*(\d+)\s+(\S+)\s+(.*)$/.exec(stdout.trim());
      resolve(m ? { ppid: Number(m[1]), tty: m[2] ?? '', command: m[3] ?? '' } : undefined);
    });
  });

/** Walks up from the claude pid. The first marker found wins (nearest app); tty comes from the claude process itself. */
export async function detectHost(pid: number, lookup: ProcLookup = psLookup): Promise<Host | undefined> {
  if (lookup === psLookup && process.platform !== 'darwin') return undefined; // Claude app / Terminal / iTerm focus is macOS-only
  let tty: string | undefined;
  let current = pid;
  for (let hop = 0; hop < MAX_HOPS && current > 1; hop++) {
    const info = await lookup(current);
    if (!info) return undefined;
    if (hop === 0 && TTY_PATTERN.test(info.tty)) tty = info.tty;
    const marker = HOST_MARKERS.find(([text]) => info.command.includes(text));
    if (marker) return { kind: marker[1], ...(tty ? { tty } : {}) };
    current = info.ppid;
  }
  return undefined;
}

/** AppleScript that selects the tab owning `tty`. The tty is validated, so nothing foreign reaches the script. */
export function focusScript(kind: 'terminal' | 'iterm', tty: string): string | undefined {
  if (!TTY_PATTERN.test(tty)) return undefined;
  const dev = `/dev/${tty}`;
  return kind === 'terminal'
    ? `tell application "Terminal"
repeat with w in windows
repeat with t in tabs of w
if tty of t is "${dev}" then
set selected tab of w to t
set index of w to 1
activate
return "ok"
end if
end repeat
end repeat
end tell
return "none"`
    : `tell application "iTerm"
repeat with w in windows
repeat with t in tabs of w
repeat with s in sessions of t
if tty of s is "${dev}" then
select w
select t
select s
activate
return "ok"
end if
end repeat
end repeat
end repeat
end tell
return "none"`;
}

const APP_NAMES: Record<HostKind, string> = { 'claude-app': 'Claude', terminal: 'Terminal', iterm: 'iTerm' };

function run(bin: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: 5000 }, (error, stdout) => (error ? reject(error) : resolve(stdout.trim())));
  });
}

/** Brings the hosting app (and for terminals, the exact tab) to the front. False when nothing could be focused. */
export async function focusHost(host: Host, runner: typeof run = run): Promise<boolean> {
  try {
    if (host.kind === 'claude-app' || !host.tty) {
      await runner('/usr/bin/open', ['-a', APP_NAMES[host.kind]]);
      return true;
    }
    const script = focusScript(host.kind, host.tty);
    if (!script) return false;
    const out = await runner('/usr/bin/osascript', ['-e', script]);
    if (out === 'ok') return true;
    await runner('/usr/bin/open', ['-a', APP_NAMES[host.kind]]);
    return true;
  } catch {
    return false;
  }
}
