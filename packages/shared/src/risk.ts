/** Heuristic warning for shell commands that are hard to undo. Advisory only: it never blocks, it makes the UI ask twice. */

export interface Risk {
  reason: string;
}

const RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\brm\s+(?:-\w*[rf]\w*|--recursive|--force)\b/, 'Deletes files recursively or forcefully'],
  [/\bgit\s+push\b[^|;&\n]*(?:--force(?:-with-lease)?\b|\s-f\b)/, 'Force-pushes and can overwrite remote history'],
  [/\bgit\s+reset\s+--hard\b/, 'Discards uncommitted changes (git reset --hard)'],
  [/\bgit\s+clean\s+-\w*f/, 'Discards untracked files (git clean)'],
  [/\b(?:curl|wget)\b[^|;&\n]*\|\s*(?:sudo\s+)?(?:ba|z)?sh\b/, 'Pipes a download straight into a shell'],
  [/\bsudo\b/, 'Runs with administrator rights (sudo)'],
  [/\bchmod\s+(?:-R\s+)?[0-7]?777\b/, 'Opens file permissions to everyone'],
  [/\bdd\b[^|;&\n]*\bof=|\bmkfs\b|>\s*\/dev\/(?:sd|disk|nvme)/, 'Writes directly to a disk device'],
  [/\bdrop\s+(?:table|database|schema)\b/i, 'Drops a database object'],
];

export function assessRisk(toolName: string, input: unknown): Risk | undefined {
  if (toolName !== 'Bash' || typeof input !== 'object' || input === null) return undefined;
  const command = (input as { command?: unknown }).command;
  if (typeof command !== 'string') return undefined;
  const hit = RULES.find(([pattern]) => pattern.test(command));
  return hit ? { reason: hit[1] } : undefined;
}
