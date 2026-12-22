import { h } from './dom.js';
import { icon } from './icons.js';
import { localizeCommand, localizeRisk } from './command-text.js';
import { t } from './i18n.js';

// Approval UI for sessions started from the widget. Drafts live in `drafts` so a
// re-render (every snapshot) never loses what the user already picked or typed.

function questionBlock(q, request, index, drafts, refresh) {
  const key = `${request.id}:q:${index}`;
  const draft = () => drafts.get(key) ?? { picked: [], custom: '' };
  const pick = (label, checked) => {
    const prev = draft();
    const picked = q.multiSelect ? (checked ? [...prev.picked, label] : prev.picked.filter((item) => item !== label)) : [label];
    drafts.set(key, { ...prev, picked });
    refresh();
  };
  return h('fieldset', { class: 'question' },
    h('legend', { class: 'action', dir: 'auto' }, q.question),
    q.header ? h('div', { class: 'q-header', dir: 'auto' }, q.header) : null,
    q.multiSelect ? h('div', { class: 'q-hint' }, t('pickMore')) : null,
    h('div', { class: 'q-options' }, q.options.map((o, i) => {
      const desc = `${key}:desc:${i}`;
      return h('label', { class: 'opt', dir: 'auto' },
        h('input', { type: q.multiSelect ? 'checkbox' : 'radio', name: key, checked: draft().picked.includes(o.label), 'data-key': `${key}:pick:${i}`,
          'aria-label': o.label, 'aria-describedby': o.description ? desc : undefined, onchange: (e) => pick(o.label, e.target.checked) }),
        h('span', { class: 'opt-copy' },
          h('span', { class: 'opt-label' }, o.label),
          o.description ? h('span', { class: 'opt-desc', id: desc, dir: 'auto' }, o.description) : null));
    })),
    h('input', { class: 'other', type: 'text', placeholder: t('ownAnswer'), 'aria-label': t('ownAnswer'), maxlength: 500,
      value: draft().custom, dir: 'auto', 'data-key': key,
      oninput: (e) => { drafts.set(key, { ...draft(), custom: e.target.value }); refresh(); } }));
}

/** Answers payload for a question request, or undefined while something is unanswered. */
export function collectAnswers(request, drafts) {
  const answers = Object.create(null);
  for (const [i, q] of (request.questions ?? []).entries()) {
    const { picked = [], custom = '' } = drafts.get(`${request.id}:q:${i}`) ?? {};
    const typed = custom.trim();
    if (typed) answers[q.question] = typed;
    else if (picked.length > 0) answers[q.question] = q.multiSelect ? picked : picked[0];
    else return undefined;
  }
  return answers;
}

const ARM_TIMEOUT_MS = 4000;

/** "0:55" or "1:05". */
export function formatRemaining(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Text for the countdown; the page refreshes it in place every second (see refreshCountdowns). */
export function countdownText(expiresAt, now = Date.now()) {
  const left = expiresAt - now;
  return left > 0 ? formatRemaining(left) : t('moved');
}

export function refreshCountdowns(root = document, now = Date.now()) {
  for (const el of root.querySelectorAll('[data-expires]')) el.textContent = countdownText(Number(el.getAttribute('data-expires')), now);
}

const countdownTip = () => t('countdownTip');

function countdown(request) {
  if (!request.expiresAt) return null;
  return h('span', { class: 'countdown', title: countdownTip() },
    icon('clock', 13), h('span', { 'data-expires': request.expiresAt }, countdownText(request.expiresAt)));
}

/** What the request does. Older collectors send no `command`: fall back to the summary. */
export function commandOf(request) {
  if (request.command) return localizeCommand(request.command);
  const question = request.kind === 'question';
  return localizeCommand({ kind: question ? 'question' : 'tool', label: question ? t('question') : request.toolName, tone: request.risk ? 'danger' : 'normal', action: request.summary, allowLabel: t('allow') });
}

export function badge(cmd) {
  return h('span', { class: `badge k-${cmd.kind}` }, icon(cmd.kind, 14), h('span', {}, cmd.label));
}

function riskLine(request) {
  return request.risk ? h('div', { class: 'risk', role: 'alert' }, icon('alert', 14), h('span', {}, localizeRisk(request.risk.reason))) : null;
}

const LONG_COMMAND = 140;

/** The exact command, dimmer than the sentence above it; long ones fold. Non-shell tools show their summary. */
function commandBlock(request, { expanded, rerender }) {
  if (!request.detail) return request.command && request.summary !== request.command.action ? h('div', { class: 'cmd plain', dir: 'ltr' }, request.summary) : null;
  const long = request.detail.length > LONG_COMMAND || request.detail.includes('\n');
  const open = expanded.has(request.id);
  return h('div', { class: 'cmd-wrap' },
    h('pre', { class: `cmd${long && !open ? ' folded' : ''}`, dir: 'ltr' }, h('span', { class: 'prompt' }, '$ '), request.detail),
    long ? h('button', { class: 'link', onclick: (e) => { e.stopPropagation(); open ? expanded.delete(request.id) : expanded.add(request.id); rerender(); } }, open ? t('showLess') : t('showCommand')) : null);
}

const DIFF_FOLDED_LINES = 8;
const DIFF_SIGN = { add: '+', del: '-', ctx: ' ' };

/** Red/green preview of an Edit / Write: what the file will look like, before you allow it. */
function diffBlock(request, { expanded, rerender }) {
  const { diff } = request;
  const key = `diff:${request.id}`;
  const open = expanded.has(key);
  const long = diff.lines.length > DIFF_FOLDED_LINES || diff.truncated;
  const shown = open ? diff.lines : diff.lines.slice(0, DIFF_FOLDED_LINES);
  const toggle = (e) => { e.stopPropagation(); open ? expanded.delete(key) : expanded.add(key); rerender(); };
  return h('div', { class: 'cmd-wrap' },
    h('div', { class: 'diff-head' },
      diff.path ? h('span', { class: 'diff-path', dir: 'ltr', title: diff.path }, diff.path.split(/[\\/]/).filter(Boolean).pop() ?? diff.path) : null,
      h('span', { class: 'diff-add' }, `+${diff.added}`), h('span', { class: 'diff-del' }, `-${diff.removed}`)),
    h('pre', { class: 'diff', dir: 'ltr' }, shown.map((l) => h('span', { class: `dl dl-${l.op}` }, `${DIFF_SIGN[l.op]} ${l.text}`))),
    long ? h('button', { class: 'link', onclick: toggle }, open ? t('showLess') : diff.truncated ? t('showCut') : t('showChange')) : null);
}

/** The collector publishes a complete JSON-object review, never a truncated one. */
export function hasExactInput(request) {
  if (request.kind !== 'permission' || typeof request.review !== 'string' || !request.review) return false;
  try {
    const input = JSON.parse(request.review);
    return input !== null && typeof input === 'object' && !Array.isArray(input);
  } catch { return false; }
}

/** Expansion is a display preference. Availability and danger confirmation are independent. */
function pressAllow(request, ctx) {
  if (!hasExactInput(request) || ctx.sending) return;
  if (commandOf(request).tone === 'danger' && !ctx.armed.has(request.id)) {
    ctx.armed.add(request.id);
    ctx.rerender();
    setTimeout(() => { ctx.armed.delete(request.id); ctx.rerender(); }, ARM_TIMEOUT_MS);
    return;
  }
  ctx.armed.delete(request.id);
  ctx.onDecide(request, { behavior: 'allow' });
}

function permissionBlock(request, ctx) {
  const cmd = commandOf(request);
  const armed = ctx.armed.has(request.id);
  const available = hasExactInput(request);
  const key = `review:${request.id}`;
  const open = ctx.reviewOverrides.get(request.id) ?? ctx.expandReviewByDefault;
  const toggle = () => {
    ctx.reviewOverrides.set(request.id, !open);
    ctx.armed.delete(request.id);
    ctx.rerender();
  };
  return h('div', { class: `approval tone-${cmd.tone}` },
    h('div', { class: 'approval-head' }, badge(cmd), countdown(request)),
    h('div', { class: 'action approval-preview', dir: 'auto' }, `${t('actionPreview')}: ${cmd.action}`),
    riskLine(request),
    request.diff?.lines?.length ? diffBlock(request, ctx) : commandBlock(request, ctx),
    available ? h('div', { class: 'review-input' },
      h('button', { type: 'button', class: 'secondary', 'data-key': key, 'aria-expanded': String(open), onclick: toggle }, t(open ? 'hideReviewInput' : 'reviewInput')),
      open ? h('pre', { class: 'cmd exact-input', dir: 'ltr', tabindex: 0, 'data-key': `input:${request.id}`, 'aria-label': t('exactInput') }, [h('b', {}, request.toolName), `\n${request.review}`]) : null) : h('div', { class: 'hint' }, t('reviewUnavailable')),
    h('div', { class: 'approval-actions' },
      available ? h('button', { type: 'button', class: `primary tone-${cmd.tone}${armed ? ' armed' : ''}`, disabled: ctx.sending,
        'data-key': `allow:${request.id}`, onclick: () => pressAllow(request, ctx) }, armed ? t('confirm') : t('allow')) : null,
      h('button', { type: 'button', class: 'secondary', disabled: ctx.sending, onclick: () => ctx.onDecide(request, { behavior: 'deny' }) }, t('deny'))));
}

export function approvalBlock(request, ctx) {
  if (request.kind === 'permission') return permissionBlock(request, ctx);
  const { drafts, onDecide, sending } = ctx;
  const send = h('button', { type: 'button', class: 'primary tone-ask', disabled: sending || !collectAnswers(request, drafts),
    onclick: () => { const answers = collectAnswers(request, drafts); if (answers) onDecide(request, { behavior: 'answer', answers }); } }, t('send'));
  const refresh = () => { send.disabled = sending || !collectAnswers(request, drafts); };
  return h('div', { class: 'approval tone-ask' },
    h('div', { class: 'approval-head' }, badge(commandOf(request)), countdown(request)),
    (request.questions ?? []).map((q, i) => questionBlock(q, request, i, drafts, refresh)),
    h('div', { class: 'approval-actions' }, send,
      h('button', { type: 'button', class: 'secondary', disabled: sending, onclick: () => onDecide(request, { behavior: 'deny', message: 'The user declined to answer' }) }, t('skip'))));
}

export function runBanner(run, { onStop, onDismiss }) {
  const text = run.status === 'failed' ? `${t('failedPrefix')}: ${run.title}` : `${t('starting')}: ${run.title}`;
  return h('div', { class: `run-banner ${run.status}`, role: run.status === 'failed' ? 'alert' : 'status' }, h('span', { dir: 'auto' }, text),
    run.status === 'failed' ? h('button', { onclick: () => onDismiss(run.id) }, t('dismiss')) : h('button', { onclick: () => onStop(run.id) }, t('stop')));
}

/** Reply box for a session started from the widget: send a follow-up, or end the session. */
export function runControls(run, { drafts, onSend, onStop }) {
  const key = `msg:${run.id}`;
  const value = drafts.get(key) ?? '';
  const send = (input) => { const text = input.value.trim(); if (text) onSend(run.id, text, key); };
  const input = h('input', {
    type: 'text', class: 'reply', value, 'data-key': key, dir: 'auto',
    placeholder: run.status === 'idle' ? t('replyIdle') : t('replyBusy'),
    onclick: (e) => e.stopPropagation(),
    oninput: (e) => drafts.set(key, e.target.value),
    onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) send(e.target); },
  });
  return h('div', { class: 'reply-row' }, input,
    h('button', { class: 'primary', onclick: (e) => { e.stopPropagation(); send(input); } }, t('sendBtn')),
    h('button', { class: 'secondary', title: t('endSession'), onclick: (e) => { e.stopPropagation(); onStop(run.id); } }, t('end')));
}
