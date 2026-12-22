/**
 * agent-tower-permission-hook: lets the Agent Tower widget answer a Claude Code permission request.
 *
 * Unlike agent-tower-hook this one BLOCKS (that is the point: it waits for your click), so it is strictly
 * bounded: at most AGENT_TOWER_PERMISSION_WAIT_MS (default 60s). It decides only when you answered in the
 * widget. In every other case (collector down, no answer, bad input) it prints nothing and exits 0,
 * which makes Claude Code show its normal permission dialog. Never writes stderr.
 */
import { collectorJson, reviewInput } from '@agent-tower/shared';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const DEFAULT_WAIT_MS = 60_000;
const POLL_SECONDS = 25;
const CONNECT_TIMEOUT_MS = 1000;
const STDIN_TIMEOUT_MS = 2000;
const MAX_STDIN_BYTES = 4 * 1024 * 1024;
const NEEDS_UPDATED_INPUT = new Set(['AskUserQuestion', 'ExitPlanMode']);

/**
 * Tools whose own app shows a second approval card (the Claude desktop app's terminal tools ask for the exact
 * command line). An Allow here would close Claude Code's dialog but never reach that card, and the call is
 * aborted, so these are left to the app's own dialog.
 */
const APP_APPROVED_TOOL_PREFIXES = ['mcp__terminal__'];

export const isAppApprovedTool = (toolName: string): boolean => APP_APPROVED_TOOL_PREFIXES.some((p) => toolName.startsWith(p));

const HOME_DIR = process.env.AGENT_TOWER_HOME || path.join(os.homedir(), '.agent-tower');
const PORT = Number(process.env.AGENT_TOWER_PORT) || 47821;
const WAIT_MS = Number(process.env.AGENT_TOWER_PERMISSION_WAIT_MS) || DEFAULT_WAIT_MS;

type Json = Record<string, unknown>;
interface Reply { status: number; json: Json }

const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** JSON with every non-ASCII char as \uXXXX: survives any console code page (PowerShell on Windows). */
function asciiJson(value: unknown): string {
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

function finish(output?: unknown): never {
  if (output === undefined) process.exit(0);
  process.stdout.write(asciiJson(output), () => process.exit(0));
  // process.exit above runs after the flush; this keeps the type honest.
  return undefined as never;
}

let openRequest: { id: string; token: string } | undefined;

/** If Claude Code ends this hook (for example the dialog was answered in the terminal), withdraw the request at once. */
function withdrawAndExit(): void {
  if (!openRequest) return finish();
  const { id, token } = openRequest;
  void send('POST', `/requests/${encodeURIComponent(id)}/cancel`, token, 300).then(() => finish());
}
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) process.on(signal, withdrawAndExit);

// Windows can end the parent PowerShell without delivering a signal to this process.
// If the parent is gone, withdraw so the widget card does not stay open.
if (process.platform === 'win32') {
  const parent = process.ppid;
  const watch = setInterval(() => {
    try {
      process.kill(parent, 0);
    } catch {
      clearInterval(watch);
      withdrawAndExit();
    }
  }, 400);
  watch.unref();
}

process.on('uncaughtException', () => finish());
process.on('unhandledRejection', () => finish());

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let data = '';
    const timer = setTimeout(() => resolve(data), STDIN_TIMEOUT_MS);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk: string) => { if (data.length < MAX_STDIN_BYTES) data += chunk; });
    process.stdin.on('end', () => { clearTimeout(timer); resolve(data); });
    process.stdin.on('error', () => { clearTimeout(timer); resolve(''); });
  });
}

function send(method: 'GET' | 'POST', urlPath: string, token: string, timeoutMs: number, body?: Json): Promise<Reply | undefined> {
  return collectorJson(PORT, token, { method, path: urlPath, timeoutMs, ...(body ? { body: JSON.stringify(body) } : {}) }).catch(() => undefined);
}

/** Claude Code wants each answer as one string. Several selected labels are joined with ", ". */
function answerText(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.every((v) => typeof v === 'string')) return value.join(', ');
  return undefined;
}

function answerMap(raw: Json): Json | undefined {
  const answers: Json = Object.create(null);
  for (const [question, value] of Object.entries(raw)) {
    const text = answerText(value);
    if (text === undefined) return undefined;
    answers[question] = text;
  }
  return answers;
}

/** Maps the widget's decision to Claude Code's PermissionRequest output. undefined = let the normal dialog decide. */
export function buildOutput(toolName: string, toolInput: unknown, decision: unknown): Json | undefined {
  if (!isRecord(decision)) return undefined;
  const original = isRecord(toolInput) ? toolInput : {};
  const wrap = (d: Json): Json => ({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: d } });
  if (decision.behavior === 'deny') {
    return wrap({ behavior: 'deny', message: typeof decision.message === 'string' && decision.message ? decision.message : 'Denied from Agent Tower', interrupt: false });
  }
  if (toolName === 'AskUserQuestion' && decision.behavior === 'answer' && isRecord(decision.answers)) {
    const answers = answerMap(decision.answers);
    if (!answers) return undefined;
    return wrap({ behavior: 'allow', updatedInput: { ...original, answers } });
  }
  if (decision.behavior === 'allow') {
    if (!reviewInput(original) || toolName === 'AskUserQuestion') return undefined;
    return wrap(NEEDS_UPDATED_INPUT.has(toolName) ? { behavior: 'allow', updatedInput: original } : { behavior: 'allow' });
  }
  return undefined;
}

async function waitForDecision(id: string, token: string, deadline: number): Promise<Reply | undefined> {
  for (;;) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) return undefined;
    const waitSeconds = Math.min(POLL_SECONDS, remainingMs / 1000);
    const reply = await send('GET', `/requests/${encodeURIComponent(id)}?wait=${waitSeconds}`, token, waitSeconds * 1000 + CONNECT_TIMEOUT_MS * 4);
    if (!reply || reply.status !== 200) return undefined;
    if (reply.json.status !== 'pending') return reply;
  }
}

async function run(): Promise<void> {
  if (process.env.AGENT_TOWER_RUNNER) return finish();
  let parsed: unknown;
  // PowerShell's pipe to a native program prefixes a UTF-8 BOM. JSON.parse rejects it and the hook would exit without answering.
  try { parsed = JSON.parse((await readStdin()).replace(/^\uFEFF/, '')); } catch { return finish(); }
  if (!isRecord(parsed) || typeof parsed.session_id !== 'string' || typeof parsed.tool_name !== 'string') return finish();
  const toolName = parsed.tool_name;
  if (isAppApprovedTool(toolName)) return finish();
  let token: string;
  try { token = fs.readFileSync(path.join(HOME_DIR, 'token'), 'utf8').trim(); } catch { return finish(); }
  if (!token) return finish();

  const toolInput = parsed.tool_input;
  if (!isRecord(toolInput) || !reviewInput(toolInput) || (toolName === 'AskUserQuestion' && !Array.isArray(toolInput.questions))) return finish();
  const deadline = Date.now() + WAIT_MS;
  const created = await send('POST', '/requests', token, CONNECT_TIMEOUT_MS, {
    sessionId: parsed.session_id.slice(0, 200), toolName: toolName.slice(0, 200), toolInput, ttlMs: WAIT_MS, reviewVersion: 1,
  });
  const id = created?.status === 201 && created.json.reviewVersion === 1 && typeof created.json.id === 'string' ? created.json.id : undefined;
  if (!id) return finish();

  openRequest = { id, token };
  const reply = await waitForDecision(id, token, deadline);
  openRequest = undefined;
  if (!reply) {
    await send('POST', `/requests/${encodeURIComponent(id)}/cancel`, token, CONNECT_TIMEOUT_MS);
    return finish();
  }
  return finish(buildOutput(toolName, parsed.tool_input, reply.json.decision));
}

void run();
