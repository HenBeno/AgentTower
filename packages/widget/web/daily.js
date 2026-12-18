import { h } from './dom.js';
import { icon } from './icons.js';
import { formatCost, formatDuration, formatTokens } from './summary.js';

// Daily summary: what your Claude sessions did today (or over the last 7 days), from /stats.

const TOP_COMMANDS = 6;
const WEEK = 7;
const EMPTY_DAY = { sessions: 0, approvals: 0, denied: 0, waitedMs: 0, commands: {}, tokens: 0, costUsd: 0 };

/** "2026-12-17" in local time, matching the collector's dayKey. */
export function dayKey(at = Date.now()) {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const lastDays = (n, now = Date.now()) => Array.from({ length: n }, (_, i) => dayKey(now - (n - 1 - i) * 86_400_000));

function addDays(a, b) {
  const commands = { ...a.commands };
  for (const [k, v] of Object.entries(b.commands ?? {})) commands[k] = (commands[k] ?? 0) + v;
  return { sessions: a.sessions + b.sessions, approvals: a.approvals + b.approvals, denied: a.denied + b.denied, waitedMs: a.waitedMs + b.waitedMs, commands, tokens: a.tokens + b.tokens, costUsd: a.costUsd + b.costUsd };
}

/** One day, or the sum of the last 7. */
export function rangeTotals(stats, range, now = Date.now()) {
  const keys = range === 'week' ? lastDays(WEEK, now) : [dayKey(now)];
  return keys.reduce((acc, k) => addDays(acc, stats?.days?.[k] ?? EMPTY_DAY), EMPTY_DAY);
}

function tile(label, value, sub, cls = '') {
  return h('div', { class: `tile ${cls}` }, h('div', { class: 'tile-value' }, value), h('div', { class: 'tile-label' }, label), sub ? h('div', { class: 'tile-sub' }, sub) : null);
}

function commandBars(commands) {
  const top = Object.entries(commands).sort((a, b) => b[1] - a[1]).slice(0, TOP_COMMANDS);
  if (top.length === 0) return h('div', { class: 'no-tasks' }, 'Nothing approved yet');
  const max = top[0][1];
  return h('div', { class: 'cmd-bars' }, top.map(([label, n]) =>
    h('div', { class: 'cmd-bar', title: `${label}: approved ${n} time${n === 1 ? '' : 's'}` },
      h('span', { class: 'cmd-name', dir: 'ltr' }, label),
      h('span', { class: 'cmd-track' }, h('i', { style: `width:${Math.max(4, Math.round((n / max) * 100))}%` })),
      h('span', { class: 'cmd-n' }, String(n)))));
}

/** Seven small columns of the selected metric; the label under each is the weekday. */
function weekColumns(stats, now = Date.now()) {
  const keys = lastDays(WEEK, now);
  const values = keys.map((k) => stats?.days?.[k]?.approvals ?? 0);
  const max = Math.max(1, ...values);
  return h('div', { class: 'week', role: 'img', 'aria-label': `Approvals per day: ${values.join(', ')}` },
    keys.map((k, i) => h('div', { class: `week-col${i === WEEK - 1 ? ' today' : ''}`, title: `${k}: ${values[i]} approved` },
      h('span', { class: 'week-n' }, values[i] ? String(values[i]) : ''),
      h('span', { class: 'week-bar' }, h('i', { style: `height:${Math.round((values[i] / max) * 100)}%` })),
      h('span', { class: 'week-day' }, new Date(`${k}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'narrow' })))));
}

export function dailyView(stats, { range, onRange, onBack }) {
  const t = rangeTotals(stats, range);
  const seg = (key, label) => h('button', { class: `seg${range === key ? ' on' : ''}`, 'aria-pressed': range === key, onclick: () => onRange(key) }, label);
  const cost = t.costUsd > 0 ? `~${formatCost(t.costUsd)}` : '';
  return h('div', { class: 'detail daily' },
    h('div', { class: 'back-bar' }, h('button', { class: 'back', onclick: onBack }, icon('back', 14), 'Back to all sessions')),
    h('div', { class: 'detail-scroll' },
      h('div', { class: 'daily-head' }, h('h2', {}, range === 'week' ? 'Last 7 days' : 'Today'), h('div', { class: 'segs' }, seg('today', 'Today'), seg('week', '7 days'))),
      h('div', { class: 'tiles' },
        tile('Sessions', String(t.sessions)),
        tile('Claude waited for you', t.waitedMs ? formatDuration(t.waitedMs) : '0', 'on permissions and questions', 'lime'),
        tile('Approved', String(t.approvals), null, 'ok'),
        tile('Denied', String(t.denied), null, t.denied ? 'bad' : ''),
        tile('Tokens', formatTokens(t.tokens), cost ? `${cost} at list prices` : 'cost shows for known models', 'wide')),
      h('h3', {}, 'Most approved commands'), commandBars(t.commands),
      h('h3', {}, 'Approvals this week'), weekColumns(stats)));
}
