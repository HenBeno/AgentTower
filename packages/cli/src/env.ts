import * as os from 'node:os';
import * as path from 'node:path';
import type { HookRuntime } from './hook-command';
import { LAUNCH_LABEL } from './launchd';

/**
 * How the collector stays running:
 * - launchd: dev install on macOS from the repo (LaunchAgent).
 * - app: the Agent Tower app starts the collector itself and opens at login (macOS and Windows).
 */
export type ServiceMode = 'launchd' | 'app';

export interface CliEnv {
  platform: NodeJS.Platform;
  claudeDir: string;
  settingsPath: string;
  launchAgentsDir: string;
  plistPath: string;
  homeDir: string;
  customHome: boolean;
  backupDir: string;
  manifestPath: string;
  originalBackupPath: string;
  logFile: string;
  hookPath: string;
  permissionHookPath: string;
  collectorPath: string;
  /** Kept for the LaunchAgent and doctor; equals runtime.exe. */
  nodePath: string;
  runtime: HookRuntime;
  service: ServiceMode;
  port: number;
  skipLaunchctl: boolean;
}

export interface EnvOverrides {
  /** Folder that holds hook/, collector/ ... (each with dist/). Defaults to this repo's packages/. */
  packagesDir?: string;
  runtime?: HookRuntime;
  service?: ServiceMode;
  platform?: NodeJS.Platform;
}

export function resolveEnv(env: NodeJS.ProcessEnv, flags: ReadonlySet<string>, overrides: EnvOverrides = {}): CliEnv {
  const home = os.homedir();
  const platform = overrides.platform ?? process.platform;
  const claudeDir = env.AGENT_TOWER_CLAUDE_DIR || path.join(home, '.claude');
  const launchAgentsDir = env.AGENT_TOWER_LAUNCH_AGENTS_DIR || path.join(home, 'Library', 'LaunchAgents');
  const homeDir = env.AGENT_TOWER_HOME || path.join(home, '.agent-tower');
  const packages = overrides.packagesDir ?? path.resolve(__dirname, '../..');
  const runtime = overrides.runtime ?? { exe: process.execPath, runAsNode: false };
  const service = overrides.service ?? (platform === 'darwin' ? 'launchd' : 'app');
  return {
    platform,
    claudeDir,
    settingsPath: path.join(claudeDir, 'settings.json'),
    launchAgentsDir,
    plistPath: path.join(launchAgentsDir, `${LAUNCH_LABEL}.plist`),
    homeDir,
    customHome: Boolean(env.AGENT_TOWER_HOME),
    backupDir: path.join(homeDir, 'backups'),
    manifestPath: path.join(homeDir, 'install.json'),
    originalBackupPath: path.join(homeDir, 'backups', 'settings.original.json'),
    logFile: path.join(homeDir, 'collector.log'),
    hookPath: path.join(packages, 'hook', 'dist', 'agent-tower-hook.js'),
    permissionHookPath: path.join(packages, 'hook', 'dist', 'agent-tower-permission-hook.js'),
    collectorPath: path.join(packages, 'collector', 'dist', 'index.js'),
    nodePath: runtime.exe,
    runtime,
    service,
    port: Number(env.AGENT_TOWER_PORT) || 47821,
    skipLaunchctl: flags.has('--no-launchctl') || env.AGENT_TOWER_SKIP_LAUNCHCTL === '1',
  };
}
