#!/usr/bin/env node
'use strict';
// Builds .stage/app: exactly what the standalone app ships, laid out like the repo
// (packages/<name>/dist, packages/widget/{web,electron}) so every relative path in the code
// (collector -> ../../widget/web, setup.js -> ../../cli/dist ...) works unchanged.
// @agent-tower/shared is copied into node_modules so `require('@agent-tower/shared')` resolves.
// No tests, no sources, no maps. Run after `npm run build`.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, '.stage', 'app');
const DIST_PACKAGES = ['shared', 'hook', 'collector', 'cli', 'runner'];
const SKIP = /(\.test\.js|\.d\.ts|\.map|\.tsbuildinfo)$/;

function copyTree(from, to, filter = () => true) {
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(src, dst, filter);
    else if (filter(entry.name)) {
      fs.mkdirSync(to, { recursive: true });
      fs.copyFileSync(src, dst);
    }
  }
}

function stagePackage(name) {
  const from = path.join(root, 'packages', name);
  const dist = path.join(from, 'dist');
  if (!fs.existsSync(dist)) throw new Error(`packages/${name}/dist missing: run "npm run build" first`);
  const to = path.join(out, 'packages', name);
  copyTree(dist, path.join(to, 'dist'), (file) => !SKIP.test(file));
  fs.copyFileSync(path.join(from, 'package.json'), path.join(to, 'package.json'));
}

fs.rmSync(path.join(root, '.stage'), { recursive: true, force: true });
DIST_PACKAGES.forEach(stagePackage);
copyTree(path.join(root, 'packages/widget/web'), path.join(out, 'packages/widget/web'));
copyTree(path.join(root, 'packages/widget/electron'), path.join(out, 'packages/widget/electron'));
copyTree(path.join(out, 'packages/shared'), path.join(out, 'node_modules/@agent-tower/shared'));

const rootPkg = require(path.join(root, 'package.json'));
const appPkg = {
  name: 'agent-tower',
  productName: 'Agent Tower',
  version: rootPkg.version,
  description: 'See every running Claude Code session and answer its approvals from one always-on-top widget',
  author: 'Agent Tower',
  main: 'packages/widget/electron/main.js',
  dependencies: { '@agent-tower/shared': require(path.join(root, 'packages/shared/package.json')).version },
};
fs.writeFileSync(path.join(out, 'package.json'), `${JSON.stringify(appPkg, null, 2)}\n`);
process.stdout.write(`staged ${path.relative(root, out)} (${DIST_PACKAGES.join(', ')}, widget)\n`);
