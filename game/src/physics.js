// physics.js — GRAVITY LAB's own rigid-body engine, written from scratch.
// Bodies are circles or boxes, integrated with semi-implicit Euler at a fixed
// step; constraints (pin / rope / spring) are solved by relaxation, and
// collisions use circle-circle, circle-box and box-box (SAT) tests. Joints
// track the load they carry so the renderer can colour stress and the joint
// can snap when its breaking load is exceeded. No library, no network.

export const GRAVITY = 980; // px / s^2 at 1.00 g

let nextBodyId = 1;
let nextJointId = 1;

export function makeBody(opts) {
  const b = {
    id: nextBodyId++,
    shape: opts.shape || 'box', // 'circle' | 'box'
    x: opts.x || 0, y: opts.y || 0,
    vx: opts.vx || 0, vy: opts.vy || 0,
    angle: opts.angle || 0, angVel: opts.angVel || 0,
    r: opts.r || 0, w: opts.w || 0, h: opts.h || 0,
    mass: opts.mass || 1,
    restitution: opts.restitution ?? 0.25,
    friction: opts.friction ?? 0.55,
    fixed: !!opts.fixed,
    material: opts.material || 'wood',
    color: opts.color || '#c89b5a',
    label: opts.label || '',
    target: !!opts.target, // part of a crash-test target tower
    player: opts.player !== false, // built / spawned by the player
    balloon: !!opts.balloon,
    trail: [],
    dead: false,
    sleep: 0,
    stress: 0, // peak joint load ratio this step (0..1+)
    userData: opts.userData || {},
  };
  b.invMass = b.fixed ? 0 : 1 / b.mass;
  // moment of inertia (about centre)
  if (b.shape === 'circle') b.inertia = 0.5 * b.mass * b.r * b.r;
  else b.inertia = (b.mass * (b.w * b.w + b.h * b.h)) / 12;
  b.invInertia = b.fixed || b.inertia === 0 ? 0 : 1 / b.inertia;
  return b;
}

export function bodyPoint(b, lx, ly) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  return { x: b.x + lx * c - ly * s, y: b.y + lx * s + ly * c };
}

export function bodyLocalPoint(b, wx, wy) {
  const dx = wx - b.x, dy = wy - b.y;
  const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

export function makeJoint(kind, a, b, ax, ay, bx, by, opts = {}) {
  // (ax, ay) / (bx, by) are local offsets on bodies a / b.
  const pa = bodyPoint(a, ax, ay);
  const pb = bodyPoint(b, bx, by);
  const rest = Math.hypot(pb.x - pa.x, pb.y - pa.y);
  return {
    id: nextJointId++,
    kind, // 'pin' | 'rope' | 'spring'
    a, b, ax, ay, bx, by,
    rest,
    restAngle: b.angle - a.angle, // relative angle at creation (for the pin weld)
    stiffness: opts.stiffness ?? (kind === 'spring' ? 0.35 : 1.0),
    breakLoad: opts.breakLoad ?? (kind === 'pin' ? 2600 : Infinity),
    load: 0, // smoothed load ratio 0..1+ (1 = breaking)
    broken: false,
  };
}

export class World {
  constructor() {
    this.bodies = [];
    this.joints = [];
    this.gravityX = 0;
    this.gravityY = GRAVITY;
    this.time = 0;
    this.particles = [];
    this.onBreak = null; // (joint) => void
    this.onImpact = null; // (body, speed) => void
    this.onExplode = null;
  }

  addBody(b) { this.bodies.push(b); return b; }
  removeBody(b) {
    b.dead = true;
    this.joints = this.joints.filter((j) => j.a !== b && j.b !== b);
    this.bodies = this.bodies.filter((x) => x !== b);
  }
  addJoint(j) { this.joints.push(j); return j; }
  clearDynamic() {
    this.bodies = this.bodies.filter((b) => b.fixed);
    this.joints = [];
    this.particles = [];
  }

  burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.25,
        life: 0.5 + Math.random() * 0.6, maxLife: 1.1, size: 2 + Math.random() * 3.5,
        color,
      });
    }
  }

  explode(x, y, radius, power) {
    this.burst(x, y, '#ffb02e', 46, 420);
    this.burst(x, y, '#ff5b2e', 30, 300);
    this.burst(x, y, '#8a8f9e', 22, 180);
    for (const b of this.bodies) {
      if (b.fixed) continue;
      const dx = b.x - x, dy = b.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < radius) {
        const f = (1 - d / radius) * power;
        b.vx += (dx / d) * f;
        b.vy += (dy / d) * f - f * 0.25;
        b.angVel += (Math.random() - 0.5) * 6;
      }
    }
    // blast snaps weak joints nearby
    for (const j of this.joints) {
      if (j.breakLoad === Infinity) continue;
      const pa = bodyPoint(j.a, j.ax, j.ay);
      if (Math.hypot(pa.x - x, pa.y - y) < radius * 0.8) this.breakJoint(j, true);
    }
    if (this.onExplode) this.onExplode(x, y, radius);
  }

  breakJoint(j, silent) {
    if (j.broken) return;
    j.broken = true;
    const pa = bodyPoint(j.a, j.ax, j.ay);
    this.burst(pa.x, pa.y, '#ffd75e', 14, 200);
    this.joints = this.joints.filter((x) => x !== j);
    if (!silent && this.onBreak) this.onBreak(j);
  }

  step(dt) {
    this.time += dt;
    // Two half-steps: smaller steps keep tall pinned stacks stable, where a
    // single big step lets the constraint solver overshoot and diverge.
    const sub = dt / 2;
    for (let s = 0; s < 2; s++) this.substep(sub);
    // joint load -> stress colour + breaking
    for (const j of [...this.joints]) {
      const pa = bodyPoint(j.a, j.ax, j.ay);
      const pb = bodyPoint(j.b, j.bx, j.by);
      const stretch = Math.abs(Math.hypot(pb.x - pa.x, pb.y - pa.y) - j.rest);
      const load = j.kind === 'pin' ? stretch * 22 : stretch * 6;
      j.load = j.load * 0.85 + load * 0.15;
      const ratio = j.breakLoad === Infinity ? 0 : j.load / j.breakLoad;
      j.a.stress = Math.max(j.a.stress * 0.9, Math.min(ratio, 1.4));
      j.b.stress = Math.max(j.b.stress * 0.9, Math.min(ratio, 1.4));
      if (j.breakLoad !== Infinity && j.load > j.breakLoad) this.breakJoint(j, false);
    }
    for (const b of this.bodies) b.stress *= 0.92;
    // particles
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy += 500 * dt; p.vx *= (1 - 1.2 * dt);
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  substep(dt) {
    const bodies = this.bodies;
    // remember where everything was: the velocity must match the motion,
    // or pinned bodies build up a phantom fall speed (measured vy ~230
    // while held still) that jitters every contact on top of them.
    for (const b of bodies) { b.px = b.x; b.py = b.y; b.pa = b.angle; }
    // integrate forces
    for (const b of bodies) {
      if (b.fixed) continue;
      let gx = this.gravityX, gy = this.gravityY;
      if (b.balloon) { gx *= -0.55; gy = gy * -0.55 - 320; } // balloons float up
      b.vy += gy * dt;
      b.vx += gx * dt;
      // mild air drag
      b.vx *= (1 - 0.02 * dt * 60 * 0.016);
      b.vy *= (1 - 0.01 * dt * 60 * 0.016);
      // safety net: no body may ever carry an absurd speed
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 2500) { b.vx *= 2500 / sp; b.vy *= 2500 / sp; }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.angVel * dt;
      b.angVel *= (1 - 0.4 * dt);
      // trail for fast bodies
      const speed = Math.hypot(b.vx, b.vy);
      if (speed > 260) {
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 14) b.trail.shift();
      } else if (b.trail.length > 0) b.trail.shift();
      if (speed < 4 && Math.abs(b.angVel) < 0.05) b.sleep += dt; else b.sleep = 0;
    }
    // constraints, relaxed. Pins are deliberately soft (stiffness 0.2):
    // a rigid projection on a chain of pins anchored to fixed bodies
    // diverges — measured 1.37x gap growth per iteration at stiffness
    // 0.35. Soft pins converge, and the deck visibly sags under load
    // instead of exploding. Twenty passes a substep close the gap; fewer
    // leaves a soft deck that sags locally under the ball and wedges it
    // in the step between two beams at different heights.
    const iterations = 30;
    for (let it = 0; it < iterations; it++) {
      for (const j of this.joints) this.solveJoint(j, it === 0);
    }
    // Velocity pass: a pin must also stop the two bodies drifting apart,
    // or gravity keeps adding speed to a body the pins hold still and it
    // flies off the moment a pin lets go. This damps the relative velocity
    // along each joint's axis (a proper velocity-level constraint, so it
    // cannot feed energy back into the solver the way a position-derived
    // velocity would).
    for (const j of this.joints) this.dampJoint(j);
    // collisions (two passes so a ground impulse reaches the top of a stack)
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < bodies.length; i++) {
        for (let k = i + 1; k < bodies.length; k++) {
          this.collide(bodies[i], bodies[k]);
        }
      }
    }
    // Velocity reconciliation: blend each body's velocity halfway toward
    // the velocity its actual position change implies. A body the pins
    // hold still gets its phantom fall speed halved every substep (so it
    // decays to ~0 instead of building to 230); a freely falling or
    // bouncing body is barely affected because its position change
    // already matches its velocity. A full replace would erase the
    // collision impulses (no bounce); the 50% blend keeps them.
    for (const b of bodies) {
      if (b.fixed) continue;
      const vpx = (b.x - b.px) / dt, vpy = (b.y - b.py) / dt, vap = (b.angle - b.pa) / dt;
      b.vx = b.vx * 0.5 + vpx * 0.5;
      b.vy = b.vy * 0.5 + vpy * 0.5;
      b.angVel = b.angVel * 0.5 + vap * 0.5;
    }
  }

  // Damp the relative velocity of a joint's two bodies along the joint's
  // axis, so pinned bodies do not keep accelerating through their pins.
  // Linear only, at the centres: applying the impulse at the pin point
  // Damp the relative velocity of a joint's two bodies, so pinned bodies
  // do not keep accelerating through their pins. The FULL relative
  // velocity vector is damped, not just the component along the joint
  // axis: for a level deck the joint axis is horizontal, so an
  // axis-only damp leaves the vertical fall undamped — the beams (and
  // anything resting on them) build up vy ~250 while held in place
  // positionally, and the ball wedges in the step between two beams.
  // Linear only, at the centres (a point impulse would spin the beams).
  dampJoint(j) {
    const a = j.a, b = j.b;
    if (a.invMass === 0 && b.invMass === 0) return;
    if (j.kind === 'rope') {
      const pa = bodyPoint(a, j.ax, j.ay);
      const pb = bodyPoint(b, j.bx, j.by);
      if (Math.hypot(pb.x - pa.x, pb.y - pa.y) <= j.rest) return;
    }
    const invSum = a.invMass + b.invMass;
    if (invSum === 0) return;
    const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
    const ix = (-rvx * 0.3) / invSum, iy = (-rvy * 0.3) / invSum;
    if (a.invMass !== 0) { a.vx += -ix * a.invMass; a.vy += -iy * a.invMass; }
    if (b.invMass !== 0) { b.vx += ix * b.invMass; b.vy += iy * b.invMass; }
  }

  solveJoint(j, firstPass) {
    const a = j.a, b = j.b;
    const pa = bodyPoint(a, j.ax, j.ay);
    const pb = bodyPoint(b, j.bx, j.by);
    let dx = pb.x - pa.x, dy = pb.y - pa.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    dx /= dist; dy /= dist;
    const invSum = a.invMass + b.invMass;
    if (invSum === 0) return;
    // (The old anchor under-relax is gone: it was a workaround for a
    // sign error in the correction, now fixed, and it halved the anchor
    // stiffness so the whole deck hung 13px low on its two cliff pins.)
    const effInvSum = invSum;
    if (j.kind === 'rope') {
      if (dist <= j.rest) return; // rope only pulls, never pushes
      const corr = Math.max(-20, Math.min(20, (dist - j.rest) * 0.5));
      this.applyPointCorrection(a, pa, dx * corr, dy * corr, effInvSum);
      this.applyPointCorrection(b, pb, -dx * corr, -dy * corr, effInvSum);
    } else if (j.kind === 'spring') {
      const delta = dist - j.rest;
      const f = Math.max(-20, Math.min(20, delta * j.stiffness * 0.12));
      this.applyPointCorrection(a, pa, dx * f, dy * f, effInvSum);
      this.applyPointCorrection(b, pb, -dx * f, -dy * f, effInvSum);
    } else { // pin: hold the two points together
      const corr = Math.max(-20, Math.min(20, (dist - j.rest) * 0.5 * j.stiffness));
      if (firstPass) {
        // record positional strain for the stress meter
        j.load = Math.max(j.load, Math.abs(dist - j.rest) * 18);
      }
      this.applyPointCorrection(a, pa, dx * corr, dy * corr, effInvSum);
      this.applyPointCorrection(b, pb, -dx * corr, -dy * corr, effInvSum);
      // A pin between two boxes also welds their relative angle. A chain
      // of point-pinned beams is a mechanism (3 free DOF) and folds into
      // a V under gravity no matter how stiff the pins are; the weld is
      // what makes a bridge deck or a tower actually stand. A pin to a
      // circle (wheel, ball, balloon) stays a free axle so wheels spin.
      if (a.shape === 'box' && b.shape === 'box') {
        let err = (b.angle - a.angle) - j.restAngle;
        while (err > Math.PI) err -= 2 * Math.PI;
        while (err < -Math.PI) err += 2 * Math.PI;
        const ia = a.invInertia, ib = b.invInertia;
        const iSum = ia + ib;
        if (iSum !== 0) {
          const k = j.stiffness * 0.5;
          a.angle += err * k * (ia / iSum);
          b.angle -= err * k * (ib / iSum);
        }
      }
    }
  }

  applyPointCorrection(body, point, cx, cy, invSum) {
    if (body.invMass === 0) return;
    const w = body.invMass / invSum;
    body.x += cx * w;
    body.y += cy * w;
    // a gentle torque so a beam pinned at one end swings instead of only
    // sliding; deliberately small and clamped, or a tall pinned stack
    // feeds its own rotation back into the solver and explodes.
    const rx = point.x - body.x, ry = point.y - body.y;
    const torque = (rx * cy - ry * cx) * body.invInertia * 0.6;
    const dAngle = Math.max(-0.004, Math.min(0.004, torque * 0.005));
    body.angle += dAngle;
  }

  collide(a, b) {
    if (a.fixed && b.fixed) return;
    if (a.shape === 'circle' && b.shape === 'circle') this.collideCircles(a, b);
    else if (a.shape === 'circle' && b.shape === 'box') this.collideCircleBox(a, b);
    else if (a.shape === 'box' && b.shape === 'circle') this.collideCircleBox(b, a);
    else this.collideBoxes(a, b);
  }

  collideCircles(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const min = a.r + b.r;
    if (dist >= min || dist === 0) return;
    const nx = dx / dist, ny = dy / dist;
    const overlap = min - dist;
    this.separate(a, b, nx, ny, overlap);
    const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      const e = -vn > 60 ? Math.min(a.restitution, b.restitution) : 0;
      const jimp = (-(1 + e) * vn) / (a.invMass + b.invMass);
      this.applyImpulse(a, -nx * jimp, -ny * jimp);
      this.applyImpulse(b, nx * jimp, ny * jimp);
      this.impact(a, b, -vn);
    }
  }

  collideCircleBox(c, box) {
    const local = bodyLocalPoint(box, c.x, c.y);
    const cx = Math.max(-box.w / 2, Math.min(box.w / 2, local.x));
    const cy = Math.max(-box.h / 2, Math.min(box.h / 2, local.y));
    const closest = bodyPoint(box, cx, cy);
    let dx = c.x - closest.x, dy = c.y - closest.y;
    let dist = Math.hypot(dx, dy);
    if (dist > c.r) return;
    if (dist === 0) { // centre inside the box: push out along the smallest axis
      const ox = box.w / 2 - Math.abs(local.x), oy = box.h / 2 - Math.abs(local.y);
      if (ox < oy) { dx = local.x >= 0 ? 1 : -1; dy = 0; }
      else { dx = 0; dy = local.y >= 0 ? 1 : -1; }
      const ca = Math.cos(box.angle), sa = Math.sin(box.angle);
      const rx = dx * ca - dy * sa, ry = dx * sa + dy * ca;
      dx = rx; dy = ry;
      dist = 0.0001;
    } else { dx /= dist; dy /= dist; }
    // (dx, dy) points from the box toward the circle. separate() and the
    // impulse below take the axis from the circle toward the box, so negate.
    const nx = -dx, ny = -dy;
    const overlap = c.r - dist;
    this.separate(c, box, nx, ny, overlap);
    const rvx = box.vx - c.vx, rvy = box.vy - c.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      const e = -vn > 60 ? Math.min(c.restitution, box.restitution) : 0;
      const jimp = (-(1 + e) * vn) / (c.invMass + box.invMass);
      this.applyImpulse(c, -nx * jimp, -ny * jimp);
      this.applyImpulse(box, nx * jimp, ny * jimp);
      this.impact(c, box, -vn);
    }
  }

  collideBoxes(a, b) {
    const axes = [];
    for (const body of [a, b]) {
      const c = Math.cos(body.angle), s = Math.sin(body.angle);
      axes.push({ x: c, y: s });
      axes.push({ x: -s, y: c });
    }
    let minOverlap = Infinity;
    let minAxis = null;
    for (const axis of axes) {
      const pa = this.projectBox(a, axis);
      const pb = this.projectBox(b, axis);
      const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
      if (overlap <= 0) return; // separating axis found
      if (overlap < minOverlap) { minOverlap = overlap; minAxis = axis; }
    }
    // orient the axis from a toward b
    let nx = minAxis.x, ny = minAxis.y;
    if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
    this.separate(a, b, nx, ny, minOverlap);
    const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      const e = -vn > 60 ? Math.min(a.restitution, b.restitution) : 0;
      const jimp = (-(1 + e) * vn) / (a.invMass + b.invMass);
      this.applyImpulse(a, -nx * jimp, -ny * jimp);
      this.applyImpulse(b, nx * jimp, ny * jimp);
      // friction along the tangent
      const tx = -ny, ty = nx;
      const vt = rvx * tx + rvy * ty;
      const mu = Math.min(a.friction, b.friction) * 0.4;
      const jt = Math.max(-mu * Math.abs(jimp), Math.min(mu * Math.abs(jimp), -vt / (a.invMass + b.invMass)));
      this.applyImpulse(a, -tx * jt, -ty * jt);
      this.applyImpulse(b, tx * jt, ty * jt);
      this.impact(a, b, -vn);
    }
  }

  projectBox(body, axis) {
    const c = Math.cos(body.angle), s = Math.sin(body.angle);
    const hw = body.w / 2, hh = body.h / 2;
    const corners = [
      { x: -hw, y: -hh }, { x: hw, y: -hh }, { x: hw, y: hh }, { x: -hw, y: hh },
    ];
    let min = Infinity, max = -Infinity;
    for (const p of corners) {
      const wx = body.x + p.x * c - p.y * s;
      const wy = body.y + p.x * s + p.y * c;
      const d = wx * axis.x + wy * axis.y;
      if (d < min) min = d;
      if (d > max) max = d;
    }
    return { min, max };
  }

  separate(a, b, nx, ny, overlap) {
    // A little slop: resting contact may sink half a pixel without being
    // shoved back every step, which stops resting stacks jittering.
    const push = Math.max(0, overlap - 0.5);
    if (push <= 0) return;
    const total = a.invMass + b.invMass;
    if (total === 0) return;
    const pushA = push * (a.invMass / total);
    const pushB = push * (b.invMass / total);
    a.x -= nx * pushA; a.y -= ny * pushA;
    b.x += nx * pushB; b.y += ny * pushB;
  }

  applyImpulse(body, ix, iy) {
    if (body.invMass === 0) return;
    body.vx += ix * body.invMass;
    body.vy += iy * body.invMass;
  }

  impact(a, b, speed) {
    if (speed > 240 && this.onImpact) {
      const louder = speed > 520 ? a : b;
      this.onImpact(louder, speed);
      if (speed > 620) {
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        this.burst(mx, my, '#cfe0ff', Math.min(10, Math.floor(speed / 90)), 130);
      }
    }
  }
}
