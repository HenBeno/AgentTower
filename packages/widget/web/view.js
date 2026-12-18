import { approvalBlock, runControls } from './approval.js';
import { avatar } from './avatar.js';
import { h, relativeTime } from './dom.js';
import { icon } from './icons.js';
import { factsLine, finishBlock } from './summary.js';

const WAITING = new Set(['needs_permission', 'needs_input']);
const ORDER = { needs_permission: 0, needs_input: 0, failed: 1, working: 2, idle: 3, stale: 4, done: 5 };

const DECIDED_LABELS = { allowed: 'Allowed. Running now…', denied: 'Denied', answered: 'Answered. Claude is continuing…' };
const TARGET_LABELS = { vscode: 'VS Code', 'claude-app': 'the Claude app', terminal: 'Terminal', iterm: 'iTerm' };
const STATUS_LABELS = { working: 'working', idle: 'idle', stale: 'stale', done: 'done', failed: 'failed', needs_permission: 'Needs Permission', needs_input: 'Needs Input' };

export const isWaiting = (s) => WAITING.has(s.status);

/** Sessions with a pending approval always come first, then by status, then most recent. */
export function sortSessions(sessions, pendingIds = new Set()) {
  const rank = (s) => (pendingIds.has(s.id) ? -1 : ORDER[s.status] ?? 9);
  return [...sessions].sort((a, b) => rank(a) - rank(b) || b.lastEventAt - a.lastEventAt);
}

/** Text with <wbr> after every "/", so long paths wrap at folder boundaries (copy-paste stays exact). */
export function breakable(text) {
  return text.split('/').flatMap((part, i, all) => (i < all.length - 1 ? [`${part}/`, document.createElement('wbr')] : [part]));
}

const titleOf = (s) => s.title || s.project || 'Claude Code session';

/** What the badge says: a question asked here is "Needs Input" even when the hook reported a permission prompt. */
function badgeStatus(s, request, answered) {
  if (request) return request.kind === 'question' ? 'needs_input' : 'needs_permission';
  if (answered) return 'working';
  return s.status;
}

function statusPill(status) {
  return h('span', { class: `pill st-${status}` }, STATUS_LABELS[status] ?? status);
}

function activityLine(s) {
  const line = (cls, ...children) => h('div', { class: `activity ${cls}`, dir: 'auto' }, ...children);
  if (s.status === 'working') return line('', s.activity || 'Working…');
  if (s.status === 'idle') return line('muted', 'Ready for your next message');
  if (s.status === 'failed') return line('failed', s.activity || 'Stopped with an error');
  if (s.status === 'stale') return line('muted', `No updates for a while${s.activity ? ` · ${s.activity}` : ''}`);
  if (s.status === 'done') return line('muted', 'Finished');
  return line('', s.activity);
}

/** Waiting, but there is no request we can answer here (started before Agent Tower was connected, or time ran out). */
function readonlyBlock(s) {
  return h('div', { class: 'readonly' },
    h('pre', { class: 'snippet', dir: 'ltr' }, breakable(s.pending.text)),
    h('div', { class: 'hint' }, 'Answer this one in Claude Code.'));
}

function decidedLine(decided) {
  return h('div', { class: `activity decided ${decided.status}` }, icon(decided.status === 'denied' ? 'x' : 'check', 13), DECIDED_LABELS[decided.status] ?? 'Answered');
}

function progressBlock(s, cls = '') {
  if (!s.progress) return null; // never invent progress: no task list, no bar
  const { done, total, label } = s.progress;
  return h('div', { class: `progress-block ${cls}` },
    h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': done },
      h('i', { style: `width:${Math.round((done / total) * 100)}%` })),
    h('div', { class: 'progress' }, `${done}/${total} Tasks${label ? ` · ${label}` : ''}`));
}

function noticeBlock(s, notice, { onOpenProject, onDismiss }) {
  const stop = (fn) => (e) => { e.stopPropagation(); fn(s.id); };
  return h('div', { class: 'notice' },
    h('span', {}, notice.canOpenProject ? "Couldn't find the terminal for this session. Open the project in VS Code?" : "Couldn't find the terminal for this session."),
    h('span', { class: 'notice-actions' },
      notice.canOpenProject ? h('button', { class: 'secondary', onclick: stop(onOpenProject) }, 'Open project') : null,
      h('button', { class: 'secondary', onclick: stop(onDismiss) }, 'Dismiss')));
}

function cardActions(s, target, { onJump, onHide }) {
  const stop = (fn) => (e) => { e.stopPropagation(); fn(s.id); };
  return h('span', { class: 'card-actions' },
    target === 'unknown' ? null : h('button', { class: 'icon-btn', title: `Go to ${TARGET_LABELS[target] ?? 'the terminal'}`, 'aria-label': 'Go to the terminal', onclick: stop(onJump) }, icon('jump', 14)),
    h('button', { class: 'icon-btn', title: 'Hide from the list (the session keeps running)', 'aria-label': 'Hide', onclick: stop(onHide) }, icon('x', 14)));
}

function cardBody(s, { request, approval, decided, answered }) {
  if (request) return approvalBlock(request, approval);
  if (answered) return decidedLine(decided);
  if (isWaiting(s) && s.pending) return readonlyBlock(s);
  const finished = s.status === 'idle' || s.status === 'done';
  return h('div', { class: 'body' }, activityLine(s), finished ? finishBlock(s) : null, factsLine(s, { finished }));
}

export function card(s, opts) {
  const { onOpen, notice, request, flash, approval, target, run, runActions, decided } = opts;
  const answered = Boolean(!request && isWaiting(s) && decided); // answered from the widget; the tool is still running
  const status = badgeStatus(s, request, answered);
  const waiting = WAITING.has(status);
  return h('div', { class: `card st-${status}${waiting ? ' waiting' : ''}`, role: 'button', tabindex: 0, onclick: () => onOpen(s.id),
    onkeydown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(s.id); } },
    avatar(s.id, status, 36),
    h('div', { class: 'card-main' },
      h('div', { class: 'card-top' },
        waiting ? statusPill(status) : null,
        h('span', { class: 'spacer' }),
        cardActions(s, target, opts),
        waiting ? null : statusPill(status)),
      h('div', { class: 'title', dir: 'auto', title: titleOf(s) }, titleOf(s)),
      h('div', { class: 'meta' },
        s.project ? h('span', { class: 'project' }, icon('folder', 12), h('span', { dir: 'auto' }, s.project)) : null,
        h('span', { class: 'age' }, relativeTime(s.lastEventAt))),
      cardBody(s, { request, approval, decided, answered }),
      progressBlock(s),
      flash ? h('div', { class: 'flash' }, flash) : null,
      run && ['idle', 'running'].includes(run.status) ? runControls(run, { drafts: approval.drafts, ...runActions }) : null,
      notice ? noticeBlock(s, notice, opts) : null));
}

export function strip(sessions, { onOpen }) {
  return h('div', { class: 'strip' }, sessions.map((s) =>
    h('button', { class: `chip${isWaiting(s) ? ' waiting' : ''}`, title: window.agentTowerShell ? `${titleOf(s)}: ${STATUS_LABELS[s.status] ?? s.status}` : undefined, 'aria-label': `${titleOf(s)}: ${STATUS_LABELS[s.status] ?? s.status}`, onclick: () => onOpen(s.id) },
      avatar(s.id, s.status, 32),
      h('span', { class: 'tip', role: 'tooltip' }, h('b', { dir: 'auto' }, titleOf(s)), h('span', {}, STATUS_LABELS[s.status] ?? s.status)))));
}

const clock = (at) => new Date(at).toLocaleTimeString('en-GB', { hour12: false });

function taskRow(t) {
  const mark = t.status === 'completed' ? icon('check', 11) : t.status === 'in_progress' ? icon('play', 11) : null;
  return h('div', { class: `task ${t.status}` }, h('span', { class: 'box' }, mark),
    h('span', { dir: 'auto' }, t.subject, t.status === 'in_progress' ? h('span', { class: 'current' }, ' (current)') : null));
}

export function detail(s, events, { onBack, onJump, target }) {
  const tasks = s.tasks.length > 0 ? s.tasks.map(taskRow) : h('div', { class: 'no-tasks' }, 'This session has no task list');
  const recent = events.slice(-15).reverse();
  return h('div', { class: 'detail' },
    h('div', { class: 'back-bar' }, h('button', { class: 'back', onclick: onBack }, icon('back', 14), 'Back to all sessions')),
    h('div', { class: 'detail-scroll' },
      h('div', { class: 'detail-head' },
        avatar(s.id, s.status, 48),
        h('div', { class: 'detail-title' },
          h('div', { class: 'title', dir: 'auto' }, titleOf(s)),
          h('div', { class: 'meta' }, s.project ? h('span', { class: 'project' }, icon('folder', 12), h('span', { dir: 'auto' }, s.project)) : null, statusPill(s.status)))),
      progressBlock(s, 'large'),
      s.lastMessage ? [h('h3', {}, 'Last reply'), h('div', { class: 'finish open', dir: 'auto' }, s.lastMessage)] : null,
      factsLine(s, { finished: true }),
      h('h3', {}, 'Tasks'), tasks,
      h('h3', {}, 'Last command'),
      h('div', { class: 'terminal' },
        h('div', {}, h('b', {}, s.lastTool ?? 'No tool yet'), s.activity ? h('span', { class: 'muted' }, ` · ${s.activity}`) : null),
        s.pending ? h('div', { class: 'pending-line' }, s.pending.text) : null),
      h('h3', {}, 'Recent activity'),
      h('div', { class: 'terminal log' }, recent.length === 0 ? h('div', { class: 'muted' }, 'No events yet') :
        recent.map((e) => h('div', { class: 'event' }, h('time', {}, clock(e.at)), h('span', {}, e.summary))))),
    target === 'unknown' ? null : h('button', { class: 'jump-bar', onclick: () => onJump(s.id) }, `Jump to ${TARGET_LABELS[target] ?? 'terminal'}`, icon('jump', 14)));
}

/** Collapsible footer lists: finished sessions, and sessions the user hid (with a way back). */
export function footer({ finished, hidden, open, onToggle, onRestore, cardFor }) {
  const toggle = (key, label, count) => count > 0
    ? h('button', { class: `foot${open[key] ? ' open' : ''}`, 'aria-expanded': Boolean(open[key]), onclick: () => onToggle(key) }, icon('chevron', 13), `${label} (${count})`)
    : null;
  return h('div', { class: 'footer' },
    toggle('finished', 'Finished', finished.length),
    open.finished ? finished.map(cardFor) : null,
    toggle('hidden', 'Hidden', hidden.length),
    open.hidden ? hidden.map((s) => h('div', { class: 'hidden-row' },
      h('span', { dir: 'auto' }, s.project ? `${s.project} · ${titleOf(s)}` : titleOf(s)),
      h('button', { class: 'secondary', onclick: () => onRestore(s.id) }, 'Show again'))) : null);
}
