import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Settings } from './settings';

const PRIVATE_FILE_MODE = 0o600;
const PRIVATE_DIR_MODE = 0o700;
const DEFAULT_INDENT = '  ';

export function readIfExists(file: string): string | undefined {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/** Parses a settings file. Throws a readable error on invalid JSON so we never overwrite it. */
export function parseSettings(text: string | undefined, file: string): Settings {
  if (text === undefined || text.trim() === '') return {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('not an object');
    return parsed as Settings;
  } catch (error) {
    throw new Error(`${file} is not valid JSON (${(error as Error).message}); refusing to modify it`);
  }
}

function detectIndent(text: string | undefined): string {
  const match = text ? /^([ \t]+)"/m.exec(text) : null;
  return match?.[1] ?? DEFAULT_INDENT;
}

export function serializeSettings(settings: Settings, previousText: string | undefined): string {
  return `${JSON.stringify(settings, null, detectIndent(previousText))}\n`;
}

export function writeAtomic(file: string, content: string, mode?: number): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const existingMode = fs.existsSync(file) ? fs.statSync(file).mode & 0o777 : undefined;
  const tmp = `${file}.agent-tower-tmp`;
  fs.writeFileSync(tmp, content, { mode: mode ?? existingMode ?? 0o644 });
  fs.renameSync(tmp, file);
}

export function writePrivate(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: PRIVATE_DIR_MODE });
  fs.writeFileSync(file, content, { mode: PRIVATE_FILE_MODE });
  fs.chmodSync(file, PRIVATE_FILE_MODE);
}

export function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}
