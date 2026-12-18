import * as http from 'node:http';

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

/** Short text for the widget card. Deliberately never includes file contents. */
export function summarizeRequest(toolName: string, input: Json): string {
  if (toolName === 'AskUserQuestion') return 'Claude asks a question';
  const detail = str(input.command) ?? str(input.file_path) ?? str(input.url) ?? str(input.pattern);
  return (detail ? `${toolName}: ${detail}` : toolName).replace(/\s+/g, ' ').slice(0, SUMMARY_MAX);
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

  private call(method: string, path: string, body?: unknown, signal?: AbortSignal, timeoutMs = 5000): Promise<HttpResult> {
    return new Promise((resolve, reject) => {
      const req = http.request(
        { host: '127.0.0.1', port: this.port, path, method, timeout: timeoutMs, headers: { 'x-agent-tower-token': this.token, 'content-type': 'application/json' } },
        (res) => {
          let data = '';
          res.on('data', (c: Buffer) => (data += c.toString()));
          res.on('end', () => {
            try {
              resolve({ status: res.statusCode ?? 0, json: data ? (JSON.parse(data) as Json) : {} });
            } catch {
              reject(new Error('invalid response from collector'));
            }
          });
        },
      );
      req.on('timeout', () => req.destroy(new Error('collector timeout')));
      req.on('error', reject);
      signal?.addEventListener('abort', () => req.destroy(new Error('aborted')), { once: true });
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  }

  async createRequest(body: { sessionId: string; toolName: string; summary: string; toolInput?: unknown; questions?: unknown }): Promise<string> {
    const res = await this.call('POST', '/requests', body);
    const id = res.json.id;
    if (res.status !== 201 || typeof id !== 'string') throw new Error(`collector refused the request (HTTP ${res.status})`);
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
