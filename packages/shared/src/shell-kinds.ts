/** Per-program handlers for classifyShell. Each returns undefined to fall back to "Run <program>". */
import { info, type CommandInfo } from './command-info';
import { baseName, flagValue, hostOf, listNames, positional, type SimpleCommand } from './shell-words';
import { opsHandlers, type Handler } from './shell-kinds-ops';
import { truncate } from './text';

// ---------- git ----------

/** Skips git's global options (-C path, -c key=value) to find the subcommand. */
function gitSub(args: readonly string[]): { sub: string; rest: string[] } {
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === '-C' || a === '-c') { i++; continue; }
    if (!a.startsWith('-')) return { sub: a, rest: args.slice(i + 1) };
  }
  return { sub: '', rest: [] };
}

const FORCE = /^(-f|--force|--force-with-lease(=.*)?|--force-if-includes)$/;

function gitPush(rest: readonly string[]): CommandInfo {
  const [remote, ref] = positional(rest);
  const force = rest.some((a) => FORCE.test(a)) || Boolean(ref?.startsWith('+'));
  if (rest.includes('--delete') || rest.includes('-d')) {
    return info('git', 'Git push · delete', 'danger', `Delete branch ${ref ?? 'a branch'} on ${remote ?? 'the remote'}`, 'Allow delete');
  }
  const target = `Push ${ref ? ref.replace(/^\+/, '') : 'the current branch'} to ${remote ?? 'the remote'}`;
  return force
    ? info('git', 'Git push · force', 'danger', `${target}, replacing remote history`, 'Allow push')
    : info('git', 'Git push', 'caution', target, 'Allow push');
}

function gitCommit(rest: readonly string[]): CommandInfo {
  if (rest.includes('--amend')) return info('git', 'Git commit · amend', 'caution', 'Rewrite the last commit', 'Allow commit');
  const message = flagValue(rest, ['-m', '--message']);
  return info('git', 'Git commit', 'normal', message ? `Commit: "${truncate(message, 50)}"` : 'Create a commit', 'Allow commit');
}

const GIT_READ: Record<string, string> = {
  status: 'Look at the repository status', diff: 'Look at the changes', log: 'Look at the commit history',
  show: 'Look at a commit', blame: 'Look at who changed each line', fetch: 'Fetch from the remote', remote: 'Look at the remotes',
};

function gitBranch(rest: readonly string[]): CommandInfo {
  const name = positional(rest)[0];
  if (rest.includes('-D') || rest.includes('-d') || rest.includes('--delete')) {
    return info('git', 'Git branch · delete', rest.includes('-D') ? 'danger' : 'caution', `Delete local branch ${name ?? ''}`.trim(), 'Allow delete');
  }
  return info('git', 'Git branch', 'normal', name ? `Create branch ${name}` : 'List the branches');
}

const git: Handler = ({ args }) => {
  const { sub, rest } = gitSub(args);
  const first = positional(rest)[0];
  if (sub === 'push') return gitPush(rest);
  if (sub === 'commit') return gitCommit(rest);
  if (sub === 'branch') return gitBranch(rest);
  if (GIT_READ[sub]) return info('git', 'Git · read', 'normal', GIT_READ[sub]!);
  if (sub === 'reset') {
    return rest.includes('--hard')
      ? info('git', 'Git reset · hard', 'danger', 'Discard all uncommitted changes')
      : info('git', 'Git reset', 'caution', 'Unstage changes or move the branch back');
  }
  if (sub === 'clean') return info('git', 'Git clean', 'danger', 'Delete untracked files', 'Allow delete');
  if (sub === 'restore' || (sub === 'checkout' && rest.includes('--'))) return info('git', `Git ${sub}`, 'caution', 'Discard changes in files');
  if (sub === 'checkout' || sub === 'switch') return info('git', `Git ${sub}`, 'normal', first ? `Switch to ${first}` : 'Switch branches');
  if (sub === 'merge') return info('git', 'Git merge', 'caution', `Merge ${first ?? 'a branch'} into the current branch`);
  if (sub === 'rebase') return info('git', 'Git rebase', 'caution', `Rebase onto ${first ?? 'another branch'}`);
  if (sub === 'pull') return info('git', 'Git pull', 'caution', 'Pull and merge changes from the remote');
  if (sub === 'add') return info('git', 'Git add', 'normal', 'Stage changes for the next commit');
  if (sub === 'stash') return info('git', 'Git stash', ['drop', 'clear'].includes(first ?? '') ? 'caution' : 'normal', first === 'pop' ? 'Restore stashed changes' : 'Set changes aside (stash)');
  return info('git', sub ? `Git ${sub}` : 'Git', 'normal', sub ? `Run git ${sub}` : 'Run git');
};

const gh: Handler = ({ args }) => {
  const [area = '', verb = ''] = positional(args);
  const label = `GitHub ${area}`.trim();
  if (area === 'pr' && verb === 'create') return info('github', label, 'caution', 'Open a pull request');
  if (area === 'pr' && verb === 'merge') return info('github', label, 'caution', 'Merge a pull request', 'Allow merge');
  if (area === 'repo' && verb === 'delete') return info('github', label, 'danger', 'Delete a GitHub repository', 'Allow delete');
  if (area === 'release' && verb === 'create') return info('github', label, 'caution', 'Publish a release');
  return info('github', label, 'normal', `Run gh ${area} ${verb}`.trim());
};

// ---------- Node ----------

const TEST_RUNNERS: Record<string, string> = { jest: 'Jest', vitest: 'Vitest', mocha: 'Mocha', playwright: 'Playwright', ava: 'AVA' };
const LOOKS_LIKE_PATH = /[./]/;

function nodeTool(tool: string, rest: readonly string[]): CommandInfo {
  const runner = TEST_RUNNERS[tool];
  if (runner) {
    const target = positional(rest).filter((a) => a !== 'test' && LOOKS_LIKE_PATH.test(a)).pop();
    return info('node', 'Node · tests', 'normal', target ? `Run ${runner} on ${baseName(target)}` : `Run ${runner}`);
  }
  if (tool === 'tsc') return info('node', 'Node · build', 'normal', 'Type-check the project');
  if (tool === 'eslint') return info('node', 'Node · lint', 'normal', 'Check the code with ESLint');
  if (tool === 'prettier') return info('node', 'Node · format', rest.includes('--write') ? 'caution' : 'normal', 'Format files with Prettier');
  return info('node', 'Node', 'normal', `Run ${tool}`);
}

const INSTALL = new Set(['install', 'i', 'ci', 'add']);
const REMOVE = new Set(['uninstall', 'remove', 'rm', 'un']);
const NPM_BUILTINS = new Set(['init', 'link', 'outdated', 'audit', 'ls', 'list', 'view', 'info', 'pack', 'login', 'version', 'why', 'config']);

function packageManager({ program, args }: SimpleCommand): CommandInfo {
  const [sub = program === 'npm' ? '' : 'install', ...more] = positional(args);
  if (INSTALL.has(sub)) {
    return info('node', 'Node · install', 'caution', more.length > 0 ? `Install ${listNames(more)}` : 'Install the project dependencies', 'Allow install');
  }
  if (REMOVE.has(sub)) return info('node', 'Node · uninstall', 'caution', `Remove ${listNames(more) || 'packages'}`);
  if (sub === 'publish') return info('node', 'Node · publish', 'danger', 'Publish the package to the registry', 'Allow publish');
  if (sub === 'test' || sub === 't') return info('node', 'Node · tests', 'normal', 'Run the test suite');
  if (sub === 'exec' || sub === 'x' || sub === 'dlx') return npx({ program, args: args.slice(args.indexOf(sub) + 1), sudo: false });
  const script = sub === 'run' || sub === 'run-script' ? more[0] : program !== 'npm' && !NPM_BUILTINS.has(sub) ? sub : undefined;
  if (script) return info('node', /test/.test(script) ? 'Node · tests' : 'Node · script', 'normal', `Run the "${script}" script`);
  return info('node', 'Node', 'normal', `Run ${program} ${sub}`.trim());
}

function npx({ args }: SimpleCommand): CommandInfo {
  const tool = positional(args)[0];
  return tool ? nodeTool(baseName(tool), args.slice(args.indexOf(tool) + 1)) : info('node', 'Node', 'normal', 'Run a package');
}

const node: Handler = ({ args }) => {
  if (args.includes('-e') || args.includes('--eval')) return info('node', 'Node', 'caution', 'Run inline Node code');
  const file = positional(args)[0];
  return info('node', 'Node', 'normal', file ? `Run ${baseName(file)} with Node` : 'Start Node');
};

// ---------- Python ----------

function pythonModule(module: string, rest: readonly string[]): CommandInfo {
  if (module === 'pytest') return info('python', 'Python · tests', 'normal', 'Run Python tests');
  if (module === 'pip') return pip({ program: 'pip', args: [...rest], sudo: false })!;
  return info('python', 'Python', 'normal', `Run the ${module} module`);
}

const pip: Handler = ({ args }) => {
  const [sub, ...pkgs] = positional(args);
  if (sub === 'install') return info('python', 'Python · install', 'caution', pkgs.length > 0 && !args.includes('-r') ? `Install ${listNames(pkgs)}` : 'Install Python packages', 'Allow install');
  if (sub === 'uninstall') return info('python', 'Python · uninstall', 'caution', `Remove ${listNames(pkgs) || 'Python packages'}`);
  return info('python', 'Python', 'normal', `Run pip ${sub ?? ''}`.trim());
};

const python: Handler = ({ args }) => {
  const m = args.indexOf('-m');
  if (m >= 0 && args[m + 1]) return pythonModule(args[m + 1]!, args.slice(m + 2));
  if (args.includes('-c')) return info('python', 'Python', 'caution', 'Run inline Python code');
  const file = positional(args)[0];
  return info('python', 'Python', 'normal', file ? `Run ${baseName(file)} with Python` : 'Start Python');
};

const pythonTool: Handler = ({ program, args }) => {
  if (program === 'pytest') return info('python', 'Python · tests', 'normal', 'Run Python tests');
  const [sub, ...pkgs] = positional(args);
  if (sub === 'add' || sub === 'install' || sub === 'sync') return info('python', 'Python · install', 'caution', pkgs.length > 0 ? `Install ${listNames(pkgs)}` : 'Install Python packages', 'Allow install');
  if (sub === 'run') return info('python', 'Python', 'normal', `Run ${pkgs[0] ? baseName(pkgs[0]) : 'a command'}`);
  return info('python', 'Python', 'normal', `Run ${program} ${sub ?? ''}`.trim());
};

const directTool: Handler = ({ program, args }) => nodeTool(program, args);

export const shellHandlers: Record<string, Handler> = {
  git, gh,
  npm: packageManager, yarn: packageManager, pnpm: packageManager, bun: packageManager,
  npx, bunx: npx, node, tsx: node, 'ts-node': node,
  jest: directTool, vitest: directTool, mocha: directTool, playwright: directTool, tsc: directTool, eslint: directTool, prettier: directTool,
  python, python3: python, py: python, pip, pip3: pip, pytest: pythonTool, uv: pythonTool, poetry: pythonTool, pipenv: pythonTool,
  ...opsHandlers,
};
