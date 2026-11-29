// main.js — GRAVITY LAB's game loop, HUD and level state. It wires the toolbar
// and the simulation controls, owns the world, checks each level's win
// condition, and shows the end-of-level screen with the score.

import { World, GRAVITY, makeJoint, bodyLocalPoint } from './physics.js';
import { TOOLS, spawnPart, partCost } from './parts.js';
import { levelDef, LEVEL_ORDER } from './levels.js';
import { drawWorld } from './render.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

class Game {
  constructor() {
    this.canvas = canvas;
    this.world = new World();
    this.audio = new AudioEngine();
    this.input = new Input(this);
    this.view = { ox: 0, oy: 0, zoom: 1 };
    this.tool = 'wood';
    this.levelId = 'free';
    this.level = null;
    this.running = false;
    this.slowMo = false;
    this.time = 0;
    this.fps = 0;
    this.score = 0;
    this.won = false;
    this.winHold = 0;
    this.jointsBroken = 0;
    this.partsUsed = 0;
    this.selected = null;
    this.dragPreview = null;
    this.toastTimer = null;
    this.lastFrame = performance.now();
    this.acc = 0;
    this.maxLoad = 0;
    this.levelStartAt = 0;
    this.elapsed = 0;
    this.world.onBreak = () => { this.jointsBroken++; this.audio.snap(); };
    this.world.onImpact = (body, speed) => this.audio.thud(speed);
    this.world.onExplode = () => this.audio.boom();
    this.buildToolbar();
    this.buildControls();
    this.loadLevel('free');
    requestAnimationFrame((t) => this.loop(t));
    // Debug / test hook: the playtest harness drives the real game through
    // this object (spawn, tools, level switching, win state). Screenshots
    // taken through it are still real renders of the running game.
    window.__gravityLab = this;
  }

  // ---- level lifecycle ----

  loadLevel(id) {
    this.levelId = id;
    const def = levelDef(id);
    this.level = {
      id, def, world: this.world, markers: [],
      targets: [], jointsBroken: 0,
      usedParts: () => this.partsUsed,
      won: false,
    };
    this.world = new World();
    this.level.world = this.world;
    this.world.onBreak = () => { this.jointsBroken++; this.audio.snap(); };
    this.world.onImpact = (body, speed) => this.audio.thud(speed);
    this.world.onExplode = () => this.audio.boom();
    this.jointsBroken = 0;
    this.partsUsed = 0;
    this.won = false;
    this.winHold = 0;
    this.score = 0;
    this.selected = null;
    this.elapsed = 0;
    this.levelStartAt = performance.now();
    this.setRunning(false);
    def.build(this.level);
    this.syncLevelTabs();
    document.getElementById('objective').innerHTML =
      `<b>${def.name} — ${def.title}</b><br>${def.objective}`;
    document.getElementById('result').style.display = 'none';
    this.toast(def.title + ' — build, then press PLAY');
  }

  resetLevel() {
    this.loadLevel(this.levelId);
  }

  clearParts() {
    for (const b of [...this.world.bodies]) {
      if (b.player && !b.fixed) this.world.removeBody(b);
    }
    this.partsUsed = 0;
    this.selected = null;
    this.toast('Cleared — fresh lab bench');
  }

  // ---- building ----

  budgetLeft() {
    const budget = this.level.def.budget;
    if (!isFinite(budget)) return Infinity;
    return Math.max(0, budget - this.partsUsed);
  }

  addPart(toolId, x, y, x2, y2) {
    const cost = partCost(toolId);
    if (this.budgetLeft() < cost) {
      this.toast('Budget used up — erase something or reset');
      this.audio.lose();
      return null;
    }
    const body = spawnPart(toolId, x, y, x2, y2);
    if (!body) return null;
    this.world.addBody(body);
    this.partsUsed += cost;
    this.audio.click();
    this.checkBudget();
    return body;
  }

  removePart(b) {
    this.world.removeBody(b);
    if (b.material === 'balloon') this.audio.pop();
    this.partsUsed = Math.max(0, this.partsUsed - 1);
    this.checkBudget();
  }

  checkBudget() {
    const left = this.budgetLeft();
    if (isFinite(this.level.def.budget) && left <= 3) {
      this.toast(`Budget: ${left} part${left === 1 ? '' : 's'} left`);
    }
  }

  // Join two bodies at two world points (pin / rope / spring).
  pinPoints(kind, a, wx1, wy1, b, wx2, wy2, opts) {
    const la = bodyLocalPoint(a, wx1, wy1);
    const lb = bodyLocalPoint(b, wx2, wy2);
    const joint = makeJoint(kind, a, b, la.x, la.y, lb.x, lb.y, opts);
    this.world.addJoint(joint);
    return joint;
  }

  rotateSelected(delta) {
    if (!this.selected) return;
    this.selected.angle += delta;
    this.selected.angVel = 0;
  }

  // ---- simulation controls ----

  setRunning(on) {
    this.running = on;
    document.getElementById('btnPlay').textContent = on ? '⏸ PAUSE' : '▶ PLAY';
    document.getElementById('btnPlay').classList.toggle('on', on);
  }

  togglePlay() { this.setRunning(!this.running); }

  toggleSlowMo() {
    this.slowMo = !this.slowMo;
    document.getElementById('btnSlow').classList.toggle('on', this.slowMo);
  }

  stepOnce() {
    this.setRunning(false);
    this.world.step(1 / 60);
    this.afterStep(1 / 60);
  }

  launch() {
    if (this.levelId !== 'vehicle') {
      this.toast('LAUNCH is for the CRASH TEST level');
      return;
    }
    this.setRunning(true);
    for (const b of this.world.bodies) {
      if (!b.player || b.fixed) continue;
      b.vx += 520;
      b.vy -= 130;
    }
    this.audio.noise(0.4, 0.3, 1200);
    this.toast('🚀 LAUNCHED!');
  }

  // ---- gravity ----

  setGravity(strength, dir) {
    const g = GRAVITY * strength;
    if (dir === 'zero' || strength === 0) { this.world.gravityX = 0; this.world.gravityY = 0; }
    else if (dir === 'up') { this.world.gravityX = 0; this.world.gravityY = -g; }
    else if (dir === 'left') { this.world.gravityX = -g; this.world.gravityY = 0; }
    else if (dir === 'right') { this.world.gravityX = g; this.world.gravityY = 0; }
    else { this.world.gravityX = 0; this.world.gravityY = g; }
    document.getElementById('gravityVal').textContent = strength.toFixed(2) + ' g';
  }

  // ---- UI ----

  buildToolbar() {
    const box = document.getElementById('tools');
    for (const t of TOOLS) {
      const btn = document.createElement('button');
      btn.className = 'tool' + (t.id === this.tool ? ' active' : '');
      btn.dataset.tool = t.id;
      btn.title = t.hint;
      btn.innerHTML = `<span class="swatch" style="background:${t.color}"></span>${t.name}<span class="key">${t.key}</span>`;
      btn.addEventListener('click', () => this.setTool(t.id));
      box.appendChild(btn);
    }
  }

  setTool(id) {
    this.tool = id;
    this.input.pinFirst = null;
    this.dragPreview = null;
    document.querySelectorAll('.tool').forEach((el) => {
      el.classList.toggle('active', el.dataset.tool === id);
    });
    const t = TOOLS.find((x) => x.id === id);
    if (t) this.toast(t.name + ' — ' + t.hint);
  }

  buildControls() {
    document.getElementById('btnPlay').addEventListener('click', () => this.togglePlay());
    document.getElementById('btnSlow').addEventListener('click', () => this.toggleSlowMo());
    document.getElementById('btnStep').addEventListener('click', () => this.stepOnce());
    document.getElementById('btnLaunch').addEventListener('click', () => this.launch());
    document.getElementById('btnReset').addEventListener('click', () => this.resetLevel());
    document.getElementById('btnClear').addEventListener('click', () => this.clearParts());
    document.getElementById('levelTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-level]');
      if (btn) this.loadLevel(btn.dataset.level);
    });
    const gs = document.getElementById('gravityStrength');
    const gd = document.getElementById('gravityDir');
    const applyGravity = () => {
      const active = gd.querySelector('.active');
      this.setGravity(parseFloat(gs.value), active ? active.dataset.dir : 'down');
    };
    gs.addEventListener('input', applyGravity);
    gd.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-dir]');
      if (!btn) return;
      gd.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      applyGravity();
    });
    const zr = document.getElementById('zoomRange');
    zr.addEventListener('input', () => {
      this.view.zoom = parseInt(zr.value, 10) / 100;
      this.syncZoomUI();
    });
    document.getElementById('btnRetry').addEventListener('click', () => this.resetLevel());
    document.getElementById('btnNext').addEventListener('click', () => {
      const i = LEVEL_ORDER.indexOf(this.levelId);
      this.loadLevel(LEVEL_ORDER[(i + 1) % LEVEL_ORDER.length]);
    });
    document.getElementById('btnFree').addEventListener('click', () => this.loadLevel('free'));
  }

  syncLevelTabs() {
    document.querySelectorAll('#levelTabs button').forEach((b) => {
      b.classList.toggle('active', b.dataset.level === this.levelId);
    });
  }

  syncZoomUI() {
    document.getElementById('zoomVal').textContent = Math.round(this.view.zoom * 100) + '%';
    document.getElementById('zoomRange').value = String(Math.round(this.view.zoom * 100));
  }

  toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { el.style.display = 'none'; }, 2600);
  }

  updateHUD() {
    const def = this.level.def;
    const budget = isFinite(def.budget) ? `Parts <b>${this.partsUsed}/${def.budget}</b>` : `Parts <b>${this.partsUsed}</b>`;
    let extra = '';
    if (this.levelId === 'tower' && this.level.heightMetres) {
      extra = `Height <b>${this.level.heightMetres().toFixed(1)} m</b>`;
    }
    if (this.levelId === 'vehicle' && this.level.targetsDown) {
      extra = `Targets down <b>${this.level.targetsDown()}/11</b>`;
    }
    const loadPct = Math.round(Math.min(1.4, this.maxLoad) * 100);
    document.getElementById('hud').innerHTML =
      `<span class="chip">${budget}</span>` +
      `<span class="chip">Load <b>${loadPct}%</b></span>` +
      `<span class="chip">FPS <b>${this.fps}</b></span>` +
      `<span class="chip">Time <b>${this.elapsed.toFixed(0)}s</b></span>` +
      `<span class="chip">Score <b>${this.score}</b></span>` +
      (extra ? `<span class="chip">${extra}</span>` : '');
  }

  showResult(won, title, text) {
    document.getElementById('resultTitle').textContent = title;
    document.getElementById('resultText').textContent = text;
    document.getElementById('resultScore').textContent = 'SCORE: ' + this.score;
    document.getElementById('resultDetail').textContent =
      `Parts used: ${this.partsUsed} · Joints broken: ${this.jointsBroken} · Time: ${this.elapsed.toFixed(1)}s`;
    document.getElementById('result').style.display = 'flex';
    if (won) this.audio.win(); else this.audio.lose();
  }

  // ---- loop ----

  afterStep(dt) {
    // bombs on a fuse
    for (const b of [...this.world.bodies]) {
      if (b.material === 'bomb' && typeof b.userData.fuse === 'number') {
        b.userData.fuse -= dt;
        if (b.userData.fuse <= 0) {
          const { x, y } = b;
          this.world.removeBody(b);
          this.world.explode(x, y, 230, 900);
        }
      }
    }
    // peak joint load for the HUD
    let peak = 0;
    for (const j of this.world.joints) {
      if (j.breakLoad !== Infinity) peak = Math.max(peak, j.load / j.breakLoad);
    }
    this.maxLoad = Math.max(this.maxLoad * 0.9, peak);
    // creak when something is heavily loaded
    if (peak > 0.75 && Math.random() < 0.12) this.audio.creak();
    // score
    if (this.level.score) this.score = this.level.score();
    // win check with a short hold so the moment reads on screen
    if (!this.won && this.level.winCheck && this.level.winCheck()) {
      this.winHold += dt;
      if (this.winHold > 0.6) {
        this.won = true;
        this.level.won = true;
        this.setRunning(false);
        const def = this.level.def;
        const msg = this.levelId === 'bridge'
          ? 'The ball reached the flag — your bridge held!'
          : this.levelId === 'tower'
            ? 'TOWER REACHED THE STAR — what a build!'
            : this.levelId === 'vehicle'
              ? 'Target tower smashed — 6+ blocks down!'
              : 'Done!';
        this.showResult(true, '★ ' + def.name + ' COMPLETE', msg);
      }
    } else {
      // decay slowly instead of resetting: a ball that bounces off the
      // flagpole or a tower that wobbles still counts if it spends most
      // of its time in the zone
      this.winHold = Math.max(0, this.winHold - dt * 0.5);
    }
  }

  loop(now) {
    const frameDt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.fps = Math.round(1 / Math.max(frameDt, 0.001));
    this.time += frameDt;
    if (this.running) {
      this.elapsed += frameDt;
      const step = (this.slowMo ? 1 / 120 : 1 / 60);
      this.acc += frameDt;
      let n = 0;
      while (this.acc >= step && n < 5) {
        this.world.step(step);
        this.afterStep(step);
        this.acc -= step;
        n++;
      }
      if (n === 5) this.acc = 0;
    }
    drawWorld(ctx, this, this.view);
    this.updateHUD();
    requestAnimationFrame((t) => this.loop(t));
  }
}

new Game();
