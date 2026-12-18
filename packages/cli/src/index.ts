#!/usr/bin/env node
import { doctor } from './doctor';
import { resolveEnv } from './env';
import { install, uninstall } from './install';

const USAGE = `agent-tower <command> [flags]

  install     merge hooks into ~/.claude/settings.json (with backup) and set up the LaunchAgent
  uninstall   remove hooks and the LaunchAgent, restoring the original settings
  doctor      check the installation

flags: --dry-run  --no-launchctl  --purge (uninstall: also delete ~/.agent-tower)
`;

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  const flags = new Set(rest.filter((a) => a.startsWith('--')));
  const env = resolveEnv(process.env, flags);
  switch (command) {
    case 'install':
      print(install(env, flags.has('--dry-run')).lines);
      return 0;
    case 'uninstall':
      print(uninstall(env, flags.has('--dry-run'), flags.has('--purge')).lines);
      return 0;
    case 'doctor': {
      const checks = await doctor(env);
      print(checks.map((c) => `${c.ok ? '✓' : '✗'} ${c.name.padEnd(24)} ${c.detail}`));
      return checks.every((c) => c.ok) ? 0 : 1;
    }
    default:
      process.stdout.write(USAGE);
      return command ? 2 : 0;
  }
}

function print(lines: string[]): void {
  process.stdout.write(`${lines.join('\n')}\n`);
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    process.stderr.write(`error: ${(error as Error).message}\n`);
    process.exit(1);
  },
);
