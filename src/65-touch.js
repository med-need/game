// =====================================================================
//  PHONE / TABLET: compact layout helpers, touch steering, fullscreen
// =====================================================================
const isCompact = () => document.documentElement.classList.contains('compact');

// ---------- driving controls ----------
const STICK_RANGE = 46;   // px of thumb travel for full steering lock
const steerZone = $('tc-steer'), stickKnob = $('stick-knob');
let steerPointer = null, steerStartX = 0;
function setSteer(v) { // -1 = full left, 1 = full right
  INPUT.touchSteer = -v;
  $('tc-left').classList.toggle('pressed', v < 0); $('tc-right').classList.toggle('pressed', v > 0);
  stickKnob.style.transform = `translateX(${v * STICK_RANGE}px)`;
}
function steerFromPointer(e) {
  if (SETTINGS.steering === 'stick') { setSteer(clamp((e.clientX - steerStartX) / STICK_RANGE, -1, 1)); return; }
  const r = steerZone.getBoundingClientRect(); // the thumb may slide between the two arrows without lifting
  setSteer(e.clientX < (r.left + r.right) / 2 ? -1 : 1);
}
steerZone.addEventListener('pointerdown', (e) => {
  e.preventDefault(); if (steerPointer !== null) return;
  steerPointer = e.pointerId; steerStartX = e.clientX; steerZone.setPointerCapture(e.pointerId); steerFromPointer(e);
});
steerZone.addEventListener('pointermove', (e) => { if (e.pointerId === steerPointer) steerFromPointer(e); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) steerZone.addEventListener(t, (e) => { if (e.pointerId === steerPointer) { steerPointer = null; setSteer(0); } });

const TOUCH_BUTTONS = { 'tc-brake': 'down', 'tc-drift': 'handbrake', 'tc-turbo': 'turbo' };
for (const id in TOUCH_BUTTONS) {
  const b = $(id), set = (v) => { INPUT[TOUCH_BUTTONS[id]] = v; b.classList.toggle('pressed', v); };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); set(true); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => set(false));
}
function releaseTouch() {
  steerPointer = null; setSteer(0);
  for (const id in TOUCH_BUTTONS) { INPUT[TOUCH_BUTTONS[id]] = false; $(id).classList.remove('pressed'); }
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
  const stuck = STATE.phase === 'racing' && player.alive && !player.finished && player.speed < 1.5 && !INPUT.down;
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
  if (swipeX === null) return;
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
document.addEventListener('visibilitychange', () => { if (document.hidden && (STATE.phase === 'racing' || STATE.phase === 'countdown')) togglePause(); });
