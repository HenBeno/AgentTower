'use strict';
// Electron shell: packaged UI with an authenticated collector bridge.
const { app, BrowserWindow, Menu, Tray, dialog, globalShortcut, ipcMain, nativeImage, protocol, screen } = require('electron');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { DEFAULT_SIZE, FULL_MIN, initialBounds, save, usableFullBounds } = require('./window-state');
const { LANGUAGE_CHOICES, OPACITY_CHOICES, loadPrefs, savePrefs } = require('./prefs');
const setup = require('./setup');
const { createService } = require('./service');

protocol.registerSchemesAsPrivileged([{ scheme: 'tower', privileges: { standard: true, secure: true } }]);
const UI_URL = 'tower://widget/ui/index.html';
const WEB_DIR = path.join(__dirname, '../web');
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css' };

function pageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'tower:' && url.host === 'widget' && !url.username && !url.password ? url : undefined;
  } catch { return undefined; }
}

function servePage() {
  protocol.handle('tower', async (request) => {
    const url = pageUrl(request.url);
    const asset = url && /^\/ui\/([a-z][a-z0-9-]*\.(html|js|css))$/.exec(url.pathname);
    if (!asset || request.method !== 'GET') return new Response(null, { status: 404 });
    try {
      return new Response(await fs.readFile(path.join(WEB_DIR, asset[1])), { headers: { 'Content-Type': `${MIME[asset[2]]}; charset=utf-8` } });
    } catch { return new Response(null, { status: 404 }); }
  });
}

const IS_MAC = process.platform === 'darwin';

// Windows uninstaller runs `Agent Tower.exe --disconnect`: restore settings.json and leave, no UI.
const DISCONNECT_ONLY = process.argv.includes('--disconnect');
if (DISCONNECT_ONLY) {
  try { setup.disconnect(); } catch { /* uninstall must never fail on this */ }
  app.exit(0);
}

const homeDir = process.env.AGENT_TOWER_HOME || path.join(os.homedir(), '.agent-tower');
const port = Number(process.env.AGENT_TOWER_PORT) || 47821;
const stateFile = path.join(homeDir, 'window.json');
const prefsFile = path.join(homeDir, 'prefs.json');
const SAVE_DEBOUNCE_MS = 400;
const IDLE_HIDE_MS = 30_000;

let prefs = loadPrefs(prefsFile);
let idleTimer;
let lastActivity; // undefined until the page reports, so Hide when idle does not guess

let win;
let streamWatch;
let tray;
let rebuildTrayMenu = () => {};
let trayHasIcon = false; // Electron has no Tray.getImage(), so remember whether the icon file loaded
let quitting = false;
let saveTimer;

// The page picks a mode; the window follows. Sizes are kept anchored to the window's top-right corner.
const MODE_SIZES = { strip: { width: 64 }, mini: { width: 300, height: 40 } };
let mode = 'full';
let fullSize;

function applyMode(next) {
  if (!['full', 'strip', 'mini'].includes(next) || !win) return;
  const b = win.getBounds();
  // The page asks for its saved mode on every load. A collapsed size left from the last run must still expand.
  if (next === mode && !(next === 'full' && !usableFullBounds(b))) return;
  if (mode === 'full' && usableFullBounds(b)) fullSize = { width: b.width, height: b.height };
  const full = usableFullBounds(fullSize) ? fullSize : DEFAULT_SIZE;
  const size = next === 'full' ? full : { width: MODE_SIZES[next].width, height: MODE_SIZES[next].height ?? full.height };
  mode = next; // before setBounds: the resize handler must not save the collapsed size as the full window
  win.setResizable(true);
  win.setMinimumSize(Math.min(FULL_MIN.width, size.width), Math.min(FULL_MIN.height, size.height));
  win.setBounds({ x: b.x + b.width - size.width, y: b.y, ...size });
  win.setResizable(next !== 'mini');
}

function createWindow() {
  const bounds = initialBounds(stateFile, screen);
  win = new BrowserWindow({
    ...bounds,
    minWidth: FULL_MIN.width,
    minHeight: FULL_MIN.height,
    frame: false,
    transparent: false,
    backgroundColor: '#16181d',
    hasShadow: true,
    show: false,
    skipTaskbar: true,
    fullscreenable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required', // allows the notification chime
    },
  });
  // Floating level + all Spaces + over full-screen apps (e.g. VS Code in full screen).
  win.setAlwaysOnTop(true, 'floating');
  if (IS_MAC) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  win.webContents.on('will-frame-navigate', (event) => event.preventDefault());
  win.webContents.on('will-redirect', (event) => event.preventDefault());
  win.webContents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) streamWatch?.abort();
  });
  win.webContents.on('render-process-gone', () => streamWatch?.abort());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  void win.loadURL(uiUrl());
  win.once('ready-to-show', () => win.showInactive());

  const persist = () => {
    if (mode !== 'full' || !usableFullBounds(win.getBounds())) return; // remember the full window, not the strip or the bar
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => save(stateFile, win.getBounds()), SAVE_DEBOUNCE_MS);
  };
  win.on('move', persist);
  win.on('resize', persist);
  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault(); // closing hides to the menu bar; it does not quit
    win.hide();
  });
  // The tray label is built from visibility, so every show/hide path must refresh it.
  win.on('show', () => { rebuildTrayMenu(); applyIdleHide(); });
  win.on('hide', () => rebuildTrayMenu());
}

// macOS: "Template" (+@2x) lets the menu bar tint it for light/dark. Windows: amber, readable on any taskbar.
const TRAY_ICON = path.join(__dirname, IS_MAC ? 'trayTemplate.png' : 'tray.png');
const TRAY_IDLE_TITLE = '';
const MAX_BADGE = 99;
const SHOW_SHORTCUT = 'CommandOrControl+Shift+H';

/** Menu-bar text next to the lighthouse: " 2" while two sessions wait for the user, else nothing. Input comes from the page, so it is validated. */
function trayTitleFor(count) {
  return Number.isInteger(count) && count > 0 ? ` ${Math.min(count, MAX_BADGE)}` : TRAY_IDLE_TITLE;
}

/** Shows and focuses the widget (so Y / N work at once); a second press hides it. */
function showOrHideFocused() {
  if (win.isVisible() && win.isFocused()) win.hide();
  else { win.show(); win.focus(); }
}

const asCount = (n) => (Number.isInteger(n) && n >= 0 ? n : 0);

/** Show the widget when someone waits; otherwise hide it after 30s of nothing, if that setting is on. */
function applyIdleHide() {
  clearTimeout(idleTimer);
  if (!prefs.autoHide || !win || !lastActivity) return;
  if (lastActivity.waiting > 0) {
    if (!win.isVisible()) win.showInactive();
  } else if (lastActivity.active === 0) {
    idleTimer = setTimeout(() => { if (prefs.autoHide) win.hide(); }, IDLE_HIDE_MS);
  }
}

/** Menu-bar count, and (when "Hide when idle" is on) show the widget when someone waits and hide it after 30s of nothing. */
function onActivity(raw) {
  lastActivity = { waiting: asCount(raw?.waiting), active: asCount(raw?.active) };
  if (tray && trayHasIcon && IS_MAC) tray.setTitle(trayTitleFor(lastActivity.waiting));
  if (tray && !IS_MAC) tray.setToolTip(lastActivity.waiting > 0 ? `Agent Tower: ${Math.min(lastActivity.waiting, MAX_BADGE)} waiting` : 'Agent Tower');
  applyIdleHide();
}

function setPrefs(next) {
  prefs = { ...prefs, ...next };
  savePrefs(prefsFile, prefs);
  win.setOpacity(prefs.opacity);
}

/** The page URL, carrying the manual language choice (if any) for i18n.js to read. */
function uiUrl() {
  const lang = prefs.language === 'auto' ? '' : `?lang=${prefs.language}`;
  return `${UI_URL}${lang}`;
}

const LANGUAGE_LABELS = { auto: 'Automatic (system)', he: 'עברית', en: 'English' };

/** Save the language choice and reload the page so it re-renders in that language. */
function setLanguage(language) {
  if (!LANGUAGE_CHOICES.includes(language) || language === prefs.language) return;
  setPrefs({ language });
  win.loadURL(uiUrl());
}

function toggleWindow() {
  if (win.isVisible()) win.hide();
  else win.showInactive();
}

/** Packaged app only: the dev setup is managed with the CLI (npm run ... install). */
function connectionItems(rebuild) {
  if (!app.isPackaged) return [];
  const connected = setup.hookStatus() === 'connected';
  return [
    connected
      ? { label: 'Connected to Claude Code', enabled: false }
      : { label: 'Connect to Claude Code…', click: async () => { setPrefs({ setupDeclined: false }); await setup.connectFlow({ ask: true }); rebuild(); } },
    ...(connected ? [{ label: 'Disconnect from Claude Code…', click: async () => { await setup.disconnectFlow(); rebuild(); } }] : []),
  ];
}

function createTray() {
  const icon = nativeImage.createFromPath(TRAY_ICON);
  trayHasIcon = !icon.isEmpty();
  tray = new Tray(trayHasIcon ? icon : nativeImage.createEmpty());
  if (IS_MAC) tray.setTitle(trayHasIcon ? TRAY_IDLE_TITLE : 'Tower'); // no icon file: text keeps the item findable
  tray.setToolTip('Agent Tower');
  const rebuild = () =>
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: win.isVisible() ? 'Hide widget' : 'Show widget', click: () => { toggleWindow(); rebuild(); } },
        { label: 'Hide when idle', type: 'checkbox', checked: prefs.autoHide, click: (item) => { setPrefs({ autoHide: item.checked }); applyIdleHide(); rebuild(); } },
        {
          label: 'Language / שפה',
          submenu: LANGUAGE_CHOICES.map((value) => ({
            label: LANGUAGE_LABELS[value], type: 'radio', checked: prefs.language === value,
            click: () => { setLanguage(value); rebuild(); },
          })),
        },
        {
          label: 'Opacity',
          submenu: OPACITY_CHOICES.map((value) => ({
            label: `${Math.round(value * 100)}%`, type: 'radio', checked: prefs.opacity === value, click: () => setPrefs({ opacity: value }),
          })),
        },
        { type: 'separator' },
        ...connectionItems(rebuild),
        {
          label: 'Open at login',
          type: 'checkbox',
          checked: app.getLoginItemSettings().openAtLogin, // off by default
          click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
        },
        { type: 'separator' },
        { label: 'Quit Agent Tower', click: () => { quitting = true; app.quit(); } },
      ]),
    );
  rebuildTrayMenu = rebuild;
  rebuild();
  tray.on('click', () => { toggleWindow(); rebuild(); });
}

if (DISCONNECT_ONLY || !app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => win?.showInactive());

async function firstRunSetup() {
  if (!app.isPackaged) return;
  await setup.offerMoveToApplications();
  const status = await setup.connectFlow({ ask: !prefs.setupDeclined });
  if (status !== 'connected' && !prefs.setupDeclined) setPrefs({ setupDeclined: true }); // asked once; the tray keeps "Connect…"
}

app.whenReady().then(async () => {
  if (DISCONNECT_ONLY) return;
  servePage();
  const service = createService(port, homeDir);
  const trusted = (event) => {
    const frame = event.senderFrame;
    return Boolean(win && event.sender === win.webContents && frame && frame === win.webContents.mainFrame && pageUrl(frame.url)?.pathname === '/ui/index.html');
  };
  ipcMain.handle('agent-tower:request', (event, route, method, body) => trusted(event) ? service.call(route, method, body) : { status: 403, json: {} });
  ipcMain.on('agent-tower:watch', (event) => {
    if (!trusted(event)) return;
    streamWatch?.abort();
    const watch = new AbortController();
    streamWatch = watch;
    void service.stream(watch.signal, (state) => {
      if (!watch.signal.aborted && trusted(event)) event.senderFrame.send('agent-tower:snapshot', state);
    });
  });
  ipcMain.on('agent-tower:hide', (event) => { if (trusted(event)) win.hide(); });
  ipcMain.on('agent-tower:mode', (event, next) => { if (trusted(event)) applyMode(next); });
  ipcMain.on('agent-tower:connect', async (event) => {
    if (!trusted(event)) return;
    try {
      setPrefs({ setupDeclined: false });
      await setup.connectFlow({ ask: true, force: true });
      rebuildTrayMenu();
    } catch (error) { dialog.showErrorBox('Agent Tower setup failed', error.message); }
  });
  ipcMain.on('agent-tower:activity', (event, activity) => { if (trusted(event)) onActivity(activity); });
  // Even if startup fails, the bundled window can show a disconnected state.
  void setup.ensureCollector(port).catch(() => false);
  createWindow();
  win.setOpacity(prefs.opacity);
  createTray();
  app.dock?.hide();
  globalShortcut.register(SHOW_SHORTCUT, showOrHideFocused); // false when taken by another app: the tray still works
  screen.on('display-removed', () => win.setBounds(initialBounds(stateFile, screen)));
  await firstRunSetup().catch((error) => dialog.showErrorBox('Agent Tower setup failed', error.message));
  rebuildTrayMenu(); // reflect the connection made (or declined) above
});

app.on('before-quit', () => { quitting = true; streamWatch?.abort(); setup.stopCollector(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', (event) => event.preventDefault()); // stay alive in the menu bar
