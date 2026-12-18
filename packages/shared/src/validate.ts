import type { Envelope, HookPayload } from './types';
import { asRecord, asString } from './text';

export const WINDOW_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

/** Validates untrusted JSON from the hook. Returns null when unusable. */
export function parseEnvelope(raw: unknown): Envelope | null {
  const obj = asRecord(raw);
  const payload = asRecord(obj.payload);
  const sessionId = asString(payload.session_id);
  const eventName = asString(payload.hook_event_name);
  if (!sessionId || !eventName) return null;
  const at = typeof obj.at === 'number' && Number.isFinite(obj.at) ? obj.at : Date.now();
  const pid =
    typeof obj.pid === 'number' && Number.isInteger(obj.pid) && obj.pid > 1 ? obj.pid : undefined;
  const windowId = typeof obj.windowId === 'string' && WINDOW_ID_PATTERN.test(obj.windowId) ? obj.windowId : undefined;
  return { at, ...(pid ? { pid } : {}), ...(windowId ? { windowId } : {}), payload: payload as unknown as HookPayload };
}
