/**
 * agent-tower-runner: started by the collector for a "New session" from the widget.
 * Reads {runId, cwd, prompt} from stdin (so the prompt never appears in `ps`), runs the session through
 * the Agent SDK, and routes every approval/question to the widget.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { BrokerClient } from './bridge';
import { runSession, type RunInput, type Sdk } from './run';

const SDK_PACKAGE = '@anthropic-ai/claude-agent-sdk';
const STOP_GRACE_MS = 3000;

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c: string) => (data += c));
    process.stdin.on('end', () => resolve(data));
  });
}

function parseInput(text: string): RunInput | undefined {
  try {
    const v = JSON.parse(text) as Partial<RunInput>;
    return typeof v.runId === 'string' && typeof v.cwd === 'string' && typeof v.prompt === 'string' ? (v as RunInput) : undefined;
  } catch {
    return undefined;
  }
}

async function main(): Promise<number> {
  const input = parseInput(await readStdin());
  if (!input) return 2;
  const home = process.env.AGENT_TOWER_HOME || path.join(os.homedir(), '.agent-tower');
  const client = new BrokerClient(Number(process.env.AGENT_TOWER_PORT) || 47821, fs.readFileSync(path.join(home, 'token'), 'utf8').trim());

  let sdk: Sdk;
  try {
    sdk = (await import(SDK_PACKAGE)) as unknown as Sdk;
  } catch {
    await client.report(input.runId, { status: 'failed', error: `${SDK_PACKAGE} is not installed` });
    return 3;
  }

  const abort = new AbortController();
  process.on('SIGTERM', () => {
    abort.abort();
    setTimeout(() => process.exit(0), STOP_GRACE_MS).unref();
  });
  const outcome = await runSession(sdk, client, input, abort);
  return outcome === 'failed' ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  () => process.exit(1),
);
