'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { collectorJson, openCollector } = require('@agent-tower/shared');

const MAX_BODY = 64 * 1024;
const MAX_FRAME = 8 * 1024 * 1024;
const GET_ROUTE = /^(?:\/(?:diagnostics|stats|targets)|\/sessions\/[^/]+\/events)$/;
const POST_ROUTE = /^(?:\/sessions\/[^/]+\/(?:hide|unhide|focus|open-project)|\/requests\/[^/]+\/decision|\/runs(?:\/[^/]+\/(?:stop|message))?)$/;

function createService(port, homeDir) {
  const token = () => fs.readFileSync(path.join(homeDir, 'token'), 'utf8').trim();

  async function call(route, method, body) {
    if (typeof route !== 'string' || route.length > 1024 || /[?#\\\r\n]/.test(route)
      || !((method === 'GET' && GET_ROUTE.test(route)) || (method === 'POST' && POST_ROUTE.test(route)))
      || (body !== undefined && (method !== 'POST' || typeof body !== 'string' || Buffer.byteLength(body) > MAX_BODY))) {
      return { status: 400, json: { error: 'invalid app request' } };
    }
    try { return await collectorJson(port, token(), { method, path: route, body }); }
    catch { return { status: 503, json: { error: 'collector unavailable' } }; }
  }

  async function stream(signal, emit) {
    let delay = 1000;
    while (!signal.aborted) {
      let res;
      try {
        res = await openCollector(port, token(), { method: 'GET', path: '/stream', timeoutMs: 30000, signal });
        if (res.statusCode !== 200 || !res.headers['content-type']?.startsWith('text/event-stream')) throw new Error('invalid stream');
        res.setEncoding('utf8');
        let buffer = '';
        let connected = false;
        for await (const chunk of res) {
          buffer += chunk;
          if (buffer.length > MAX_FRAME) throw new Error('collector snapshot too large');
          let split;
          while ((split = buffer.indexOf('\n\n')) !== -1) {
            const frame = buffer.slice(0, split);
            buffer = buffer.slice(split + 2);
            if (!frame.startsWith('event: snapshot\ndata: ')) continue;
            const snapshot = JSON.parse(frame.slice('event: snapshot\ndata: '.length));
            if (!Array.isArray(snapshot.sessions) || !Array.isArray(snapshot.requests) || !Array.isArray(snapshot.runs)) throw new Error('invalid collector snapshot');
            emit({ snapshot });
            if (!connected) { connected = true; delay = 1000; emit({ connected }); }
          }
        }
      } catch {
        // Retry without exposing credentials or transport errors to the page.
      } finally { res?.destroy(); }
      if (!signal.aborted) {
        emit({ connected: false });
        await new Promise((resolve) => setTimeout(resolve, delay));
        delay = Math.min(delay * 2, 10000);
      }
    }
  }
  return { call, stream };
}

module.exports = { createService };
