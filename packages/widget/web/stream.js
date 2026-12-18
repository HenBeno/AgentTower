// Authenticated SSE over fetch (EventSource cannot send the token header).
const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 10000;

export function connect(token, { onSnapshot, onStatus }) {
  let stopped = false;
  let retry = RETRY_MIN_MS;

  async function run() {
    while (!stopped) {
      try {
        const res = await fetch('/stream', { headers: { 'x-agent-tower-token': token } });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        onStatus(true);
        retry = RETRY_MIN_MS;
        await read(res.body.getReader());
      } catch {
        /* fall through to retry */
      }
      onStatus(false);
      await new Promise((r) => setTimeout(r, retry));
      retry = Math.min(retry * 2, RETRY_MAX_MS);
    }
  }

  async function read(reader) {
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      let split;
      while ((split = buffer.indexOf('\n\n')) >= 0) {
        const frame = buffer.slice(0, split);
        buffer = buffer.slice(split + 2);
        const data = frame.split('\n').find((l) => l.startsWith('data: '));
        if (frame.includes('event: snapshot') && data) onSnapshot(JSON.parse(data.slice(6)));
      }
    }
  }

  run();
  return () => { stopped = true; };
}

export async function api(token, path, options = {}) {
  const headers = { 'x-agent-tower-token': token, ...(options.body ? { 'content-type': 'application/json' } : {}) };
  const res = await fetch(path, { ...options, headers });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, body: json });
  return json;
}
