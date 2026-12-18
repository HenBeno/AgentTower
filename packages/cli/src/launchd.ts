import { execFileSync } from 'node:child_process';

export const LAUNCH_LABEL = 'com.agenttower.collector';

function xmlEscape(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export interface PlistOptions {
  nodePath: string;
  collectorPath: string;
  homeDir: string;
  logFile: string;
  customHome: boolean;
}

export function buildPlist(o: PlistOptions): string {
  const env = o.customHome
    ? `\n  <key>EnvironmentVariables</key>\n  <dict>\n    <key>AGENT_TOWER_HOME</key>\n    <string>${xmlEscape(o.homeDir)}</string>\n  </dict>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LAUNCH_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xmlEscape(o.nodePath)}</string>
    <string>${xmlEscape(o.collectorPath)}</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${xmlEscape(o.logFile)}</string>
  <key>StandardErrorPath</key>
  <string>${xmlEscape(o.logFile)}</string>${env}
</dict>
</plist>
`;
}

function domain(): string {
  return `gui/${process.getuid?.() ?? 501}`;
}

function launchctl(args: string[]): void {
  execFileSync('/bin/launchctl', args, { stdio: 'ignore', timeout: 10_000 });
}

/** Loads the agent. Failure is reported to the caller, never thrown past it. */
export function loadAgent(plistPath: string): string | undefined {
  try {
    try {
      launchctl(['bootout', `${domain()}/${LAUNCH_LABEL}`]);
    } catch {
      /* not loaded yet */
    }
    launchctl(['bootstrap', domain(), plistPath]);
    return undefined;
  } catch (error) {
    return `launchctl bootstrap failed: ${(error as Error).message}`;
  }
}

export function unloadAgent(): void {
  try {
    launchctl(['bootout', `${domain()}/${LAUNCH_LABEL}`]);
  } catch {
    /* already unloaded */
  }
}

export function isAgentLoaded(): boolean {
  try {
    launchctl(['print', `${domain()}/${LAUNCH_LABEL}`]);
    return true;
  } catch {
    return false;
  }
}
