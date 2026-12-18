import { svg } from './dom.js';

// One family of line icons: 24px grid, 2px round strokes, currentColor. Built as SVG DOM (never innerHTML).
// Shapes: "c:cx cy r" circle, "r:x y w h rx" rect, anything else is path data.
const SHAPES = {
  // interface
  plus: ['M12 5v14M5 12h14'],
  volume: ['M4 9.5v5h3.5L12 18V6L7.5 9.5z', 'M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10'],
  'volume-off': ['M4 9.5v5h3.5L12 18V6L7.5 9.5z', 'M16 10l4 4M20 10l-4 4'],
  minimize: ['M6 12h12'],
  expand: ['M6 9l6 6 6-6'],
  x: ['M7 7l10 10M17 7L7 17'],
  clock: ['c:12 12 8.5', 'M12 7.5V12l3 2'],
  check: ['M5.5 12.5l4 4 9-9'],
  jump: ['M8 16L16 8M9.5 8H16v6.5'],
  alert: ['M12 4l9 16H3z', 'M12 10v4M12 17h.01'],
  chevron: ['M10 7l5 5-5 5'],
  back: ['M15 6l-6 6 6 6'],
  dot: ['c:12 12 3'],
  sidebar: ['r:3.5 4.5 17 15 2', 'M9.5 4.5v15'],
  maximize: ['r:5 5 14 14 2'],
  folder: ['M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z'],
  play: ['M8 5.5v13l10-6.5z'],
  coin: ['c:12 12 8.5', 'M14.5 9.5c-.5-.8-1.4-1.2-2.5-1.2-1.4 0-2.4.7-2.4 1.8 0 2.5 5 1.4 5 4 0 1.1-1.1 1.9-2.6 1.9-1.2 0-2.2-.5-2.6-1.4M12 6.8v1.5M12 15.7v1.5'],
  chart: ['M4 20h16', 'r:6 11 3 7 1', 'r:11 6 3 12 1', 'r:16 14 3 4 1'],
  terminal: ['r:3 4.5 18 15 2', 'M7 9.5l3 2.5-3 2.5M12.5 15H17'],
  // what an action is about
  git: ['c:6.5 6 2', 'c:6.5 18 2', 'c:17.5 8 2', 'M6.5 8v8M17.5 10c0 4-4 4-9.2 6.4'],
  github: ['c:6.5 6 2', 'c:6.5 18 2', 'c:17.5 18 2', 'M6.5 8v8M17.5 16v-6a3 3 0 0 0-3-3h-3.5M13 5l-2 2 2 2'],
  node: ['M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4z', 'M14 9.6c-.4-.7-1.2-1.1-2.1-1.1-1.2 0-2 .6-2 1.6 0 2.2 4.3 1.4 4.3 3.6 0 1-.9 1.8-2.2 1.8-1 0-1.9-.5-2.3-1.3'],
  python: ['M12 3c-3.5 0-4 1.4-4 2.8V8h4.2v1H6.3C4.6 9 3.5 10.3 3.5 12.5S4.6 16 6.3 16H8v-2.2c0-1.4 1.1-2.6 2.6-2.6h3c1.3 0 2.4-1 2.4-2.4V5.8C16 4.4 15.4 3 12 3z', 'M12 21c3.5 0 4-1.4 4-2.8V16h-4.2v-1h5.9c1.7 0 2.8-1.3 2.8-3.5S19.4 8 17.7 8H16'],
  docker: ['r:3 11 18 7 2', 'M6 11V8h3v3M9 8V5h3v6M12 8h3v3'],
  kubernetes: ['c:12 12 8.5', 'c:12 12 2.5', 'M12 3.5v6M12 14.5v6M4.3 9.6l5.3 1.6M14.4 12.8l5.3 1.6M6.8 18.6l3.6-4.4M13.6 9.8l3.6-4.4'],
  terraform: ['M3.5 4l5.5 3.2v6.3L3.5 10.3zM10 7.8l5.5 3.2v6.3L10 14.1zM16.5 11l4-2.3v6.3l-4 2.3zM10 15.3l5.5 3.2V21L10 17.8z'],
  network: ['c:12 12 8.5', 'M3.5 12h17M12 3.5c2.8 2.6 2.8 14.4 0 17M12 3.5c-2.8 2.6-2.8 14.4 0 17'],
  web: ['c:12 12 8.5', 'M3.5 12h17M12 3.5c2.8 2.6 2.8 14.4 0 17M12 3.5c-2.8 2.6-2.8 14.4 0 17'],
  delete: ['M4.5 7h15M10 11v6M14 11v6M6 7l1 13h10l1-13M9.5 7V4h5v3'],
  files: ['M13.5 3.5H6.5v17h11v-13z', 'M13.5 3.5v4h4'],
  edit: ['M4.5 19.5h4l10-10-4-4-10 10z', 'M13 7l4 4'],
  remote: ['r:4 4 16 7 2', 'r:4 13 16 7 2', 'M8 7.5h.01M8 16.5h.01'],
  system: ['c:12 12 3', 'M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8'],
  build: ['M13.5 6.5l4 4M3.5 20.5l8.5-8.5M12 5l3-3 7 7-3 3z'],
  read: ['M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z', 'c:12 12 2.8'],
  shell: ['M5 7.5l4.5 4.5L5 16.5M12 17h7'],
  mcp: ['M9 3v5M15 3v5M6 8h12v3.5a6 6 0 0 1-12 0zM12 17.5V21'],
  agent: ['r:5 8 14 11 3', 'M12 4v4M9.5 13h.01M14.5 13h.01'],
  plan: ['M4 6.5l1.5 1.5L8 5.5M4 12.5l1.5 1.5L8 11.5M4 18.5l1.5 1.5L8 17.5M11.5 7h8.5M11.5 13h8.5M11.5 19h8.5'],
  question: ['c:12 12 8.5', 'M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .9-1 1.6M12 16.8h.01'],
  tool: ['M14.5 4.5a4.5 4.5 0 0 0 5 6l-9 9a2.1 2.1 0 0 1-3-3l9-9a4.5 4.5 0 0 0-2-3z'],
};

function shape(spec) {
  const [kind, rest] = spec.includes(':') && /^[cr]:/.test(spec) ? [spec[0], spec.slice(2)] : ['p', spec];
  const n = rest.split(' ').map(Number);
  if (kind === 'c') return svg('circle', { cx: n[0], cy: n[1], r: n[2] });
  if (kind === 'r') return svg('rect', { x: n[0], y: n[1], width: n[2], height: n[3], rx: n[4] ?? 0 });
  return svg('path', { d: rest });
}

/** Line icon; unknown names fall back to the generic tool icon. Decorative unless a label is given. */
export function icon(name, size = 16, label) {
  const root = svg('svg', {
    viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 2,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'icon',
    ...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' }),
  });
  for (const spec of SHAPES[name] ?? SHAPES.tool) root.append(shape(spec));
  return root;
}
