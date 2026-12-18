#!/usr/bin/env node
// Builds release/GUIDE-HE.html: docs/guide-src.html with every {{name}} replaced
// by docs/guide-img/<name>.jpg as a base64 data URI, so the guide works offline.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const src = path.join(root, 'docs', 'guide-src.html');
const imgDir = path.join(root, 'docs', 'guide-img');
const out = path.join(root, 'release', 'GUIDE-HE.html');

const html = fs.readFileSync(src, 'utf8').replace(/\{\{([a-z0-9-]+)\}\}/g, (_, name) => {
  const file = path.join(imgDir, `${name}.jpg`);
  if (!fs.existsSync(file)) throw new Error(`Missing guide image: ${file}`);
  return `data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}`;
});
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
process.stdout.write(`${out} (${Math.round(html.length / 1024)} KB)\n`);
