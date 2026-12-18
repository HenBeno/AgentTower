import { svg } from './dom.js';

// Agent Tower lighthouse: striped tower, glowing lamp, two light beams. Same drawing as the menu-bar icon
// (scripts/make-tray-icon.js), here in colour. Pure DOM, no assets.
export function logo(size = 20) {
  const root = svg('svg', { viewBox: '0 0 32 32', width: size, height: size, role: 'img', 'aria-label': 'Agent Tower' });
  const shape = (tag, attrs) => root.append(svg(tag, attrs));
  shape('polygon', { points: '12.5,8.4 1.5,4.6 1.5,7.4', fill: '#a3e635', opacity: '.75' });
  shape('polygon', { points: '12.5,10.2 1.5,13.4 1.5,10.6', fill: '#a3e635', opacity: '.75' });
  shape('polygon', { points: '19.5,8.4 30.5,4.6 30.5,7.4', fill: '#a3e635', opacity: '.75' });
  shape('polygon', { points: '19.5,10.2 30.5,13.4 30.5,10.6', fill: '#a3e635', opacity: '.75' });
  shape('polygon', { points: '12.4,6.6 16,2 19.6,6.6', fill: '#f87171' });
  shape('rect', { x: 13, y: 6.6, width: 6, height: 4.6, rx: 0.6, fill: '#fbbf24' });
  shape('rect', { x: 11, y: 11.2, width: 10, height: 1.6, rx: 0.5, fill: '#e5e7eb' });
  shape('polygon', { points: '13,12.8 19,12.8 21,27 11,27', fill: '#f3f4f6' });
  shape('polygon', { points: '12.6,16.6 19.4,16.6 19.8,20 12.2,20', fill: '#f87171' });
  shape('polygon', { points: '11.8,23 20.2,23 20.4,25.4 11.6,25.4', fill: '#f87171' });
  shape('rect', { x: 9, y: 27, width: 14, height: 2.6, rx: 0.8, fill: '#9ca3af' });
  return root;
}
