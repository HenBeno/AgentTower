import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Session } from '@agent-tower/shared';
import { detectHost, focusHost, type HostKind } from './host-app';
import { folderContains, type WindowRegistry } from './windows';

const ACK_TIMEOUT_MS = 1500;
const OPEN_BIN = '/usr/bin/open';
const VSCODE_APP = 'Visual Studio Code';

export type FocusResult =
  | { result: 'focused'; windowId: string }
  | { result: 'focused'; via: 'host' }
  | { result: 'no_terminal'; canOpenProject: boolean };

/** Side effects on the desktop, injectable so tests never open real windows. */
export interface Opener {
  /** Brings the VS Code window that has this folder open to the front. */
  bringToFront(folder: string): Promise<void>;
  /** Opens (or focuses) the folder in VS Code. */
  openProject(folder: string): Promise<void>;
  /** Focuses the Claude desktop app or the Terminal/iTerm tab that hosts this claude pid. False if none found. */
  focusHost(pid: number): Promise<boolean>;
  /** Which app hosts this claude pid, without focusing anything. */
  hostKind(pid: number): Promise<HostKind | undefined>;
}

/** macOS: `open -a "Visual Studio Code"`. Windows: the `code` CLI that the VS Code installer puts on PATH (code.cmd needs cmd.exe). */
function openInVsCode(folder: string): Promise<void> {
  const [bin, args] = process.platform === 'win32'
    ? [process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'code', folder]]
    : [OPEN_BIN, ['-a', VSCODE_APP, folder]];
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: 5000, windowsHide: true }, (error) => (error ? reject(error) : resolve()));
  });
}

async function focusHostOf(pid: number): Promise<boolean> {
  const host = await detectHost(pid);
  return host ? focusHost(host) : false;
}

export const systemOpener: Opener = { bringToFront: openInVsCode, openProject: openInVsCode, focusHost: focusHostOf, hostKind: async (pid) => (await detectHost(pid))?.kind };

export function isOpenableFolder(dir: string): boolean {
  try {
    return path.isAbsolute(dir) && fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Jump to a session's terminal. Window choice: the window id the hook captured from the terminal's
 * environment, else any registered window whose workspace contains the session's cwd. If no window
 * confirms it owns the terminal we try the app hosting the process (Claude desktop app, Terminal, iTerm).
 * If that fails too we do NOT open anything: the caller offers "open project" instead.
 */
export async function focusSession(session: Session, registry: WindowRegistry, opener: Opener, now: number): Promise<FocusResult> {
  const byId = session.windowId ? registry.get(session.windowId, now) : undefined;
  const byFolder = registry.list(now).filter((w) => w.folders.some((f) => folderContains(f, session.cwd)));
  const candidates = [...(byId ? [byId] : []), ...byFolder.filter((w) => w.windowId !== byId?.windowId)];

  for (const window of candidates) {
    const ok = await registry.dispatchFocus(window.windowId, { ...(session.pid ? { claudePid: session.pid } : {}), cwd: session.cwd }, ACK_TIMEOUT_MS);
    if (!ok) continue;
    const folder = window.folders.find((f) => folderContains(f, session.cwd)) ?? window.folders[0];
    if (folder) await opener.bringToFront(folder).catch(() => undefined);
    return { result: 'focused', windowId: window.windowId };
  }
  if (session.pid && (await opener.focusHost(session.pid).catch(() => false))) return { result: 'focused', via: 'host' };
  return { result: 'no_terminal', canOpenProject: isOpenableFolder(session.cwd) };
}

export type Target = 'vscode' | HostKind | 'unknown';

/** Where the jump button would go for this session (same order as focusSession, but without side effects). */
export async function targetFor(session: Session, registry: WindowRegistry, opener: Opener, now: number): Promise<Target> {
  const inVsCode = (session.windowId && registry.get(session.windowId, now)) || registry.list(now).some((w) => w.folders.some((f) => folderContains(f, session.cwd)));
  if (inVsCode) return 'vscode';
  if (!session.pid) return 'unknown';
  return (await opener.hostKind(session.pid).catch(() => undefined)) ?? 'unknown';
}
