import { hasExactInput, refreshCountdowns, runBanner } from './approval.js';
import { h } from './dom.js';
import { icon } from './icons.js';
import { logo } from './logo.js';
import { chime } from './sound.js';
import { api, connect } from './stream.js';
import { dailyView, rangeTotals } from './daily.js';
import { formatCost } from './summary.js';
import { t } from './i18n.js';
import { card, detail, footer, isWaiting, sortSessions, strip } from './view.js';
import { newSessionForm } from './new-session.js';

const TOKEN_KEY = 'agent-tower-token';
const MUTE_KEY = 'agent-tower-muted';
const EXPAND_REVIEW_KEY = 'agent-tower-expand-review';
const TICK_MS = 15000;
const app = document.getElementById('app');

// The token arrives in the URL fragment (never sent to the server), then is removed from the address bar.
const fromHash = new URLSearchParams(location.hash.slice(1)).get('token');
if (fromHash) {
  sessionStorage.setItem(TOKEN_KEY, fromHash);
  history.replaceState(null, '', location.pathname + location.search);
}
const token = window.agentTowerShell ? null : sessionStorage.getItem(TOKEN_KEY);
const hasTransport = Boolean(token || window.agentTowerShell);

const ui = { sessions: [], connected: false, selected: null, events: [], mode: 'full', notices: {}, requests: [], runs: [], flash: {}, footerOpen: {}, targets: {}, diag: null, diagDismissed: new Set(), hiddenRuns: new Set(), stats: null, daily: null, muted: localStorage.getItem(MUTE_KEY) === '1', startError: '' };
const lastStatus = new Map();
const drafts = new Map();
const armed = new Set();
const expanded = new Set();
const reviewOverrides = new Map();
let expandReviewByDefault = localStorage.getItem(EXPAND_REVIEW_KEY) === '1';
let settingsOpen = false;
const sending = new Set();
let starting = false;
let submittedRun;
let expiredId = '';
const COUNTDOWN_TICK_MS = 1000;
const alreadyHandled = (status) => ({ allowed: t('alreadyAllowed'), denied: t('alreadyDenied'), answered: t('alreadyAnswered'), cancelled: t('cancelled') })[status] ?? t('alreadyHandled');

function toggleMute() {
  ui.muted = !ui.muted;
  localStorage.setItem(MUTE_KEY, ui.muted ? '1' : '0');
  render();
}

const MODE_KEY = 'agent-tower-mode';
const MODES = ['full', 'strip', 'mini'];

/** full list, a narrow avatar strip, or a minimized floating bar. The Electron shell resizes the window to match. */
function setMode(mode) {
  ui.mode = MODES.includes(mode) ? mode : 'full';
  localStorage.setItem(MODE_KEY, ui.mode);
  document.body.classList.remove(...MODES.map((m) => `mode-${m}`));
  document.body.classList.add(`mode-${ui.mode}`);
  shell()?.setMode?.(ui.mode);
  render();
}

async function hide(id) {
  try {
    await api(token, `/sessions/${encodeURIComponent(id)}/hide`, { method: 'POST' });
  } catch {
    /* the next snapshot will show the real state */
  }
}

async function jump(id) {
  try {
    const res = await api(token, `/sessions/${encodeURIComponent(id)}/focus`, { method: 'POST' });
    const { [id]: _gone, ...rest } = ui.notices;
    ui.notices = res.result === 'focused' ? rest : { ...rest, [id]: { canOpenProject: res.canOpenProject === true } };
  } catch {
    ui.notices = { ...ui.notices, [id]: { canOpenProject: false } };
  }
  render();
}

function dismissNotice(id) {
  const { [id]: _gone, ...rest } = ui.notices;
  ui.notices = rest;
  render();
}

async function openProject(id) {
  try {
    await api(token, `/sessions/${encodeURIComponent(id)}/open-project`, { method: 'POST' });
  } catch {
    /* keep the notice so the user can retry or dismiss */
    return;
  }
  dismissNotice(id);
}

function setFlash(sessionId, text) {
  ui.flash = { ...ui.flash, [sessionId]: text };
  render();
  setTimeout(() => { const { [sessionId]: _gone, ...rest } = ui.flash; ui.flash = rest; render(); }, 5000);
}

function actionable(request) {
  return request.status === 'pending' && (!request.expiresAt || request.expiresAt > Date.now());
}

async function decide(request, decision) {
  const current = ui.requests.find((item) => item.id === request.id);
  if (!ui.connected || sending.has(request.id) || !current || !actionable(current)) return;
  if (decision.behavior === 'allow' && (!hasExactInput(current) || current.review !== request.review ||
    current.toolName !== request.toolName || current.sessionId !== request.sessionId)) return;
  sending.add(request.id);
  render();
  try {
    const result = await api(token, `/requests/${encodeURIComponent(request.id)}/decision`, { method: 'POST', body: JSON.stringify(decision) });
    ui.requests = ui.requests.map((item) => item.id === request.id && item.status === 'pending'
      ? { ...item, status: result.status, decidedAt: Date.now() } : item);
    for (const key of drafts.keys()) if (key.startsWith(`${request.id}:q:`)) drafts.delete(key);
  } catch (error) {
    if (error.status === 409) setFlash(request.sessionId, alreadyHandled(error.body?.status));
    else setFlash(request.sessionId, t('sendFailed'));
  } finally { sending.delete(request.id); render(); }
}

const stopRun = (id) => api(token, `/runs/${encodeURIComponent(id)}/stop`, { method: 'POST' }).catch(() => undefined);
function dismissRun(id) { ui.hiddenRuns = new Set([...ui.hiddenRuns, id]); render(); }

let targetsKey = '';
/** Where each ↗ would go. Refetched only when the set of live sessions changes (and on the slow tick). */
async function refreshTargets(force = false) {
  const key = ui.sessions.filter((x) => !x.hidden && x.status !== 'done').map((x) => `${x.id}:${x.pid ?? 0}`).join(',');
  if (!force && key === targetsKey) return;
  targetsKey = key;
  try {
    const res = await api(token, '/targets');
    ui.targets = res.targets ?? {};
    render();
  } catch {
    /* keep the previous hints */
  }
}

async function refreshDiagnostics() {
  try {
    ui.diag = await api(token, '/diagnostics');
    render();
  } catch {
    /* offline: the banner says so */
  }
}

const INSTALL_HINT = 'node packages/cli/dist/index.js install';
const shell = () => window.agentTowerShell;
const onWindows = /win/i.test(navigator.platform) || /windows/i.test(navigator.userAgent);
const COLLECTOR_HINT = onWindows ? 'npm run collector' : 'launchctl kickstart -k gui/$(id -u)/com.agenttower.collector';

/** What is wrong, in order of importance, each with the one thing to do. Inside the app that is a button; in a browser, a command. */
function problems() {
  const inApp = Boolean(shell()?.connect);
  const fix = inApp ? { action: t('connect'), onAction: () => shell().connect() } : { run: INSTALL_HINT };
  const list = [];
  if (!ui.connected && ui.checkedConnection) {
    list.push(inApp
      ? { id: 'offline', text: t('lostService'), sticky: true }
      : { id: 'offline', text: t('cannotReach'), run: COLLECTOR_HINT, sticky: true });
  }
  if (ui.connected && ui.diag && !ui.diag.hooks) list.push({ id: 'hooks', text: t('notConnected'), ...fix });
  if (ui.connected && ui.diag && ui.diag.hooks && !ui.diag.permissionHook) list.push({ id: 'perm', text: t('approvalsOff'), ...fix });
  return list.filter((p) => p.sticky || !ui.diagDismissed.has(p.id));
}

function diagBanner(p) {
  const dismiss = () => { ui.diagDismissed = new Set([...ui.diagDismissed, p.id]); render(); };
  return h('div', { class: 'diag-banner', role: 'status' },
    icon('alert', 15),
    h('div', { class: 'diag-text' }, p.text, p.run ? h('code', {}, p.run) : null),
    h('div', { class: 'diag-actions' },
      p.action ? h('button', { class: 'primary tone-caution', onclick: p.onAction }, p.action) : null,
      p.sticky ? null : h('button', { class: 'icon-btn', title: t('dismiss'), 'aria-label': t('dismiss'), onclick: dismiss }, icon('x', 14))));
}

function emptyState(text, sub) {
  return h('div', { class: 'empty' }, logo(40), h('div', { class: 'empty-title' }, text), sub ? h('div', { class: 'empty-sub' }, sub) : null);
}

function syncLaunch() {
  if (!submittedRun) return;
  const run = ui.runs.find((r) => r.id === submittedRun);
  if (!run || run.status === 'starting') return;
  if (run.status !== 'failed' && run.status !== 'stopped') { drafts.delete('new-cwd'); drafts.delete('new-prompt'); }
  submittedRun = undefined;
}

async function startSession(cwd, prompt) {
  if (starting || submittedRun || !ui.connected) return;
  const folder = cwd.trim();
  const task = prompt.trim();
  if (!folder || !task) {
    ui.startError = t('startNeedsBoth');
    render();
    return;
  }
  starting = true;
  ui.startError = '';
  render();
  try {
    const { run } = await api(token, '/runs', { method: 'POST', body: JSON.stringify({ cwd: folder, prompt: task }) });
    submittedRun = run.id;
    syncLaunch();
  } catch { ui.startError = t('startFailed'); }
  finally { starting = false; render(); }
}

async function sendMessage(runId, text, draftKey) {
  const run = ui.runs.find((r) => r.id === runId);
  try {
    await api(token, `/runs/${encodeURIComponent(runId)}/message`, { method: 'POST', body: JSON.stringify({ text }) });
    drafts.delete(draftKey);
    render();
  } catch (error) {
    if (run?.sessionId) setFlash(run.sessionId, error.status === 409 ? t('sessionEnded') : t('messageFailed'));
  }
}

async function restore(id) {
  try {
    await api(token, `/sessions/${encodeURIComponent(id)}/unhide`, { method: 'POST' });
  } catch {
    setFlash(id, t('restoreFailed'));
  }
}

function toggleFooter(key) {
  ui.footerOpen = { ...ui.footerOpen, [key]: !ui.footerOpen[key] };
  render();
}

async function open(id) {
  ui.daily = null;
  ui.selected = id;
  ui.events = [];
  render();
  try {
    const { events } = await api(token, `/sessions/${encodeURIComponent(id)}/events`);
    if (ui.selected === id && ui.connected) { ui.events = events; render(); }
  } catch {
    /* detail still shows session fields */
  }
}

function notifyTransitions(sessions) {
  let alert = false;
  for (const s of sessions) {
    const before = lastStatus.get(s.id);
    if (before !== undefined && before !== s.status && isWaiting(s) && !s.hidden) alert = true;
    lastStatus.set(s.id, s.status);
  }
  if (alert && !ui.muted) chime();
}

const STATS_MIN_GAP_MS = 5000;
let statsAt = 0;

/** Daily numbers change with hook events; refetch at most every few seconds. */
async function refreshStats(force = false) {
  if (!force && Date.now() - statsAt < STATS_MIN_GAP_MS) return;
  statsAt = Date.now();
  try {
    ui.stats = await api(token, '/stats');
    render();
  } catch {
    /* keep the last numbers */
  }
}

function openDaily(range = 'today') {
  ui.selected = null;
  ui.daily = range;
  refreshStats(true);
  render();
}

/** Today's estimated cost, which also opens the daily summary. */
function statsButton() {
  const cost = rangeTotals(ui.stats, 'today').costUsd;
  const label = cost > 0 ? `${t('todayAbout')} ${formatCost(cost)} ${t('atList')}` : t('openSummary');
  return h('button', { class: 'icon-btn stats-btn full-only', title: label, 'aria-label': label, onclick: () => openDaily() },
    cost > 0 ? h('span', { class: 'cost' }, formatCost(cost)) : icon('chart', 15));
}

let lastActivity = '';

function headerButton(name, label, onclick, cls = '') {
  return h('button', { class: `icon-btn ${cls}`, title: label, 'aria-label': label, onclick }, icon(name, 15));
}

function modeButtons() {
  if (ui.mode !== 'full') return [headerButton('maximize', t('restoreWindow'), () => setMode('full'))];
  return [
    headerButton('sidebar', t('stripTip'), () => setMode('strip')),
    headerButton('minimize', t('miniTip'), () => setMode('mini')),
  ];
}

function header(visible) {
  const waiting = visible.filter(isWaiting).length;
  const working = visible.filter((s) => s.status === 'working').length;
  const live = visible.filter((s) => s.status !== 'done').length;
  const activityKey = `${waiting}/${working + waiting}`;
  if (activityKey !== lastActivity) { lastActivity = activityKey; shell()?.setActivity?.(waiting, working + waiting); }
  return h('header', {},
    h('span', { class: `dot${ui.connected ? ' on' : ''}`, title: ui.connected ? t('connected') : t('offline') }),
    h('span', { class: 'title' }, 'Agent Tower'),
    h('span', { class: 'count', title: `${live} ${live === 1 ? t('sessionOne') : t('sessions')}` }, String(live)),
    waiting > 0 ? h('span', { class: 'need-pill' }, `${waiting} ${t('waiting')}`) : null,
    h('span', { class: 'spacer' }),
    ui.connected ? statsButton() : null,
    ui.mode === 'full' ? h('button', { type: 'button', class: 'icon-btn', title: t('settings'), 'aria-label': t('settings'),
      'aria-expanded': String(settingsOpen), 'aria-controls': settingsOpen ? 'widget-settings' : undefined, 'data-key': 'settings',
      onclick: () => { settingsOpen = !settingsOpen; render(); } }, icon('system', 15)) : null,
    headerButton(ui.muted ? 'volume-off' : 'volume', ui.muted ? t('soundOff') : t('soundOn'), toggleMute, 'full-only'),
    ...modeButtons(),
    shell() ? headerButton('x', t('closeTray'), () => shell().hide()) : null);
}

function settingsPanel() {
  return h('section', { class: 'widget-settings', id: 'widget-settings', 'aria-label': t('settings') },
    h('label', {}, h('input', { type: 'checkbox', checked: expandReviewByDefault, 'data-key': 'expand-review-default',
      onchange: (e) => {
        expandReviewByDefault = e.target.checked;
        localStorage.setItem(EXPAND_REVIEW_KEY, expandReviewByDefault ? '1' : '0');
        reviewOverrides.clear();
        armed.clear();
        render();
      } }), t('expandReviewDefault')));
}

function render() {
  const active = document.activeElement?.getAttribute?.('data-key');
  const caret = document.activeElement?.selectionStart;
  const scroll = app.querySelector('main, .detail-scroll, .detail')?.scrollTop ?? 0; // redraws replace the list; keep the user's place
  const inputScroll = new Map([...app.querySelectorAll('.exact-input')].map((el) => [el.dataset.key, el.scrollTop]));
  draw();
  const scroller = app.querySelector('main, .detail-scroll, .detail');
  if (scroller) scroller.scrollTop = scroll;
  for (const el of app.querySelectorAll('.exact-input')) el.scrollTop = inputScroll.get(el.dataset.key) ?? 0;
  if (active) {
    const el = document.querySelector(`[data-key="${CSS.escape(active)}"]`);
    if (el) { el.focus(); if (caret !== undefined && caret !== null && el.setSelectionRange) el.setSelectionRange(caret, caret); }
  }
}

/** Acknowledgment is not proof that the session has resumed. */
function decidedFor(s) {
  if (!isWaiting(s) || !s.pending) return undefined;
  const last = ui.requests.findLast((r) => r.sessionId === s.id);
  if (!last || last.createdAt < s.pending.since || (s.pending.tool && last.toolName !== s.pending.tool)) return undefined;
  if (last.expiresAt && ['pending', 'cancelled'].includes(last.status) && last.expiresAt <= (last.decidedAt ?? Date.now())) return { ...last, status: 'expired' };
  return ['allowed', 'denied', 'answered', 'cancelled'].includes(last.status) ? last : undefined;
}

setInterval(() => {
  const expired = ui.requests.filter((r) => r.status === 'pending' && !actionable(r)).map((r) => r.id).join(',');
  if (expired !== expiredId) { expiredId = expired; render(); }
  else refreshCountdowns();
}, COUNTDOWN_TICK_MS);

function draw() {
  if (!hasTransport) {
    app.replaceChildren(h('div', { class: 'empty' }, t('missingToken')));
    return;
  }
  const pending = ui.connected ? ui.requests.filter(actionable) : [];
  const visible = ui.connected ? sortSessions(ui.sessions.filter((s) => !s.hidden), new Set(pending.map((r) => r.sessionId))) : [];
  const selected = visible.find((s) => s.id === ui.selected);
  if (ui.mode === 'mini') { app.replaceChildren(header(visible)); return; }
  const requestFor = (s) => pending.find((r) => r.sessionId === s.id);
  const approvalFor = (request) => ({ drafts, armed, expanded, reviewOverrides, expandReviewByDefault, rerender: render, onDecide: decide, sending: sending.has(request?.id) });
  let body;
  if (ui.mode === 'strip') body = strip(visible, { onOpen: (id) => { setMode('full'); open(id); } });
  else if (!ui.connected) body = h('main', {}, problems().map(diagBanner), ui.checkedConnection ? null : emptyState(t('connecting')));
  else if (ui.daily) body = dailyView(ui.stats, { range: ui.daily, onRange: openDaily, onBack: () => { ui.daily = null; render(); } });
  else if (selected) {
    const request = requestFor(selected);
    body = detail(selected, ui.events, { onBack: () => { ui.selected = null; render(); app.querySelector(`[data-key="${CSS.escape(`open:${selected.id}`)}"]`)?.focus(); },
      onJump: jump, target: ui.targets[selected.id], request, approval: approvalFor(request), decided: decidedFor(selected), flash: ui.flash[selected.id] });
  } else {
    const start = ui.diag?.sdk ? newSessionForm({ drafts, error: ui.startError, starting: Boolean(starting || submittedRun), onStart: startSession }) : null;
    const banners = [...problems().map(diagBanner),
      ...ui.runs.filter((r) => (r.status === 'starting' || r.status === 'failed') && !ui.hiddenRuns.has(r.id)).map((r) => runBanner(r, { onStop: stopRun, onDismiss: dismissRun })), start];
    const cardFor = (s) => {
      const request = requestFor(s);
      return card(s, {
        onOpen: open, onHide: hide, onJump: jump, onOpenProject: openProject, onDismiss: dismissNotice, notice: ui.notices[s.id],
        request, flash: ui.flash[s.id], approval: approvalFor(request), target: ui.targets[s.id], decided: decidedFor(s),
        run: ui.runs.find((r) => r.sessionId === s.id), runActions: { onSend: sendMessage, onStop: stopRun },
      });
    };
    const live = visible.filter((s) => s.status !== 'done');
    body = h('main', {}, banners,
      visible.length === 0 && !ui.sessions.some((s) => s.hidden) && !ui.runs.some((r) => ['starting', 'failed'].includes(r.status) && !ui.hiddenRuns.has(r.id))
        ? emptyState(t('emptyTitle'), t('emptySub')) : live.map(cardFor),
      footer({ finished: visible.filter((s) => s.status === 'done'), hidden: ui.sessions.filter((s) => s.hidden), open: ui.footerOpen, onToggle: toggleFooter, onRestore: restore, cardFor }));
  }
  const settings = ui.mode === 'full' && settingsOpen ? [settingsPanel()] : [];
  app.replaceChildren(header(visible), ...settings, body);
}

if (hasTransport) {
  connect(token, {
    onSnapshot: ({ sessions, requests = [], runs = [] }) => {
      notifyTransitions(sessions);
      ui.sessions = sessions;
      ui.requests = requests;
      ui.runs = runs;
      syncLaunch();
      for (const id of reviewOverrides.keys()) if (!requests.some((r) => r.id === id && actionable(r))) reviewOverrides.delete(id);
      refreshTargets();
      refreshStats();
      const id = ui.selected;
      if (id) api(token, `/sessions/${encodeURIComponent(id)}/events`).then((r) => {
        if (ui.selected === id && ui.connected) { ui.events = r.events; render(); }
      }, () => {});
      render();
    },
    onStatus: (connected) => {
      ui.connected = connected;
      ui.checkedConnection = true;
      if (connected) refreshDiagnostics();
      else {
        ui.requests = [];
        armed.clear(); expanded.clear(); reviewOverrides.clear();
        if (submittedRun) { submittedRun = undefined; ui.startError = t('startFailed'); }
      }
      render();
    },
  });
  setInterval(() => { render(); if (ui.connected) { refreshTargets(true); refreshDiagnostics(); } }, TICK_MS);
}

if (shell()) document.body.classList.add('in-shell');
setMode(localStorage.getItem(MODE_KEY) ?? 'full');
