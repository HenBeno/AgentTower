# Installing Agent Tower

Agent Tower is a small always-on-top window that shows every running Claude Code session and lets you answer approvals and questions without switching windows. It works on **macOS** (Intel and Apple Silicon) and **Windows 10/11**. You do not need Node.js.

## macOS

1. Open `Agent-Tower-<version>-mac-arm64.dmg` (Apple Silicon: M1 or newer) or `…-mac-x64.dmg` (Intel).
2. Drag **Agent Tower** into **Applications**.
3. Open it from Applications. The app is not notarized, so the first time macOS refuses to open it. Use one of these ways around that:
   - Right-click → **Open** → **Open**, or
   - System Settings → Privacy & Security → **Open Anyway**, or
   - in Terminal: `xattr -dr com.apple.quarantine "/Applications/Agent Tower.app"`
4. Click **Connect** when Agent Tower asks to connect to Claude Code.

## Windows

1. Run `Agent-Tower-Setup-<version>-win-x64.exe`. It installs for your user only, so no administrator rights are needed.
2. If Windows warns about or blocks the unsigned installer, stop and wait for a signed build. Do not bypass Windows protections.
3. Agent Tower starts when setup finishes. Click **Connect** when it asks to connect to Claude Code.

## After installing

- Sessions you start **from now on** appear in the widget. Restart any session that was already open.
- The lighthouse icon is in the menu bar (macOS) or the taskbar tray (Windows). Use it to show or hide the widget, turn on **Hide when idle**, change the interface language (**Language / שפה**: Automatic, עברית, or English) and the opacity, and connect or disconnect Claude Code.
- **Ctrl+Shift+H** (⌘⇧H on Mac) shows or hides the widget.
- When an approval is waiting, use **Tab** to reach the review and decision buttons, then **Enter** or **Space** to activate them. Risky actions ask again before sending an approval.
- Terminal commands from the Claude desktop app (its Terminal panel) are approved in the app's own card, not in Agent Tower.

## What you see on the board

- **Edit preview:** when Claude asks to edit or write a file, the card shows the change (removed lines in red, added lines in green) before you allow it.
- **What it finished:** a session that is done or waiting for your next message shows the start of Claude's last reply, how long the session took, and how many actions you approved or denied.
- **Tokens and cost:** each card shows the tokens the session used and an estimated cost. The total for today is in the header. Agent Tower reads these numbers from Claude Code's own transcript files on your computer. The cost is an estimate at Anthropic's list prices; if you are on a subscription, you are billed differently. For a model it has no price for, it shows tokens only.
- **Daily summary:** click the cost in the header (or the chart icon) to see today or the last 7 days: sessions, how long Claude waited for you, approvals, denials, tokens, and the commands you approved most. The numbers are kept for 30 days in `~/.agent-tower/stats.json`, as counts and short names such as `git push` only, never full commands.
- **Window sizes:** the sidebar button shrinks the window to a strip of avatars; the − button shrinks it to a small bar. The square button restores the full window.

## What "Connect" changes

Agent Tower adds hooks to `~/.claude/settings.json` (on Windows: `%USERPROFILE%\.claude\settings.json`):

- Your existing hooks and settings are kept.
- A backup is saved in `~/.agent-tower/backups/` first.
- Claude Code then runs the hooks through the Agent Tower app itself, so Node.js is not needed.
- Approval requests wait up to 60 seconds for an answer in the widget. If you don't answer there, Claude Code shows its own dialog as usual.
- For the edit preview, the text of a file edit (capped) goes to Agent Tower's local service and stays in memory only.
- Everything stays on your computer: the widget talks only to `127.0.0.1`.

## Uninstalling

- **Disconnect** (tray menu) removes the hooks. When nothing else in `settings.json` has changed since you connected, it restores the original file exactly.
- **Windows:** Settings → Apps → Agent Tower → Uninstall. This also disconnects.
- **macOS:** click Disconnect first, then move the app to the Trash.
- Data and backups stay in `~/.agent-tower`. Delete that folder if you don't need them.

## Troubleshooting

| What you see | What to do |
|---|---|
| No sessions appear | Open the tray menu and check that it says "Connected to Claude Code". Then restart the Claude Code session. |
| A Claude Code session shows "hook failed" notices | Agent Tower was moved or deleted while it was still connected. Open it once so it fixes the path, or click Disconnect. |
| Approvals still pop up in Claude Code | That session started before you connected. Restart it. |
| Windows: hooks don't run | Your organization may block PowerShell. Ask IT to allow `powershell.exe` for your user. |

Logs are in `~/.agent-tower/collector.log`.

## Building the installers (maintainers)

```bash
npm ci
npm run dist:mac   # release/installers/*.dmg (x64 + arm64)
npm run dist:win   # release/installers/*.exe (x64, NSIS; can be built on macOS)
```

The build downloads Electron for each target. Behind a proxy, set `ELECTRON_MIRROR`.
