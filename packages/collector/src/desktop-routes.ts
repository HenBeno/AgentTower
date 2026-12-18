import type * as http from 'node:http';
import { focusSession, isOpenableFolder, targetFor, type Opener, type Target } from './focus';
import { readJson, sendJson } from './http-util';
import type { Store } from './store';
import { parseRegistration, type WindowRegistry } from './windows';

const SSE_KEEPALIVE_MS = 15_000;
const TARGET_CACHE_MS = 30_000;
const targetCache = new Map<string, { target: Target; at: number }>();

export interface DesktopDeps {
  windows: WindowRegistry;
  opener: Opener;
}

interface Ctx {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  route: string;
  method: string;
  store: Store;
  deps: DesktopDeps;
}

function streamCommands(ctx: Ctx, windowId: string): void {
  const { req, res, deps } = ctx;
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
  res.write(': connected\n\n');
  const unsubscribe = deps.windows.subscribe(windowId, (command) => res.write(`data: ${JSON.stringify(command)}\n\n`));
  const keepalive = setInterval(() => res.write(': ping\n\n'), SSE_KEEPALIVE_MS);
  req.on('close', () => {
    clearInterval(keepalive);
    unsubscribe();
  });
}

async function windowRoute(ctx: Ctx): Promise<boolean> {
  const { req, res, route, method, deps } = ctx;
  if (method === 'POST' && route === '/windows') {
    const body = await readJson(req);
    if (!body.ok) return sendJson(res, body.status, { error: 'bad body' }), true;
    const info = parseRegistration(body.value);
    if (!info) return sendJson(res, 400, { error: 'invalid registration' }), true;
    deps.windows.register(info, Date.now());
    return sendJson(res, 202, { ok: true }), true;
  }
  const match = /^\/windows\/([^/]+)(?:\/(commands|ack))?$/.exec(route);
  if (!match) return false;
  const windowId = decodeURIComponent(match[1] ?? '');
  if (method === 'DELETE' && !match[2]) {
    deps.windows.unregister(windowId);
    return sendJson(res, 200, { ok: true }), true;
  }
  if (method === 'GET' && match[2] === 'commands') return streamCommands(ctx, windowId), true;
  if (method === 'POST' && match[2] === 'ack') {
    const body = await readJson(req);
    const value = body.ok ? (body.value as { commandId?: unknown; ok?: unknown }) : undefined;
    if (!value || typeof value.commandId !== 'string') return sendJson(res, 400, { error: 'bad ack' }), true;
    return sendJson(res, deps.windows.ack(value.commandId, value.ok === true) ? 200 : 404, { ok: true }), true;
  }
  return false;
}

async function sessionAction(ctx: Ctx): Promise<boolean> {
  const { res, route, method, store, deps } = ctx;
  const match = /^\/sessions\/([^/]+)\/(focus|open-project)$/.exec(route);
  if (!match || method !== 'POST') return false;
  const session = store.snapshot.sessions[decodeURIComponent(match[1] ?? '')];
  if (!session) return sendJson(res, 404, { error: 'unknown session' }), true;
  if (match[2] === 'focus') {
    return sendJson(res, 200, await focusSession(session, deps.windows, deps.opener, Date.now())), true;
  }
  if (!isOpenableFolder(session.cwd)) return sendJson(res, 400, { error: 'folder not available' }), true;
  try {
    await deps.opener.openProject(session.cwd);
    return sendJson(res, 200, { ok: true }), true;
  } catch {
    return sendJson(res, 502, { error: 'could not open VS Code' }), true;
  }
}

/** GET /targets: where each live session's jump button would go (cached 30s: it walks process parents). */
async function targets(ctx: Ctx): Promise<boolean> {
  const { res, route, method, store, deps } = ctx;
  if (method !== 'GET' || route !== '/targets') return false;
  const now = Date.now();
  const out: Record<string, Target> = {};
  for (const s of Object.values(store.snapshot.sessions)) {
    if (s.hidden || s.status === 'done') continue;
    const key = `${s.id}:${s.pid ?? 0}:${s.windowId ?? ''}`;
    const cached = targetCache.get(key);
    if (cached && now - cached.at < TARGET_CACHE_MS) { out[s.id] = cached.target; continue; }
    const target = await targetFor(s, deps.windows, deps.opener, now);
    targetCache.set(key, { target, at: now });
    out[s.id] = target;
  }
  return sendJson(res, 200, { targets: out }), true;
}

/** Phase 2 routes (VS Code windows, jump to terminal). Returns true when the request was handled. */
export async function handleDesktopRoutes(ctx: Ctx): Promise<boolean> {
  return (await windowRoute(ctx)) || (await targets(ctx)) || (await sessionAction(ctx));
}
