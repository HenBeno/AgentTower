#!/usr/bin/env node
'use strict';
// Local screenshot demo. Serves the real widget UI plus a mock gallery.
// Nothing here talks to the collector or to Claude Code.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.AGENT_TOWER_DEMO_PORT) || 47921;
const ROOT = path.resolve(__dirname, '../..');
const MOUNTS = {
  '/ui/': path.join(ROOT, 'packages', 'widget', 'web'),
  '/demo/': __dirname,
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };

function fileFor(urlPath) {
  const mount = Object.keys(MOUNTS).find((prefix) => urlPath.startsWith(prefix));
  if (!mount) return undefined;
  const rel = decodeURIComponent(urlPath.slice(mount.length));
  const full = path.normalize(path.join(MOUNTS[mount], rel));
  if (full !== MOUNTS[mount] && !full.startsWith(MOUNTS[mount] + path.sep)) return undefined;
  return full;
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/') {
    res.writeHead(302, { Location: '/demo/showcase.html' });
    res.end();
    return;
  }
  const full = fileFor(urlPath);
  if (!full || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(full).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`demo http://127.0.0.1:${PORT}/demo/showcase.html`);
});
