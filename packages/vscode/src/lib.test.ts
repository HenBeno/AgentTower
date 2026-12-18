import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as http from 'node:http';
import { CollectorClient, SseParser, findTerminalForClaude, parseCommand, type FocusCommand } from './lib';

/** pid -> parent pid, like a tiny process table. */
const tree = (edges: Record<number, number>) => async (pid: number) => edges[pid];

test('finds the terminal whose shell is an ancestor of claude', async () => {
  const terminals = [
    { pid: 100, terminal: 'T1' },
    { pid: 300, terminal: 'T2' },
    { pid: 200, terminal: 'T3' },
  ];
  // claude(500) <- sh(400) <- zsh(300, terminal T2) <- VS Code(1)
  const found = await findTerminalForClaude(terminals, 500, tree({ 500: 400, 400: 300, 300: 10 }));
  assert.equal(found, 'T2');
});

test('claude is the terminal shell itself (exec)', async () => {
  assert.equal(await findTerminalForClaude([{ pid: 500, terminal: 'T' }], 500, tree({})), 'T');
});

test('claude running outside any VS Code terminal => undefined', async () => {
  const found = await findTerminalForClaude([{ pid: 100, terminal: 'T1' }], 900, tree({ 900: 800, 800: 1 }));
  assert.equal(found, undefined);
});

test('a closed terminal (pid no longer in the list) => undefined; cyclic or broken trees terminate', async () => {
  assert.equal(await findTerminalForClaude([], 500, tree({ 500: 400, 400: 300 })), undefined);
  assert.equal(await findTerminalForClaude([{ pid: 9, terminal: 'X' }], 5, tree({ 5: 6, 6: 5 })), undefined);
});

test('SseParser handles split chunks, keepalives and multiple events', () => {
  const p = new SseParser();
  assert.deepEqual(p.push(': connected\n\ndata: {"a"'), []);
  assert.deepEqual(p.push(':1}\n\ndata: second\n\n'), ['{"a":1}', 'second']);
});

test('parseCommand accepts focus commands only', () => {
  assert.deepEqual(parseCommand('{"id":"x","type":"focus","claudePid":5}'), { id: 'x', type: 'focus', claudePid: 5 });
  assert.equal(parseCommand('{"id":"x","type":"rm"}'), undefined);
  assert.equal(parseCommand('nope'), undefined);
});

test('client sends the token, registers, receives a command and acks it', async () => {
  const seen: string[] = [];
  const server = http.createServer((req, res) => {
    seen.push(`${req.method} ${req.url} token=${req.headers['x-agent-tower-token']}`);
    if (req.url === '/windows/w1/commands') {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ id: 'c1', type: 'focus', claudePid: 7 })}\n\n`);
      return;
    }
    req.resume();
    req.on('end', () => { res.writeHead(202); res.end('{}'); });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;
  const client = new CollectorClient(port, () => 'tok');

  const got = new Promise<FocusCommand>((resolve) => {
    const stop = client.listen('w1', (c) => { stop(); resolve(c); });
  });
  assert.equal(await client.register({ windowId: 'w1', folders: ['/a'], terminals: [] }), 202);
  const command = await got;
  assert.equal(command.claudePid, 7);
  assert.equal(await client.ack('w1', command.id, true), 202);
  assert.ok(seen.includes('POST /windows token=tok'));
  assert.ok(seen.includes('POST /windows/w1/ack token=tok'));
  server.closeAllConnections();
  server.close();
});

test('without a token the client does nothing (status 0)', async () => {
  const client = new CollectorClient(1, () => undefined);
  assert.equal(await client.register({ windowId: 'w', folders: [], terminals: [] }), 0);
});
