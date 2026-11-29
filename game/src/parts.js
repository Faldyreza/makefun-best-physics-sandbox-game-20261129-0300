// parts.js — every buildable part in GRAVITY LAB: its material, size, mass and
// look. Tools describe how the player places each part on the canvas.
// All spawn sizes are in world pixels; 100 px ≈ 1 m on the lab's grid.

import { makeBody } from './physics.js';

export const TOOLS = [
  { id: 'select', name: 'Move / Select', key: '1', color: '#8fa8e0', hint: 'Drag parts (paused) • Q/E rotate • Del removes' },
  { id: 'wood', name: 'Wood beam', key: '2', color: '#c89b5a', hint: 'Drag to set length + angle' },
  { id: 'steel', name: 'Steel bar', key: '3', color: '#9aa7bd', hint: 'Drag to set length + angle' },
  { id: 'ball', name: 'Ball', key: '4', color: '#ff5b5b', hint: 'Click to drop a bouncy ball' },
  { id: 'box', name: 'Crate', key: '5', color: '#e0a53c', hint: 'Click to drop a crate' },
  { id: 'wheel', name: 'Wheel', key: '6', color: '#3c3f4a', hint: 'Click to drop a low-friction wheel' },
  { id: 'balloon', name: 'Balloon', key: '7', color: '#ff7ad9', hint: 'Click to release a balloon — it floats up' },
  { id: 'rope', name: 'Rope', key: '8', color: '#e8dcc0', hint: 'Drag from one part to another' },
  { id: 'spring', name: 'Spring', key: '9', color: '#7dff9e', hint: 'Drag from one part to another' },
  { id: 'pin', name: 'Pin joint', key: '0', color: '#ffd75e', hint: 'Click one part, then another, to pin them' },
  { id: 'bomb', name: 'Bomb', key: 'B', color: '#2b2f38', hint: 'Click to plant — it blows after 1.5 s' },
  { id: 'erase', name: 'Eraser', key: 'X', color: '#ff8a8a', hint: 'Click a part to remove it' },
];

export function toolById(id) {
  return TOOLS.find((t) => t.id === id) || TOOLS[0];
}

// Spawn one part body. (x, y) is the centre; for beams (x2, y2) is the far end.
export function spawnPart(toolId, x, y, x2, y2) {
  switch (toolId) {
    case 'wood': {
      // (x, y) -> (x2, y2) are the beam's two ends; the body sits at the midpoint.
      const ex = x2 ?? x + 90, ey = y2 ?? y;
      const len = Math.max(40, Math.hypot(ex - x, ey - y));
      const ang = Math.atan2(ey - y, ex - x);
      return makeBody({
        shape: 'box', x: (x + ex) / 2, y: (y + ey) / 2, w: len, h: 14, angle: ang,
        mass: 0.6 + len / 220, material: 'wood', color: '#c89b5a', restitution: 0.15,
      });
    }
    case 'steel': {
      const ex = x2 ?? x + 90, ey = y2 ?? y;
      const len = Math.max(40, Math.hypot(ex - x, ey - y));
      const ang = Math.atan2(ey - y, ex - x);
      return makeBody({
        shape: 'box', x: (x + ex) / 2, y: (y + ey) / 2, w: len, h: 10, angle: ang,
        mass: 1.1 + len / 160, material: 'steel', color: '#9aa7bd', restitution: 0.1, friction: 0.4,
      });
    }
    case 'ball':
      return makeBody({
        shape: 'circle', x, y, r: 17, mass: 1.1, material: 'rubber',
        color: '#ff5b5b', restitution: 0.62, friction: 0.5,
      });
    case 'box':
      return makeBody({
        shape: 'box', x, y, w: 46, h: 46, mass: 1.6, material: 'wood',
        color: '#e0a53c', restitution: 0.12,
      });
    case 'wheel':
      return makeBody({
        shape: 'circle', x, y, r: 24, mass: 1.4, material: 'wheel',
        color: '#3c3f4a', restitution: 0.2, friction: 0.12,
      });
    case 'balloon':
      return makeBody({
        shape: 'circle', x, y, r: 22, mass: 0.25, material: 'balloon',
        color: '#ff7ad9', restitution: 0.4, balloon: true,
      });
    case 'bomb':
      return makeBody({
        shape: 'circle', x, y, r: 15, mass: 0.9, material: 'bomb',
        color: '#2b2f38', restitution: 0.2, userData: { fuse: 1.5 },
      });
    default:
      return null;
  }
}

export function partCost(toolId) {
  switch (toolId) {
    case 'wood': return 1;
    case 'steel': return 2;
    case 'ball': return 1;
    case 'box': return 1;
    case 'wheel': return 2;
    case 'balloon': return 1;
    case 'rope': return 1;
    case 'spring': return 1;
    case 'pin': return 0;
    case 'bomb': return 2;
    default: return 0;
  }
}
