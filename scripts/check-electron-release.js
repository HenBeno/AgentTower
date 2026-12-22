'use strict';
const { spawnSync } = require('node:child_process');
const { version } = require('electron/package.json');
const expected = require('../packages/widget/package.json').devDependencies.electron;
// Maintained branches used by this project. Update from https://releases.electronjs.org/schedule.
const eol = { 45: '2027-04-27' }[version.split('.')[0]];
if (version !== expected || !eol || new Date() >= new Date(eol)) throw new Error('Electron must be pinned to a supported version');
// Check the locked desktop runtime, without treating npm audit's unrelated build-tool findings as Electron advisories.
const audit = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['audit', '--json'], {
  encoding: 'utf8', shell: process.platform === 'win32', timeout: 60_000,
});
const result = JSON.parse(audit.stdout || '{}');
if (!result.vulnerabilities || result.error) throw new Error('Electron dependency audit unavailable');
if (result.vulnerabilities.electron) throw new Error('Locked Electron version has a reported advisory');
console.log(`Electron ${version}: approved support window and no direct Electron advisory in npm audit`);
