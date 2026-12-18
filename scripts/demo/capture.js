'use strict';
// Photographs the mock widget and stitches a short demo. Requires the demo server.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9333;
const BASE = 'http://127.0.0.1:47921/demo/film.html';
const OUT = path.resolve(__dirname, '../../docs/readme');
const FRAMES = path.join(os.tmpdir(), 'agent-tower-readme-frames');
const FPS = 8;
const COUNT = 96;

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (!msg.id || !this.pending.has(msg.id)) return;
      const waiter = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) waiter.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else waiter.resolve(msg.result || {});
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', { expression, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.text || 'evaluate failed');
    return result?.value;
  }
}

async function connect() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json());
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return new WebSocket(page.webSocketDebuggerUrl);
    } catch { /* chrome still starting */ }
    await sleep(100);
  }
  throw new Error('Chrome did not open a debugging port');
}

async function shoot(cdp, url, file) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 416, height: 1400, deviceScaleFactor: 2, mobile: false });
  await cdp.send('Page.navigate', { url: `${url}${url.includes('?') ? '&' : '?'}n=${Date.now()}` });
  for (let i = 0; i < 60; i++) {
    if (await cdp.evaluate('document.documentElement.dataset.ready || ""') === '1') break;
    if (i === 59) throw new Error(`Page not ready: ${url}`);
    await sleep(50);
  }
  const height = Math.ceil(await cdp.evaluate('document.body.scrollHeight'));
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 416, height, deviceScaleFactor: 2, mobile: false });
  await sleep(40);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  return height;
}

async function main() {
  await fetch('http://127.0.0.1:47921/demo/film.html');
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(FRAMES, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chrome-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', 'about:blank',
  ], { stdio: 'ignore' });
  const ws = await connect();
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
  const cdp = new Cdp(ws);
  await cdp.send('Page.enable');
  const stills = [
    ['approvals.png', `${BASE}?scene=approvals`],
    ['live.png', `${BASE}?scene=live&full=1`],
    ['detail.png', `${BASE}?scene=detail&full=1`],
    ['daily.png', `${BASE}?scene=daily&full=1`],
  ];
  for (const [name, url] of stills) {
    const height = await shoot(cdp, url, path.join(OUT, name));
    console.log(`${name} css-height ${height}`);
  }
  for (let i = 0; i < COUNT; i++) {
    await shoot(cdp, `${BASE}?frame=${i}`, path.join(FRAMES, `f${String(i).padStart(3, '0')}.png`));
    if (i % 12 === 0) console.log(`frame ${i}`);
  }
  ws.close();
  chrome.kill();
  console.log('frames ready');
}

main().catch((error) => { console.error(error); process.exit(1); });
