// AERION SKYWARD sound: every effect is synthesized with WebAudio oscillators
// and filtered noise. No audio files, no network. The context is created on
// the first user gesture so browsers never block it.

let ctx = null;
let master = null;
let muted = false;
let musicTimer = 0;
let musicStep = 0;

export function isMuted() { return muted; }

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
}

function tone(freqFrom, freqTo, dur, type, vol, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqFrom, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, vol, lowpass, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

export const sfx = {
  shoot() { tone(920, 420, 0.09, 'square', 0.05); },
  enemyShoot() { tone(340, 180, 0.14, 'sawtooth', 0.035); },
  hit() { noiseBurst(0.08, 0.10, 2400); },
  explosion(big = false) {
    noiseBurst(big ? 0.7 : 0.32, big ? 0.42 : 0.22, big ? 700 : 1200);
    tone(big ? 140 : 200, 40, big ? 0.7 : 0.35, 'triangle', big ? 0.35 : 0.2);
  },
  hurt() {
    tone(220, 70, 0.3, 'sawtooth', 0.25);
    noiseBurst(0.25, 0.25, 900);
  },
  shieldPop() { tone(660, 990, 0.18, 'sine', 0.2); },
  powerup() {
    tone(523, 523, 0.1, 'triangle', 0.16);
    tone(659, 659, 0.1, 'triangle', 0.16, 0.08);
    tone(784, 1046, 0.18, 'triangle', 0.18, 0.16);
  },
  bomb() {
    noiseBurst(1.0, 0.5, 500);
    tone(90, 30, 1.0, 'sine', 0.45);
  },
  wave() {
    tone(392, 392, 0.14, 'triangle', 0.16);
    tone(587, 587, 0.22, 'triangle', 0.16, 0.13);
  },
  bossAlarm() {
    for (let i = 0; i < 3; i++) {
      tone(440, 440, 0.16, 'square', 0.12, i * 0.36);
      tone(587, 587, 0.16, 'square', 0.12, i * 0.36 + 0.18);
    }
  },
  gameOver() {
    tone(392, 392, 0.3, 'triangle', 0.2);
    tone(330, 330, 0.3, 'triangle', 0.2, 0.28);
    tone(262, 196, 0.7, 'triangle', 0.22, 0.56);
  },
  victory() {
    const notes = [523, 659, 784, 1046, 784, 1046];
    notes.forEach((n, i) => tone(n, n, 0.24, 'triangle', 0.18, i * 0.16));
  },
};

// A quiet synthwave arpeggio loop, stepped from the game loop. Intensity
// rises with the wave number; the boss gets a darker minor pattern.
const BASS = [110, 110, 131, 98];
const ARP = [440, 523, 659, 523, 587, 659, 784, 659];
const BOSS_ARP = [466, 554, 466, 698, 622, 554, 466, 415];

export function updateMusic(dt, playing, bossActive) {
  if (!ctx || muted || !playing) return;
  musicTimer -= dt;
  if (musicTimer > 0) return;
  musicTimer = 0.21;
  const step = musicStep++;
  if (step % 4 === 0) tone(BASS[(step / 4 | 0) % 4], BASS[(step / 4 | 0) % 4], 0.34, 'triangle', 0.10);
  const arp = bossActive ? BOSS_ARP : ARP;
  tone(arp[step % 8], arp[step % 8], 0.16, 'sine', 0.045);
}
