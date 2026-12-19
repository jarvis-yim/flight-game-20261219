// AERION SKYWARD art: everything is drawn procedurally on Canvas 2D.
// No images, no fonts, no network. Planes are layered polygons with
// gradients, glow and engine flame; the sky is a dawn gradient over a
// scrolling sea with parallax cloud banks and floating isles.

export const W = 1280;
export const H = 720;

function poly(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function ellipse(ctx, x, y, rx, ry, fill) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

// Deterministic pseudo-random from an integer, for scenery layout.
function hash(n) {
  let x = (n * 2654435761) >>> 0;
  x ^= x >> 13; x = (x * 1274126177) >>> 0; x ^= x >> 16;
  return (x >>> 0) / 4294967296;
}

export function drawSky(ctx, t, scroll, wave) {
  // Dawn gradient that deepens as waves climb.
  const deep = Math.min(1, (wave - 1) / 9);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, deep > 0.5 ? '#141b3d' : '#274a7c');
  g.addColorStop(0.45, deep > 0.5 ? '#3a2a5e' : '#4a7fb5');
  g.addColorStop(0.78, '#e8906a');
  g.addColorStop(1, '#f7c873');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Sun with halo, low on the horizon.
  const sunX = W * 0.78, sunY = H * 0.66;
  const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 260);
  halo.addColorStop(0, 'rgba(255,236,180,0.85)');
  halo.addColorStop(0.35, 'rgba(255,190,110,0.35)');
  halo.addColorStop(1, 'rgba(255,170,90,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 280, sunY - 280, 560, 560);
  ellipse(ctx, sunX, sunY, 52, 52, '#ffeec2');
  ellipse(ctx, sunX, sunY, 44, 44, '#fff7dd');

  // Stars fade in as the sky deepens.
  if (deep > 0.15) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 90; i++) {
      const sx = hash(i * 3 + 1) * W;
      const sy = hash(i * 3 + 2) * H * 0.5;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 1.7 + i));
      ctx.globalAlpha = deep * tw;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  // Far mountain ridge, slow parallax.
  drawRidge(ctx, scroll * 0.12, H * 0.72, 90, 'rgba(52,64,110,0.55)', 7);
  drawRidge(ctx, scroll * 0.25, H * 0.82, 70, 'rgba(38,50,92,0.75)', 13);

  // Sea at the bottom with moving light streaks.
  const sea = ctx.createLinearGradient(0, H * 0.86, 0, H);
  sea.addColorStop(0, '#2c5f8a');
  sea.addColorStop(1, '#173d63');
  ctx.fillStyle = sea;
  ctx.fillRect(0, H * 0.86, W, H * 0.14);
  ctx.fillStyle = 'rgba(255,214,150,0.5)';
  for (let i = 0; i < 46; i++) {
    const lane = i % 5;
    const sx = ((hash(i * 7 + 3) * W + scroll * (0.5 + lane * 0.22)) % (W + 120)) - 60;
    const sy = H * 0.875 + lane * 17 + hash(i) * 6;
    ctx.globalAlpha = 0.25 + 0.4 * hash(i * 11);
    ctx.fillRect(sx, sy, 26 + hash(i * 5) * 54, 3);
  }
  ctx.globalAlpha = 1;

  // Floating isles drifting past, mid parallax.
  for (let i = 0; i < 6; i++) {
    const speed = 26 + hash(i * 17) * 30;
    const ix = W + 160 - ((scroll * (speed / 60) + hash(i * 19) * (W + 400)) % (W + 400));
    const iy = 90 + hash(i * 23) * 380 + Math.sin(t * 0.5 + i * 2.1) * 7;
    drawIsle(ctx, ix, iy, 0.7 + hash(i * 29) * 0.9);
  }

  // Cloud banks: two layers, near layer faster and brighter.
  drawClouds(ctx, scroll * 0.55, 0.34, 150, 'rgba(255,226,200,0.5)');
  drawClouds(ctx, scroll * 1.15, 0.6, 230, 'rgba(255,244,228,0.72)');
}

function drawRidge(ctx, offset, baseY, amp, fill, seed) {
  ctx.beginPath();
  ctx.moveTo(-40, H);
  const step = 90;
  for (let x = -40; x <= W + step; x += step) {
    const idx = Math.floor((x + offset) / step);
    const frac = ((x + offset) % step) / step;
    const h1 = hash(idx * 31 + seed) * amp;
    const h2 = hash((idx + 1) * 31 + seed) * amp;
    ctx.lineTo(x, baseY - (h1 + (h2 - h1) * frac));
  }
  ctx.lineTo(W + 40, H);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawIsle(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  // Rock underside tapering to a point.
  poly(ctx, [[-70, 0], [70, 0], [34, 34], [6, 78], [-22, 40]], '#4a4668');
  poly(ctx, [[-70, 0], [0, 0], [6, 78], [-22, 40]], '#5b5780');
  // Grassy top.
  ellipse(ctx, 0, -2, 74, 15, '#3f8f6e');
  ellipse(ctx, -6, -6, 58, 11, '#54b184');
  // A lone pine and a tiny beacon.
  poly(ctx, [[-30, -34], [-18, -8], [-42, -8]], '#2c6e52');
  poly(ctx, [[-30, -46], [-20, -24], [-40, -24]], '#35855f');
  ctx.fillStyle = '#6b4a2f';
  ctx.fillRect(-32, -10, 4, 8);
  ctx.fillStyle = '#e8e2d2';
  ctx.fillRect(34, -26, 9, 22);
  ctx.fillStyle = '#c8452c';
  ctx.fillRect(32, -31, 13, 6);
  ctx.restore();
}

function drawClouds(ctx, offset, alpha, size, fill) {
  ctx.fillStyle = fill;
  for (let i = 0; i < 9; i++) {
    const speed = 1;
    const cx = W + size - (((offset * speed) + hash(i * 37 + size) * (W + size * 2)) % (W + size * 2));
    const cy = 40 + hash(i * 41 + size) * (H - 140);
    const s = size * (0.6 + hash(i * 43) * 0.8);
    ctx.globalAlpha = alpha * (0.7 + hash(i * 47) * 0.5);
    ellipse(ctx, cx, cy, s * 0.62, s * 0.16, fill);
    ellipse(ctx, cx - s * 0.34, cy + s * 0.05, s * 0.4, s * 0.12, fill);
    ellipse(ctx, cx + s * 0.36, cy + s * 0.04, s * 0.44, s * 0.13, fill);
    ellipse(ctx, cx + s * 0.05, cy - s * 0.09, s * 0.38, s * 0.14, fill);
  }
  ctx.globalAlpha = 1;
}

// ---- Craft. All drawn nose-up in local space, caller translates/rotates. ----

export function drawPlayer(ctx, p, t) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.bank * 0.35);
  const flash = p.invuln > 0 && Math.floor(t * 18) % 2 === 0;
  // Engine flame.
  const flame = 16 + Math.sin(t * 42) * 5 + Math.abs(p.vy) * 0.02;
  const fg = ctx.createLinearGradient(0, 20, 0, 20 + flame + 14);
  fg.addColorStop(0, 'rgba(255,240,190,0.95)');
  fg.addColorStop(0.4, 'rgba(255,160,60,0.85)');
  fg.addColorStop(1, 'rgba(255,90,40,0)');
  poly(ctx, [[-6, 20], [6, 20], [0, 20 + flame + 14]], fg);
  // Swept wings.
  poly(ctx, [[-8, 2], [-40, 24], [-42, 12], [-12, -8]], flash ? '#ffffff' : '#2e6fb8');
  poly(ctx, [[8, 2], [40, 24], [42, 12], [12, -8]], flash ? '#ffffff' : '#2e6fb8');
  poly(ctx, [[-40, 24], [-42, 12], [-30, 14], [-28, 24]], '#f2a541');
  poly(ctx, [[40, 24], [42, 12], [30, 14], [28, 24]], '#f2a541');
  // Tail fins.
  poly(ctx, [[-5, 16], [-18, 28], [-6, 28]], flash ? '#fff' : '#245a94');
  poly(ctx, [[5, 16], [18, 28], [6, 28]], flash ? '#fff' : '#245a94');
  // Fuselage.
  const body = ctx.createLinearGradient(-11, 0, 11, 0);
  body.addColorStop(0, flash ? '#ffffff' : '#9fc6e8');
  body.addColorStop(0.5, flash ? '#ffffff' : '#eaf4fd');
  body.addColorStop(1, flash ? '#ffffff' : '#7fb0da');
  poly(ctx, [[0, -34], [8, -14], [10, 14], [6, 26], [-6, 26], [-10, 14], [-8, -14]], body);
  // Canopy and nose stripe.
  ellipse(ctx, 0, -13, 5.5, 11, '#173a5e');
  ellipse(ctx, -1.5, -17, 2.2, 5, 'rgba(180,225,255,0.9)');
  poly(ctx, [[0, -34], [4, -22], [-4, -22]], '#f2a541');
  ctx.restore();

  if (p.shield > 0) {
    ctx.save();
    ctx.globalAlpha = 0.55 + Math.sin(t * 6) * 0.18;
    ctx.strokeStyle = '#6ee7ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha *= 0.35;
    ctx.fillStyle = '#6ee7ff';
    ctx.fill();
    ctx.restore();
  }
}

const ENEMY_STYLE = {
  dart:   { body: '#c8452c', wing: '#8f2f1e', accent: '#ffb03a' },
  weaver: { body: '#8e44ad', wing: '#65307c', accent: '#ff7ad9' },
  diver:  { body: '#d97b29', wing: '#9c5518', accent: '#ffe08a' },
  gunner: { body: '#546e7a', wing: '#37474f', accent: '#ff5252' },
  carrier:{ body: '#2e7d6b', wing: '#1d5447', accent: '#ffe082' },
};

export function drawEnemy(ctx, e, t) {
  const st = ENEMY_STYLE[e.kind] || ENEMY_STYLE.dart;
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.rotate(e.angle || 0);
  const s = e.kind === 'carrier' ? 1.45 : e.kind === 'gunner' ? 1.2 : 1;
  ctx.scale(s, s);
  const flash = e.flash > 0;
  // Nose-down craft: mirror of the player silhouette, meaner angles.
  poly(ctx, [[-7, -2], [-36, -20], [-38, -8], [-11, 8]], flash ? '#fff' : st.wing);
  poly(ctx, [[7, -2], [36, -20], [38, -8], [11, 8]], flash ? '#fff' : st.wing);
  poly(ctx, [[-36, -20], [-38, -8], [-27, -10], [-25, -20]], st.accent);
  poly(ctx, [[36, -20], [38, -8], [27, -10], [25, -20]], st.accent);
  const body = ctx.createLinearGradient(-10, 0, 10, 0);
  body.addColorStop(0, flash ? '#fff' : st.wing);
  body.addColorStop(0.5, flash ? '#fff' : st.body);
  body.addColorStop(1, flash ? '#fff' : st.wing);
  poly(ctx, [[0, 32], [8, 12], [9, -14], [5, -24], [-5, -24], [-9, -14], [-8, 12]], body);
  ellipse(ctx, 0, 10, 5, 9, '#1c1420');
  ellipse(ctx, 0, 13, 2.4, 4, st.accent);
  if (e.kind === 'gunner') {
    ctx.fillStyle = '#263238';
    ctx.fillRect(-22, 2, 6, 16);
    ctx.fillRect(16, 2, 6, 16);
  }
  if (e.kind === 'carrier') {
    ctx.strokeStyle = st.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -4, 11 + Math.sin(t * 5) * 2, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  // Mini health bar for tougher craft.
  if (e.maxHp > 3 && e.hp < e.maxHp) {
    const w = 52;
    ctx.fillStyle = 'rgba(10,14,24,0.65)';
    ctx.fillRect(e.x - w / 2, e.y - 40 * s, w, 6);
    ctx.fillStyle = '#ff7043';
    ctx.fillRect(e.x - w / 2 + 1, e.y - 40 * s + 1, (w - 2) * Math.max(0, e.hp / e.maxHp), 4);
  }
}

export function drawBoss(ctx, b, t) {
  ctx.save();
  ctx.translate(b.x, b.y);
  const flash = b.flash > 0;
  // Twin engine flames (it faces down, engines up).
  for (const ex of [-86, 86]) {
    const flame = 30 + Math.sin(t * 36 + ex) * 8;
    const fg = ctx.createLinearGradient(0, -52, 0, -52 - flame);
    fg.addColorStop(0, 'rgba(255,230,180,0.9)');
    fg.addColorStop(1, 'rgba(255,90,40,0)');
    poly(ctx, [[ex - 10, -52], [ex + 10, -52], [ex, -52 - flame]], fg);
  }
  // Great swept wing.
  poly(ctx, [[-30, -10], [-190, -64], [-196, -30], [-70, 26], [70, 26], [196, -30], [190, -64], [30, -10]],
    flash ? '#ffffff' : '#3d3a63');
  poly(ctx, [[-190, -64], [-196, -30], [-160, -34], [-156, -58]], '#c8452c');
  poly(ctx, [[190, -64], [196, -30], [160, -34], [156, -58]], '#c8452c');
  // Engine nacelles and gun pods.
  for (const ex of [-86, 86]) {
    ellipse(ctx, ex, -30, 20, 34, flash ? '#fff' : '#2c2a4a');
    ellipse(ctx, ex, 8, 13, 16, '#1c1a33');
    ctx.fillStyle = '#14121f';
    ctx.fillRect(ex - 4, 16, 8, 30);
  }
  // Armored hull.
  const hull = ctx.createLinearGradient(-46, 0, 46, 0);
  hull.addColorStop(0, flash ? '#fff' : '#4c4878');
  hull.addColorStop(0.5, flash ? '#fff' : '#6d68a3');
  hull.addColorStop(1, flash ? '#fff' : '#4c4878');
  poly(ctx, [[0, 74], [26, 40], [42, -18], [30, -58], [-30, -58], [-42, -18], [-26, 40]], hull);
  poly(ctx, [[0, 74], [14, 44], [-14, 44]], '#c8452c');
  // Core eye, pulsing; telegraphs radial bursts.
  const pulse = 15 + Math.sin(t * (b.telegraph > 0 ? 22 : 5)) * 3;
  const core = ctx.createRadialGradient(0, 6, 2, 0, 6, pulse + 12);
  core.addColorStop(0, '#fff3e0');
  core.addColorStop(0.45, b.telegraph > 0 ? '#ff1744' : '#ff7043');
  core.addColorStop(1, 'rgba(255,60,40,0)');
  ellipse(ctx, 0, 6, pulse + 12, pulse + 12, core);
  ellipse(ctx, 0, 6, pulse * 0.55, pulse * 0.55, '#fff8e1');
  ctx.restore();
}

export function drawPowerup(ctx, pu, t) {
  const bob = Math.sin(t * 4 + pu.seed) * 3;
  const colors = { weapon: '#ffb03a', shield: '#6ee7ff', bomb: '#ff5252', life: '#69f0ae' };
  const letters = { weapon: 'W', shield: 'S', bomb: 'B', life: '+' };
  ctx.save();
  ctx.translate(pu.x, pu.y + bob);
  ctx.rotate(Math.sin(t * 3 + pu.seed) * 0.18);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
  glow.addColorStop(0, colors[pu.kind] + 'cc');
  glow.addColorStop(1, colors[pu.kind] + '00');
  ellipse(ctx, 0, 0, 34, 34, glow);
  poly(ctx, [[0, -19], [17, 0], [0, 19], [-17, 0]], 'rgba(12,20,36,0.92)');
  ctx.strokeStyle = colors[pu.kind];
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -19); ctx.lineTo(17, 0); ctx.lineTo(0, 19); ctx.lineTo(-17, 0);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = colors[pu.kind];
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letters[pu.kind], 0, 1);
  ctx.restore();
}

export function drawBullet(ctx, b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);
  if (b.friendly) {
    const g = ctx.createLinearGradient(0, -13, 0, 13);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.4, '#ffe082');
    g.addColorStop(1, 'rgba(255,160,60,0)');
    poly(ctx, [[0, -14], [3.4, 4], [1.6, 13], [-1.6, 13], [-3.4, 4]], g);
  } else {
    ellipse(ctx, 0, 0, 6.5, 6.5, 'rgba(255,82,82,0.35)');
    ellipse(ctx, 0, 0, 3.6, 3.6, '#ff8a80');
    ellipse(ctx, 0, 0, 1.8, 1.8, '#ffffff');
  }
  ctx.restore();
}
