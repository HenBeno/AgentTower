# Agent Tower

[עברית](#עברית)

Agent Tower is an always-on-top window for [Claude Code](https://docs.anthropic.com/en/docs/claude-code). It lists every running session, and it lets you allow a command, read a diff, or answer a question without leaving what you are doing.

[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20macOS-blue)](#install)

<p align="center">
  <img src="docs/readme/approvals.png" width="380" alt="Agent Tower asking before a force push, with the file diff on the next card">
</p>

## Install

Download a build, or build it from source. The Windows file in [release 0.1.0](https://github.com/HenBeno/AgentTower/releases/tag/v0.1.0) is not code-signed yet. The [Code signing policy](#code-signing-policy) describes how a signed build will be produced. Until that signature exists, Windows may block the file.

| Platform | Download |
| --- | --- |
| Windows 10/11, 64-bit | [Agent-Tower-Setup-0.1.0-win-x64.exe](https://github.com/HenBeno/AgentTower/releases/download/v0.1.0/Agent-Tower-Setup-0.1.0-win-x64.exe) |
| macOS, Apple Silicon and Intel | [v0.1.1-rc.1 preview](https://github.com/HenBeno/AgentTower/releases/tag/v0.1.1-rc.1): `Agent-Tower-0.1.1-rc.1-mac-arm64.dmg` (Apple Silicon) or `Agent-Tower-0.1.1-rc.1-mac-x64.dmg` (Intel). Preview build, not notarized — Gatekeeper may warn on first launch. |

To build from source you need Git and Node.js 22.12 or newer:

```bash
git clone https://github.com/HenBeno/AgentTower.git
cd AgentTower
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

Windows may warn about or block the unsigned installer. Do not bypass the warning. Wait for a signed build.

### Install on macOS

1. Open `Agent-Tower-<version>-mac-arm64.dmg` on Apple Silicon, or `…-mac-x64.dmg` on Intel.
2. Drag **Agent Tower** into **Applications**, then open it from Applications. Opening it from the disk image will not stick.
3. The app is not notarized. The first open is blocked until you right-click the app, choose **Open**, then **Open** again. The same approval lives under System Settings → Privacy & Security → **Open Anyway**.
4. Choose **Connect**.

## What the window does

### English demo

https://github.com/user-attachments/assets/1fb1048a-bc4a-4a9f-aab1-729aac432498

This 55-second demo shows the floating window alongside Claude Code, daily and weekly usage, and the second confirmation for a risky action. It uses an illustrated interface and sample data, not a recording of a private session. If the player does not appear, [open the English video](https://github.com/user-attachments/assets/1fb1048a-bc4a-4a9f-aab1-729aac432498).

<p align="center">
  <a href="docs/readme/demo.mp4"><img src="docs/readme/demo.gif" width="380" alt="Demo: a force push needs a second click, then the live board, an open session, and the week"></a>
</p>

The clip is a sample board, not a recording of a private session. [Watch the same clip as video](docs/readme/demo.mp4).

| You need to… | What you do |
| --- | --- |
| See every session | The board lists working, waiting, idle, failed, and finished sessions. The header shows how many are live and how many are waiting on you. |
| Allow or refuse a command | The card starts with a preview. Choose **Show full input** to inspect the exact input, or turn on **Show full approval input by default** in **Settings**. If the full input is unavailable, review the action in Claude Code instead. Use **Tab**, then **Enter** or **Space**, to activate a button. |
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

The tray icon (menu bar on macOS, notification area on Windows) shows and hides the window, turns on **Hide when idle**, changes the interface language (**Language / שפה**: Automatic, עברית, or English) and the opacity, and connects or disconnects Claude Code. The language setting changes only the interface; questions and messages from Claude are always shown as written, so Hebrew content stays Hebrew (right-to-left) even with an English interface. **Ctrl+Shift+H** (⌘⇧H on Mac) shows or hides the window. The sidebar button shrinks it to avatars. The minus button shrinks it to a bar.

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

Install the `.vsix` from the `release/` folder (`release/agent-tower-vscode-<version>.vsix`) with **Extensions: Install from VSIX…** in VS Code. The extension reports which window owns the terminal, and the widget uses that to focus it.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| No sessions | The tray menu should say Agent Tower is connected. Then restart the Claude Code session. |
| Approvals still appear in Claude Code | That session started before Connect. Restart it. After 60 seconds with no answer, the normal dialog is expected. |
| "Hook failed" in Claude Code | The app was moved or deleted while it was still connected. Open Agent Tower once so it can fix the path, or choose Disconnect. |
| Windows blocks the installer | Do not bypass Windows protections. Wait for a signed build. |
| Hooks do not run on Windows | Some managed PCs block PowerShell. The hooks are PowerShell commands. |

Logs: `~/.agent-tower/collector.log`. More detail is in [INSTALL.md](INSTALL.md).

## Development

The repository is a few packages. `packages/shared` turns a hook event into session state. `packages/hook` is the script Claude Code runs. `packages/collector` keeps that state and streams it. `packages/widget` is the window. `packages/cli` installs and removes the hooks. `packages/vscode` is the jump extension. `packages/runner` starts a session from the window.

The rules for those pieces, including the ones the hook is not allowed to break, are in [CLAUDE.md](CLAUDE.md).

## Code signing policy

The Windows installer is not code-signed yet. We applied to the SignPath Foundation program and will reapply once the project has broader public adoption. Until a signed build exists, download the installer only from the official release page and expect a SmartScreen prompt.

Hen Benoish ([HenBeno](https://github.com/HenBeno)) is the maintainer: the person who commits, reviews, and approves each release.

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

Agent Tower binds to `127.0.0.1` only. It does not phone home, and it does not download anything after it is installed. Claude Code's own connection to Anthropic is not made by Agent Tower.

## License

Agent Tower is released under the [MIT license](LICENSE).

---

<div dir="rtl" lang="he">

## עברית

[English](#agent-tower)

**Agent Tower** הוא חלון צף שנשאר מעל שאר החלונות ועובד עם [Claude Code](https://docs.anthropic.com/en/docs/claude-code). הוא מרכז את כל הסשנים הפעילים ומאפשר לאשר פקודות, לבדוק שינויים בקבצים ולענות על שאלות בלי לעזוב את מה שעושים.

<p align="center">
  <img src="docs/readme/approvals.png" width="380" alt="Agent Tower מבקש אישור לפני force push, ובכרטיס הבא מוצג השינוי בקובץ">
</p>

### התקנה

אפשר להוריד גרסה מוכנה או לבנות מהקוד. המתקין ל-Windows ב[גרסה 0.1.0](https://github.com/HenBeno/AgentTower/releases/tag/v0.1.0) עדיין לא חתום. עד שיופץ מתקין חתום, Windows עשוי לחסום אותו. לפרטים ראו את [מדיניות החתימה](#מדיניות-חתימה).

| מערכת | הורדה |
| --- | --- |
| Windows 10/11, ‏64 ביט | [Agent-Tower-Setup-0.1.0-win-x64.exe](https://github.com/HenBeno/AgentTower/releases/download/v0.1.0/Agent-Tower-Setup-0.1.0-win-x64.exe) |
| macOS, ‏Apple Silicon ו-Intel | [תצוגה מקדימה v0.1.1-rc.1](https://github.com/HenBeno/AgentTower/releases/tag/v0.1.1-rc.1): ‏`Agent-Tower-0.1.1-rc.1-mac-arm64.dmg` ל-Apple Silicon או `Agent-Tower-0.1.1-rc.1-mac-x64.dmg` ל-Intel. גרסת preview שלא עברה נוטריזציה — Gatekeeper עלול להזהיר בהפעלה הראשונה. |

לבנייה מהקוד צריך Git ו-Node.js בגרסה 22.12 ומעלה:

</div>

```bash
git clone https://github.com/HenBeno/AgentTower.git
cd AgentTower
npm ci
npm test
npm run dist:win    # Windows: release/installers/Agent-Tower-Setup-<version>-win-x64.exe
npm run dist:mac    # macOS: release/installers/Agent-Tower-<version>-mac-arm64.dmg and -mac-x64.dmg
```

<div dir="rtl" lang="he">

הפקודה `npm run dist:mac` פועלת על Mac ומפיקה קובץ התקנה עם חתימת ad hoc, ללא אישור נוטריזציה של Apple. גם `npm run dist:win` יכולה לפעול על macOS. בבנייה הראשונה יורד Electron. אם אתם משתמשים בשרת Proxy, הגדירו `ELECTRON_MIRROR`.

לאחר הפעלת המתקין, המשיכו ל[מההתקנה לסשן פעיל](#מההתקנה-לסשן-פעיל).

#### התקנה ב-Windows

1. הפעילו את `Agent-Tower-Setup-<version>-win-x64.exe`. ההתקנה היא למשתמש הנוכחי בלבד, בלי צורך בהרשאות מנהל. בסיום Agent Tower ייפתח.
2. בהפעלה הראשונה בחרו **Connect**. השאירו את **Open Agent Tower at login** מסומן אם תרצו שהחלון יהיה זמין אחרי הפעלה מחדש.

Windows עשוי להזהיר מפני המתקין הלא חתום או לחסום אותו. אל תעקפו את האזהרה. המתינו לגרסה חתומה.

#### התקנה ב-macOS

1. פתחו את `Agent-Tower-<version>-mac-arm64.dmg` ב-Apple Silicon, או את `…-mac-x64.dmg` ב-Intel.
2. גררו את **Agent Tower** אל **Applications**, ופתחו את היישום משם, לא ישירות מקובץ ההתקנה.
3. היישום לא עבר נוטריזציה. בפתיחה הראשונה לחצו עליו עם הכפתור הימני, בחרו **Open** ואשרו שוב עם **Open**. אפשר לאשר גם דרך **System Settings → Privacy & Security → Open Anyway**.
4. בחרו **Connect**.

### מה אפשר לעשות בחלון

#### הדגמה בעברית

https://github.com/user-attachments/assets/67e556a3-534a-427b-905d-1ff1e8c7bf1e

הדגמה של 55 שניות: החלון הצף בזמן עבודה ב-Claude Code, סקירת שימוש יומית ושבועית, ואישור כפול לפעולה מסוכנת. ההדגמה מבוססת על ממשק מאויר ונתוני דוגמה, ולא על הקלטה של סשן פרטי. אם הנגן לא מופיע, [פתחו את הסרטון בעברית](https://github.com/user-attachments/assets/67e556a3-534a-427b-905d-1ff1e8c7bf1e).

<p align="center">
  <a href="docs/readme/demo.mp4"><img src="docs/readme/demo.gif" width="380" alt="הדגמה: אישור נוסף ל-force push, לוח סשנים פעיל, סשן פתוח וסקירה שבועית"></a>
</p>

[פתחו את התצוגה המקדימה הקצרה כווידאו](docs/readme/demo.mp4).

| מה תרצו לעשות | איך עושים את זה |
| --- | --- |
| לראות את כל הסשנים | הלוח מציג סשנים שעובדים, ממתינים, לא פעילים, נכשלו או הסתיימו. הכותרת מראה כמה פעילים וכמה מחכים לתשובה. |
| לאשר או לדחות פקודה | הכרטיס נפתח בתצוגה מקדימה. בחרו **הצג קלט מלא** כדי לבדוק את הקלט המדויק, או הפעילו **הצגת הקלט המלא באישורים כברירת מחדל** ב**הגדרות**. אם הקלט המלא אינו זמין, בדקו את הפעולה ב-Claude Code. אפשר לעבור בין הכפתורים עם **Tab** ולהפעיל אותם עם **Enter** או **Space**. |
| לבדוק עריכה לפני אישור | בקשת עריכה או כתיבה מציגה את הקובץ, עם שורות שהוסרו באדום ושורות שנוספו בירוק. |
| לענות על שאלה | אפשר לבחור תשובה מהרשימה או לכתוב תשובה חופשית. התשובה נשלחת לסשן המתאים. |
| לעקוב אחר התקדמות | פס התקדמות מופיע רק כשהסשן מדווח על מספר המשימות בפועל. |
| להמשיך סשן שהתחיל בחלון | בסשן לא פעיל יש שדה לתשובה. הכפתור **End** מסיים את הסשן. |
| לפתוח את הטרמינל המתאים | פתחו את הכרטיס ובחרו **Jump to VS Code**. הפעולה דורשת את [התוסף ל-VS Code](#התוסף-ל-vs-code). |
| לבדוק את עלות השימוש | לחיצה על העלות בכותרת מציגה את היום או את שבעת הימים האחרונים: סשנים, זמן ההמתנה של Claude, אישורים, דחיות, טוקנים והפקודות שאישרתם הכי הרבה. |

<p align="center">
  <img src="docs/readme/live.png" width="380" alt="סשנים פעילים: התקדמות, תשובה שהסתיימה, כשל ושדה לתשובה">
</p>

<p align="center">
  <img src="docs/readme/detail.png" width="380" alt="סשן פתוח: משימות, הפקודה האחרונה, יומן ומעבר ל-VS Code">
</p>

<p align="center">
  <img src="docs/readme/daily.png" width="380" alt="סקירה יומית: סשנים, זמן המתנה, אישורים, טוקנים וסקירה שבועית">
</p>

מהסמל באזור ההתראות ב-Windows או בשורת התפריטים ב-macOS אפשר להציג או להסתיר את החלון, להפעיל **Hide when idle**, לבחור שפת ממשק (**Language / שפה**: אוטומטית, עברית או אנגלית), לשנות את השקיפות ולהתחבר ל-Claude Code או להתנתק ממנו. בחירת השפה משנה רק את הממשק. שאלות והודעות מ-Claude מוצגות כפי שנכתבו, כך שתוכן בעברית נשאר מימין לשמאל גם כשהממשק באנגלית. הקיצור **Ctrl+Shift+H** (‏⌘⇧H ב-Mac) מציג או מסתיר את החלון. כפתור הסרגל הצדדי מצמצם אותו לתמונות משתמש, וכפתור המינוס מצמצם אותו לפס.

### מההתקנה לסשן פעיל

1. **התקינו** מהגרסה להורדה, או בנו מתקין והפעילו אותו.
2. בחרו **Connect** בהפעלה הראשונה. Agent Tower מוסיף את ה-hooks שלו ל-`~/.claude/settings.json` (‏`%USERPROFILE%\.claude\settings.json` ב-Windows). hooks קיימים נשארים, וגיבוי נכתב תחילה ל-`~/.agent-tower/backups/`. לאחר מכן Claude Code מפעיל את ה-hooks דרך היישום בלי צורך ב-Node.js.
3. **הפעילו מחדש סשנים של Claude Code שכבר היו פתוחים.** רק סשנים שהתחילו אחרי החיבור מופיעים בלוח. סשן חדש בטרמינל מופיע אוטומטית.
4. **עבדו בטרמינל כרגיל.** כש-Claude עומד להפעיל כלי, אותה בקשת אישור מופיעה בכרטיס. אפשר לענות שם או להמתין: אחרי 60 שניות Claude Code מציג את חלון האישור שלו. כשל, חריגה מזמן ההמתנה או היעדר תשובה לא חוסמים את הסוכן.
5. **השתמשו בלוח כדי להתעדכן.** פתחו כרטיס כדי לראות משימות ויומן פעילות אחרון. לחצו על העלות בכותרת כדי לראות את הסיכום היומי. אפשר להסתיר כרטיס בלי להפסיק את הסשן. **Finished** ו-**Hidden** נמצאים בתחתית הלוח.

פקודות טרמינל ש-Claude מבקש לאשר בתוך יישום Claude למחשב מאושרות בכרטיס של אותו יישום, לא ב-Agent Tower.

#### ניתוק והסרה

בחירה ב-**Disconnect** בתפריט מסירה את ה-hooks של Agent Tower. אם לא בוצעו שינויים אחרים ב-`settings.json` מאז החיבור, הקובץ המקורי משוחזר בדיוק. היישום נשאר מותקן.

- Windows: בחרו **Settings → Apps → Agent Tower → Uninstall**. ההסרה גם מנתקת את היישום.
- macOS: התנתקו תחילה, ואז העבירו את היישום לפח.

נתוני הסשנים והגיבויים נשארים ב-`~/.agent-tower`. אפשר למחוק את התיקייה אם אינכם צריכים אותם.

### איך סשן מגיע למסך

</div>

```
Claude Code
  hook  →  collector on 127.0.0.1:47821  →  Agent Tower window
```

<div dir="rtl" lang="he">

ה-hook קצר בכוונה: הוא שולח את האירוע ויוצא. אם האוסף המקומי לא פועל, האירוע נשמר תחת `~/.agent-tower` וה-hook יוצא בכל זאת, כך ש-Claude Code ממשיך לעבוד. האוסף שומר את מצב הסשנים ומעביר אותו לחלון. החלון מתקשר רק עם הכתובת המקומית הזו.

בכל בקשה נשלח אסימון אקראי מ-`~/.agent-tower/token`. האוסף מאזין ב-localhost בלבד.

נשמרים כותרת באורך של עד 60 תווים, תיאור קצר של הפעולה, ספירת משימות וסיכומים יומיים. הפרומפט עצמו לא נשמר. תצוגה מקדימה של עריכה נשמרת בזיכרון לצפייה ולא נכתבת לקובץ הסשן. ספירת הטוקנים נקראת מהתמלול ש-Claude Code שומר בעצמו בדיסק. העלות בדולרים היא אומדן לפי מחירון Anthropic. החיוב במנוי שונה, ובמודל לא מוכר מוצגת ספירת טוקנים בלבד.

### עבודה על הקוד

אפשר להפעיל את החלון מול האוסף המקומי בלי לבנות מתקין:

</div>

```bash
npm run collector   # in one terminal
npm run widget      # in another
```

<div dir="rtl" lang="he">

התחברות מתוך עותק של קוד המקור משתמשת באותם hooks כמו היישום המותקן. ההבדל הוא ש-Claude Code מפעיל את ה-hook עם Node.js במחשב במקום דרך היישום.

#### התוסף ל-VS Code

הכפתור **Jump to VS Code** בכרטיס דורש תוסף קטן שאינו זמין ב-Marketplace:

</div>

```bash
npm run vsix
```

<div dir="rtl" lang="he">

התקינו את קובץ ה-`.vsix` מתיקיית `release/` (‏`release/agent-tower-vscode-<version>.vsix`) דרך **Extensions: Install from VSIX…** ב-VS Code. התוסף מזהה לאיזה חלון שייך הטרמינל, והווידג'ט מעביר את המיקוד לאותו חלון.

### פתרון בעיות

| מה קורה | מה לעשות |
| --- | --- |
| לא מופיעים סשנים | ודאו שבתפריט של Agent Tower מופיע שהיישום מחובר. אחר כך הפעילו מחדש את הסשן של Claude Code. |
| בקשות אישור עדיין מופיעות ב-Claude Code | ייתכן שהסשן התחיל לפני החיבור. הפעילו אותו מחדש. אחרי 60 שניות בלי תשובה, חלון האישור הרגיל של Claude Code אמור להופיע. |
| מופיעה השגיאה "Hook failed" | היישום הועבר או נמחק כשהיה מחובר. פתחו את Agent Tower פעם אחת כדי שיתקן את הנתיב, או בחרו **Disconnect**. |
| Windows חוסם את המתקין | אל תעקפו את הגנות Windows. המתינו לגרסה חתומה. |
| hooks לא פועלים ב-Windows | בחלק מהמחשבים המנוהלים PowerShell חסום. ה-hooks מופעלים באמצעות פקודות PowerShell. |

היומן נמצא ב-`~/.agent-tower/collector.log`. לפרטים נוספים ראו [INSTALL.md](INSTALL.md).

### פיתוח

המאגר מחולק לחבילות: `packages/shared` מעבד אירוע hook למצב סשן; `packages/hook` הוא הסקריפט ש-Claude Code מריץ; `packages/collector` שומר את המצב ומעביר אותו; `packages/widget` הוא החלון; `packages/cli` מתקין ומסיר את ה-hooks; `packages/vscode` הוא תוסף המעבר לעורך; ו-`packages/runner` פותח סשן מתוך החלון.

הכללים לחבילות האלה, כולל הכללים שה-hook חייב לשמור עליהם, מפורטים ב-[CLAUDE.md](CLAUDE.md).

### מדיניות חתימה

המתקין ל-Windows עדיין לא חתום. הפרויקט הגיש בקשה לתוכנית SignPath Foundation ויגיש שוב כשהשימוש הציבורי יתרחב. עד שתהיה גרסה חתומה, הורידו את המתקין רק מדף הגרסאות הרשמי וצפו לקבל אזהרת SmartScreen.

חן בנואיש ([HenBeno](https://github.com/HenBeno)) מתחזק את הפרויקט ואחראי על העלאת השינויים לקוד, הסקירה ואישור כל גרסה.

התוכנה לא תעביר מידע למערכות אחרות שמחוברות לרשת, אלא אם המשתמש, המתקין או המפעיל ביקש זאת במפורש.

Agent Tower מאזין רק ב-`127.0.0.1`. הוא לא שולח מידע לשרת חיצוני ולא מוריד דבר לאחר ההתקנה. החיבור של Claude Code ל-Anthropic אינו נעשה דרך Agent Tower.

### רישיון

Agent Tower מופץ תחת [רישיון MIT](LICENSE).

</div>
