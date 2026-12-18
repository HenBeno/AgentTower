import { armed, renderScene, requests, resetDemo, setDailyRange } from './board.js';

const params = new URLSearchParams(location.search);
const cursor = document.getElementById('cursor');
const stage = document.getElementById('stage');

function placeCursor(selector, progress, press) {
  const el = selector ? document.querySelector(selector) : null;
  if (!el) { cursor.classList.remove('on'); return; }
  const box = el.getBoundingClientRect();
  const end = { x: box.left + box.width * 0.42, y: box.top + box.height * 0.62 };
  const start = { x: 250, y: 560 };
  const t = progress * progress * (3 - 2 * progress);
  cursor.style.left = `${start.x + (end.x - start.x) * t}px`;
  cursor.style.top = `${start.y + (end.y - start.y) * t}px`;
  cursor.classList.add('on');
  cursor.classList.toggle('press', Boolean(press));
  if (press) el.style.filter = 'brightness(0.85)';
}

function paint(scene, cursorPose) {
  if (scene === 'week') { setDailyRange('week'); renderScene('daily', stage); }
  else renderScene(scene, stage);
  placeCursor(cursorPose?.sel, cursorPose?.p ?? 1, cursorPose?.press);
}

function pose(frame) {
  resetDemo();
  const allow = '.primary.tone-danger';
  const week = '.seg:last-child';
  if (frame < 14) return { scene: 'approvals' };
  if (frame < 26) return { scene: 'approvals', cursor: { sel: allow, p: (frame - 14) / 12 } };
  if (frame < 38) { armed.add('req-push'); return { scene: 'approvals', cursor: { sel: allow, p: 1, press: frame >= 36 } }; }
  if (frame < 40) { armed.add('req-push'); return { scene: 'approvals', cursor: { sel: allow, p: 1, press: true } }; }
  if (frame < 52) {
    requests.find((r) => r.id === 'req-push').status = 'allowed';
    return { scene: 'approvals' };
  }
  if (frame < 66) return { scene: 'live' };
  if (frame < 80) return { scene: 'detail' };
  if (frame < 88) return { scene: 'daily', cursor: frame >= 82 ? { sel: week, p: (frame - 82) / 6 } : null };
  requests.forEach((r) => { r.status = 'pending'; });
  return { scene: 'week', cursor: { sel: '.seg.on', p: 1 } };
}

const scene = params.get('scene');
document.body.classList.add(params.get('full') === '1' ? 'full' : 'clip');
const shot = scene ? { scene } : pose(Number(params.get('frame') || 0));
paint(shot.scene, shot.cursor);
document.documentElement.dataset.ready = '1';
