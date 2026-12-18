import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyCommand, splitShell } from './command-kind';

const bash = (command: string) => classifyCommand('Bash', { command });

test('splitShell: quotes, operators and env prefixes', () => {
  assert.deepEqual(splitShell(`cd "/a b" && FOO=1 git commit -m 'fix: x && y' | cat`), [['cd', '/a b'], ['FOO=1', 'git', 'commit', '-m', 'fix: x && y'], ['cat']]);
});

test('git push: caution, names branch and remote, verb on the button', () => {
  const c = bash('git push origin feature/login');
  assert.equal(c.kind, 'git');
  assert.equal(c.tone, 'caution');
  assert.equal(c.label, 'Git push');
  assert.equal(c.action, 'Push feature/login to origin');
  assert.equal(c.allowLabel, 'Allow push');
});

test('git push --force-with-lease: danger, says history is replaced', () => {
  const c = bash('git push origin release/2.4 --force-with-lease');
  assert.equal(c.tone, 'danger');
  assert.equal(c.label, 'Git push · force');
  assert.equal(c.action, 'Push release/2.4 to origin, replacing remote history');
});

test('git push without arguments and git push --delete', () => {
  assert.equal(bash('git push').action, 'Push the current branch to the remote');
  const del = bash('git push origin --delete old-branch');
  assert.equal(del.tone, 'danger');
  assert.equal(del.action, 'Delete branch old-branch on origin');
});

test('git read-only commands are normal and plain', () => {
  for (const cmd of ['git status', 'git diff HEAD~1', 'git log --oneline -5', 'git -C /repo show abc']) {
    const c = bash(cmd);
    assert.equal(c.kind, 'git', cmd);
    assert.equal(c.tone, 'normal', cmd);
  }
  assert.equal(bash('git status').action, 'Look at the repository status');
});

test('git destructive commands are danger', () => {
  assert.equal(bash('git reset --hard origin/main').tone, 'danger');
  assert.equal(bash('git reset --hard origin/main').action, 'Discard all uncommitted changes');
  assert.equal(bash('git clean -fd').tone, 'danger');
  assert.equal(bash('git branch -D old').action, 'Delete local branch old');
});

test('git commit shows the message', () => {
  const c = bash(`git add -A && git commit -m "fix: login redirect"`);
  assert.equal(c.label, 'Git commit');
  assert.equal(c.action, 'Commit: "fix: login redirect"');
  assert.equal(c.allowLabel, 'Allow commit');
});

test('the most significant segment wins: cd then push is a push', () => {
  assert.equal(bash('cd /repo && git push').label, 'Git push');
});

test('node: jest via npx names the target file', () => {
  const c = bash('npx jest --silent tests/login.spec.ts');
  assert.equal(c.kind, 'node');
  assert.equal(c.label, 'Node · tests');
  assert.equal(c.tone, 'normal');
  assert.equal(c.action, 'Run Jest on login.spec.ts');
});

test('node: install, scripts, publish, plain node file', () => {
  const install = bash('npm install lodash zod');
  assert.equal(install.tone, 'caution');
  assert.equal(install.action, 'Install lodash, zod');
  assert.equal(bash('npm ci').action, 'Install the project dependencies');
  assert.equal(bash('npm run build').action, 'Run the "build" script');
  assert.equal(bash('npm test').action, 'Run the test suite');
  assert.equal(bash('npm publish').tone, 'danger');
  assert.equal(bash('node scripts/replay.js').action, 'Run replay.js with Node');
});

test('python, docker, kubernetes, terraform', () => {
  assert.equal(bash('pip install requests').kind, 'python');
  assert.equal(bash('python3 -m pytest tests/').action, 'Run Python tests');
  assert.equal(bash('docker run -it ubuntu bash').action, 'Start a container from ubuntu');
  assert.equal(bash('docker system prune -af').tone, 'danger');
  assert.equal(bash('kubectl get pods -n payments').tone, 'normal');
  const del = bash('kubectl delete deployment api -n payments');
  assert.equal(del.tone, 'danger');
  assert.equal(del.action, 'Delete deployment api from the cluster (namespace payments)');
  assert.equal(bash('terraform apply -auto-approve').tone, 'danger');
  assert.equal(bash('terraform plan').tone, 'normal');
});

test('files: rm -rf is danger and names the target', () => {
  const c = bash('rm -rf build dist');
  assert.equal(c.kind, 'delete');
  assert.equal(c.tone, 'danger');
  assert.equal(c.action, 'Delete build, dist and everything inside');
  assert.equal(c.allowLabel, 'Allow delete');
  assert.equal(bash('rm notes.txt').tone, 'caution');
});

test('network, remote, sudo', () => {
  assert.equal(bash('curl -s https://api.example.com/v1/users').action, 'Request api.example.com');
  assert.equal(bash('curl -X POST -d @body.json https://api.example.com/v1').action, 'Send data to api.example.com');
  assert.equal(bash('ssh deploy@prod-1 uptime').action, 'Connect to prod-1');
  const sudo = bash('sudo npm install -g typescript');
  assert.equal(sudo.tone, 'danger');
  assert.ok(sudo.label.endsWith('· admin'));
});

test('read-only shell is normal; unknown programs are named', () => {
  assert.equal(bash('ls -la src').kind, 'read');
  assert.equal(bash('grep -rn TODO src').action, 'Look at files');
  assert.equal(bash('ffmpeg -i in.mp4 out.gif').action, 'Run ffmpeg');
});

test('non-shell tools: edit, write, web, MCP, plan, question', () => {
  assert.equal(classifyCommand('Edit', { file_path: '/a/src/login.ts' }).action, 'Edit login.ts');
  assert.equal(classifyCommand('Write', { file_path: '/a/README.md' }).action, 'Write README.md');
  assert.equal(classifyCommand('WebFetch', { url: 'https://docs.github.com/x' }).action, 'Open docs.github.com');
  const mcp = classifyCommand('mcp__azdo__azdo_run_pipeline', {});
  assert.equal(mcp.kind, 'mcp');
  assert.equal(mcp.label, 'MCP · azdo');
  assert.equal(mcp.action, 'Use azdo run pipeline');
  assert.equal(mcp.tone, 'caution');
  assert.equal(classifyCommand('ExitPlanMode', { plan: 'x' }).allowLabel, 'Approve plan');
  assert.equal(classifyCommand('AskUserQuestion', {}).kind, 'question');
  assert.equal(classifyCommand('PowerShell', { command: 'git push' }).kind, 'git');
});

test('garbage input never throws', () => {
  assert.equal(classifyCommand('Bash', { command: 42 }).kind, 'shell');
  assert.equal(classifyCommand('Bash', undefined).kind, 'shell');
  assert.equal(bash('').action, 'Run a shell command');
  assert.equal(bash(`echo "unterminated`).kind, 'read');
});
