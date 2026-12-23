// =====================================================================
//  ЗИМОВЕ РАЛІ 3D 3.6 — КАР'ЄРА, ПЕРЕГОНИ, ВИБУВАННЯ, АРЕНА, ГРА З ДРУЗЯМИ
//  Single-file build. Sources live in /src, assembled by tools/build.sh
// =====================================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const $ = (id) => document.getElementById(id);
function bootProgress(p, msg) {
  const f = $('boot-fill'); if (f) f.style.width = Math.round(p * 100) + '%';
  if (msg) { const m = $('boot-msg'); if (m) m.textContent = msg; }
}
function showFatalError(msg) {
  $('error-msg').textContent = msg;
  $('error-banner').style.display = 'flex';
  $('boot').classList.add('hide');
}
window.addEventListener('error', (e) => { if (!window.__gameReady) showFatalError('Помилка: ' + (e.message || e)); });

// -------------------- CONSTANTS --------------------
const FIXED_DT = 1 / 120;
const MAX_STEPS = 12;
const TRACK_SAMPLES = 480;
const ROAD_WIDTH = 24.0;
const HALF_ROAD = ROAD_WIDTH * 0.5;
const BARRIER_LAT = HALF_ROAD + 3.4;      // plastic barrier line (hard wall)
const GRAVITY = 18.0;
const FINISH_POINTS = [500, 320, 200, 120, 60, 20], finishPoints = (rank) => FINISH_POINTS[rank - 1] || 10;
const PTS = { chip: 35, mega: 80, ko: 250, lapLeader: 50, survive: 150, lastAlive: 400, airSlam: 60, driftMax: 150 };

const CAMERA_PRESETS = [
  { name: 'Ізометрія', mode: 'iso', height: 34, back: 26, fov: 50, speedZoom: 0.30, lookAhead: 0.40 },
  { name: 'Панорама', mode: 'iso', height: 50, back: 36, fov: 52, speedZoom: 0.36, lookAhead: 0.50 },
  { name: 'За авто', mode: 'chase', height: 5.2, back: 11.5, fov: 64, speedZoom: 0.05, lookAhead: 0.0 }
];

const CAR_CLASSES = [
  { id: 'lynx', name: 'РИСЬ', desc: 'Легка й різка. Швидка, але крихка.',
    mass: 1050, power: 1.10, accel: 9.6, top: 47, grip: 1.04, armor: 0.82, steer: 1.08, scale: 0.96,
    stats: { 'Швидкість': 92, 'Розгін': 90, 'Керованість': 88, 'Міцність': 52, 'Маса': 40 } },
  { id: 'buran', name: 'ВІХОР', desc: 'Збалансоване ралійне авто.',
    mass: 1200, power: 1.0, accel: 8.4, top: 44.5, grip: 1.0, armor: 1.0, steer: 1.0, scale: 1.0,
    stats: { 'Швидкість': 78, 'Розгін': 76, 'Керованість': 80, 'Міцність': 72, 'Маса': 60 } },
  { id: 'mammoth', name: 'МАМОНТ', desc: 'Важкий таран. Б\'є сильно, тримає удар.',
    mass: 1480, power: 0.90, accel: 7.3, top: 42.5, grip: 0.95, armor: 1.28, steer: 0.9, scale: 1.08,
    stats: { 'Швидкість': 66, 'Розгін': 60, 'Керованість': 62, 'Міцність': 95, 'Маса': 92 } }
];
const PLAYER_COLORS = [
  { p: 0xf1f5f9, a: 0xdc2626 }, { p: 0xdc2626, a: 0xf8fafc }, { p: 0xff6b2c, a: 0x111827 },
  { p: 0x0ea5e9, a: 0xfacc15 }, { p: 0x111827, a: 0x84cc16 }, { p: 0x7c3aed, a: 0xf8fafc },
  // career only, bought in the garage
  { p: 0x0f766e, a: 0xfde68a, cost: 300 }, { p: 0xfacc15, a: 0x111827, cost: 300 }, { p: 0xf472b6, a: 0x4c1d95, cost: 300 },
  { p: 0x064e3b, a: 0xd9f99d, cost: 500 }, { p: 0x1e1b4b, a: 0x22d3ee, cost: 500 }, { p: 0x92702a, a: 0x0b1220, cost: 900 }
];

const DIFFICULTY = {
  easy:   { pace: 0.86, reaction: 0.30, aggMul: 0.6, dmgToPlayer: 0.7, rubber: 0.05 },
  normal: { pace: 0.95, reaction: 0.18, aggMul: 1.0, dmgToPlayer: 1.0, rubber: 0.03 },
  hard:   { pace: 1.0,  reaction: 0.10, aggMul: 1.25, dmgToPlayer: 1.15, rubber: 0.0 }
};

// -------------------- SETTINGS (persisted) --------------------
const SETTINGS = Object.assign({
  carClass: 1, color: 0, track: 'thaw', arena: 'iron', arenaRule: 'battle', difficulty: 'normal', laps: 3, cars: 12, tod: 'day', assist: 'arcade',
  quality: 'auto', camera: 2, sound: true, mode: 'race', tab: 'career', steering: 'buttons', autoGas: null, pupils: true
}, (() => { try { return JSON.parse(localStorage.getItem('zr3d2-settings') || '{}'); } catch (e) { return {}; } })());
if (SETTINGS.steering === 'split') SETTINGS.steering = 'buttons'; // the two-hand layout of 3.7.1 is gone
if (!SETTINGS.chaseCam) { SETTINGS.chaseCam = true; SETTINGS.camera = 2; } // once: everybody starts behind the car since 3.8.1, a later choice is kept
let MODE = SETTINGS.mode === 'arena' ? 'arena' : 'race'; // the world: 'race' | 'arena'. SETTINGS.mode adds the rules: 'knockout' is driven on the race tracks
function saveSettings() { try { localStorage.setItem('zr3d2-settings', JSON.stringify(HELD ? { ...SETTINGS, ...HELD } : SETTINGS)); } catch (e) {} }

const CONFIG = {
  autoLevel: 0,             // 0 = high, 1 = medium, 2 = low (used when quality = auto)
  particleMult: 1.0,
  isTouch: ('ontouchstart' in window || navigator.maxTouchPoints > 0) && window.matchMedia('(pointer: coarse)').matches
};

const autoGasOn = () => (SETTINGS.autoGas === null ? CONFIG.isTouch : SETTINGS.autoGas); // default: on for touch screens

const STATE = {
  phase: 'boot',            // boot | menu | countdown | racing | finished | paused | grid (starting grid screen) | netwait (online: loading)
  prevPhase: 'menu',
  elapsed: 0, countdown: 0, orbitAngle: 0, shake: 0, accumulator: 0, frame: 0,
  leaderFinishedTimer: -1, finishCounter: 0, lapLeaderAwarded: {}, slowmo: 0
};

const INPUT = { up: false, down: false, left: false, right: false, handbrake: false, nitro: false, steerAxis: 0, throttleAxis: 0, brakeAxis: 0, touchSteer: 0 };

// -------------------- MATH UTILS --------------------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function wrapAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
function lerpAngle(a, b, t) { return a + wrapAngle(b - a) * t; }
function mulberry32(seed) {
  return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const rand = mulberry32(20261221);
// value noise 2D for terrain
const _perm = new Uint8Array(512);
(() => { const r = mulberry32(77); const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) _perm[i] = p[i & 255]; })();
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (i, j) => _perm[(_perm[(xi + i) & 255] + yi + j) & 255] / 255;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(h(0, 0), h(1, 0), u), lerp(h(0, 1), h(1, 1), u), v);
}
function fbm(x, y, oct) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < (oct || 4); i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; }
function fmtTime(t) { if (!isFinite(t) || t <= 0) return '—'; t = Math.round(t * 10) / 10; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`; }

// -------------------- PROCEDURAL WEB AUDIO --------------------
class RallyAudio {
  constructor() { this.ctx = null; this.ready = false; this.lastCrash = 0; this.noiseBuf = null; this.gear = 1; this.rpm = 0.2; this.prevTurbo = false; }
  init() {
    if (this.ready) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain(); this.master.gain.value = SETTINGS.sound ? 0.5 : 0;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
      this.master.connect(comp); comp.connect(ctx.destination);
      const len = ctx.sampleRate * 2; this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;

      // engine: two detuned saws + sub square -> waveshaper -> lowpass
      this.engBus = ctx.createGain(); this.engBus.gain.value = 0;
      this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 600; this.engFilter.Q.value = 2.5;
      const shaper = ctx.createWaveShaper(); const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 2.2); } shaper.curve = curve;
      this.osc = [];
      [['sawtooth', 1, 0.5], ['sawtooth', 1.007, 0.4], ['square', 0.5, 0.35], ['triangle', 2, 0.15]].forEach(([t, m, g]) => {
        const o = ctx.createOscillator(); o.type = t; const gg = ctx.createGain(); gg.gain.value = g;
        o.connect(gg); gg.connect(shaper); o.start(); this.osc.push({ o, m });
      });
      shaper.connect(this.engFilter); this.engFilter.connect(this.engBus); this.engBus.connect(this.master);
      // turbo whistle
      this.turboOsc = ctx.createOscillator(); this.turboOsc.type = 'sine'; this.turboOsc.frequency.value = 1800;
      this.turboGain = ctx.createGain(); this.turboGain.gain.value = 0; this.turboOsc.connect(this.turboGain); this.turboGain.connect(this.master); this.turboOsc.start();
      // nitro: a deep roar under the whistle
      this.jet = this.loopNoise('lowpass', 420, 0.8);
      // tyre crunch on snow
      this.skid = this.loopNoise('bandpass', 1400, 0.9); this.skidGain = this.skid.g;
      // wind
      this.wind = this.loopNoise('lowpass', 500, 0.5); this.windGain = this.wind.g;
      // tyres rolling over loose or wet ground
      this.roll = this.loopNoise('bandpass', 500, 0.7);
      this.ready = true;
    } catch (e) { this.ready = false; }
  }
  loopNoise(type, f, q) {
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const flt = this.ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q;
    const g = this.ctx.createGain(); g.gain.value = 0; src.connect(flt); flt.connect(g); g.connect(this.master); src.start();
    return { src, flt, g };
  }
  resume() { try { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); } catch (e) {} }
  setMuted(m) { if (this.ready) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.05); }
  update(car, active, dt) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    if (!active || !SETTINGS.sound || !car) {
      this.engBus.gain.setTargetAtTime(0, now, 0.1); this.turboGain.gain.setTargetAtTime(0, now, 0.1); this.jet.g.gain.setTargetAtTime(0, now, 0.1);
      this.skidGain.gain.setTargetAtTime(0, now, 0.1); this.windGain.gain.setTargetAtTime(0, now, 0.1); this.roll.g.gain.setTargetAtTime(0, now, 0.1); return;
    }
    // fake 5-speed gearbox
    const v = Math.abs(car.driveSpeed), top = car.cls.top * 1.12;
    const bands = [0, 0.2, 0.38, 0.56, 0.75, 1.0];
    let g = 1; while (g < 5 && v > bands[g] * top) g++;
    const lo = bands[g - 1] * top, hi = bands[g] * top;
    let target = 0.25 + 0.75 * clamp((v - lo) / Math.max(1, hi - lo), 0, 1);
    if (!car.onGround) target = Math.min(1, this.rpm + 0.4 * car.throttle);
    if (car.throttle > 0 && v < 2) target = 0.35 + 0.2 * car.throttle;
    this.rpm = lerp(this.rpm, target, clamp(dt * (g !== this.gear ? 4 : 9), 0, 1));
    this.gear = g; car.gear = car.forwardSpeed < -0.5 ? 'R' : (v < 0.5 ? 'N' : String(g));
    const base = 38 + this.rpm * 120;
    for (const o of this.osc) o.o.frequency.setTargetAtTime(base * o.m, now, 0.03);
    this.engFilter.frequency.setTargetAtTime(400 + this.rpm * 1400 + car.throttle * 900, now, 0.05);
    this.engBus.gain.setTargetAtTime(0.11 + car.throttle * 0.08 + this.rpm * 0.05, now, 0.05);
    this.turboOsc.frequency.setTargetAtTime(1500 + this.rpm * 1600, now, 0.05);
    this.turboGain.gain.setTargetAtTime(car.turboActive ? 0.035 : 0, now, 0.08);
    this.jet.g.gain.setTargetAtTime(car.turboActive ? (car.superActive ? 0.6 : 0.4) : 0, now, 0.07);
    this.jet.flt.frequency.setTargetAtTime(car.superActive ? 750 : 480, now, 0.1);
    if (car.turboActive && !this.prevTurbo) this.noiseBurst(0.45, 'lowpass', 1500, 0.5);
    if (this.prevTurbo && !car.turboActive) this.noiseBurst(0.18, 'highpass', 2500, 0.12);
    this.prevTurbo = car.turboActive;
    const sf = SURF[car.surface], loose = Math.min(1, sf.bump * 14 + sf.plough * 5);
    this.skidGain.gain.setTargetAtTime(clamp(car.slipAudio * 0.35 * sf.slide, 0, 0.32), now, 0.05);
    this.skid.flt.frequency.setTargetAtTime(sf.hiss * 0.65 + car.speed * 18, now, 0.1);
    this.skid.flt.Q.setTargetAtTime(car.surface === ASPHALT ? 6 : 0.9, now, 0.05); // rubber squeals on asphalt, hisses elsewhere
    this.roll.g.gain.setTargetAtTime(car.onGround ? loose * clamp(car.speed / 22, 0, 1) * 0.22 : 0, now, 0.06);
    this.roll.flt.frequency.setTargetAtTime(sf.hiss * (0.7 + car.speed / 60), now, 0.08);
    this.windGain.gain.setTargetAtTime(clamp(car.speed / 45, 0, 1) * 0.12, now, 0.2);
  }
  noiseBurst(dur, type, freq, vol, delay) {
    if (!this.ready || !SETTINGS.sound) return;
    const now = this.ctx.currentTime + (delay || 0);
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(now, Math.random()); src.stop(now + dur + 0.05);
  }
  tone(f0, f1, dur, type, vol, delay) {
    if (!this.ready || !SETTINGS.sound) return;
    const now = this.ctx.currentTime + (delay || 0);
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, now); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
    g.gain.setValueAtTime(vol || 0.2, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    o.connect(g); g.connect(this.master); o.start(now); o.stop(now + dur + 0.05);
  }
  playCrash(intensity, dist) {
    if (!this.ready) return; const now = this.ctx.currentTime; if (now - this.lastCrash < 0.08) return; this.lastCrash = now;
    const att = clamp(1 - (dist || 0) / 90, 0.08, 1), k = clamp(intensity, 0.1, 1) * att;
    this.noiseBurst(0.12 + k * 0.25, 'lowpass', 900 + k * 2200, 0.25 + k * 0.4);
    this.tone(110 + k * 50, 35, 0.2, 'triangle', 0.25 * k + 0.05);
    if (k > 0.35) [523, 777, 1210].forEach((f, i) => this.tone(f * (0.9 + Math.random() * 0.2), f * 0.8, 0.25 + i * 0.08, 'sine', 0.05 * k));
  }
  // a car body against steel plate: a few ringing, slightly out-of-tune partials
  playClang(k) { const b = 0.92 + Math.random() * 0.16; [212, 341, 587, 934, 1490].forEach((f, i) => this.tone(f * b, f * b * 0.97, 0.75 - i * 0.11, i ? 'sine' : 'triangle', (0.15 - i * 0.022) * k)); }
  playScrape(k) { this.noiseBurst(0.1, 'bandpass', 3200, 0.08 * k); }
  playExplosion(dist) { const att = clamp(1 - (dist || 0) / 120, 0.15, 1); this.noiseBurst(1.1, 'lowpass', 600, 0.7 * att); this.tone(80, 22, 0.8, 'sawtooth', 0.4 * att); }
  playChip(mega) { const b = mega ? 880 : 660; this.tone(b, b * 1.5, 0.09, 'sine', 0.16); this.tone(b * 1.5, b * 2, 0.12, 'sine', 0.13, 0.06); if (mega) this.tone(b * 2, b * 3, 0.16, 'triangle', 0.1, 0.12); }
  playBonus() { [440, 554, 659, 880].forEach((f, i) => this.tone(f, f * 1.01, 0.14, 'triangle', 0.14, i * 0.05)); }
  playJump() { this.noiseBurst(0.3, 'highpass', 1200, 0.06); }
  playLand(k) { this.noiseBurst(0.18, 'lowpass', 400, 0.25 * k); this.tone(70, 40, 0.15, 'sine', 0.3 * k); }
  playBeep(go) { this.tone(go ? 880 : 440, go ? 880 : 440, go ? 0.5 : 0.22, 'square', 0.12); }
}
const audio = new RallyAudio();
