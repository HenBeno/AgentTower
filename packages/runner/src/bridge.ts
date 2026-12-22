import { collectorJson, reviewInput } from '@agent-tower/shared';

const SUMMARY_MAX = 200;
const POLL_SECONDS = 25;
const POLL_TIMEOUT_MS = (POLL_SECONDS + 10) * 1000;

export type Json = Record<string, unknown>;

export type PermissionResult =
  | { behavior: 'allow'; updatedInput: Json }
  | { behavior: 'deny'; message: string };

export type WidgetDecision =
  | { behavior: 'allow' }
  | { behavior: 'deny'; message?: string }
  | { behavior: 'answer'; answers: Record<string, string | string[]> };

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

/** Short text for the widget card. Deliberately never includes file contents or a full command line. */
export function summarizeRequest(toolName: string, input: Json): string {
  if (toolName === 'AskUserQuestion') return 'Claude asks a question';
  if (toolName === 'Bash') {
    const command = str(input.command);
    if (!command) return 'Running a command';
    const program = command.trim().split(/\s+/).find((word) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(word) && !['sudo', 'npx', 'env', 'time', 'nohup', 'command'].includes(word));
    const base = (program ?? 'shell').split(/[\\/]/).filter(Boolean).pop() ?? 'shell';
    return `Running: ${base}`.slice(0, SUMMARY_MAX);
  }
  const file = str(input.file_path) ?? str(input.notebook_path);
  if (file && (toolName === 'Edit' || toolName === 'Write' || toolName === 'Read' || toolName === 'MultiEdit')) {
    const base = file.split(/[\\/]/).filter(Boolean).pop() ?? 'file';
    const verb = toolName === 'Write' ? 'Writing' : toolName === 'Read' ? 'Reading' : 'Editing';
    return `${verb} ${base}`.slice(0, SUMMARY_MAX);
  }
  return toolName.slice(0, SUMMARY_MAX);
}

/** Maps the user's widget decision to the SDK's PermissionResult. */
export function toPermissionResult(decision: WidgetDecision, toolName: string, input: Json): PermissionResult {
  if (decision.behavior === 'allow') return { behavior: 'allow', updatedInput: input };
  if (decision.behavior === 'deny') {
    const fallback = toolName === 'AskUserQuestion' ? 'The user declined to answer' : 'The user denied this action in Agent Tower';
    return { behavior: 'deny', message: decision.message || fallback };
  }
  const answers = Object.fromEntries(Object.entries(decision.answers).map(([q, a]) => [q, Array.isArray(a) ? a.join(', ') : a]));
  return { behavior: 'allow', updatedInput: { questions: input.questions, answers } };
}

interface HttpResult {
  status: number;
  json: Json;
}

/** Talks to the collector's request API (loopback + token). */
export class BrokerClient {
  constructor(private readonly port: number, private readonly token: string) {}

  private call(method: 'GET' | 'POST', path: string, body?: unknown, signal?: AbortSignal, timeoutMs = 5000): Promise<HttpResult> {
    return collectorJson(this.port, this.token, { method, path, timeoutMs, ...(body === undefined ? {} : { body: JSON.stringify(body) }), ...(signal ? { signal } : {}) });
  }

  async createRequest(body: { sessionId: string; toolName: string; summary: string; toolInput?: unknown; questions?: unknown }): Promise<string> {
    if (!reviewInput(body.toolInput)) throw new Error('The complete tool input cannot be reviewed in Agent Tower');
    const res = await this.call('POST', '/requests', { ...body, reviewVersion: 1 });
    const id = res.json.id;
    if (res.status !== 201 || res.json.reviewVersion !== 1 || typeof id !== 'string') throw new Error(`collector refused the request (HTTP ${res.status})`);
    return id;
  }

  /** Long-polls until the request is decided. Throws on abort. */
  async waitForDecision(id: string, signal: AbortSignal): Promise<{ status: string; decision?: WidgetDecision }> {
    for (;;) {
      if (signal.aborted) throw new Error('aborted');
      const res = await this.call('GET', `/requests/${encodeURIComponent(id)}?wait=${POLL_SECONDS}`, undefined, signal, POLL_TIMEOUT_MS);
      if (res.status !== 200) throw new Error(`collector lost the request (HTTP ${res.status})`);
      if (res.json.status !== 'pending') return { status: String(res.json.status), decision: res.json.decision as WidgetDecision | undefined };
    }
  }

  /** Long-polls for follow-up messages typed in the widget. Throws on abort or when the collector is gone. */
  async nextMessages(runId: string, signal: AbortSignal): Promise<string[]> {
    const res = await this.call('GET', `/runs/${encodeURIComponent(runId)}/messages?wait=${POLL_SECONDS}`, undefined, signal, POLL_TIMEOUT_MS);
    if (res.status !== 200 || !Array.isArray(res.json.messages)) throw new Error(`collector lost the run (HTTP ${res.status})`);
    return (res.json.messages as unknown[]).filter((m): m is string => typeof m === 'string');
  }

  async cancel(id: string): Promise<void> {
    await this.call('POST', `/requests/${encodeURIComponent(id)}/cancel`, {}).catch(() => undefined);
  }

  async report(runId: string, patch: { sessionId?: string; status?: 'running' | 'idle' | 'finished' | 'failed'; error?: string }): Promise<void> {
    await this.call('POST', `/runs/${encodeURIComponent(runId)}/report`, patch).catch(() => undefined);
  }
}
