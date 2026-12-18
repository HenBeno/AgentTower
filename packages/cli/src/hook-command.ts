/**
 * Builds the hook "command" for settings.json on each OS.
 *
 * The runtime is either a real node binary (dev install from the repo) or the Agent Tower app's own
 * Electron binary with ELECTRON_RUN_AS_NODE=1 (standalone install: the machine may have no node at all;
 * VS Code runs its CLI the same way).
 *
 * macOS: Claude Code runs the command with `sh -c`, so POSIX single quotes.
 * Windows: we pin `shell: "powershell"` (it exists on every Windows; Git Bash may not) and pipe stdin
 * in explicitly as UTF-8, because PowerShell does not hand its stdin to a native child on its own.
 * `onFailure: "continue"` because a failing shell-form hook on Windows can otherwise block the action.
 * Paths are always absolute: hooks do not get the interactive PATH.
 */

export interface HookRuntime {
  exe: string;
  /** True for the Electron app binary: needs ELECTRON_RUN_AS_NODE=1 to behave as node. */
  runAsNode: boolean;
}

export interface HookCommand {
  command: string;
  shell?: 'powershell';
  onFailure?: 'continue';
}

function shQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function psQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

const PS_UTF8 = '$OutputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); ';

export function hookCommand(runtime: HookRuntime, script: string, platform: NodeJS.Platform): HookCommand {
  if (platform === 'win32') {
    const asNode = runtime.runAsNode ? `$env:ELECTRON_RUN_AS_NODE = '1'; ` : '';
    return {
      command: `${PS_UTF8}${asNode}[Console]::In.ReadToEnd() | & ${psQuote(runtime.exe)} ${psQuote(script)}`,
      shell: 'powershell',
      onFailure: 'continue',
    };
  }
  const asNode = runtime.runAsNode ? 'ELECTRON_RUN_AS_NODE=1 ' : '';
  return { command: `${asNode}${shQuote(runtime.exe)} ${shQuote(script)}` };
}
