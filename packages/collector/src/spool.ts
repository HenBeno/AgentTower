import * as fs from 'node:fs';
import type { Store } from './store';

/** Replays events the hook wrote while the collector was down. Returns count ingested. */
export function replaySpool(spoolFile: string, store: Store): number {
  const processing = `${spoolFile}.processing`;
  try {
    fs.renameSync(spoolFile, processing);
  } catch {
    return fs.existsSync(processing) ? drain(processing, store) : 0;
  }
  return drain(processing, store);
}

function drain(file: string, store: Store): number {
  let count = 0;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      if (store.ingestRaw(JSON.parse(line))) count++;
    } catch {
      /* skip corrupt line */
    }
  }
  fs.unlinkSync(file);
  return count;
}
