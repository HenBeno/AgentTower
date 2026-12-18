import * as fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import type { CliEnv } from './env';
import { parseSettings, readIfExists, serializeSettings, timestamp, writeAtomic, writePrivate } from './files';
import { buildPlist, loadAgent, unloadAgent } from './launchd';
import { hookCommand } from './hook-command';
import { HOOK_EVENTS, addHooks, removeHooks } from './settings';

interface Manifest {
  settingsPath: string;
  /** False when settings.json did not exist before install. */
  settingsExisted: boolean;
  originalBackup: string | null;
  plistPath: string;
  nodePath: string;
  hookPath: string;
  installedAt: string;
}

export interface Report {
  lines: string[];
}

function requireBuilt(env: CliEnv): void {
  for (const file of [env.hookPath, env.permissionHookPath, env.collectorPath]) {
    if (!fs.existsSync(file)) throw new Error(`missing ${file}; run "npm run build" first`);
  }
}

function readManifest(env: CliEnv): Manifest | undefined {
  const text = readIfExists(env.manifestPath);
  return text ? (JSON.parse(text) as Manifest) : undefined;
}

export function install(env: CliEnv, dryRun: boolean): Report {
  requireBuilt(env);
  const lines: string[] = [];
  const originalText = readIfExists(env.settingsPath);
  const current = parseSettings(originalText, env.settingsPath);
  const board = hookCommand(env.runtime, env.hookPath, env.platform);
  const next = addHooks(current, board, hookCommand(env.runtime, env.permissionHookPath, env.platform));
  const launchd = env.service === 'launchd';
  const plist = buildPlist({
    nodePath: env.nodePath,
    collectorPath: env.collectorPath,
    homeDir: env.homeDir,
    logFile: env.logFile,
    customHome: env.customHome,
  });

  lines.push(`runtime:         ${env.runtime.exe}${env.runtime.runAsNode ? ' (app binary as node)' : ''}`);
  lines.push(`hook command:    ${board.command}${board.shell ? ` (shell: ${board.shell})` : ''}`);
  lines.push('approvals hook:  PermissionRequest waits up to 60s for the widget (blocking; falls back to the normal dialog)');
  lines.push(`settings:        ${env.settingsPath} (+${HOOK_EVENTS.length} events, existing hooks preserved)`);
  lines.push(launchd ? `LaunchAgent:     ${env.plistPath}${env.skipLaunchctl ? ' (not loaded: launchctl skipped)' : ''}` : 'collector:       started by the Agent Tower app (opens at login)');
  if (dryRun) {
    lines.push('dry run: nothing written');
    return { lines };
  }

  const first = readManifest(env);
  const stamp = timestamp();
  if (originalText !== undefined) {
    writePrivate(`${env.backupDir}/settings.${stamp}.json`, originalText);
    if (!first) writePrivate(env.originalBackupPath, originalText);
  }
  const manifest: Manifest = first ?? {
    settingsPath: env.settingsPath,
    settingsExisted: originalText !== undefined,
    originalBackup: originalText !== undefined ? env.originalBackupPath : null,
    plistPath: env.plistPath,
    nodePath: env.nodePath,
    hookPath: env.hookPath,
    installedAt: new Date().toISOString(),
  };
  writeAtomic(env.settingsPath, serializeSettings(next, originalText));
  writePrivate(env.manifestPath, `${JSON.stringify({ ...manifest, nodePath: env.nodePath, hookPath: env.hookPath }, null, 2)}\n`);
  lines.push(`backup:          ${env.backupDir}/settings.${stamp}.json`);

  if (!launchd) return { lines };
  writeAtomic(env.plistPath, plist, 0o644);
  if (!env.skipLaunchctl) {
    const failure = loadAgent(env.plistPath);
    lines.push(failure ? `WARNING: ${failure}` : 'LaunchAgent loaded; collector is running');
  }
  return { lines };
}

export function uninstall(env: CliEnv, dryRun: boolean, purge: boolean): Report {
  const lines: string[] = [];
  const manifest = readManifest(env);
  const currentText = readIfExists(env.settingsPath);
  const current = parseSettings(currentText, env.settingsPath);
  const cleaned = removeHooks(current);
  const originalText = manifest?.originalBackup ? readIfExists(manifest.originalBackup) : undefined;

  const matchesOriginal = originalText !== undefined && isDeepStrictEqual(cleaned, parseSettings(originalText, 'backup'));
  const createdByUs = manifest?.settingsExisted === false && Object.keys(cleaned).length === 0;
  lines.push(
    createdByUs
      ? `settings:   ${env.settingsPath} was created by install; will be removed`
      : matchesOriginal
        ? `settings:   ${env.settingsPath} restored byte-for-byte from the original backup`
        : `settings:   Agent Tower hooks removed from ${env.settingsPath} (other changes since install kept)`,
  );
  const launchd = env.service === 'launchd';
  if (launchd) lines.push(`LaunchAgent: ${env.plistPath} will be unloaded and removed`);
  if (dryRun) {
    lines.push('dry run: nothing changed');
    return { lines };
  }

  if (currentText !== undefined) writePrivate(`${env.backupDir}/settings.pre-uninstall.${timestamp()}.json`, currentText);
  if (createdByUs) fs.rmSync(env.settingsPath, { force: true });
  else if (matchesOriginal && originalText !== undefined) writeAtomic(env.settingsPath, originalText);
  else if (cleaned !== current) writeAtomic(env.settingsPath, serializeSettings(cleaned, currentText));

  if (launchd) {
    if (!env.skipLaunchctl) unloadAgent();
    fs.rmSync(env.plistPath, { force: true });
  }
  fs.rmSync(env.manifestPath, { force: true });
  if (matchesOriginal || createdByUs) fs.rmSync(env.originalBackupPath, { force: true });
  if (purge) fs.rmSync(env.homeDir, { recursive: true, force: true });
  lines.push(purge ? `purged ${env.homeDir}` : `kept data and backups in ${env.homeDir} (use --purge to delete)`);
  return { lines };
}
