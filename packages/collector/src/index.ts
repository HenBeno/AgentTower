import { LIVENESS_INTERVAL_MS } from '@agent-tower/shared';
import { loadConfig } from './config';
import { BIND_HOST, createServer, defaultDeps } from './http';
import { attachInsights } from './insights';
import { processSpawner } from './runs';
import { replaySpool } from './spool';
import { Store } from './store';

const EXPIRY_SWEEP_MS = 5000;

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function main(): void {
  const config = loadConfig();
  const store = new Store(config.stateFile);
  store.load();
  const insights = attachInsights(config, store);
  const replayed = replaySpool(config.spoolFile, store);

  const deps = { ...defaultDeps({ ...config, spawner: processSpawner(config.runnerPath, process.env) }), stats: insights.stats };
  deps.broker.startExpiry(EXPIRY_SWEEP_MS);
  const server = createServer(config, store, deps);
  server.on('error', (error: NodeJS.ErrnoException) => {
    process.stderr.write(`collector failed to listen on ${BIND_HOST}:${config.port}: ${error.message}\n`);
    process.exit(1);
  });
  server.listen(config.port, BIND_HOST, () => {
    process.stdout.write(`agent-tower-collector listening on http://${BIND_HOST}:${config.port} (replayed ${replayed} spooled events)\n`);
  });

  const sweeper = setInterval(() => store.sweep(Date.now(), isAlive), LIVENESS_INTERVAL_MS);
  const shutdown = (): void => {
    clearInterval(sweeper);
    insights.stop();
    try {
      store.flush();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();
