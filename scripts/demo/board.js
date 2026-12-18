import { refreshCountdowns, runBanner } from '/ui/approval.js';
import { dayKey, dailyView, rangeTotals } from '/ui/daily.js';
import { h } from '/ui/dom.js';
import { icon } from '/ui/icons.js';
import { formatCost } from '/ui/summary.js';
import { card, detail, footer } from '/ui/view.js';

const now = Date.now();
const Q = 'Where should receipts be stored?';
const minute = 60_000;

export const requests = [
  {
    id: 'req-push', sessionId: 'push', kind: 'permission', toolName: 'Bash', status: 'pending', createdAt: now - 12_000,
    summary: 'Bash: git push --force origin main',
    detail: 'git push --force origin main',
    expiresAt: now + 58_000,
    risk: { reason: 'This rewrites history on a shared branch.' },
    command: { kind: 'git', label: 'Git push · force', tone: 'danger', action: 'Overwrite the remote main branch with your local commits.', allowLabel: 'Allow push' },
  },
  {
    id: 'req-edit', sessionId: 'edit', kind: 'permission', toolName: 'Edit', status: 'pending', createdAt: now - 20_000,
    summary: 'Edit src/webhooks/receipts.ts',
    expiresAt: now + 51_000,
    command: { kind: 'edit', label: 'Edit file', tone: 'normal', action: 'Retry the webhook once if the first send fails.', allowLabel: 'Allow edit' },
    diff: {
      path: 'src/webhooks/receipts.ts', added: 4, removed: 1, truncated: false,
      lines: [
        { op: 'ctx', text: 'export async function postReceipt(order) {' },
        { op: 'del', text: '  await webhook.send(order)' },
        { op: 'add', text: '  await webhook.send(order).catch(async () => {' },
        { op: 'add', text: '    await wait(200)' },
        { op: 'add', text: '    return webhook.send(order)' },
        { op: 'add', text: '  })' },
        { op: 'ctx', text: '}' },
      ],
    },
  },
  {
    id: 'req-ask', sessionId: 'ask', kind: 'question', toolName: 'AskUserQuestion', status: 'pending', createdAt: now - 35_000,
    summary: 'Claude asks a question',
    expiresAt: now + 44_000,
    command: { kind: 'question', label: 'Question', tone: 'normal', action: Q, allowLabel: 'Send answer' },
    questions: [{
      question: Q, header: 'Storage', multiSelect: false,
      options: [
        { label: 'Postgres', description: 'Same database as orders' },
        { label: 'Object storage', description: 'Keep the PDF outside the database' },
      ],
    }],
  },
];

function session(fields) {
  return {
    tasks: [], subagents: [], hidden: false, titled: true, eventCount: 8, color: '#a3e635',
    cwd: 'C:\\work\\demo', pid: 4200, windowId: 'vscode-1', activity: '',
    startedAt: now - 14 * minute, lastEventAt: now - 8000, ...fields,
  };
}

const sessions = {
  push: session({
    id: 'push', title: 'Ship the checkout fix', project: 'payments-api', status: 'needs_permission',
    activity: 'Waiting for permission', lastEventAt: now - 12_000,
    pending: { kind: 'permission', text: 'Bash: git push --force origin main', since: now - 12_000 },
  }),
  edit: session({
    id: 'edit', title: 'Retry a failed webhook', project: 'payments-api', status: 'needs_permission',
    activity: 'Waiting for permission', lastEventAt: now - 20_000,
    pending: { kind: 'permission', text: 'Edit src/webhooks/receipts.ts', since: now - 20_000 },
  }),
  ask: session({
    id: 'ask', title: 'Pick how to store receipts', project: 'shop', status: 'needs_input',
    activity: 'Waiting for your answer', lastEventAt: now - 35_000,
    pending: { kind: 'question', text: Q, since: now - 35_000 },
  }),
  work: session({
    id: 'work', title: 'Cover the refund path with tests', project: 'shop', status: 'working',
    activity: 'Running the test suite', lastTool: 'Bash', lastEventAt: now - 4000, startedAt: now - 8 * minute,
    progress: { done: 3, total: 5, label: 'Writing the refund test' },
    tasks: [
      { id: 't1', subject: 'Read the refund handler', status: 'completed' },
      { id: 't2', subject: 'Add a case for partial refunds', status: 'completed' },
      { id: 't3', subject: 'Write the refund test', status: 'in_progress' },
      { id: 't4', subject: 'Run the suite', status: 'pending' },
      { id: 't5', subject: 'Update the changelog', status: 'pending' },
    ],
    counts: { approvals: 2, denied: 0, waitedMs: 40_000 },
    usage: { input: 18400, output: 2100, cacheRead: 42000, cacheWrite: 800, costUsd: 0.11, model: 'claude-sonnet' },
  }),
  idle: session({
    id: 'idle', title: 'Explain the auth middleware', project: 'shop', status: 'idle',
    activity: 'Turn finished', lastTool: 'Read', lastEventAt: now - 2 * minute, startedAt: now - 18 * minute,
    lastMessage: 'The middleware checks the bearer token, then loads the shop before the route runs.',
    counts: { approvals: 4, denied: 1, waitedMs: 90_000 },
    usage: { input: 22000, output: 3100, cacheRead: 88000, cacheWrite: 1500, costUsd: 0.18, model: 'claude-sonnet' },
  }),
  fail: session({
    id: 'fail', title: 'Deploy the preview', project: 'infra', status: 'failed',
    activity: 'Error: preview deploy was rejected', lastEventAt: now - 6 * minute,
  }),
  done: session({
    id: 'done', title: 'Rename the public API types', project: 'agent-tower', status: 'done',
    activity: 'Finished', lastEventAt: now - 35 * minute, startedAt: now - 52 * minute,
    lastMessage: 'Renamed the public types and updated the call sites. Tests are green.',
    counts: { approvals: 3, denied: 0, waitedMs: 20_000 },
    usage: { input: 9600, output: 1800, cacheRead: 14000, cacheWrite: 400, costUsd: 0.06, model: 'claude-sonnet' },
  }),
  hidden: session({
    id: 'hidden', title: 'Sketch the billing page', project: 'shop', status: 'working', hidden: true,
    activity: 'Reading the layout', lastEventAt: now - 11 * minute,
  }),
};

const runs = [
  { id: 'run-idle', cwd: 'C:\\work\\shop', title: 'Explain the auth middleware', sessionId: 'idle', status: 'idle', startedAt: now - 18 * minute },
  { id: 'run-start', cwd: 'C:\\work\\shop', title: 'Draft the release notes', status: 'starting', startedAt: now - 3000 },
];

const workEvents = [
  { id: 'e1', sessionId: 'work', type: 'PostToolUse', at: now - 6 * minute, summary: 'Read src/refunds.ts' },
  { id: 'e2', sessionId: 'work', type: 'PostToolUse', at: now - 4 * minute, summary: 'Edited src/refunds.test.ts' },
  { id: 'e3', sessionId: 'work', type: 'PostToolUse', at: now - 2 * minute, summary: 'Added a partial-refund case' },
  { id: 'e4', sessionId: 'work', type: 'PreToolUse', at: now - 4000, summary: 'Running the test suite' },
];

function weekStats() {
  const keys = Array.from({ length: 7 }, (_, i) => dayKey(now - (6 - i) * 86_400_000));
  const approvals = [3, 6, 2, 9, 5, 7, 14];
  const days = {};
  keys.forEach((key, i) => {
    days[key] = { sessions: 1 + (i % 3), approvals: approvals[i], denied: i === 6 ? 2 : i % 4 === 0 ? 1 : 0, waitedMs: approvals[i] * 25_000, commands: {}, tokens: approvals[i] * 80_000, costUsd: approvals[i] * 0.22 };
  });
  days[keys[6]].commands = { 'Git status': 6, 'Run tests': 5, 'Edit file': 4, 'Git commit': 3, 'Read file': 2 };
  days[keys[6]].sessions = 6;
  days[keys[6]].tokens = 1_240_000;
  days[keys[6]].costUsd = 4.82;
  return { days };
}

const stats = weekStats();
const drafts = new Map([['req-ask', { [Q]: ['Postgres'] }]]);
export const armed = new Set();
const expanded = new Set();
const footerOpen = { finished: true, hidden: false };
let muted = false;
let dailyRange = 'today';
let changed = () => {};

export function onChange(fn) { changed = fn; }

export function setDailyRange(range) { dailyRange = range; }

export function resetDemo() {
  for (const request of requests) request.status = 'pending';
  drafts.clear();
  drafts.set('req-ask', { [Q]: ['Postgres'] });
  armed.clear();
  expanded.clear();
  footerOpen.finished = true;
  footerOpen.hidden = false;
  dailyRange = 'today';
  muted = false;
}

const pendingFor = (id) => requests.find((r) => r.sessionId === id && r.status === 'pending');
const decidedFor = (id) => requests.find((r) => r.sessionId === id && ['allowed', 'denied', 'answered'].includes(r.status));

function onDecide(request, decision) {
  request.status = decision.behavior === 'allow' ? 'allowed' : decision.behavior === 'deny' ? 'denied' : 'answered';
  request.decidedAt = Date.now();
  armed.delete(request.id);
  changed();
}

function approvalCtx() {
  return { drafts, armed, expanded, rerender: () => changed(), onDecide, topId: pendingFor('push')?.id };
}

function header({ count, waiting }) {
  const cost = rangeTotals(stats, 'today', now).costUsd;
  return h('header', {},
    h('span', { class: 'dot on', title: 'Connected' }),
    h('span', { class: 'title' }, 'Agent Tower'),
    h('span', { class: 'count', title: `${count} sessions` }, String(count)),
    waiting > 0 ? h('span', { class: 'need-pill' }, `${waiting} waiting`) : null,
    h('span', { class: 'spacer' }),
    h('button', { class: 'icon-btn stats-btn full-only', title: 'Today at list prices' }, h('span', { class: 'cost' }, formatCost(cost))),
    h('button', { class: 'icon-btn full-only', title: muted ? 'Sound is off' : 'Sound is on', onclick: () => { muted = !muted; changed(); } }, icon(muted ? 'volume-off' : 'volume', 15)),
    h('button', { class: 'icon-btn', title: 'Compact strip' }, icon('sidebar', 15)),
    h('button', { class: 'icon-btn', title: 'Minimize' }, icon('minimize', 15)));
}

function shell(...nodes) {
  return h('div', { class: 'widget' }, ...nodes);
}

function sessionCard(s, { withRun = false } = {}) {
  return card(s, {
    onOpen: () => {}, onHide: () => {}, onJump: () => {}, onOpenProject: () => {}, onDismiss: () => {},
    request: pendingFor(s.id), decided: decidedFor(s.id), approval: approvalCtx(), target: 'vscode',
    run: withRun ? runs.find((r) => r.sessionId === s.id) : undefined,
    runActions: { onSend: () => {}, onStop: () => {} },
  });
}

function approvalsNode() {
  const list = [sessions.push, sessions.edit, sessions.ask];
  const waiting = list.filter((s) => pendingFor(s.id)).length;
  return shell(header({ count: 4, waiting }), h('main', {}, ...list.map((s) => sessionCard(s))));
}

function liveNode() {
  const live = [sessions.work, sessions.idle, sessions.fail];
  const cardFor = (s) => sessionCard(s, { withRun: true });
  return shell(
    header({ count: live.length, waiting: 0 }),
    h('main', {},
      runBanner(runs[1], { onStop: () => {}, onDismiss: () => {} }),
      ...live.map(cardFor),
      footer({
        finished: [sessions.done], hidden: [sessions.hidden], open: footerOpen,
        onToggle: (key) => { footerOpen[key] = !footerOpen[key]; changed(); },
        onRestore: () => {}, cardFor,
      })),
  );
}

function detailNode() {
  const waiting = [sessions.push, sessions.edit, sessions.ask].filter((s) => pendingFor(s.id)).length;
  return shell(header({ count: 4, waiting }), detail(sessions.work, workEvents, { onBack: () => {}, onJump: () => {}, target: 'vscode' }));
}

function dailyNode() {
  const waiting = [sessions.push, sessions.edit, sessions.ask].filter((s) => pendingFor(s.id)).length;
  return shell(header({ count: 4, waiting }), dailyView(stats, {
    range: dailyRange,
    onRange: (range) => { dailyRange = range; changed(); },
    onBack: () => {},
  }));
}

const SCENES = { approvals: approvalsNode, live: liveNode, detail: detailNode, daily: dailyNode };

export function renderScene(name, el) {
  const node = SCENES[name];
  if (!node) throw new Error(`Unknown scene ${name}`);
  el.replaceChildren(node());
  if (name === 'approvals') refreshCountdowns(el);
}

export function resetAndNotify() {
  resetDemo();
  changed();
}
