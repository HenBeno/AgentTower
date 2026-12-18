'use strict';
// Draws the lighthouse. Writes (dependency-free, zlib only):
// - packages/widget/electron/trayTemplate(.png|@2x.png): macOS "template" (black + alpha, tinted by the menu bar)
// - packages/widget/electron/tray(.png|@2x.png): amber, for the Windows taskbar (light or dark)
// - build/icon.png: 512px app icon (amber on a dark rounded square); electron-builder turns it into .icns/.ico
// Run: node scripts/make-tray-icon.js   (the PNGs are committed; rerun only if the drawing changes)
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const VIEW = 32;
const SUPERSAMPLE = 4;
const SHAPES = [
  [[12.5, 8.4], [1.5, 4.6], [1.5, 7.4]], [[12.5, 10.2], [1.5, 13.4], [1.5, 10.6]],
  [[19.5, 8.4], [30.5, 4.6], [30.5, 7.4]], [[19.5, 10.2], [30.5, 13.4], [30.5, 10.6]],
  [[12.4, 6.6], [16, 2], [19.6, 6.6]], [[13, 6.6], [19, 6.6], [19, 11.2], [13, 11.2]],
  [[11, 11.2], [21, 11.2], [21, 12.8], [11, 12.8]], [[13, 12.8], [19, 12.8], [21, 27], [11, 27]],
  [[9, 27], [23, 27], [23, 29.6], [9, 29.6]],
];

function inside(poly, x, y) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

const BLACK = [0, 0, 0];
const AMBER = [245, 185, 66];
const BACKDROP = [22, 24, 29];

/** Rounded-square backdrop covering the whole view, corner radius in view units. */
function inRoundedSquare(x, y, radius) {
  const cx = Math.min(Math.max(x, radius), VIEW - radius);
  const cy = Math.min(Math.max(y, radius), VIEW - radius);
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
}

/** Glyph scaled into the middle `scale` share of the view (1 = full bleed). */
function glyphAt(x, y, scale) {
  const offset = (VIEW * (1 - scale)) / 2;
  return SHAPES.some((poly) => inside(poly, (x - offset) / scale, (y - offset) / scale));
}

function render(size, { color = BLACK, backdrop, scale = 1 } = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const step = VIEW / (size * SUPERSAMPLE);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let glyph = 0;
      let back = 0;
      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const x = (px * SUPERSAMPLE + sx + 0.5) * step;
          const y = (py * SUPERSAMPLE + sy + 0.5) * step;
          if (glyphAt(x, y, scale)) glyph++;
          else if (backdrop && inRoundedSquare(x, y, 7)) back++;
        }
      }
      const total = SUPERSAMPLE * SUPERSAMPLE;
      const alpha = (glyph + back) / total;
      const mix = glyph + back > 0 ? glyph / (glyph + back) : 1;
      const i = (py * size + px) * 4;
      for (let c = 0; c < 3; c++) rgba[i + c] = Math.round(color[c] * mix + (backdrop ? backdrop[c] : 0) * (1 - mix));
      rgba[i + 3] = Math.round(alpha * 255);
    }
  }
  return rgba;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}
function png(size, options) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const pixels = render(size, options);
  for (let y = 0; y < size; y++) pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const dir = path.resolve(__dirname, '../packages/widget/electron');
const buildDir = path.resolve(__dirname, '../build');
fs.mkdirSync(buildDir, { recursive: true });
fs.writeFileSync(path.join(dir, 'trayTemplate.png'), png(18));
fs.writeFileSync(path.join(dir, 'trayTemplate@2x.png'), png(36));
fs.writeFileSync(path.join(dir, 'tray.png'), png(16, { color: AMBER }));
fs.writeFileSync(path.join(dir, 'tray@2x.png'), png(32, { color: AMBER }));
fs.writeFileSync(path.join(buildDir, 'icon.png'), png(512, { color: AMBER, backdrop: BACKDROP, scale: 0.72 }));
process.stdout.write('wrote trayTemplate*.png, tray*.png and build/icon.png\n');
