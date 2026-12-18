import * as fs from 'node:fs';
import * as path from 'node:path';

const SDK_PACKAGE = path.join('node_modules', '@anthropic-ai', 'claude-agent-sdk', 'package.json');

export interface Diagnostics {
  /** The board hook is registered in Claude Code's settings. */
  hooks: boolean;
  /** The blocking approvals hook is registered (widget Allow/Deny for normal sessions). */
  permissionHook: boolean;
  /** The Agent SDK is installed, so "New session" can start runs. */
  sdk: boolean;
}

function readText(file: string): string {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function sdkInstalled(runnerPath: string): boolean {
  let dir = path.dirname(runnerPath);
  for (let hop = 0; hop < 12; hop++) {
    if (fs.existsSync(path.join(dir, SDK_PACKAGE))) return true;
    const parent = path.dirname(dir);
    if (parent === dir) return false;
    dir = parent;
  }
  return false;
}

/** Read-only checks behind the widget's "what is wrong" banner. Never throws. */
export function diagnose(input: { settingsFile: string; runnerPath: string }): Diagnostics {
  const settings = readText(input.settingsFile);
  return {
    hooks: settings.includes('agent-tower-hook.js'),
    permissionHook: settings.includes('agent-tower-permission-hook.js'),
    sdk: sdkInstalled(input.runnerPath),
  };
}
