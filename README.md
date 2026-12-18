# Agent Tower

Agent Tower is an always-on-top window for [Claude Code](https://docs.anthropic.com/en/docs/claude-code). It lists every running session, and it lets you allow a command, read a diff, or answer a question without leaving what you are doing.

[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20macOS-blue)](#install)

<p align="center">
  <img src="docs/readme/approvals.png" width="380" alt="Agent Tower asking before a force push, with the file diff on the next card">
</p>

## Install

Download a build, or build it from source. The Windows file in [release 0.1.0](https://github.com/HenBeno/ClaudeTower/releases/tag/v0.1.0) is not code-signed yet. The [Code signing policy](#code-signing-policy) describes how a signed build will be produced. Until that signature exists, Windows may block the file.

| Platform | Download |
| --- | --- |
| Windows 10/11, 64-bit | [Agent-Tower-Setup-0.1.0-win-x64.exe](https://github.com/HenBeno/ClaudeTower/releases/download/v0.1.0/Agent-Tower-Setup-0.1.0-win-x64.exe) |
| macOS, Apple Silicon and Intel | Not in this release. Build the disk image on a Mac with the commands below. |

To build from source you need Git and Node.js 20 or newer:

```bash
git clone https://github.com/HenBeno/ClaudeTower.git
cd ClaudeTower
npm ci
npm test
npm run dist:win    # Windows: release/installers/Agent-Tower-Setup-<version>-win-x64.exe
npm run dist:mac    # macOS: release/installers/Agent-Tower-<version>-mac-arm64.dmg and -mac-x64.dmg
```

`npm run dist:mac` runs on a Mac and produces an ad-hoc signed disk image, which is not notarized. `npm run dist:win` can also run on macOS. The first build downloads Electron. Behind a proxy, set `ELECTRON_MIRROR`.

Run the installer, then follow [From the installer to a live session](#from-the-installer-to-a-live-session).

### Install on Windows

1. Run `Agent-Tower-Setup-<version>-win-x64.exe`. It installs for your user only, so no administrator account is needed, and then it starts Agent Tower.
2. On the first launch, choose **Connect**. Leave **Open Agent Tower at login** checked if you want the window ready after a restart.

An unsigned file still trips Windows. SmartScreen ("Windows protected your PC") can be passed with **More info**, then **Run anyway**. Smart App Control is stricter: if it reports that an Application Control policy blocked the file, there is no **Run anyway**, and the file will not open while that policy is on.

### Install on macOS

1. Open `Agent-Tower-<version>-mac-arm64.dmg` on Apple Silicon, or `…-mac-x64.dmg` on Intel.
2. Drag **Agent Tower** into **Applications**, then open it from Applications. Opening it from the disk image will not stick.
3. The app is not notarized. The first open is blocked until you right-click the app, choose **Open**, then **Open** again. The same approval lives under System Settings → Privacy & Security → **Open Anyway**.
4. Choose **Connect**.

## What the window does

<p align="center">
  <a href="docs/readme/demo.mp4"><img src="docs/readme/demo.gif" width="380" alt="Demo: a force push needs a second click, then the live board, an open session, and the week"></a>
</p>

The clip is a sample board, not a recording of a private session. [Watch the same clip as video](docs/readme/demo.mp4).

| You need to… | What you do |
| --- | --- |
| See every session | The board lists working, waiting, idle, failed, and finished sessions. The header shows how many are live and how many are waiting on you. |
| Allow or refuse a command | The card shows the command, and a warning when it is hard to undo. **Allow** / **Deny**, or **Y** / **N** for the top card. A dangerous action asks for a second click. |
| Review an edit before it lands | Edit and write requests show the file, with removed lines in red and added lines in green. |
| Answer a question | Multiple choice, or your own text, sent back to that session. |
| See progress | A bar appears only when the session reports real task counts. |
| Continue a session you started here | An idle session has a reply box. **End** stops it. |
| Open the matching terminal | Open the card and use **Jump to VS Code**. That jump needs the [VS Code extension](#vs-code-extension). |
| See the cost of the day | The cost in the header opens today or the last 7 days: sessions, how long Claude waited, approvals, denials, tokens, and the commands you allowed most. |

<p align="center">
  <img src="docs/readme/live.png" width="380" alt="Live sessions: progress, a finished reply, a failure, and a reply box">
</p>

<p align="center">
  <img src="docs/readme/detail.png" width="380" alt="An open session: tasks, the last command, the log, and Jump to VS Code">
</p>

<p align="center">
  <img src="docs/readme/daily.png" width="380" alt="Today: sessions, wait time, approvals, tokens, and the week">
</p>

The tray icon (menu bar on macOS, notification area on Windows) shows and hides the window, turns on **Hide when idle**, changes the opacity, and connects or disconnects Claude Code. **Ctrl+Shift+H** (⌘⇧H on Mac) shows or hides the window. The sidebar button shrinks it to avatars. The minus button shrinks it to a bar.

## From the installer to a live session

1. **Install** from the release, or build an installer and run that.
2. **Connect** on first launch. Agent Tower adds its hooks to `~/.claude/settings.json` (`%USERPROFILE%\.claude\settings.json` on Windows). Hooks you already had stay in place. A backup is written to `~/.agent-tower/backups/` first. Claude Code then runs those hooks through the Agent Tower app, so Node.js is not involved.
3. **Restart Claude Code sessions that were already open.** Only sessions started after Connect show up. A new session in the terminal appears on the board on its own.
4. **Work in the terminal as usual.** When Claude is about to run a tool, the card in Agent Tower is the same decision. Answer there, or ignore it: after 60 seconds Claude Code shows its own dialog. A failure, a timeout, or a missing answer never blocks the agent.
5. **Use the board to catch up.** Open a card for the task list and the recent log. Click the cost in the header for the day. Hide a card if you want it off the list; the session keeps running. **Finished** and **Hidden** sit at the bottom.

Terminal commands that Claude asks about inside the Claude desktop app are approved on that app's own card, not in Agent Tower.

### Disconnect and uninstall

**Disconnect** in the tray menu removes the Agent Tower hooks. If nothing else in `settings.json` changed after you connected, the original file is restored exactly. The app stays installed.

- Windows: Settings → Apps → Agent Tower → Uninstall. Uninstall also disconnects.
- macOS: Disconnect first, then move the app to the Trash.

Session data and backups stay in `~/.agent-tower`. Delete that folder when you do not want them.

## How a session gets on screen

```
Claude Code
  hook  →  collector on 127.0.0.1:47821  →  Agent Tower window
```

The hook is short on purpose. It posts the event and exits. If the collector is not running, the event is saved under `~/.agent-tower` and the hook still exits, so Claude Code keeps going. The collector is the part that remembers sessions and streams them to the window. The window never talks to anything except that local address.

A random token in `~/.agent-tower/token` is sent with each request. The collector binds to localhost only.

What is stored is small: a title of at most 60 characters, a short description of the action, task counts, and daily totals. The prompt itself is not stored. An edit preview is held in memory so you can read it, and it is not written to the session file. Token totals are read from Claude Code's own transcript on disk. The dollar amount is an estimate at Anthropic's list prices. A subscription bills differently, and an unknown model shows tokens only.

## Work on the code

Run the window against the local collector without packaging an installer:

```bash
npm run collector   # in one terminal
npm run widget      # in another
```

Connecting from a source checkout uses the same hooks as the installed app. The difference is that Claude Code launches the hook with your Node binary instead of the app.

### VS Code extension

The card's **Jump to VS Code** needs a small extension in that editor. It is not on the Marketplace.

```bash
npm run vsix
```

Install the `.vsix` from the repository root with **Extensions: Install from VSIX…** in VS Code. The extension reports which window owns the terminal, and the widget uses that to focus it.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| No sessions | The tray menu should say Agent Tower is connected. Then restart the Claude Code session. |
| Approvals still appear in Claude Code | That session started before Connect. Restart it. After 60 seconds with no answer, the normal dialog is expected. |
| "Hook failed" in Claude Code | The app was moved or deleted while it was still connected. Open Agent Tower once so it can fix the path, or choose Disconnect. |
| Windows blocks the installer | Unsigned build. Use **More info → Run anyway**. If an Application Control policy blocked the file, Smart App Control is on and will not offer that button. |
| Hooks do not run on Windows | Some managed PCs block PowerShell. The hooks are PowerShell commands. |

Logs: `~/.agent-tower/collector.log`. More detail is in [INSTALL.md](INSTALL.md).

## Development

The repository is a few packages. `packages/shared` turns a hook event into session state. `packages/hook` is the script Claude Code runs. `packages/collector` keeps that state and streams it. `packages/widget` is the window. `packages/cli` installs and removes the hooks. `packages/vscode` is the jump extension. `packages/runner` starts a session from the window.

The rules for those pieces, including the ones the hook is not allowed to break, are in [CLAUDE.md](CLAUDE.md).

## Code signing policy

Free code signing provided by SignPath.io, certificate by SignPath Foundation.

The certificate, once SignPath Foundation issues it, names SignPath Foundation as the publisher of the signed installer. They can revoke that certificate if the project breaks their terms.

Hen Benoish ([HenBeno](https://github.com/HenBeno)) is the maintainer: the person who commits, reviews, and approves each signing request.

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

Agent Tower binds to `127.0.0.1` only. It does not phone home, and it does not download anything after it is installed. Claude Code's own connection to Anthropic is not made by Agent Tower.

The file submitted for signing is the Windows installer, `Agent-Tower-Setup-<version>-win-x64.exe`. Its product name is `Agent Tower` and its product version is the release version, `0.1.0` for this release. Electron and the other libraries inside the package are upstream open-source binaries and are not signed with this project's certificate. The optional session runner depends on Anthropic's Agent SDK, which is not an open-source license and is not included in the installer. Starting a session with that SDK, from a source checkout where it is installed, contacts Anthropic because the user asked to start the session.

No signed build is published yet. When one is, check it in PowerShell:

```powershell
Get-AuthenticodeSignature .\Agent-Tower-Setup-0.1.0-win-x64.exe | Format-List Status, SignerCertificate
```

A build signed by the Foundation shows status `Valid` and a signer of SignPath Foundation.

## License

Agent Tower is released under the [MIT license](LICENSE).
