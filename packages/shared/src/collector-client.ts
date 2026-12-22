import * as crypto from 'node:crypto';
import * as http from 'node:http';

const HEALTH_TIMEOUT_MS = 1000;
const JSON_LIMIT = 8 * 1024 * 1024;

type Options = { method: 'GET' | 'POST'; path: string; body?: string; timeoutMs?: number; signal?: AbortSignal };

function request(port: number, agent: http.Agent, options: Options, token?: string): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port, agent, method: options.method, path: options.path,
      signal: options.signal, timeout: options.timeoutMs,
      headers: { ...(token ? { 'x-agent-tower-token': token } : {}), ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}) },
    }, resolve);
    req.once('error', reject);
    req.once('timeout', () => req.destroy(new Error('collector timeout')));
    req.end(options.body);
  });
}

async function readJson(res: http.IncomingMessage, limit: number): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of res) {
    total += chunk.length;
    if (total > limit) throw new Error('collector response too large');
    chunks.push(chunk);
  }
  const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid collector reply');
  return value as Record<string, unknown>;
}

function oneConnection(): http.Agent {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1, maxFreeSockets: 1 });
  const connect = agent.createConnection.bind(agent);
  let used = false;
  agent.createConnection = (options, callback) => {
    if (used) { queueMicrotask(() => callback?.(new Error('verified collector connection closed'), undefined as never)); return undefined; }
    used = true;
    return connect(options, callback);
  };
  return agent;
}

async function verify(port: number, token: string, agent: http.Agent, signal?: AbortSignal): Promise<void> {
  if (!token) throw new Error('collector token unavailable');
  const nonce = crypto.randomBytes(16).toString('hex');
  const timeout = AbortSignal.timeout(HEALTH_TIMEOUT_MS);
  const res = await request(port, agent, { method: 'GET', path: `/health?nonce=${nonce}`, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  const json = await readJson(res, 512);
  const expected = crypto.createHmac('sha256', token).update(nonce).digest();
  const proof = typeof json.proof === 'string' && /^[a-f0-9]{64}$/.test(json.proof) ? Buffer.from(json.proof, 'hex') : undefined;
  if (res.statusCode !== 200 || !proof || !crypto.timingSafeEqual(expected, proof)) throw new Error('collector identity check failed');
}

export async function collectorHealthy(port: number, token: string): Promise<boolean> {
  const agent = oneConnection();
  try { await verify(port, token, agent); return true; } catch { return false; } finally { agent.destroy(); }
}

/** The authenticated request must reuse the connection that passed the health challenge. */
export async function openCollector(port: number, token: string, options: Options): Promise<http.IncomingMessage> {
  const agent = oneConnection();
  try {
    await verify(port, token, agent, options.signal);
    const res = await request(port, agent, options, token);
    res.once('close', () => agent.destroy());
    return res;
  } catch (error) {
    agent.destroy();
    throw error;
  }
}

export async function collectorJson(port: number, token: string, options: Options): Promise<{ status: number; json: Record<string, unknown> }> {
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 5000);
  const res = await openCollector(port, token, { ...options, signal: options.signal ? AbortSignal.any([timeout, options.signal]) : timeout });
  return { status: res.statusCode ?? 0, json: await readJson(res, JSON_LIMIT) };
}
