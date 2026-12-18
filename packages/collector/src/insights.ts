import type { CollectorConfig } from './config';
import { StatsStore } from './stats-store';
import type { Store } from './store';
import { UsageTracker } from './transcript-usage';

const FORGET_AFTER_END_MS = 15_000;

export interface Insights {
  stats: StatsStore;
  tracker: UsageTracker;
  stop: () => void;
}

/** Daily summary + per-session token usage, both fed by hook events the store already sees. */
export function attachInsights(config: Pick<CollectorConfig, 'statsFile' | 'claudeDirs'>, store: Store): Insights {
  const stats = new StatsStore(config.statsFile);
  stats.load();
  const tracker = new UsageTracker(config.claudeDirs, (id, usage) => stats.onUsage(store.setUsage(id, usage), usage));
  const timers = new Set<NodeJS.Timeout>();
  const unobserve = store.observe((envelope, before, after) => {
    stats.onEvent(envelope, before, after);
    const { session_id: id, transcript_path: file, hook_event_name: name } = envelope.payload;
    tracker.note(id, file);
    if (name !== 'SessionEnd') return;
    const timer = setTimeout(() => { timers.delete(timer); tracker.forget(id); }, FORGET_AFTER_END_MS);
    timer.unref?.();
    timers.add(timer);
  });
  return {
    stats,
    tracker,
    stop: () => {
      unobserve();
      for (const t of timers) clearTimeout(t);
      tracker.stop();
      try { stats.flush(); } catch { /* best effort on shutdown */ }
    },
  };
}
