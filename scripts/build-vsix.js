#!/usr/bin/env node
'use strict';
// Builds release/agent-tower-vscode-<version>.vsix with no dependencies (a .vsix is a zip with a manifest).
// Install it from your own terminal:  code --install-extension release/agent-tower-vscode-0.1.0.vsix
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const pkgDir = path.resolve(__dirname, '../packages/vscode');
const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
const files = ['extension.js', 'lib.js'].map((f) => path.join(pkgDir, 'dist', f));
for (const f of files) if (!fs.existsSync(f)) throw new Error(`missing ${f}; run "npm run build" first`);

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const manifest = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="${esc(pkg.name)}" Version="${esc(pkg.version)}" Publisher="${esc(pkg.publisher)}" />
    <DisplayName>${esc(pkg.displayName)}</DisplayName>
    <Description xml:space="preserve">${esc(pkg.description)}</Description>
    <Categories>${esc(pkg.categories.join(','))}</Categories>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="${esc(pkg.engines.vscode)}" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionDependencies" Value="" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionPack" Value="" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="ui,workspace" />
      <Property Id="Microsoft.VisualStudio.Code.LocalizedLanguages" Value="" />
    </Properties>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code" />
  </Installation>
  <Dependencies />
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
  </Assets>
</PackageManifest>
`;
const contentTypes = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension=".json" ContentType="application/json" />
  <Default Extension=".js" ContentType="application/javascript" />
  <Default Extension=".vsixmanifest" ContentType="text/xml" />
</Types>
`;

const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-vsix-'));
fs.mkdirSync(path.join(stage, 'extension', 'dist'), { recursive: true });
fs.writeFileSync(path.join(stage, '[Content_Types].xml'), contentTypes);
fs.writeFileSync(path.join(stage, 'extension.vsixmanifest'), manifest);
fs.copyFileSync(path.join(pkgDir, 'package.json'), path.join(stage, 'extension', 'package.json'));
for (const f of files) fs.copyFileSync(f, path.join(stage, 'extension', 'dist', path.basename(f)));

const outDir = path.resolve(__dirname, '../release');
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, `${pkg.name}-${pkg.version}.vsix`);
fs.rmSync(out, { force: true });
execFileSync('/usr/bin/zip', ['-q', '-X', '-r', out, '[Content_Types].xml', 'extension.vsixmanifest', 'extension'], { cwd: stage });
fs.rmSync(stage, { recursive: true, force: true });
console.log(`built ${path.relative(process.cwd(), out)} (${fs.statSync(out).size} bytes)`);
