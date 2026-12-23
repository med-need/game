// =====================================================================
//  PHONE / TABLET: compact layout helpers, touch steering, fullscreen
// =====================================================================
const isCompact = () => document.documentElement.classList.contains('compact');

// ---------- driving controls ----------
// Left: steering only, so a thumb that wanders up or down never brakes the car. Two arrows, or a sideways joystick.
// "Two hands": left arrow under the left thumb, right arrow under the right one, brake, gas and nitro in the middle. One press of nitro burns the whole tank.
// Right: a big gas pedal, nitro above it (it drives by itself, no need to hold the gas) and one brake. Brake alone stops the car straight, brake + steering starts a slide (see gatherControls).
const STICK_RANGE = 44;   // px of thumb travel for full steering lock
const steerZone = $('tc-steer'), stickKnob = $('stick-knob'), pedalZone = $('tc-pedals');
const pad = { finger: null, x0: 0, steer: 0 };
const turnFingers = new Map(); // two hands: finger -> side, the last one pressed wins
const pedalFingers = new Map();
function syncTouch() {
  const pedals = new Set(pedalFingers.values());
  INPUT.touchSteer = -pad.steer;
  INPUT.up = pedals.has('gas'); INPUT.handbrake = pedals.has('brake'); INPUT.turbo = pedals.has('nitro') && !twoHands();
  const mark = (id, on) => $(id).classList.toggle('pressed', on);
  mark('tc-left', pad.steer < 0); mark('tc-right', pad.steer > 0); mark('tc-gas', INPUT.up); mark('tc-nitro', pedals.has('nitro')); mark('tc-brake', INPUT.handbrake);
}
function readPad(e) {
  if (SETTINGS.steering === 'stick') {
    const dx = clamp((e.clientX - pad.x0) / STICK_RANGE, -1, 1);
    pad.steer = Math.abs(dx) < 0.1 ? 0 : dx;
    stickKnob.style.transform = `translateX(${dx * STICK_RANGE}px)`;
    return;
  }
  const r = $('steer-face').getBoundingClientRect();
  pad.steer = e.clientX < (r.left + r.right) / 2 ? -1 : 1;
}
function readTurn() { pad.steer = [...turnFingers.values()].pop() || 0; syncTouch(); }
function releasePad() { turnFingers.clear(); pad.finger = null; pad.steer = 0; stickKnob.style.transform = ''; }
steerZone.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (twoHands()) { steerZone.setPointerCapture(e.pointerId); turnFingers.set(e.pointerId, e.clientX < window.innerWidth / 2 ? -1 : 1); readTurn(); return; }
  if (pad.finger !== null) return;
  pad.finger = e.pointerId; pad.x0 = e.clientX; steerZone.setPointerCapture(e.pointerId);
  readPad(e); syncTouch();
});
steerZone.addEventListener('pointermove', (e) => { if (e.pointerId === pad.finger) { readPad(e); syncTouch(); } });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) steerZone.addEventListener(t, (e) => { if (turnFingers.delete(e.pointerId)) readTurn(); else if (e.pointerId === pad.finger) { releasePad(); syncTouch(); } });

// every finger drives the pedal it is on, so a thumb can roll from gas to brake or up to nitro
function pedalAt(e) {
  const r = $('tc-gas').getBoundingClientRect(); return e.clientX < r.left - 4 ? 'brake' : e.clientY < r.top - 3 ? 'nitro' : 'gas'; }
pedalZone.addEventListener('pointerdown', (e) => {
  e.preventDefault(); pedalZone.setPointerCapture(e.pointerId);
  const pedal = pedalAt(e); pedalFingers.set(e.pointerId, pedal); if (pedal === 'gas') gasPressed(); else if (pedal === 'nitro' && twoHands()) lightNitro(); syncTouch();
});
pedalZone.addEventListener('pointermove', (e) => { if (pedalFingers.has(e.pointerId)) { pedalFingers.set(e.pointerId, pedalAt(e)); syncTouch(); } });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pedalZone.addEventListener(t, (e) => { if (pedalFingers.delete(e.pointerId)) syncTouch(); });

// two quick presses on the gas light the nitro too (touch and keyboard). It burns until the gas is released, or with
// auto-gas until the next press; braking or an empty tank also ends it
const DOUBLE_TAP_MS = 320;
let lastGasPress = -1e9;
const nitroLeft = () => player && (player.turbo > 8 || player.superReady());
function lightNitro() { if (nitroLeft()) INPUT.latch = true; }
function gasPressed() {
  const now = performance.now();
  if (INPUT.latch) return;
  if (INPUT.boost) { INPUT.boost = false; lastGasPress = -1e9; }
  else if (now - lastGasPress < DOUBLE_TAP_MS && nitroLeft()) { if (twoHands()) INPUT.latch = true; else INPUT.boost = true; lastGasPress = -1e9; }
  else lastGasPress = now;
}
$('tc-auto').addEventListener('click', () => setAutoGas(!autoGasOn()));

function releaseTouch() {
  releasePad(); pedalFingers.clear(); syncTouch(); INPUT.boost = INPUT.latch = false;
}
function showTouchControls(on) {
  releaseTouch();
  $('touch-controls').style.display = on && CONFIG.isTouch ? 'block' : 'none';
}
// long-press must not open the browser's context menu while driving
document.addEventListener('contextmenu', (e) => { if (CONFIG.isTouch) e.preventDefault(); });

// "back to track" appears only when the player is actually stuck (keyboard has R for this)
let stuckTime = 0, brakeLabel = '';
function updateRecoverButton(dt) {
  if (!CONFIG.isTouch) return;
  const label = player.canReverse() ? 'Назад' : 'Гальмо'; // a standing car: the brake drives it backwards
  if (label !== brakeLabel) $('tc-brake-label').textContent = brakeLabel = label;
  const stuck = STATE.phase === 'racing' && player.alive && !player.finished && player.speed < 1.5 && player.throttle > 0;
  stuckTime = stuck ? stuckTime + dt : 0;
  $('tc-recover').classList.toggle('show', stuckTime > 1.5);
}
$('tc-recover').addEventListener('click', () => { stuckTime = 0; if (STATE.phase === 'racing' && player.alive) player.recover(false); });

// ---------- settings sheet ----------
function openSetup(open) { $('setup-sheet').classList.toggle('open', open); }
$('btn-setup').addEventListener('click', () => openSetup(true));
$('btn-setup-done').addEventListener('click', () => openSetup(false));
$('setup-sheet').addEventListener('click', (e) => { if (e.target === $('setup-sheet')) openSetup(false); });

// ---------- garage: swipe across the car to change it ----------
let swipeX = null;
const stage = $('menu-stage');
stage.addEventListener('pointerdown', (e) => { swipeX = e.clientX; stage.setPointerCapture(e.pointerId); });
stage.addEventListener('pointercancel', () => { swipeX = null; });
stage.addEventListener('pointerup', (e) => {
  if (swipeX === null || careerTab()) return;
  const dx = e.clientX - swipeX; swipeX = null;
  if (Math.abs(dx) > 36) selectCar((SETTINGS.carClass + (dx < 0 ? 1 : CAR_CLASSES.length - 1)) % CAR_CLASSES.length);
});
// Aim the menu camera so that the car fills the free area between the panels.
function frameCarInStage(focus, angle) {
  const w = window.innerWidth, h = window.innerHeight, r = stage.getBoundingClientRect();
  const pxPerMeter = Math.max(8, Math.min(r.width / 6.2, r.height / 3.4));
  const dist = clamp(h / 2 / Math.tan(camera.fov * Math.PI / 360) / pxPerMeter, 7, 40);
  camera.position.set(focus.x + Math.cos(angle) * dist * 0.94, focus.y + 0.4 + dist * 0.34, focus.z + Math.sin(angle) * dist * 0.94);
  camera.setViewOffset(w, h, w / 2 - (r.left + r.right) / 2, h / 2 - (r.top + r.bottom) / 2, w, h);
}

// ---------- fullscreen (Android, iPad; iPhone Safari has no API for it) ----------
const fsRoot = document.documentElement;
const fsRequest = fsRoot.requestFullscreen || fsRoot.webkitRequestFullscreen;
const fsActive = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
const fsSupported = !!fsRequest && !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
function toggleFullscreen() {
  try {
    const p = fsActive() ? (document.exitFullscreen || document.webkitExitFullscreen).call(document) : fsRequest.call(fsRoot, { navigationUI: 'hide' });
    if (p && p.catch) p.catch(() => {});
  } catch (e) {}
}
document.querySelectorAll('.btn-fullscreen').forEach(b => { b.hidden = !fsSupported; b.addEventListener('click', toggleFullscreen); });
document.addEventListener('visibilitychange', () => { if (document.hidden && !NET.race && (STATE.phase === 'racing' || STATE.phase === 'countdown')) togglePause(); });
