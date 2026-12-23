// =====================================================================
//  PHONE / TABLET: compact layout helpers, touch steering, fullscreen
// =====================================================================
const isCompact = () => document.documentElement.classList.contains('compact');

// ---------- driving controls ----------
// Left: a cross (gas, brake, left, right) that one thumb rolls over, diagonals press two directions.
// "Joystick" mode uses the same place, but the steering is proportional to the thumb travel.
// Right: gas and handbrake. The gas works from both sides.
const STICK_RANGE = 44;   // px of thumb travel for full steering lock
const dpad = $('tc-dpad'), stickKnob = $('stick-knob'), pedalZone = $('tc-pedals');
const pad = { finger: null, x0: 0, y0: 0, steer: 0, gas: false, brake: false };
const pedalFingers = new Map();
function syncTouch() {
  const pedals = new Set(pedalFingers.values()), rightGas = pedals.has('gas');
  INPUT.touchSteer = -pad.steer;
  INPUT.up = pad.gas || rightGas; INPUT.down = pad.brake; INPUT.handbrake = pedals.has('handbrake');
  const mark = (id, on) => $(id).classList.toggle('pressed', on);
  mark('tc-left', pad.steer < 0); mark('tc-right', pad.steer > 0); mark('tc-up', pad.gas); mark('tc-down', pad.brake);
  mark('tc-gas', rightGas); mark('tc-hand', INPUT.handbrake);
}
function readPad(e) {
  if (SETTINGS.steering === 'stick') {
    const dx = clamp((e.clientX - pad.x0) / STICK_RANGE, -1, 1), dy = clamp((e.clientY - pad.y0) / STICK_RANGE, -1, 1);
    pad.steer = Math.abs(dx) < 0.1 ? 0 : dx; pad.gas = dy < -0.45; pad.brake = dy > 0.45;
    stickKnob.style.transform = `translate(${dx * STICK_RANGE}px,${dy * STICK_RANGE}px)`;
    return;
  }
  const r = $('dpad-face').getBoundingClientRect(), dx = e.clientX - (r.left + r.right) / 2, dy = e.clientY - (r.top + r.bottom) / 2;
  const len = Math.hypot(dx, dy) || 1, x = dx / len, y = dy / len, live = len > 9; // eight 45-degree sectors around a small dead centre
  pad.steer = live && Math.abs(x) > 0.383 ? Math.sign(x) : 0; pad.gas = live && y < -0.383; pad.brake = live && y > 0.383;
}
function releasePad() { Object.assign(pad, { finger: null, steer: 0, gas: false, brake: false }); stickKnob.style.transform = ''; }
dpad.addEventListener('pointerdown', (e) => {
  e.preventDefault(); if (pad.finger !== null) return;
  pad.finger = e.pointerId; pad.x0 = e.clientX; pad.y0 = e.clientY; dpad.setPointerCapture(e.pointerId);
  readPad(e); if (pad.gas && !pad.steer) gasPressed(); syncTouch();
});
dpad.addEventListener('pointermove', (e) => { if (e.pointerId === pad.finger) { readPad(e); syncTouch(); } });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) dpad.addEventListener(t, (e) => { if (e.pointerId === pad.finger) { releasePad(); syncTouch(); } });

// every finger drives the pedal it is on, so a thumb can roll from gas to handbrake
const pedalAt = (e) => (e.clientX < $('tc-gas').getBoundingClientRect().left - 2 ? 'handbrake' : 'gas');
pedalZone.addEventListener('pointerdown', (e) => {
  e.preventDefault(); pedalZone.setPointerCapture(e.pointerId);
  const pedal = pedalAt(e); pedalFingers.set(e.pointerId, pedal); if (pedal === 'gas') gasPressed(); syncTouch();
});
pedalZone.addEventListener('pointermove', (e) => { if (pedalFingers.has(e.pointerId)) { pedalFingers.set(e.pointerId, pedalAt(e)); syncTouch(); } });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pedalZone.addEventListener(t, (e) => { if (pedalFingers.delete(e.pointerId)) syncTouch(); });

// two quick presses on the gas switch the turbo on (touch and keyboard);
// it runs until the gas is released, or with auto-gas until the next press; braking or an empty tank also ends it
const DOUBLE_TAP_MS = 320;
let lastGasPress = -1e9;
function gasPressed() {
  const now = performance.now();
  if (INPUT.boost) { INPUT.boost = false; lastGasPress = -1e9; }
  else if (now - lastGasPress < DOUBLE_TAP_MS && player && player.turbo > 8) { INPUT.boost = true; lastGasPress = -1e9; }
  else lastGasPress = now;
}
$('tc-auto').addEventListener('click', () => setAutoGas(!autoGasOn()));

function releaseTouch() {
  releasePad(); pedalFingers.clear(); syncTouch(); INPUT.boost = false;
}
function showTouchControls(on) {
  releaseTouch();
  $('touch-controls').style.display = on && CONFIG.isTouch ? 'block' : 'none';
}
// long-press must not open the browser's context menu while driving
document.addEventListener('contextmenu', (e) => { if (CONFIG.isTouch) e.preventDefault(); });

// "back to track" appears only when the player is actually stuck (keyboard has R for this)
let stuckTime = 0;
function updateRecoverButton(dt) {
  if (!CONFIG.isTouch) return;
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
