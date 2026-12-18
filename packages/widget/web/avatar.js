import { h, svg } from './dom.js';
import { icon } from './icons.js';

// 10x10 pixel creatures. Colour and silhouette are fixed per session (hash of its id); the face follows the status.
export const AVATAR_COLORS = ['#2DD4BF', '#22D3EE', '#A78BFA', '#E879F9', '#FB923C', '#A3E635', '#FACC15', '#FB7185'];

const SILHOUETTES = [
  [ // bot with antennae
    '.x......x.', '..x....x..', '.xxxxxxxx.', 'xxxxxxxxxx', 'xxxxxxxxxx',
    'xxxxxxxxxx', 'xxxxxxxxxx', '.xxxxxxxx.', '..x....x..', '.xx....xx.'],
  [ // cat
    'x........x', 'xx......xx', 'xxxxxxxxxx', 'xxxxxxxxxx', 'xxxxxxxxxx',
    'xxxxxxxxxx', 'xxxxxxxxxx', '.xxxxxxxx.', '.xx....xx.', '..........'],
  [ // blob
    '..........', '...xxxx...', '.xxxxxxxx.', 'xxxxxxxxxx', 'xxxxxxxxxx',
    'xxxxxxxxxx', 'xxxxxxxxxx', 'xxxxxxxxxx', '.xxxxxxxx.', '..xx..xx..'],
];

const INK = '#0E1116';
const SHINE = '#FFFFFF';

// [x, y, colour] pixels per expression; eyes sit in columns 2-3 and 6-7.
const box = (x, y, w, hgt, fill) => Array.from({ length: w * hgt }, (_, i) => [x + (i % w), y + Math.floor(i / w), fill]);
const SMILE = [[3, 6, INK], [6, 6, INK], [4, 7, INK], [5, 7, INK]];
const FACES = {
  working: [...box(2, 4, 2, 2, INK), ...box(6, 4, 2, 2, INK), [3, 4, SHINE], [7, 4, SHINE], ...box(4, 7, 2, 1, INK)],
  waiting: [...box(2, 3, 2, 3, SHINE), ...box(6, 3, 2, 3, SHINE), [3, 4, INK], [7, 4, INK], ...box(4, 7, 2, 1, INK)],
  idle: [...box(2, 5, 2, 1, INK), ...box(6, 5, 2, 1, INK), ...SMILE],
  stale: [...box(2, 3, 2, 1, INK), ...box(6, 3, 2, 1, INK), ...box(2, 5, 2, 1, INK), ...box(6, 5, 2, 1, INK), ...box(3, 7, 4, 1, INK)],
  done: [[2, 5, INK], [3, 4, INK], [6, 4, INK], [7, 5, INK], ...SMILE],
  failed: [...box(2, 5, 2, 1, INK), ...box(6, 5, 2, 1, INK), [3, 7, INK], [6, 7, INK], [4, 6, INK], [5, 6, INK]],
};

const FACE_FOR = { needs_permission: 'waiting', needs_input: 'waiting' };

/** Stable 32-bit hash of the session id (FNV-1a). */
export function hashId(id) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193) >>> 0;
  return hash;
}

export function avatarLook(id) {
  const hash = hashId(String(id));
  return { color: AVATAR_COLORS[hash % AVATAR_COLORS.length], shape: SILHOUETTES[(hash >>> 3) % SILHOUETTES.length] };
}

export const faceFor = (status) => FACE_FOR[status] ?? (FACES[status] ? status : 'idle');

function sprite(id, status, size) {
  const { color, shape } = avatarLook(id);
  const root = svg('svg', { viewBox: '0 0 10 10', width: size, height: size, class: 'sprite', 'shape-rendering': 'crispEdges', 'aria-hidden': 'true' });
  shape.forEach((row, y) => [...row].forEach((cell, x) => { if (cell === 'x') root.append(svg('rect', { x, y, width: 1, height: 1, fill: color })); }));
  for (const [x, y, fill] of FACES[faceFor(status)]) root.append(svg('rect', { x, y, width: 1, height: 1, fill }));
  return root;
}

const MARKS = { done: () => icon('check', 8), stale: () => '?' };

/** Avatar plus a small status dot (lime and pulsing while it waits for the user). */
export function avatar(id, status, size = 36) {
  const face = faceFor(status);
  return h('span', { class: `avatar face-${face} st-${status}`, style: `width:${size}px;height:${size}px` },
    sprite(id, status, size),
    h('span', { class: 'av-dot' }, MARKS[status]?.() ?? null));
}
