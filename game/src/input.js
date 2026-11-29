// input.js — mouse + keyboard for GRAVITY LAB. The canvas is the workbench:
// click-drag builds beams, ropes and springs; click drops balls, crates,
// wheels, balloons and bombs; the pin tool joins two parts; the eraser and
// Delete remove parts; dragging a part while paused moves it. Q / E rotate
// the selected part, the wheel zooms, Space plays and pauses.

import { spawnPart, partCost, TOOLS } from './parts.js';
import { makeJoint, bodyLocalPoint } from './physics.js';

export class Input {
  constructor(game) {
    this.game = game;
    this.canvas = game.canvas;
    this.dragging = null; // {kind, x1, y1, body, moved}
    this.pinFirst = null; // first body picked by the pin / rope / spring tool
    this.pinFirstPoint = null;
    this.hover = { x: 0, y: 0 };
    this.bind();
  }

  bind() {
    const c = this.canvas;
    c.addEventListener('mousedown', (e) => this.onDown(e));
    c.addEventListener('mousemove', (e) => this.onMove(e));
    window.addEventListener('mouseup', (e) => this.onUp(e));
    c.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  toWorld(e) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = (e.clientX - rect.left) * (this.canvas.width / rect.width);
    const sy = (e.clientY - rect.top) * (this.canvas.height / rect.height);
    const v = this.game.view;
    return { x: (sx - v.ox) / v.zoom, y: (sy - v.oy) / v.zoom };
  }

  pick(wx, wy) {
    // topmost player body under the point (fixed terrain is not pickable)
    const bodies = this.game.world.bodies;
    for (let i = bodies.length - 1; i >= 0; i--) {
      const b = bodies[i];
      if (b.fixed || b.dead) continue;
      if (this.hitTest(b, wx, wy)) return b;
    }
    return null;
  }

  hitTest(b, wx, wy) {
    if (b.shape === 'circle') return Math.hypot(wx - b.x, wy - b.y) <= b.r + 4;
    const l = bodyLocalPoint(b, wx, wy);
    return Math.abs(l.x) <= b.w / 2 + 4 && Math.abs(l.y) <= b.h / 2 + 4;
  }

  onDown(e) {
    const g = this.game;
    const p = this.toWorld(e);
    const tool = g.tool;
    g.audio.unlock();
    if (e.button === 2) { // right click: erase
      const b = this.pick(p.x, p.y);
      if (b) g.removePart(b);
      return;
    }
    if (tool === 'select') {
      const b = this.pick(p.x, p.y);
      g.selected = b;
      if (b) {
        this.dragging = { kind: 'move', body: b, x1: p.x, y1: p.y, moved: false, wasRunning: g.running };
        if (g.running) g.setRunning(false);
      } else {
        this.dragging = { kind: 'pan', x1: p.x, y1: p.y, ox: g.view.ox, oy: g.view.oy };
      }
      return;
    }
    if (tool === 'erase') {
      const b = this.pick(p.x, p.y);
      if (b) g.removePart(b);
      return;
    }
    if (tool === 'pin' || tool === 'rope' || tool === 'spring') {
      const b = this.pick(p.x, p.y);
      if (!b) { this.game.toast('Click a part first'); return; }
      if (!this.pinFirst) {
        this.pinFirst = b;
        this.pinFirstPoint = p;
        this.dragging = { kind: 'link', x1: p.x, y1: p.y, x2: p.x, y2: p.y };
        g.toast('Now click the second part');
      } else {
        this.finishLink(b, p);
      }
      return;
    }
    if (tool === 'wood' || tool === 'steel') {
      this.dragging = { kind: 'beam', tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
      g.dragPreview = { kind: 'beam', x1: p.x, y1: p.y, x2: p.x, y2: p.y };
      return;
    }
    // one-click spawn tools
    const spawned = g.addPart(tool, p.x, p.y);
    if (spawned && tool === 'bomb') g.toast('Bomb planted — 1.5 s fuse!');
  }

  onMove(e) {
    const p = this.toWorld(e);
    this.hover = p;
    const d = this.dragging;
    if (!d) return;
    if (d.kind === 'beam') {
      d.x2 = p.x; d.y2 = p.y;
      this.game.dragPreview = { kind: 'beam', x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2 };
    } else if (d.kind === 'link') {
      d.x2 = p.x; d.y2 = p.y;
      this.game.dragPreview = { kind: 'link', x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2 };
    } else if (d.kind === 'move' && d.body) {
      const dx = p.x - d.x1, dy = p.y - d.y1;
      if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true;
      d.body.x += dx; d.body.y += dy;
      d.body.vx = 0; d.body.vy = 0; d.body.angVel = 0;
      d.x1 = p.x; d.y1 = p.y;
    } else if (d.kind === 'pan') {
      const v = this.game.view;
      const rect = this.canvas.getBoundingClientRect();
      const sx = (e.clientX - rect.left) * (this.canvas.width / rect.width);
      const sy = (e.clientY - rect.top) * (this.canvas.height / rect.height);
      v.ox = d.ox + (sx - (d.x1 * v.zoom + d.ox)) * 1;
      v.oy = d.oy + (sy - (d.y1 * v.zoom + d.oy)) * 1;
    }
  }

  onUp(e) {
    const d = this.dragging;
    this.dragging = null;
    this.game.dragPreview = null;
    if (!d) return;
    if (d.kind === 'beam') {
      const p = this.toWorld(e);
      const len = Math.hypot(p.x - d.x1, p.y - d.y1);
      if (len < 24) {
        this.game.toast('Drag further to place a beam');
        return;
      }
      const mx = (d.x1 + p.x) / 2, my = (d.y1 + p.y) / 2;
      this.game.addPart(d.tool, mx, my, p.x, p.y);
    } else if (d.kind === 'move' && d.body) {
      if (!d.moved && d.wasRunning) this.game.setRunning(true);
    }
  }

  finishLink(secondBody, p) {
    const g = this.game;
    const first = this.pinFirst;
    const fp = this.pinFirstPoint;
    this.pinFirst = null;
    this.pinFirstPoint = null;
    g.dragPreview = null;
    if (first === secondBody) { g.toast('Pick two different parts'); return; }
    const la = bodyLocalPoint(first, fp.x, fp.y);
    const lb = bodyLocalPoint(secondBody, p.x, p.y);
    const tool = g.tool;
    if (tool === 'pin') {
      g.world.addJoint(makeJoint('pin', first, secondBody, la.x, la.y, lb.x, lb.y, { breakLoad: 2600 }));
      g.audio.click();
      g.toast('Pinned — watch it glow under load');
    } else if (tool === 'rope') {
      g.world.addJoint(makeJoint('rope', first, secondBody, la.x, la.y, lb.x, lb.y));
      g.audio.click();
      g.toast('Rope tied');
    } else if (tool === 'spring') {
      g.world.addJoint(makeJoint('spring', first, secondBody, la.x, la.y, lb.x, lb.y, { stiffness: 0.5 }));
      g.audio.click();
      g.toast('Spring attached');
    }
    g.checkBudget();
  }

  onWheel(e) {
    e.preventDefault();
    const v = this.game.view;
    const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08;
    const nz = Math.max(0.5, Math.min(1.6, v.zoom * factor));
    v.zoom = nz;
    this.game.syncZoomUI();
  }

  onKey(e) {
    const g = this.game;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); g.togglePlay(); }
    else if (k === 's') g.toggleSlowMo();
    else if (k === '.') g.stepOnce();
    else if (k === 'r') g.resetLevel();
    else if (k === 'c') g.clearParts();
    else if (k === 'l') g.launch();
    else if (k === 'q') g.rotateSelected(0.26);
    else if (k === 'e') g.rotateSelected(-0.26);
    else if (k === 'delete' || k === 'backspace') {
      if (g.selected) { g.removePart(g.selected); g.selected = null; }
    } else if (k === 'escape') {
      g.selected = null;
      this.pinFirst = null;
      g.dragPreview = null;
    } else {
      const byKey = TOOLS.find((t) => t.key.toLowerCase() === k);
      if (byKey) g.setTool(byKey.id);
    }
  }
}
