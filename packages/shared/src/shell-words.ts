/**
 * Just enough shell parsing to name what a command does: words with quotes resolved, split into
 * simple commands at && || ; | and newlines. Not a shell: no expansion, never executes anything.
 */

const OPERATORS = new Set(['&&', '||', ';', '|', '\n', '&']);

function tokenize(command: string): string[] {
  const tokens: string[] = [];
  let word = '';
  let quote: '"' | "'" | undefined;
  let started = false;
  const flush = () => { if (started) tokens.push(word); word = ''; started = false; };
  for (let i = 0; i < command.length; i++) {
    const c = command[i]!;
    if (quote) {
      if (c === quote) quote = undefined;
      else if (c === '\\' && quote === '"' && i + 1 < command.length) word += command[++i];
      else word += c;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; started = true; continue; }
    if (c === '\\' && i + 1 < command.length) { word += command[++i]; started = true; continue; }
    const two = command.slice(i, i + 2);
    if (two === '&&' || two === '||') { flush(); tokens.push(two); i++; continue; }
    if (OPERATORS.has(c)) { flush(); tokens.push(c); continue; }
    if (c === ' ' || c === '\t') { flush(); continue; }
    word += c;
    started = true;
  }
  flush();
  return tokens;
}

/** Simple commands as word lists: `cd a && git push | cat` -> [[cd, a], [git, push], [cat]]. */
export function splitShell(command: string): string[][] {
  const segments: string[][] = [[]];
  for (const token of tokenize(command)) {
    if (OPERATORS.has(token) || token === '&&' || token === '||') segments.push([]);
    else segments[segments.length - 1]!.push(token);
  }
  return segments.filter((s) => s.length > 0);
}

const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const WRAPPERS = new Set(['env', 'time', 'nohup', 'exec', 'command', 'nice']);

export interface SimpleCommand {
  program: string;
  args: string[];
  sudo: boolean;
}

/** Drops VAR=x prefixes, wrappers (env, time...) and sudo (remembered); program is the basename. */
export function simpleCommand(words: readonly string[]): SimpleCommand | undefined {
  let i = 0;
  let sudo = false;
  while (i < words.length) {
    const w = words[i]!;
    if (ASSIGNMENT.test(w) || WRAPPERS.has(w)) { i++; continue; }
    if (w === 'sudo') {
      sudo = true;
      i++;
      while (i < words.length && words[i]!.startsWith('-')) i += words[i] === '-u' ? 2 : 1;
      continue;
    }
    break;
  }
  const program = words[i];
  if (program === undefined) return undefined;
  return { program: baseName(program), args: words.slice(i + 1), sudo };
}

export function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

/** Arguments that are not flags. */
export function positional(args: readonly string[]): string[] {
  return args.filter((a) => !a.startsWith('-'));
}

/** Value of `-n x`, `--namespace x` or `--namespace=x`. */
export function flagValue(args: readonly string[], names: readonly string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    for (const n of names) {
      if (a === n) return args[i + 1];
      if (n.startsWith('--') && a.startsWith(`${n}=`)) return a.slice(n.length + 1);
    }
  }
  return undefined;
}

/** "a, b" or "a, b and 3 more". */
export function listNames(names: readonly string[], max = 2): string {
  const shown = names.slice(0, max).join(', ');
  return names.length > max ? `${shown} and ${names.length - max} more` : shown;
}

export function hostOf(url: string): string | undefined {
  try {
    return new URL(url).hostname || undefined;
  } catch {
    return undefined;
  }
}
