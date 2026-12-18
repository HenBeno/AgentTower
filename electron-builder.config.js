'use strict';
// Standalone installers: macOS .dmg (Intel + Apple Silicon) and Windows .exe (per-user, no admin).
// Input is .stage/app (scripts/stage-app.js). Build: npm run dist:mac / npm run dist:win.
const electronVersion = require('electron/package.json').version;

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'com.agenttower.app',
  productName: 'Agent Tower',
  electronVersion,
  directories: { app: '.stage/app', output: 'release/installers', buildResources: 'build' },
  // Releases are published with the GitHub CLI. In CI, electron-builder otherwise tries to publish and fails without GH_TOKEN.
  publish: null,
  // Unpacked on purpose: Claude Code runs the hook scripts by absolute path with the app binary as node.
  asar: false,
  npmRebuild: false,
  files: ['**/*'],
  mac: {
    target: [{ target: 'dmg', arch: ['x64', 'arm64'] }],
    category: 'public.app-category.developer-tools',
    identity: '-', // ad-hoc signature: required for Apple Silicon to run it at all; not notarized
    hardenedRuntime: false, // only needed for notarization; with an ad-hoc signature it can block launch
    extendInfo: { LSUIElement: true }, // menu-bar app: no Dock icon
  },
  dmg: { artifactName: 'Agent-Tower-${version}-mac-${arch}.${ext}' },
  win: { target: [{ target: 'nsis', arch: ['x64'] }] },
  nsis: {
    oneClick: true,
    perMachine: false, // %LOCALAPPDATA%\Programs: no admin rights needed
    runAfterFinish: true,
    deleteAppDataOnUninstall: false,
    include: 'build/installer.nsh',
    artifactName: 'Agent-Tower-Setup-${version}-win-${arch}.${ext}',
  },
};
