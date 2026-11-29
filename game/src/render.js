// render.js — everything GRAVITY LAB draws on its canvas: the night-lab grid,
// textured materials, stress-coloured joints, motion trails, impact particles
// and the level markers (flag, star). All art is procedural: no images.

export function drawWorld(ctx, game, view) {
  const { width, height } = game.canvas;
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  drawBackground(ctx, width, height, game.time);
  ctx.translate(view.ox, view.oy);
  ctx.scale(view.zoom, view.zoom);

  // motion trails of fast bodies
  for (const b of game.world.bodies) {
    if (b.trail.length < 2) continue;
    ctx.strokeStyle = b.color + '55';
    ctx.lineWidth = Math.max(2, (b.r || b.h / 2) * 0.5);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(b.trail[0].x, b.trail[0].y);
    for (const p of b.trail) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }

  for (const b of game.world.bodies) drawBody(ctx, b, game.time);
  for (const j of game.world.joints) drawJoint(ctx, j);
  drawMarkers(ctx, game);
  drawParticles(ctx, game.world.particles);
  if (game.dragPreview) drawDragPreview(ctx, game.dragPreview);
  if (game.selected) drawSelection(ctx, game.selected);

  ctx.restore();
  drawVignette(ctx, width, height);
}

function drawBackground(ctx, w, h, time) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#0b1230');
  g.addColorStop(0.6, '#0d1738');
  g.addColorStop(1, '#101d42');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // lab grid
  ctx.strokeStyle = '#1c2c5e';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 50) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
  for (let y = 0; y <= h; y += 50) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
  ctx.stroke();
  // faint stars / dust in the lab night
  ctx.fillStyle = '#ffffff22';
  for (let i = 0; i < 40; i++) {
    const x = (i * 317) % w, y = (i * 211) % (h * 0.5);
    const tw = 0.5 + 0.5 * Math.sin(time * 0.7 + i);
    ctx.globalAlpha = 0.12 + 0.14 * tw;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
  // floor ruler
  ctx.fillStyle = '#5d72a8';
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  for (let m = 1; m < 13; m++) {
    const x = m * 100;
    ctx.fillRect(x, h - 8, 1, 8);
    ctx.fillText(m + 'm', x + 3, h - 12);
  }
}

function drawBody(ctx, b, time) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  // stress glow: the hotter a part's joints, the redder its rim
  const stress = Math.min(1.4, b.stress || 0);
  if (stress > 0.25) {
    ctx.shadowColor = stress > 0.8 ? '#ff2e2e' : stress > 0.5 ? '#ff9d2e' : '#ffd75e';
    ctx.shadowBlur = 8 + stress * 14;
  }
  if (b.shape === 'circle') drawCircleBody(ctx, b, time);
  else drawBoxBody(ctx, b, time);
  ctx.restore();
}

function drawCircleBody(ctx, b, time) {
  const r = b.r;
  if (b.material === 'balloon') {
    // balloon envelope + knot + string
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#ffb3e6');
    g.addColorStop(1, '#e83e9e');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.92, r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff88';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-r * 0.3, -r * 0.35, r * 0.3, r * 0.18, -0.6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#e8dcc0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, r);
    ctx.quadraticCurveTo(r * 0.3, r + 16, 0, r + 30);
    ctx.stroke();
    return;
  }
  if (b.material === 'bomb') {
    ctx.fillStyle = '#2b2f38';
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#4a5060'; ctx.lineWidth = 2; ctx.stroke();
    // sparking fuse
    const blink = 0.5 + 0.5 * Math.sin(time * 18);
    ctx.fillStyle = `rgba(255, ${Math.floor(140 + 100 * blink)}, 40, 1)`;
    ctx.beginPath(); ctx.arc(-r * 0.4, -r * 0.75, 3 + blink * 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#cfe0ff';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const fuse = b.userData.fuse;
    ctx.fillText(typeof fuse === 'number' ? fuse.toFixed(1) : '💣', 0, 1);
    return;
  }
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.15, 0, 0, r);
  if (b.material === 'wheel') {
    g.addColorStop(0, '#6a7080');
    g.addColorStop(0.7, '#3c3f4a');
    g.addColorStop(1, '#23252e');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#14161c'; ctx.lineWidth = 3; ctx.stroke();
    // hub + spokes
    ctx.strokeStyle = '#c8ccd8'; ctx.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (r - 3), Math.sin(a) * (r - 3));
      ctx.stroke();
    }
    ctx.fillStyle = '#ffd75e';
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
    return;
  }
  g.addColorStop(0, lighten(b.color, 0.55));
  g.addColorStop(1, b.color);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#00000055'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = '#ffffff44'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.62, -2.4, -0.9); ctx.stroke();
}

function drawBoxBody(ctx, b, time) {
  const w = b.w, h = b.h;
  if (b.material === 'rock') {
    ctx.fillStyle = b.color;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#ffffff10';
    for (let i = 0; i < Math.floor(w / 46); i++) {
      ctx.fillRect(-w / 2 + 12 + i * 46, -h / 2 + 8 + (i % 2) * 14, 22, 10);
    }
    ctx.fillStyle = '#7ddb8a';
    ctx.fillRect(-w / 2, -h / 2, w, 6);
    return;
  }
  if (b.material === 'steel') {
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, '#c3cede');
    g.addColorStop(0.5, '#9aa7bd');
    g.addColorStop(1, '#6d7a92');
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#ffffff30';
    ctx.fillRect(-w / 2, -h / 2, w, 2);
    // rivets
    ctx.fillStyle = '#3c465c';
    const n = Math.max(2, Math.floor(w / 34));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + ((i + 0.5) / n) * w;
      ctx.beginPath(); ctx.arc(x, 0, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#00000055'; ctx.lineWidth = 1.5;
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    return;
  }
  // wood / crate / target
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, lighten(b.color, 0.35));
  g.addColorStop(1, b.color);
  ctx.fillStyle = g;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = '#00000044'; ctx.lineWidth = 1.5;
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  // grain lines along the length
  ctx.strokeStyle = '#00000026';
  ctx.lineWidth = 1;
  const lines = Math.max(1, Math.floor(h / 7));
  for (let i = 0; i < lines; i++) {
    const y = -h / 2 + ((i + 0.5) / lines) * h;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 4, y);
    ctx.lineTo(w / 2 - 4, y + (i % 2 ? 1.5 : -1.5));
    ctx.stroke();
  }
  if (b.material === 'target' || b.label === 'crate') {
    // cross planks on crates / target blocks
    ctx.strokeStyle = '#00000038'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 3, -h / 2 + 3); ctx.lineTo(w / 2 - 3, h / 2 - 3);
    ctx.moveTo(w / 2 - 3, -h / 2 + 3); ctx.lineTo(-w / 2 + 3, h / 2 - 3);
    ctx.stroke();
  }
  if (b.target) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('◎', 0, 1);
  }
}

function drawJoint(ctx, j) {
  const a = j.a, b = j.b;
  const pa = { x: a.x + j.ax * Math.cos(a.angle) - j.ay * Math.sin(a.angle), y: a.y + j.ax * Math.sin(a.angle) + j.ay * Math.cos(a.angle) };
  const pb = { x: b.x + j.bx * Math.cos(b.angle) - j.by * Math.sin(b.angle), y: b.y + j.bx * Math.sin(b.angle) + j.by * Math.cos(b.angle) };
  const ratio = j.breakLoad === Infinity ? 0 : Math.min(1.4, j.load / j.breakLoad);
  const color = ratio > 0.8 ? '#ff2e2e' : ratio > 0.5 ? '#ff9d2e' : ratio > 0.25 ? '#ffd75e' : '#7dff9e';
  ctx.save();
  if (j.kind === 'spring') {
    ctx.strokeStyle = '#7dff9e';
    ctx.lineWidth = 3;
    const coils = 8;
    ctx.beginPath();
    for (let i = 0; i <= coils * 2; i++) {
      const t = i / (coils * 2);
      const x = pa.x + (pb.x - pa.x) * t;
      const y = pa.y + (pb.y - pa.y) * t;
      const off = (i % 2 === 0 ? -1 : 1) * 7 * Math.sin(t * Math.PI);
      const nx = -(pb.y - pa.y), ny = pb.x - pa.x;
      const nl = Math.hypot(nx, ny) || 1;
      const px = x + (nx / nl) * off, py = y + (ny / nl) * off;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  } else if (j.kind === 'rope') {
    ctx.strokeStyle = '#e8dcc0';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    const mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2 + Math.max(0, Math.hypot(pb.x - pa.x, pb.y - pa.y) * 0.04);
    ctx.moveTo(pa.x, pa.y);
    ctx.quadraticCurveTo(mx, my, pb.x, pb.y);
    ctx.stroke();
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = ratio > 0.5 ? 5 : 3.5;
    if (ratio > 0.8) ctx.shadowColor = '#ff2e2e', ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }
  // joint nodes
  for (const p of [pa, pb]) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#00000088'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  ctx.restore();
}

function drawMarkers(ctx, game) {
  for (const m of game.level.markers) {
    if (m.kind === 'flag') {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.strokeStyle = '#cfe0ff'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -64); ctx.stroke();
      const wave = Math.sin(game.time * 4) * 4;
      ctx.fillStyle = '#7dff9e';
      ctx.beginPath();
      ctx.moveTo(0, -64);
      ctx.quadraticCurveTo(22, -60 + wave, 42, -56 + wave);
      ctx.lineTo(42, -38 + wave);
      ctx.quadraticCurveTo(22, -42 + wave, 0, -46);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd75e';
      ctx.beginPath(); ctx.arc(0, -66, 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (m.kind === 'star') {
      ctx.save();
      ctx.translate(m.x, m.y);
      const pulse = 1 + 0.12 * Math.sin(game.time * 3);
      ctx.scale(pulse, pulse);
      ctx.shadowColor = '#ffd75e'; ctx.shadowBlur = 26;
      ctx.fillStyle = '#ffd75e';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 34 : 15;
        const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#201600';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('★', 0, 1);
      ctx.restore();
    }
  }
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawDragPreview(ctx, preview) {
  ctx.save();
  ctx.globalAlpha = 0.75;
  ctx.strokeStyle = '#ffd75e';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  if (preview.kind === 'beam') {
    ctx.beginPath();
    ctx.moveTo(preview.x1, preview.y1);
    ctx.lineTo(preview.x2, preview.y2);
    ctx.stroke();
  } else if (preview.kind === 'link') {
    ctx.beginPath();
    ctx.moveTo(preview.x1, preview.y1);
    ctx.lineTo(preview.x2, preview.y2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(preview.x1, preview.y1, 20, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSelection(ctx, b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  ctx.strokeStyle = '#ffd75e';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  if (b.shape === 'circle') {
    ctx.beginPath(); ctx.arc(0, 0, b.r + 7, 0, Math.PI * 2); ctx.stroke();
  } else {
    ctx.strokeRect(-b.w / 2 - 7, -b.h / 2 - 7, b.w + 14, b.h + 14);
  }
  ctx.restore();
}

function drawVignette(ctx, w, h) {
  const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, h * 0.95);
  g.addColorStop(0, '#00000000');
  g.addColorStop(1, '#00000055');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function lighten(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) + 255 * amt);
  const g = Math.min(255, ((n >> 8) & 255) + 255 * amt);
  const b = Math.min(255, (n & 255) + 255 * amt);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
