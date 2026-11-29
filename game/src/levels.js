// levels.js — the four playgrounds of GRAVITY LAB: three challenge levels with
// a goal to beat plus Free Play. Each level builds its own fixed terrain,
// states its objective, and knows how to tell when the player has won.

import { makeBody } from './physics.js';

export const LEVEL_ORDER = ['bridge', 'tower', 'vehicle', 'free'];

export const LEVELS = {
  bridge: {
    name: 'BRIDGE',
    title: 'Bridge the Gap',
    budget: 24,
    objective: 'Build a bridge across the gorge so the red ball can roll to the <b>flag</b>. Wood beams + pins hold best. Watch the joints: yellow means loaded, red means about to snap.',
    hint: 'Pin beam ends to the cliff edges and to each other. Triangles are strong.',
    build(level) {
      const W = level.world;
      // left cliff and right cliff, with a gorge between them
      W.addBody(makeBody({ shape: 'box', x: 170, y: 640, w: 340, h: 160, fixed: true, material: 'rock', color: '#4a5578', player: false }));
      W.addBody(makeBody({ shape: 'box', x: 1110, y: 640, w: 340, h: 160, fixed: true, material: 'rock', color: '#4a5578', player: false }));
      // the ball that must cross, and its flag. A fixed slope under the
      // ball gets it rolling to the right on its own; its low end meets the
      // bridge deck so the ball rolls straight on. The slope is steep
      // enough (0.10 rad) that the ball arrives with real speed, so a
      // slightly wavy player deck cannot stall it.
      W.addBody(makeBody({ shape: 'box', x: 200, y: 547, w: 280, h: 14, angle: 0.1, fixed: true, material: 'steel', color: '#5d6b8c', player: false }));
      const ball = makeBody({ shape: 'circle', x: 120, y: 520, r: 17, mass: 0.4, material: 'rubber', color: '#ff5b5b', restitution: 0.35, player: false, label: 'ball' });
      W.addBody(ball);
      // a thin fixed flagpole stops the ball right at the flag so the
      // win-hold can actually complete (a rolling ball otherwise passes
      // through the zone and off the right cliff)
      W.addBody(makeBody({ shape: 'box', x: 1130, y: 528, w: 8, h: 64, fixed: true, material: 'steel', color: '#8a94ad', player: false }));
      const flag = { x: 1130, y: 560, r: 42, kind: 'flag' };
      level.markers.push(flag);
      level.winTarget = ball;
      level.winCheck = () => Math.hypot(ball.x - flag.x, ball.y - (flag.y - 20)) < 58;
      level.score = () => {
        const used = level.usedParts();
        return Math.max(0, 1000 - used * 25) + (level.jointsBroken === 0 ? 200 : 0);
      };
    },
  },

  tower: {
    name: 'TOWER',
    title: 'Reach the Star',
    budget: 30,
    objective: 'Build a tower tall enough to touch the <b>golden star</b> at the top of the lab. Height is scored in metres — and the taller it gets, the harder the joints have to work.',
    hint: 'Wide base, light top. Steel bars low, wood beams high, balloons help lift.',
    build(level) {
      const W = level.world;
      W.addBody(makeBody({ shape: 'box', x: 640, y: 690, w: 1280, h: 60, fixed: true, material: 'rock', color: '#4a5578', player: false }));
      const star = { x: 640, y: 128, r: 40, kind: 'star' };
      level.markers.push(star);
      level.winCheck = () => {
        for (const b of W.bodies) {
          if (!b.player || b.fixed) continue;
          if (Math.hypot(b.x - star.x, b.y - star.y) < star.r + 26) return true;
        }
        return false;
      };
      level.score = () => {
        let top = 660;
        for (const b of W.bodies) {
          if (!b.player || b.fixed) continue;
          const ty = b.shape === 'circle' ? b.y - b.r : b.y - b.h / 2;
          if (ty < top) top = ty;
        }
        const metres = Math.max(0, (660 - top) / 100);
        return Math.round(metres * 160) + (level.won ? 500 : 0);
      };
      level.heightMetres = () => {
        let top = 660;
        for (const b of W.bodies) {
          if (!b.player || b.fixed) continue;
          const ty = b.shape === 'circle' ? b.y - b.r : b.y - b.h / 2;
          if (ty < top) top = ty;
        }
        return Math.max(0, (660 - top) / 100);
      };
    },
  },

  vehicle: {
    name: 'CRASH TEST',
    title: 'Smash the Tower',
    budget: 20,
    objective: 'Build a <b>wheeled vehicle</b> on the ramp, then hit <b>LAUNCH</b>. Smash the target tower: knock at least <b>6 blocks</b> out of place to win. Wheels roll, pins hold the chassis together.',
    hint: 'Two wheels + a wood chassis works. Pin the wheels to the chassis, not to the ramp.',
    build(level) {
      const W = level.world;
      // ground + launch ramp on the left
      W.addBody(makeBody({ shape: 'box', x: 640, y: 690, w: 1280, h: 60, fixed: true, material: 'rock', color: '#4a5578', player: false }));
      W.addBody(makeBody({ shape: 'box', x: 210, y: 600, w: 300, h: 26, angle: 0.42, fixed: true, material: 'steel', color: '#5d6b8c', player: false }));
      // target tower of crates on the right
      const targets = [];
      const baseX = 1010;
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 3 - Math.min(row, 1); col++) {
          const t = makeBody({
            shape: 'box', x: baseX + col * 48 - (row % 2) * 12, y: 636 - row * 48,
            w: 46, h: 46, mass: 1.5, material: 'target', color: row === 3 ? '#ffd75e' : '#e07a3c',
            restitution: 0.1, player: false, target: true,
            userData: { homeX: baseX + col * 48 - (row % 2) * 12, homeY: 636 - row * 48 },
          });
          W.addBody(t);
          targets.push(t);
        }
      }
      level.targets = targets;
      level.targetsDown = () => targets.filter((t) => {
        const dx = Math.abs(t.x - t.userData.homeX);
        const dy = Math.abs(t.y - t.userData.homeY);
        return dx > 55 || dy > 55 || Math.abs(t.angle) > 0.7;
      }).length;
      level.winCheck = () => level.targetsDown() >= 6;
      level.score = () => level.targetsDown() * 150 + (level.won ? 400 : 0);
    },
  },

  free: {
    name: 'FREE PLAY',
    title: 'Free Play',
    budget: Infinity,
    objective: 'No goal, no budget — just build. Stack a tower, string a rope bridge, float balloons, set off bombs. <b>Space</b> pauses the world so you can build in peace.',
    hint: 'Try it: pin a balloon to a crate and watch it lift off.',
    build(level) {
      const W = level.world;
      W.addBody(makeBody({ shape: 'box', x: 640, y: 690, w: 1280, h: 60, fixed: true, material: 'rock', color: '#4a5578', player: false }));
      W.addBody(makeBody({ shape: 'box', x: 80, y: 560, w: 120, h: 260, fixed: true, material: 'rock', color: '#4a5578', player: false }));
      W.addBody(makeBody({ shape: 'box', x: 1200, y: 560, w: 120, h: 260, fixed: true, material: 'rock', color: '#4a5578', player: false }));
      level.winCheck = () => false;
      level.score = () => level.usedParts() * 10;
    },
  },
};

export function levelDef(id) {
  return LEVELS[id] || LEVELS.free;
}
