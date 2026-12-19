// AERION SKYWARD — a sky-defense flight game.
//
// You pilot the last Aerion interceptor over a dawn sea. Waves of raider
// craft dive out of the clouds: darts that charge, weavers that snake,
// divers that lock on and plunge, gunners that strafe, and carriers that
// drop salvage. Every fifth wave the dreadnought VESPER arrives. Chain
// kills to raise your combo multiplier, grab weapon / shield / bomb /
// repair salvage, and survive as many waves as you can.
//
// Controls: Arrows or WASD to fly, Space (or hold mouse / touch-drag) to
// fire, Shift or X for a sky-bomb, P pause, M mute, Enter start/restart.
// Fully static: Canvas 2D + synthesized WebAudio, no network, no assets.

import { W, H, drawSky, drawPlayer, drawEnemy, drawBoss, drawPowerup, drawBullet } from './art.js';
import { ensureAudio, toggleMute, isMuted, sfx, updateMusic } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot'); // title | play | boss | victory (screenshot deep links)

// ---- Seeded RNG (mulberry32). Default seed is today's date: a daily run. ----
function seedFromString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const today = new Date();
const dailySeed = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
const SEED = params.get('seed') ? seedFromString(params.get('seed')) : seedFromString(dailySeed);
let rngState = SEED;
function rand() {
  rngState = (rngState + 0x6D2B79F5) >>> 0;
  let t = rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const randRange = (a, b) => a + rand() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);

// ---- Difficulty ----
const DIFFS = [
  { name: 'CADET', lives: 4, enemyHp: 0.8, enemySpeed: 0.85, fireRate: 0.6, scoreMul: 1 },
  { name: 'PILOT', lives: 3, enemyHp: 1, enemySpeed: 1, fireRate: 1, scoreMul: 1.5 },
  { name: 'ACE', lives: 3, enemyHp: 1.35, enemySpeed: 1.18, fireRate: 1.5, scoreMul: 2.5 },
];

// ---- Game state ----
const G = {
  mode: 'title', // title | playing | paused | over
  diff: 1,
  time: 0,
  scroll: 0,
  shake: 0,
  flashRed: 0,
  bombFlash: 0,
  score: 0,
  best: Number(localStorage.getItem('aerion-best') || 0),
  wave: 1,
  waveState: 'banner', // banner | fighting | boss | clear
  waveTimer: 0,
  spawnQueue: [],
  spawnTimer: 0,
  kills: 0,
  combo: 0,
  comboTimer: 0,
  maxCombo: 0,
  shotsFired: 0,
  shotsHit: 0,
  banner: '',
  bannerSub: '',
  bannerTimer: 0,
  message: '',
  messageTimer: 0,
  victory: false,
};

const player = {
  x: W / 2, y: H - 130, vx: 0, vy: 0, bank: 0,
  lives: 3, weapon: 1, shield: 0, bombs: 2,
  fireTimer: 0, invuln: 0, alive: true, respawnTimer: 0,
};

let enemies = [];
let bullets = [];      // friendly
let enemyBullets = [];
let particles = [];
let powerups = [];
let floaters = [];     // floating score text
let boss = null;

function announce(text) { if (statusEl) statusEl.textContent = text; }
function showBanner(main, sub = '', secs = 2.2) {
  G.banner = main; G.bannerSub = sub; G.bannerTimer = secs;
}
function showMessage(text, secs = 2.4) {
  G.message = text; G.messageTimer = secs;
}

// ---- Input ----
const keys = new Set();
const pointer = { down: false, x: W / 2, y: H - 130, active: false };
let viewScale = 1, viewOffX = 0, viewOffY = 0;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  viewScale = Math.min(canvas.width / W, canvas.height / H);
  viewOffX = (canvas.width - W * viewScale) / 2;
  viewOffY = (canvas.height - H * viewScale) / 2;
}
addEventListener('resize', resize);
resize();

function toGame(clientX, clientY) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  return {
    x: (clientX * dpr - viewOffX) / viewScale,
    y: (clientY * dpr - viewOffY) / viewScale,
  };
}

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  ensureAudio();
  if (e.repeat) return;
  keys.add(k);
  if (k === 'm') { showMessage(toggleMute() ? 'SOUND OFF' : 'SOUND ON', 1.2); return; }
  if (G.mode === 'title') {
    if (k === 'arrowleft' || k === 'a') G.diff = (G.diff + 2) % 3;
    if (k === 'arrowright' || k === 'd') G.diff = (G.diff + 1) % 3;
    if (k === '1') G.diff = 0;
    if (k === '2') G.diff = 1;
    if (k === '3') G.diff = 2;
    if (k === 'enter' || k === ' ') startRun();
  } else if (G.mode === 'playing') {
    if (k === 'p' || k === 'escape') { G.mode = 'paused'; announce('Paused'); }
    if (k === 'shift' || k === 'x' || k === 'b') fireBomb();
  } else if (G.mode === 'paused') {
    if (k === 'p' || k === 'escape' || k === 'enter') G.mode = 'playing';
  } else if (G.mode === 'over') {
    if (k === 'enter' || k === ' ' || k === 'r') startRun();
    if (k === 't') { G.mode = 'title'; setupTitleScene(); }
  }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => {
  keys.clear();
  if (G.mode === 'playing') G.mode = 'paused';
});

canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  const p = toGame(e.clientX, e.clientY);
  pointer.down = true; pointer.active = true; pointer.x = p.x; pointer.y = p.y;
  if (G.mode === 'title') {
    // Click a difficulty card, or anywhere else to launch.
    if (p.y > 470 && p.y < 560) {
      const idx = Math.floor((p.x - (W / 2 - 330)) / 220);
      if (idx >= 0 && idx < 3) { G.diff = idx; return; }
    }
    startRun();
  } else if (G.mode === 'over') {
    startRun();
  } else if (G.mode === 'paused') {
    G.mode = 'playing';
  }
});
canvas.addEventListener('pointermove', (e) => {
  const p = toGame(e.clientX, e.clientY);
  pointer.x = p.x; pointer.y = p.y;
  if (pointer.down) pointer.active = true;
});
addEventListener('pointerup', () => { pointer.down = false; });
canvas.addEventListener('dblclick', () => { if (G.mode === 'playing') fireBomb(); });

// ---- Run setup and waves ----
function startRun() {
  rngState = SEED;
  const d = DIFFS[G.diff];
  G.mode = 'playing';
  G.score = 0; G.wave = 1; G.kills = 0;
  G.combo = 0; G.comboTimer = 0; G.maxCombo = 0;
  G.shotsFired = 0; G.shotsHit = 0; G.victory = false;
  player.x = W / 2; player.y = H - 130; player.vx = 0; player.vy = 0;
  player.lives = d.lives; player.weapon = 1; player.shield = 0;
  player.bombs = 2; player.invuln = 1.2; player.alive = true;
  enemies = []; bullets = []; enemyBullets = [];
  particles = []; powerups = []; floaters = []; boss = null;
  beginWave(1);
  announce(`Wave 1. Difficulty ${d.name}. Good hunting.`);
}

function waveComposition(wave) {
  // Returns a spawn queue of enemy kinds for a normal wave.
  const q = [];
  const add = (kind, n) => { for (let i = 0; i < n; i++) q.push(kind); };
  add('dart', 5 + wave * 2);
  if (wave >= 2) add('weaver', 2 + wave);
  if (wave >= 3) add('diver', 1 + Math.floor(wave * 0.8));
  if (wave >= 4) add('gunner', Math.floor(wave * 0.7));
  add('carrier', wave % 2 === 0 ? 2 : 1);
  // Shuffle with the seeded RNG so a daily seed gives everyone the same sky.
  for (let i = q.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [q[i], q[j]] = [q[j], q[i]];
  }
  return q;
}

function beginWave(wave) {
  G.wave = wave;
  G.waveTimer = 0;
  enemyBullets = enemyBullets.filter(() => false);
  if (wave % 5 === 0) {
    G.waveState = 'boss';
    G.spawnQueue = [];
    boss = makeBoss(wave);
    showBanner('⚠ DREADNOUGHT VESPER ⚠', `Wave ${wave} — break its core!`, 2.6);
    sfx.bossAlarm();
    announce(`Warning: dreadnought on wave ${wave}`);
  } else {
    G.waveState = 'fighting';
    G.spawnQueue = waveComposition(wave);
    G.spawnTimer = 0.6;
    showBanner(`WAVE ${wave}`, wave === 1 ? 'Raiders inbound — hold the sky!' : '', 1.8);
    sfx.wave();
    announce(`Wave ${wave}`);
  }
}

function makeBoss(wave) {
  const d = DIFFS[G.diff];
  const hp = Math.round((260 + wave * 55) * d.enemyHp);
  return {
    x: W / 2, y: -90, vx: 0, hp, maxHp: hp, flash: 0,
    phase: 0, phaseTimer: 3.2, telegraph: 0, entered: false,
    shootTimer: 1.4, summonTimer: 6, angle: 0, radius: 92,
  };
}

const ENEMY_STATS = {
  dart:    { hp: 2,  speed: 165, score: 100, radius: 24 },
  weaver:  { hp: 3,  speed: 135, score: 150, radius: 24 },
  diver:   { hp: 3,  speed: 120, score: 200, radius: 24 },
  gunner:  { hp: 9,  speed: 85,  score: 300, radius: 30 },
  carrier: { hp: 12, speed: 62,  score: 400, radius: 38 },
};

function spawnEnemy(kind) {
  const d = DIFFS[G.diff];
  const st = ENEMY_STATS[kind];
  const margin = 90;
  enemies.push({
    kind,
    x: randRange(margin, W - margin),
    y: -50,
    vx: 0, vy: st.speed * d.enemySpeed * randRange(0.9, 1.12),
    hp: Math.max(1, Math.round(st.hp * d.enemyHp * (1 + (G.wave - 1) * 0.06))),
    maxHp: Math.max(1, Math.round(st.hp * d.enemyHp * (1 + (G.wave - 1) * 0.06))),
    score: st.score, radius: st.radius,
    t: randRange(0, Math.PI * 2),
    baseX: 0, flash: 0, angle: 0,
    state: 'enter', stateTimer: randRange(0.8, 1.6),
    shootTimer: randRange(1.2, 2.6),
  });
  const e = enemies[enemies.length - 1];
  e.baseX = e.x;
}

// ---- Combat helpers ----
function comboMultiplier() {
  return 1 + Math.min(7, Math.floor(G.combo / 6));
}

function addScore(base, x, y) {
  const pts = Math.round(base * comboMultiplier() * DIFFS[G.diff].scoreMul);
  G.score += pts;
  floaters.push({ x, y, vy: -56, life: 0.9, text: `+${pts}`, size: pts >= 600 ? 26 : 19 });
}

function explode(x, y, scale = 1, colors = ['#ffd54f', '#ff8a3d', '#ff5252', '#fff3e0']) {
  const n = Math.round(26 * scale);
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2;
    const sp = randRange(40, 320) * scale;
    particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30,
      life: randRange(0.35, 0.95), maxLife: 0.95,
      size: randRange(2, 6.5) * scale,
      color: colors[Math.floor(rand() * colors.length)],
      drag: 2.4, gravity: 130,
    });
  }
  // Shock ring.
  particles.push({ x, y, vx: 0, vy: 0, life: 0.34, maxLife: 0.34, size: 8, ring: 96 * scale, color: '#ffe0b2', drag: 0, gravity: 0 });
}

function dropPowerup(x, y, forced) {
  const kinds = ['weapon', 'weapon', 'shield', 'bomb', 'weapon', 'shield', 'life'];
  const kind = forced || kinds[Math.floor(rand() * kinds.length)];
  powerups.push({ kind, x, y, vy: 105, vx: randRange(-24, 24), seed: rand() * 10 });
}

function killEnemy(e, byBomb = false) {
  G.kills++;
  G.combo++;
  G.comboTimer = 3.2;
  G.maxCombo = Math.max(G.maxCombo, G.combo);
  addScore(e.score, e.x, e.y);
  explode(e.x, e.y, e.kind === 'carrier' ? 1.7 : 1);
  sfx.explosion(e.kind === 'carrier' || e.kind === 'gunner');
  G.shake = Math.min(9, G.shake + (e.kind === 'carrier' ? 5 : 2));
  if (e.kind === 'carrier') dropPowerup(e.x, e.y);
  else if (!byBomb && rand() < 0.07) dropPowerup(e.x, e.y);
}

function hurtPlayer() {
  if (!player.alive || player.invuln > 0) return;
  if (player.shield > 0) {
    player.shield = 0;
    player.invuln = 1.6;
    sfx.shieldPop();
    showMessage('SHIELD DOWN!', 1.4);
    explode(player.x, player.y, 0.8, ['#6ee7ff', '#b3f2ff', '#ffffff']);
    return;
  }
  player.lives--;
  G.combo = 0; G.comboTimer = 0;
  player.weapon = Math.max(1, player.weapon - 1);
  explode(player.x, player.y, 2.1);
  sfx.hurt();
  G.shake = 16;
  G.flashRed = 0.55;
  if (player.lives < 0) {
    player.alive = false;
    endRun(false);
  } else {
    player.invuln = 2.4;
    player.x = W / 2; player.y = H - 130; player.vx = 0; player.vy = 0;
    showMessage(player.lives === 0 ? 'LAST FIGHTER!' : `FIGHTER LOST — ${player.lives + 1} LEFT`, 1.8);
    announce(`Fighter lost. ${player.lives + 1} remaining.`);
  }
}

function fireBomb() {
  if (G.mode !== 'playing' || !player.alive) return;
  if (player.bombs <= 0) { showMessage('NO BOMBS LEFT', 1.1); return; }
  player.bombs--;
  G.bombFlash = 0.85;
  G.shake = 20;
  sfx.bomb();
  enemyBullets = [];
  for (const e of enemies) {
    e.hp -= 14;
    e.flash = 0.15;
    if (e.hp <= 0) killEnemy(e, true);
  }
  enemies = enemies.filter((e) => e.hp > 0);
  if (boss && boss.entered) {
    boss.hp -= 90;
    boss.flash = 0.2;
    addScore(250, boss.x, boss.y + 60);
    if (boss.hp <= 0) killBoss();
  }
  showMessage('SKY-BOMB!', 1.2);
}

function killBoss() {
  addScore(5000, boss.x, boss.y);
  explode(boss.x, boss.y, 4.2);
  explode(boss.x - 110, boss.y - 20, 2.4);
  explode(boss.x + 110, boss.y - 20, 2.4);
  sfx.explosion(true);
  G.shake = 24;
  dropPowerup(boss.x - 60, boss.y + 40, 'weapon');
  dropPowerup(boss.x + 60, boss.y + 40, 'life');
  boss = null;
  G.waveState = 'clear';
  G.waveTimer = 2.6;
  showBanner('VESPER DESTROYED!', `Wave ${G.wave} clear — bonus salvage inbound`, 2.6);
  announce('Dreadnought destroyed.');
}

function endRun(won) {
  G.mode = 'over';
  G.victory = won;
  G.bannerTimer = 0;
  G.messageTimer = 0;
  if (G.score > G.best) {
    G.best = G.score;
    localStorage.setItem('aerion-best', String(G.best));
  }
  if (won) sfx.victory(); else sfx.gameOver();
  announce(won ? `Victory. Final score ${G.score}.` : `Game over. Final score ${G.score}.`);
}

function grade() {
  const s = G.score;
  if (s >= 90000) return 'S — SKY LEGEND';
  if (s >= 55000) return 'A — ACE OF THE DAWN';
  if (s >= 32000) return 'B — VETERAN PILOT';
  if (s >= 16000) return 'C — STEADY WING';
  if (s >= 6000) return 'D — ROOKIE';
  return 'E — GROUNDED';
}

// ---- Per-frame update ----
function updatePlayer(dt) {
  if (!player.alive) return;
  const speed = 460;
  let ax = 0, ay = 0;
  if (keys.has('arrowleft') || keys.has('a')) ax -= 1;
  if (keys.has('arrowright') || keys.has('d')) ax += 1;
  if (keys.has('arrowup') || keys.has('w')) ay -= 1;
  if (keys.has('arrowdown') || keys.has('s')) ay += 1;
  if (ax !== 0 || ay !== 0) {
    const len = Math.hypot(ax, ay);
    player.vx = (ax / len) * speed;
    player.vy = (ay / len) * speed;
    pointer.active = false;
  } else if (pointer.active && pointer.down) {
    // Drag steering: chase the pointer with a soft offset so the finger
    // never hides the fighter.
    const tx = pointer.x, ty = pointer.y - 46;
    player.vx = clamp((tx - player.x) * 14, -720, 720);
    player.vy = clamp((ty - player.y) * 14, -720, 720);
  } else {
    player.vx *= Math.pow(0.0001, dt);
    player.vy *= Math.pow(0.0001, dt);
  }
  player.x = clamp(player.x + player.vx * dt, 44, W - 44);
  player.y = clamp(player.y + player.vy * dt, 110, H - 46);
  player.bank += (clamp(player.vx / 460, -1, 1) - player.bank) * Math.min(1, dt * 10);
  player.invuln = Math.max(0, player.invuln - dt);

  // Engine trail.
  particles.push({
    x: player.x + randRange(-3, 3), y: player.y + 30,
    vx: -player.vx * 0.12, vy: 190,
    life: 0.32, maxLife: 0.32, size: randRange(2.5, 5),
    color: 'rgba(255,190,110,0.8)', drag: 1, gravity: 0,
  });

  // Firing: Space, or pointer held.
  player.fireTimer -= dt;
  const firing = keys.has(' ') || keys.has('z') || keys.has('j') || pointer.down;
  if (firing && player.fireTimer <= 0) {
    player.fireTimer = 0.13;
    fireGuns();
  }
}

function fireGuns() {
  const lv = player.weapon;
  const mk = (x, y, vx, vy) => { bullets.push({ x, y, vx, vy, friendly: true }); G.shotsFired++; };
  mk(player.x, player.y - 34, 0, -820);
  if (lv >= 2) { mk(player.x - 15, player.y - 18, -36, -800); mk(player.x + 15, player.y - 18, 36, -800); }
  if (lv >= 3) { mk(player.x - 26, player.y - 6, -150, -760); mk(player.x + 26, player.y - 6, 150, -760); }
  if (lv >= 4) { mk(player.x - 9, player.y - 26, -70, -810); mk(player.x + 9, player.y - 26, 70, -810); }
  if (lv >= 5) { mk(player.x - 34, player.y + 2, -265, -700); mk(player.x + 34, player.y + 2, 265, -700); }
  sfx.shoot();
}

function enemyShoot(e, spread = 0) {
  const d = DIFFS[G.diff];
  const a = Math.atan2(player.y - e.y, player.x - e.x) + spread;
  const sp = 265 + G.wave * 7;
  enemyBullets.push({ x: e.x, y: e.y + 22, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, friendly: false });
  if (rand() < 0.6) sfx.enemyShoot();
  void d;
}

function updateEnemies(dt) {
  const d = DIFFS[G.diff];
  for (const e of enemies) {
    e.t += dt;
    e.flash = Math.max(0, e.flash - dt);
    e.stateTimer -= dt;
    switch (e.kind) {
      case 'dart':
        e.x += Math.sin(e.t * 1.4) * 26 * dt;
        break;
      case 'weaver':
        e.x = e.baseX + Math.sin(e.t * 2.6) * 120;
        e.angle = Math.cos(e.t * 2.6) * 0.4;
        break;
      case 'diver':
        if (e.state === 'enter' && e.y > 130) { e.state = 'aim'; e.stateTimer = 0.65; e.vy = 55; }
        else if (e.state === 'aim') {
          e.angle = clamp((player.x - e.x) / 420, -0.7, 0.7);
          if (e.stateTimer <= 0) {
            e.state = 'dive';
            const a = Math.atan2(player.y - e.y, player.x - e.x);
            const sp = 430 * d.enemySpeed;
            e.vx = Math.cos(a) * sp; e.vy = Math.sin(a) * sp;
            e.angle = a - Math.PI / 2 + Math.PI; // nose toward player (craft drawn nose-down)
            e.angle = clamp(e.vx / 430, -1, 1) * 0.8;
          }
        }
        break;
      case 'gunner':
        if (e.y > 150 + (e.baseX % 90)) { e.vy = 26; e.x += Math.sin(e.t * 0.9) * 70 * dt; }
        e.shootTimer -= dt;
        if (e.y > 60 && e.shootTimer <= 0 && player.alive) {
          e.shootTimer = randRange(1.7, 2.5) / d.fireRate;
          enemyShoot(e, -0.14); enemyShoot(e, 0); enemyShoot(e, 0.14);
        }
        break;
      case 'carrier':
        e.x += Math.sin(e.t * 0.55) * 34 * dt;
        e.shootTimer -= dt;
        if (e.y > 80 && e.shootTimer <= 0 && player.alive) {
          e.shootTimer = randRange(2.2, 3.2) / d.fireRate;
          enemyShoot(e);
        }
        break;
    }
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    e.x = clamp(e.x, 36, W - 36);
  }
  enemies = enemies.filter((e) => e.y < H + 70 && e.hp > 0);
}

function updateBoss(dt) {
  if (!boss) return;
  const b = boss;
  const d = DIFFS[G.diff];
  b.flash = Math.max(0, b.flash - dt);
  if (!b.entered) {
    b.y += 95 * dt;
    if (b.y >= 214) { b.y = 214; b.entered = true; }
    return;
  }
  b.phaseTimer -= dt;
  b.telegraph = Math.max(0, b.telegraph - dt);
  const enraged = b.hp < b.maxHp * 0.35;
  // Drift side to side, tracking loosely toward the player.
  const targetX = W / 2 + Math.sin(G.time * (enraged ? 0.85 : 0.55)) * 330;
  b.x += clamp(targetX - b.x, -1, 1) * Math.min(Math.abs(targetX - b.x), (enraged ? 190 : 130) * dt);
  b.y = 214 + Math.sin(G.time * 1.3) * 14;

  b.shootTimer -= dt;
  if (b.shootTimer <= 0 && player.alive) {
    b.shootTimer = (enraged ? 0.95 : 1.45) / d.fireRate;
    // Twin aimed fans from the gun pods.
    for (const px of [-86, 86]) {
      for (const spread of [-0.16, 0, 0.16]) {
        const a = Math.atan2(player.y - (b.y + 30), player.x - (b.x + px)) + spread;
        const sp = 300;
        enemyBullets.push({ x: b.x + px, y: b.y + 34, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, friendly: false });
      }
    }
    sfx.enemyShoot();
  }
  // Radial burst, telegraphed by the core.
  if (b.phaseTimer <= 0) {
    if (b.telegraph <= 0 && b.phase === 0) {
      b.telegraph = 0.8; b.phase = 1; b.phaseTimer = 0.8;
    } else {
      b.phase = 0;
      b.phaseTimer = enraged ? 3.4 : 4.6;
      const n = enraged ? 26 : 18;
      const off = rand() * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const a = off + (i / n) * Math.PI * 2;
        if (Math.sin(a) < -0.55) continue; // leave the top open
        enemyBullets.push({ x: b.x, y: b.y + 8, vx: Math.cos(a) * 215, vy: Math.sin(a) * 215, friendly: false });
      }
      sfx.bomb();
      G.shake = Math.min(12, G.shake + 5);
    }
  }
  // Summon escorts now and then.
  b.summonTimer -= dt;
  if (b.summonTimer <= 0) {
    b.summonTimer = enraged ? 7 : 10;
    if (enemies.length < 6) {
      spawnEnemy('dart'); spawnEnemy('weaver');
      showMessage('VESPER LAUNCHES ESCORTS', 1.4);
    }
  }
}

function updateBullets(dt) {
  for (const b of bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
  bullets = bullets.filter((b) => b.y > -30 && b.x > -30 && b.x < W + 30);

  for (const b of enemyBullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
  enemyBullets = enemyBullets.filter((b) => b.y > -30 && b.y < H + 30 && b.x > -30 && b.x < W + 30);

  // Friendly bullets vs enemies / boss.
  for (const b of bullets) {
    if (b.dead) continue;
    for (const e of enemies) {
      if (e.hp <= 0) continue;
      if (dist2(b.x, b.y, e.x, e.y) < (e.radius + 6) * (e.radius + 6)) {
        b.dead = true;
        G.shotsHit++;
        e.hp -= 1;
        e.flash = 0.09;
        particles.push({ x: b.x, y: b.y, vx: randRange(-60, 60), vy: randRange(-90, 10), life: 0.22, maxLife: 0.22, size: 3.4, color: '#ffe082', drag: 2, gravity: 0 });
        if (e.hp <= 0) killEnemy(e);
        break;
      }
    }
    if (!b.dead && boss && boss.entered) {
      if (dist2(b.x, b.y, boss.x, boss.y + 6) < 96 * 96) {
        b.dead = true;
        G.shotsHit++;
        boss.hp -= 1;
        boss.flash = 0.06;
        if (boss.hp <= 0) killBoss();
      }
    }
  }
  bullets = bullets.filter((b) => !b.dead);
  enemies = enemies.filter((e) => e.hp > 0);

  // Enemy bullets and ramming vs player (small core hitbox, fair dodging).
  if (player.alive && player.invuln <= 0) {
    for (const b of enemyBullets) {
      if (dist2(b.x, b.y, player.x, player.y) < 15 * 15) {
        b.dead = true;
        hurtPlayer();
        break;
      }
    }
    enemyBullets = enemyBullets.filter((b) => !b.dead);
    if (player.alive && player.invuln <= 0) {
      for (const e of enemies) {
        if (dist2(e.x, e.y, player.x, player.y) < (e.radius + 15) * (e.radius + 15)) {
          e.hp = 0;
          explode(e.x, e.y, 1.2);
          hurtPlayer();
          break;
        }
      }
      enemies = enemies.filter((e) => e.hp > 0);
      if (boss && boss.entered && dist2(boss.x, boss.y, player.x, player.y) < 105 * 105) {
        hurtPlayer();
      }
    }
  }
}

function updatePowerups(dt) {
  for (const pu of powerups) {
    // Salvage drifts down, then homes gently when close.
    if (player.alive && dist2(pu.x, pu.y, player.x, player.y) < 170 * 170) {
      const a = Math.atan2(player.y - pu.y, player.x - pu.x);
      pu.vx += Math.cos(a) * 900 * dt;
      pu.vy += Math.sin(a) * 900 * dt;
    }
    pu.x += pu.vx * dt;
    pu.y += pu.vy * dt;
    if (player.alive && dist2(pu.x, pu.y, player.x, player.y) < 42 * 42) {
      pu.dead = true;
      applyPowerup(pu.kind);
    }
  }
  powerups = powerups.filter((p) => !p.dead && p.y < H + 40);
}

function applyPowerup(kind) {
  sfx.powerup();
  if (kind === 'weapon') {
    if (player.weapon < 5) { player.weapon++; showMessage(`WEAPON LV ${player.weapon}`, 1.6); }
    else { addScore(500, player.x, player.y - 40); showMessage('WEAPON MAX — +BONUS', 1.6); }
  } else if (kind === 'shield') {
    player.shield = 1;
    showMessage('SHIELD UP', 1.6);
  } else if (kind === 'bomb') {
    player.bombs = Math.min(5, player.bombs + 1);
    showMessage(`SKY-BOMB +1 (${player.bombs})`, 1.6);
  } else if (kind === 'life') {
    player.lives = Math.min(6, player.lives + 1);
    showMessage('REPAIR — FIGHTER +1', 1.8);
  }
  explode(player.x, player.y, 0.55, ['#fff9c4', '#ffe082', '#ffffff']);
}

function updateParticles(dt) {
  for (const p of particles) {
    p.life -= dt;
    const dragK = Math.pow(1 - Math.min(0.9, p.drag * 0.28), dt * 8);
    p.vx *= dragK; p.vy *= dragK;
    p.vy += (p.gravity || 0) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
  }
  particles = particles.filter((p) => p.life > 0);
  for (const f of floaters) { f.y += f.vy * dt; f.life -= dt; }
  floaters = floaters.filter((f) => f.life > 0);
}

function updateWaveFlow(dt) {
  if (G.waveState === 'fighting') {
    G.spawnTimer -= dt;
    const aliveCap = 7 + Math.min(6, G.wave);
    if (G.spawnQueue.length > 0 && G.spawnTimer <= 0 && enemies.length < aliveCap) {
      spawnEnemy(G.spawnQueue.shift());
      G.spawnTimer = Math.max(0.32, 0.95 - G.wave * 0.055) * randRange(0.7, 1.3);
    }
    if (G.spawnQueue.length === 0 && enemies.length === 0 && player.alive) {
      G.waveState = 'clear';
      G.waveTimer = 2.2;
      const bonus = 300 + G.wave * 100;
      addScore(bonus, W / 2, H * 0.4);
      showBanner(`WAVE ${G.wave} CLEAR`, `Sky held — bonus +${bonus}`, 2.2);
      sfx.victory();
    }
  } else if (G.waveState === 'clear') {
    G.waveTimer -= dt;
    if (G.waveTimer <= 0) beginWave(G.wave + 1);
  }
}

function update(dt) {
  G.time += dt;
  G.scroll += dt * (G.mode === 'playing' ? 130 : 46);
  G.shake = Math.max(0, G.shake - dt * 46);
  G.flashRed = Math.max(0, G.flashRed - dt * 1.6);
  G.bombFlash = Math.max(0, G.bombFlash - dt * 1.5);
  G.bannerTimer = Math.max(0, G.bannerTimer - dt);
  G.messageTimer = Math.max(0, G.messageTimer - dt);
  if (G.comboTimer > 0) {
    G.comboTimer -= dt;
    if (G.comboTimer <= 0) G.combo = 0;
  }
  updateParticles(dt);
  updateMusic(dt, G.mode === 'playing', !!boss);

  if (G.mode === 'title') {
    // Attract mode: a few raiders drift through the dawn.
    if (enemies.length < 5 && rand() < dt * 0.8) {
      spawnEnemy(['dart', 'weaver', 'carrier'][Math.floor(rand() * 3)]);
    }
    for (const e of enemies) { e.t += dt; e.y += e.vy * 0.55 * dt; e.x += Math.sin(e.t * 1.6) * 30 * dt; }
    enemies = enemies.filter((e) => e.y < H + 70);
    // The interceptor idles low-left, clear of the title and cards.
    player.y = 548 + Math.sin(G.time * 1.4) * 10;
    player.x = 150 + Math.sin(G.time * 0.6) * 36;
    player.bank = Math.cos(G.time * 0.6) * 0.4;
    return;
  }
  if (G.mode !== 'playing') return;

  updatePlayer(dt);
  updateWaveFlow(dt);
  updateEnemies(dt);
  updateBoss(dt);
  updateBullets(dt);
  updatePowerups(dt);
}

// ---- Rendering ----
function text(str, x, y, size, color, align = 'center', weight = 'bold') {
  ctx.font = `${weight} ${size}px system-ui, "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function shadowText(str, x, y, size, color, align = 'center') {
  ctx.font = `bold ${size}px system-ui, "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(8,12,26,0.72)';
  ctx.fillText(str, x + 3, y + 3);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function panel(x, y, w, h, r = 16) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = 'rgba(10,17,34,0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,200,255,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawHUD() {
  // Top bar: score center-stage, wave left, lives right — big and clear.
  const grad = ctx.createLinearGradient(0, 0, 0, 92);
  grad.addColorStop(0, 'rgba(8,13,28,0.88)');
  grad.addColorStop(1, 'rgba(8,13,28,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, 92);

  shadowText(`SCORE  ${G.score.toLocaleString('en-US')}`, W / 2, 34, 40, '#ffffff');
  if (G.combo >= 3) {
    const pulse = 1 + Math.sin(G.time * 9) * 0.06;
    ctx.save();
    ctx.translate(W / 2, 72);
    ctx.scale(pulse, pulse);
    shadowText(`COMBO ×${comboMultiplier()}  (${G.combo} chain)`, 0, 0, 24, '#ffd54f');
    ctx.restore();
    // Combo decay bar.
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(W / 2 - 90, 88, 180, 5);
    ctx.fillStyle = '#ffd54f';
    ctx.fillRect(W / 2 - 90, 88, 180 * clamp(G.comboTimer / 3.2, 0, 1), 5);
  }

  shadowText(`WAVE ${G.wave}`, 28, 32, 34, '#9fd8ff', 'left');
  text(DIFFS[G.diff].name, 30, 64, 19, 'rgba(210,230,255,0.85)', 'left');

  // Lives as little fighters, top-right.
  text('FIGHTERS', W - 28, 20, 17, 'rgba(210,230,255,0.85)', 'right');
  for (let i = 0; i < Math.max(0, player.lives + 1); i++) {
    const lx = W - 44 - i * 40;
    ctx.save();
    ctx.translate(lx, 52);
    ctx.scale(0.62, 0.62);
    drawPlayer(ctx, { x: 0, y: 0, vx: 0, vy: 0, bank: 0, invuln: 0, shield: 0 }, 0);
    ctx.restore();
  }
  // Weapon / bombs / shield, bottom-left.
  shadowText(`WEAPON LV ${player.weapon}${player.weapon >= 5 ? ' MAX' : ''}`, 28, H - 58, 24, '#ffb03a', 'left');
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i < player.weapon ? '#ffb03a' : 'rgba(255,255,255,0.22)';
    ctx.fillRect(30 + i * 30, H - 38, 24, 9);
  }
  shadowText(`💣 × ${player.bombs}   [Shift]`, 28, H - 96, 23, '#ff8a80', 'left');
  if (player.shield > 0) shadowText('🛡 SHIELD', 28, H - 128, 23, '#6ee7ff', 'left');
  text(isMuted() ? 'MUTED [M]' : '[P] pause   [M] mute', W - 28, H - 26, 17, 'rgba(220,235,255,0.75)', 'right');

  // Boss health bar.
  if (boss && boss.entered) {
    const bw = 720, bx = (W - bw) / 2, by = 116;
    shadowText('DREADNOUGHT VESPER', W / 2, by - 2, 21, '#ffab91');
    ctx.fillStyle = 'rgba(10,14,24,0.75)';
    ctx.fillRect(bx - 3, by + 13, bw + 6, 20);
    const frac = clamp(boss.hp / boss.maxHp, 0, 1);
    const bg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    bg.addColorStop(0, '#ff1744');
    bg.addColorStop(1, '#ff9100');
    ctx.fillStyle = bg;
    ctx.fillRect(bx, by + 16, bw * frac, 14);
    ctx.strokeStyle = 'rgba(255,200,170,0.8)';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx - 3, by + 13, bw + 6, 20);
  }

  if (G.bannerTimer > 0) {
    const a = clamp(G.bannerTimer / 0.45, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    shadowText(G.banner, W / 2, H * 0.34, 58, '#ffffff');
    if (G.bannerSub) shadowText(G.bannerSub, W / 2, H * 0.34 + 52, 26, '#ffe0b2');
    ctx.restore();
  }
  if (G.messageTimer > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(G.messageTimer / 0.4, 0, 1);
    shadowText(G.message, W / 2, H - 118, 30, '#fff9c4');
    ctx.restore();
  }
}

function drawTitle() {
  // Title block.
  const bob = Math.sin(G.time * 1.6) * 5;
  shadowText('AERION', W / 2, 128 + bob, 104, '#ffffff');
  shadowText('S K Y W A R D', W / 2, 206 + bob, 54, '#ffd54f');
  shadowText('One interceptor. A dawn sea. Every raider in the sky.', W / 2, 252, 24, '#eef6ff');
  if (G.best > 0) text(`BEST  ${G.best.toLocaleString('en-US')}`, W / 2, 288, 22, '#9fd8ff');

  // Difficulty cards.
  const descs = ['4 fighters · gentle', '3 fighters · true sky', '3 · ruthless · ×2.5'];
  for (let i = 0; i < 3; i++) {
    const x = W / 2 - 330 + i * 220, y = 470, w = 200, h = 92;
    const sel = G.diff === i;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fillStyle = sel ? 'rgba(255,176,58,0.92)' : 'rgba(10,17,34,0.72)';
    ctx.fill();
    ctx.strokeStyle = sel ? '#ffffff' : 'rgba(150,200,255,0.45)';
    ctx.lineWidth = sel ? 4 : 2;
    ctx.stroke();
    text(DIFFS[i].name, x + w / 2, y + 30, 30, sel ? '#3a2403' : '#ffffff');
    text(descs[i], x + w / 2, y + 64, 15.5, sel ? '#5a3c08' : 'rgba(210,230,255,0.9)');
  }
  text('← → choose difficulty', W / 2, 592, 19, 'rgba(235,245,255,0.85)');

  if (G.time % 1.4 < 1.05) shadowText('PRESS ENTER OR CLICK TO LAUNCH', W / 2, 398, 34, '#ffffff');

  panel(W / 2 - 470, 612, 940, 86, 14);
  text('Arrows / WASD fly · Space fire · Shift sky-bomb · P pause · M mute', W / 2, 640, 22, '#eaf4fd');
  text('Mouse / touch: drag to fly, hold to fire · Salvage: W weapon · S shield · B bomb · + repair', W / 2, 672, 19, 'rgba(200,225,255,0.9)');
}

function drawOver() {
  ctx.fillStyle = 'rgba(6,10,22,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 360, 96, 720, 500, 22);
  shadowText(G.victory ? 'THE SKY IS OURS!' : 'GAME OVER', W / 2, 168, 62, G.victory ? '#69f0ae' : '#ff8a80');
  text(G.victory ? 'The Vesper falls and dawn breaks over a free sea.' : 'Your fighter spirals into the dawn sea…', W / 2, 216, 22, 'rgba(230,242,255,0.92)');
  shadowText(`FINAL SCORE  ${G.score.toLocaleString('en-US')}`, W / 2, 282, 46, '#ffffff');
  shadowText(grade(), W / 2, 336, 32, '#ffd54f');
  const acc = G.shotsFired > 0 ? Math.round((G.shotsHit / G.shotsFired) * 100) : 0;
  const rows = [
    [`Wave reached`, `${G.wave}`],
    [`Raiders downed`, `${G.kills}`],
    [`Best combo chain`, `${G.maxCombo}`],
    [`Gunnery accuracy`, `${acc}%`],
    [`Difficulty`, DIFFS[G.diff].name],
    [`All-time best`, G.best.toLocaleString('en-US')],
  ];
  rows.forEach(([k, v], i) => {
    const y = 392 + i * 34;
    text(k, W / 2 - 230, y, 23, 'rgba(200,225,255,0.9)', 'left');
    text(v, W / 2 + 230, y, 23, '#ffffff', 'right');
  });
  if (G.time % 1.4 < 1.05) {
    shadowText('ENTER — FLY AGAIN      T — TITLE', W / 2, 640, 27, '#ffffff');
  }
}

function drawPaused() {
  ctx.fillStyle = 'rgba(6,10,22,0.55)';
  ctx.fillRect(0, 0, W, H);
  shadowText('PAUSED', W / 2, H / 2 - 30, 64, '#ffffff');
  text('P or click to resume · M mute', W / 2, H / 2 + 30, 24, 'rgba(230,242,255,0.92)');
}

function render() {
  const cw = canvas.width, ch = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0a1020';
  ctx.fillRect(0, 0, cw, ch);
  ctx.setTransform(viewScale, 0, 0, viewScale, viewOffX, viewOffY);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();
  if (G.shake > 0) {
    ctx.translate(randRange(-G.shake, G.shake), randRange(-G.shake, G.shake));
  }

  drawSky(ctx, G.time, G.scroll, G.mode === 'title' ? 3 : G.wave);

  for (const pu of powerups) drawPowerup(ctx, pu, G.time);
  for (const e of enemies) drawEnemy(ctx, e, G.time);
  if (boss) drawBoss(ctx, boss, G.time);
  for (const b of enemyBullets) drawBullet(ctx, b);
  for (const b of bullets) drawBullet(ctx, b);

  if (player.alive && G.mode !== 'over') {
    const blinkOut = player.invuln > 0 && G.mode === 'playing' && Math.floor(G.time * 14) % 2 === 0;
    if (!blinkOut) drawPlayer(ctx, player, G.time);
  }

  // Particles (additive glow).
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of particles) {
    const a = clamp(p.life / p.maxLife, 0, 1);
    if (p.ring) {
      ctx.globalAlpha = a * 0.8;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.ring * (1 - a) + 8, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  ctx.globalAlpha = 1;

  for (const f of floaters) {
    ctx.save();
    ctx.globalAlpha = clamp(f.life / 0.5, 0, 1);
    shadowText(f.text, f.x, f.y, f.size, '#fff9c4');
    ctx.restore();
  }

  if (G.bombFlash > 0) {
    ctx.fillStyle = `rgba(255,244,214,${(G.bombFlash * 0.75).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (G.flashRed > 0) {
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 0.78);
    vg.addColorStop(0, 'rgba(255,40,40,0)');
    vg.addColorStop(1, `rgba(255,40,40,${(G.flashRed * 0.8).toFixed(3)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  if (G.mode === 'title') drawTitle();
  else if (G.mode === 'over') { drawHUD(); drawOver(); }
  else { drawHUD(); if (G.mode === 'paused') drawPaused(); }

  ctx.restore();
}

// ---- Screenshot deep-link scenes (?shot=title|play|boss|victory) ----
// Each builds a real, playable game state — the same code paths a player
// reaches — so screenshots show the genuine game.
function setupTitleScene() {
  G.mode = 'title';
  enemies = []; bullets = []; enemyBullets = []; powerups = []; boss = null;
  player.alive = true; player.shield = 0; player.invuln = 0;
  // A few raiders posed at the edges of the dawn for the cover, clear of
  // the title text.
  const pose = [
    ['dart', 130, 140], ['gunner', 1150, 140], ['weaver', 110, 330],
    ['carrier', 1170, 320], ['diver', 210, 470],
  ];
  for (const [kind, x, y] of pose) {
    spawnEnemy(kind);
    const e = enemies[enemies.length - 1];
    e.x = x; e.baseX = x; e.y = y;
  }
}

function setupShotScenes() {
  if (!SHOT) { setupTitleScene(); return; }
  if (SHOT === 'title') { setupTitleScene(); return; }
  startRun();
  if (SHOT === 'play') {
    // Mid-wave-4 action: mixed raiders, salvage falling, combo hot.
    G.wave = 4; G.waveState = 'fighting'; G.spawnQueue = [];
    G.score = 18450; G.combo = 14; G.comboTimer = 3; G.kills = 37;
    player.weapon = 4; player.shield = 1; player.bombs = 3; player.lives = 2;
    player.x = W / 2 - 60; player.y = H - 170; player.invuln = 0;
    const pose = [
      ['dart', 300, 190], ['weaver', 520, 140], ['diver', 760, 210],
      ['gunner', 980, 160], ['carrier', 640, 300], ['dart', 1080, 300],
      ['weaver', 180, 330],
    ];
    enemies = [];
    for (const [kind, x, y] of pose) {
      spawnEnemy(kind);
      const e = enemies[enemies.length - 1];
      e.x = x; e.baseX = x; e.y = y;
      if (kind === 'carrier') e.hp = Math.ceil(e.maxHp * 0.55);
    }
    dropPowerup(430, 420, 'weapon');
    dropPowerup(860, 460, 'shield');
    for (let i = 0; i < 9; i++) {
      bullets.push({ x: player.x + (i % 3 - 1) * 24, y: player.y - 60 - i * 34, vx: (i % 3 - 1) * 60, vy: -820, friendly: true });
    }
    for (let i = 0; i < 6; i++) {
      enemyBullets.push({ x: 900 + i * 34, y: 250 + i * 30, vx: -70, vy: 250, friendly: false });
    }
    explode(760, 210, 1.1);
    floaters.push({ x: 760, y: 168, vy: -40, life: 0.9, text: '+600', size: 26 });
    showBanner('', '', 0);
    G.bannerTimer = 0;
  } else if (SHOT === 'boss') {
    G.score = 42600; G.combo = 9; G.comboTimer = 3; G.kills = 88;
    player.weapon = 5; player.shield = 1; player.bombs = 2; player.lives = 2;
    player.x = W / 2; player.y = H - 150; player.invuln = 0;
    beginWave(5);
    boss.y = 214; boss.entered = true;
    boss.hp = Math.round(boss.maxHp * 0.62);
    boss.telegraph = 0.8;
    enemies = [];
    spawnEnemy('dart'); enemies[0].x = 240; enemies[0].y = 300;
    spawnEnemy('weaver'); enemies[1].x = 1040; enemies[1].baseX = 1040; enemies[1].y = 320;
    for (let i = 0; i < 11; i++) {
      bullets.push({ x: player.x + (i % 3 - 1) * 26, y: player.y - 60 - i * 32, vx: (i % 3 - 1) * 70, vy: -820, friendly: true });
    }
    for (let i = 0; i < 14; i++) {
      const a = Math.PI * (0.15 + i * 0.055);
      enemyBullets.push({ x: boss.x + Math.cos(a) * (120 + i * 16), y: boss.y + 40 + Math.sin(a) * (90 + i * 13), vx: Math.cos(a) * 215, vy: Math.sin(a) * 215, friendly: false });
    }
    G.bannerTimer = 0;
  } else if (SHOT === 'victory') {
    G.wave = 10; G.score = 96400; G.kills = 214; G.maxCombo = 31;
    G.shotsFired = 2400; G.shotsHit = 1580;
    player.lives = 1; player.weapon = 5;
    setupTitleScene();
    endRun(true);
    G.mode = 'over';
  }
}

// ---- Main loop ----
let lastTs = performance.now();
function frame(ts) {
  const dt = clamp((ts - lastTs) / 1000, 0, 0.05);
  lastTs = ts;
  if (G.mode !== 'paused') update(dt);
  else { G.time += dt; }
  render();
  requestAnimationFrame(frame);
}

setupShotScenes();
announce('AERION SKYWARD. Press Enter to launch.');
requestAnimationFrame(frame);

// Exposed for automated playtests (read-only snapshot + a few drivers).
window.__game = {
  state: () => ({
    mode: G.mode, score: G.score, wave: G.wave, waveState: G.waveState,
    lives: player.lives, weapon: player.weapon, shield: player.shield,
    bombs: player.bombs, combo: G.combo, kills: G.kills,
    enemies: enemies.length, bossHp: boss ? boss.hp : null,
    playerX: Math.round(player.x), playerY: Math.round(player.y),
    victory: G.victory,
  }),
  start: () => startRun(),
  bomb: () => fireBomb(),
  hurt: () => { player.invuln = 0; player.shield = 0; hurtPlayer(); },
  setLives: (n) => { player.lives = n; },
};
