import * as fs from 'node:fs';
import { EMPTY_STATS, parseStats, recordEvent, recordUsage, type DailyStats, type Envelope, type Session, type Usage } from '@agent-tower/shared';

const PERSIST_DEBOUNCE_MS = 1000;
const PRIVATE_FILE_MODE = 0o600;

/** Daily summary numbers, persisted to stats.json (mode 600). Holds counts and short labels only. */
export class StatsStore {
  private stats: DailyStats = EMPTY_STATS;
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly file: string) {}

  load(): void {
    try {
      this.stats = parseStats(JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } catch {
      /* first run or unreadable: start empty */
    }
  }

  get snapshot(): DailyStats {
    return this.stats;
  }

  onEvent(envelope: Envelope, before: Session | undefined, after: Session): void {
    this.set(recordEvent(this.stats, before, after, envelope));
  }

  onUsage(previous: Usage | undefined, next: Usage, at = Date.now()): void {
    this.set(recordUsage(this.stats, previous, next, at));
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.stats), { mode: PRIVATE_FILE_MODE });
    fs.renameSync(tmp, this.file);
  }

  private set(next: DailyStats): void {
    if (next === this.stats) return;
    this.stats = next;
    if (this.timer) return;
    this.timer = setTimeout(() => {
      try { this.flush(); } catch (error) { process.stderr.write(`stats persist failed: ${String(error)}\n`); }
    }, PERSIST_DEBOUNCE_MS);
  }
}
