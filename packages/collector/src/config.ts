import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { COLLECTOR_PORT } from '@agent-tower/shared';

export interface CollectorConfig {
  homeDir: string;
  port: number;
  token: string;
  stateFile: string;
  spoolFile: string;
  webDir: string;
  runnerPath: string;
  /** Claude Code's settings.json, read-only (for diagnostics). */
  claudeSettingsFile: string;
  /** Folders whose projects/ subfolder may hold transcripts we read token usage from. */
  claudeDirs: string[];
  /** Daily summary (stats.json, mode 600). */
  statsFile: string;
  /** Test hook: replaces the real runner process spawner. */
  spawner?: import('./runs').RunSpawner;
}

const TOKEN_BYTES = 32;
const MIN_TOKEN_LENGTH = 32;
const PRIVATE_FILE_MODE = 0o600;
const PRIVATE_DIR_MODE = 0o700;

/**
 * Reads the token, or creates a random one. The file is always mode 600.
 * `override` (AGENT_TOWER_TOKEN) is for throwaway test collectors only; it is written to the same 600 file.
 */
export function ensureToken(tokenFile: string, override?: string): string {
  if (override && override.length >= MIN_TOKEN_LENGTH) {
    fs.writeFileSync(tokenFile, `${override}\n`, { mode: PRIVATE_FILE_MODE });
    fs.chmodSync(tokenFile, PRIVATE_FILE_MODE);
    return override;
  }
  try {
    const existing = fs.readFileSync(tokenFile, 'utf8').trim();
    if (existing.length >= MIN_TOKEN_LENGTH) {
      fs.chmodSync(tokenFile, PRIVATE_FILE_MODE);
      return existing;
    }
  } catch {
    /* create below */
  }
  const token = crypto.randomBytes(TOKEN_BYTES).toString('hex');
  fs.writeFileSync(tokenFile, `${token}\n`, { mode: PRIVATE_FILE_MODE });
  fs.chmodSync(tokenFile, PRIVATE_FILE_MODE);
  return token;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): CollectorConfig {
  const homeDir = env.AGENT_TOWER_HOME || path.join(os.homedir(), '.agent-tower');
  fs.mkdirSync(homeDir, { recursive: true, mode: PRIVATE_DIR_MODE });
  const claudeDir = env.AGENT_TOWER_CLAUDE_DIR || path.join(os.homedir(), '.claude');
  return {
    homeDir,
    port: Number(env.AGENT_TOWER_PORT) || COLLECTOR_PORT,
    token: ensureToken(path.join(homeDir, 'token'), env.AGENT_TOWER_TOKEN),
    stateFile: path.join(homeDir, 'state.json'),
    spoolFile: path.join(homeDir, 'spool.jsonl'),
    webDir: env.AGENT_TOWER_WEB_DIR || path.resolve(__dirname, '../../widget/web'),
    runnerPath: path.resolve(__dirname, '../../runner/dist/main.js'),
    claudeSettingsFile: path.join(claudeDir, 'settings.json'),
    claudeDirs: [...new Set([claudeDir, env.CLAUDE_CONFIG_DIR].filter((d): d is string => Boolean(d)))],
    statsFile: path.join(homeDir, 'stats.json'),
  };
}
