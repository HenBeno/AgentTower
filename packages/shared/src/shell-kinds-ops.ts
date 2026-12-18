/** Handlers for infrastructure, files, network and system programs (see shell-kinds.ts for dev tools). */
import { info, type CommandInfo } from './command-info';
import { baseName, flagValue, hostOf, listNames, positional, type SimpleCommand } from './shell-words';

export type Handler = (cmd: SimpleCommand) => CommandInfo | undefined;

// ---------- containers ----------

const DOCKER_VALUE_FLAGS = new Set(['-p', '-v', '-e', '-w', '-u', '--name', '--network', '--env', '--volume', '--publish', '--entrypoint', '--user', '--mount', '--platform', '-f', '--file']);

/** Positional args that are not the value of a flag such as `-p 80:80`. */
function dockerPositional(args: readonly string[]): string[] {
  return args.filter((a, i) => !a.startsWith('-') && !DOCKER_VALUE_FLAGS.has(args[i - 1] ?? ''));
}

function compose(sub: string): CommandInfo {
  if (sub === 'up') return info('docker', 'Docker compose', 'caution', 'Start the compose services');
  if (sub === 'down') return info('docker', 'Docker compose', 'caution', 'Stop and remove the compose services');
  return info('docker', 'Docker compose', 'normal', `Run docker compose ${sub}`.trim());
}

const docker: Handler = ({ program, args }) => {
  const [sub = '', next = ''] = dockerPositional(args);
  if (program === 'docker-compose') return compose(sub);
  if (sub === 'compose') return compose(next);
  if (sub === 'run') return info('docker', 'Docker run', 'caution', `Start a container from ${next || 'an image'}`);
  if (sub === 'build') return info('docker', 'Docker build', 'normal', 'Build a container image');
  if (sub === 'push') return info('docker', 'Docker push', 'caution', `Push ${next || 'an image'} to a registry`, 'Allow push');
  if (sub === 'rm' || sub === 'rmi' || next === 'prune' || sub === 'prune') {
    return info('docker', 'Docker · delete', 'danger', next === 'prune' ? 'Delete unused containers, images and volumes' : 'Delete containers or images', 'Allow delete');
  }
  if (['ps', 'images', 'logs', 'inspect', 'stats'].includes(sub)) return info('docker', 'Docker · read', 'normal', 'Look at containers');
  return info('docker', `Docker ${sub}`.trim(), 'normal', `Run docker ${sub}`.trim());
};

const KUBE_READ = new Set(['get', 'describe', 'logs', 'top', 'explain', 'version', 'status', 'list', 'history']);
const KUBE_DELETE = new Set(['delete', 'uninstall', 'drain']);
const KUBE_VALUE_FLAGS = new Set(['-n', '--namespace', '--context', '-f', '--filename', '-l', '--selector', '-o', '--output']);

const kube: Handler = ({ program, args }) => {
  const [sub = '', ...targets] = args.filter((a, i) => !a.startsWith('-') && !KUBE_VALUE_FLAGS.has(args[i - 1] ?? ''));
  const ns = flagValue(args, ['-n', '--namespace']);
  const where = ns ? ` (namespace ${ns})` : '';
  const label = `${program === 'helm' ? 'Helm' : 'Kubernetes'} ${sub}`.trim();
  if (KUBE_READ.has(sub)) return info('kubernetes', label, 'normal', `Look at the cluster${where}`);
  if (KUBE_DELETE.has(sub)) return info('kubernetes', label, 'danger', `Delete ${targets.join(' ') || 'resources'} from the cluster${where}`, 'Allow delete');
  if (sub === 'exec') return info('kubernetes', label, 'caution', `Run a command inside a pod${where}`);
  return info('kubernetes', label, 'caution', `Change the cluster: ${sub}${where}`);
};

const terraform: Handler = ({ args }) => {
  const sub = positional(args)[0] ?? '';
  if (sub === 'apply') return info('terraform', 'Terraform apply', 'danger', 'Apply infrastructure changes', 'Allow apply');
  if (sub === 'destroy') return info('terraform', 'Terraform destroy', 'danger', 'Destroy infrastructure', 'Allow destroy');
  return info('terraform', `Terraform ${sub}`.trim(), 'normal', sub === 'plan' ? 'Preview infrastructure changes' : `Run terraform ${sub}`.trim());
};

// ---------- network and remote ----------

const SENDS_DATA = /^(-d|--data.*|-F|--form|-T|--upload-file|--json)$/;

const curl: Handler = ({ program, args }) => {
  const url = args.find((a) => /^https?:\/\//.test(a)) ?? positional(args).find((a) => a.includes('.'));
  const host = (url && (hostOf(url) ?? hostOf(`https://${url}`))) || 'a server';
  if (program === 'wget') return info('network', 'Network', 'caution', `Download from ${host}`);
  const method = (flagValue(args, ['-X', '--request']) ?? '').toUpperCase();
  const sends = args.some((a) => SENDS_DATA.test(a)) || ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  return sends ? info('network', 'Network · send', 'caution', `Send data to ${host}`) : info('network', 'Network', 'normal', `Request ${host}`);
};

const SSH_VALUE_FLAGS = new Set(['-i', '-p', '-o', '-l', '-J', '-F', '-P']);

const remote: Handler = ({ program, args }) => {
  const words = args.filter((a, i) => !a.startsWith('-') && !SSH_VALUE_FLAGS.has(args[i - 1] ?? ''));
  const hostArg = program === 'ssh' ? words[0] : words.find((a) => a.includes(':'));
  const host = (hostArg ?? 'a server').split(':')[0]!.replace(/^.*@/, '');
  return program === 'ssh'
    ? info('remote', 'Remote', 'caution', `Connect to ${host}`)
    : info('remote', 'Remote copy', 'caution', `Copy files to or from ${host}`);
};

// ---------- files ----------

const rm: Handler = ({ args }) => {
  const targets = positional(args).map(baseName);
  const recursive = args.some((a) => /^-[a-zA-Z]*[rR]/.test(a) || a === '--recursive');
  const names = listNames(targets) || 'files';
  return recursive
    ? info('delete', 'Delete files', 'danger', `Delete ${names} and everything inside`, 'Allow delete')
    : info('delete', 'Delete files', 'caution', `Delete ${names}`, 'Allow delete');
};

const FILE_OPS: Record<string, [CommandInfo['tone'], string]> = {
  mv: ['normal', 'Move or rename files'], cp: ['normal', 'Copy files'], mkdir: ['normal', 'Create a folder'], touch: ['normal', 'Create a file'],
  chmod: ['caution', 'Change file permissions'], chown: ['caution', 'Change file owner'], ln: ['normal', 'Create a link'],
};

const fileOp: Handler = ({ program }) => {
  const [tone, action] = FILE_OPS[program]!;
  return info('files', 'Files', tone, action);
};

const READ_ONLY = ['cd', 'ls', 'cat', 'head', 'tail', 'grep', 'rg', 'find', 'fd', 'wc', 'pwd', 'echo', 'which', 'awk', 'sed', 'sort', 'uniq', 'jq',
  'tree', 'file', 'stat', 'du', 'df', 'printenv', 'date', 'less', 'diff', 'realpath', 'dirname', 'basename', 'true', 'test', 'sleep', 'type'];

const readOnly: Handler = ({ program, args }) =>
  program === 'sed' && args.includes('-i') ? info('files', 'Files', 'caution', 'Edit files in place (sed)') : info('read', 'Shell · read', 'normal', 'Look at files');

// ---------- system and build ----------

const systemPackages: Handler = ({ program, args }) => {
  const [sub = '', ...pkgs] = positional(args);
  const installs = ['install', 'reinstall', 'upgrade', 'add'].includes(sub);
  return info('system', 'System', installs ? 'caution' : 'normal', installs ? `Install ${listNames(pkgs) || 'system packages'} with ${program}` : `Run ${program} ${sub}`.trim());
};

const processes: Handler = ({ program }) =>
  ['shutdown', 'reboot', 'halt'].includes(program)
    ? info('system', 'System', 'danger', 'Shut down or restart the computer')
    : info('system', 'System', 'caution', 'Stop running processes', 'Allow stop');

const build: Handler = ({ program, args }) => {
  const target = positional(args)[0] ?? '';
  const name = program.replace(/^\.\//, '');
  if (/test/.test(target)) return info('build', `Build · ${name}`, 'normal', 'Run the tests');
  if (/^(build|assemble|compile|package)$/.test(target)) return info('build', `Build · ${name}`, 'normal', 'Build the project');
  if (/^(publish|deploy|release)$/.test(target)) return info('build', `Build · ${name}`, 'danger', `${target[0]!.toUpperCase()}${target.slice(1)} with ${name}`);
  return info('build', `Build · ${name}`, 'normal', `Run ${name} ${target}`.trim());
};

const table = (names: readonly string[], handler: Handler): Record<string, Handler> => Object.fromEntries(names.map((n) => [n, handler]));

export const opsHandlers: Record<string, Handler> = {
  ...table(['docker', 'podman', 'docker-compose'], docker),
  ...table(['kubectl', 'helm', 'oc', 'k'], kube),
  ...table(['terraform', 'tofu', 'terragrunt'], terraform),
  ...table(['curl', 'wget', 'http', 'https'], curl),
  ...table(['ssh', 'scp', 'rsync', 'sftp'], remote),
  ...table(['rm', 'rmdir', 'unlink', 'shred', 'trash'], rm),
  ...table(Object.keys(FILE_OPS), fileOp),
  ...table(READ_ONLY, readOnly),
  ...table(['brew', 'apt', 'apt-get', 'yum', 'dnf', 'port', 'choco', 'winget', 'snap'], systemPackages),
  ...table(['kill', 'pkill', 'killall', 'shutdown', 'reboot', 'halt'], processes),
  ...table(['make', 'gradle', 'gradlew', 'mvn', 'mvnw', 'cargo', 'go', 'dotnet', 'swift', 'xcodebuild', 'cmake', 'bazel'], build),
};
