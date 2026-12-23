// =====================================================================
//  VEHICLE DYNAMICS — rigid body + raycast suspension + snow tyre model
// =====================================================================
const SUSP_REST = 0.30, SUSP_STATIC = 0.10, MOUNT_Y = (WHEEL_R - COM_H) + SUSP_REST - SUSP_STATIC;

// temp vectors
const _F = new THREE.Vector3(), _S = new THREE.Vector3(), _U = new THREE.Vector3();
const _force = new THREE.Vector3(), _torque = new THREE.Vector3();
const _p = new THREE.Vector3(), _r = new THREE.Vector3(), _v = new THREE.Vector3(), _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3();
const _wf = new THREE.Vector3(), _ws = new THREE.Vector3(), _qi = new THREE.Quaternion(), _dq = new THREE.Quaternion();
const _gW = { h: 0, surf: 0, rampIdx: -1, lateral: 0, s: 0, idx: 0 };
const _tqC = { ..._tq };
const BODY_CORNERS = [];
for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) BODY_CORNERS.push([x * 0.93, y > 0 ? 0.95 - COM_H + 0.5 : 0.3 - COM_H, z * 2.12]);

// ground normal by central differences of the physics height field
const _gN1 = { h: 0, surf: 0, rampIdx: -1, lateral: 0, s: 0, idx: 0 }, _gN2 = { ..._gN1 };
function groundNormal(x, z, hint, h0, out, y) {
  const e = 0.35;
  const hx = groundAt(x + e, z, hint, _gN1, y).h, hz = groundAt(x, z + e, hint, _gN2, y).h;
  out.set(-(hx - h0) / e, 1, -(hz - h0) / e);
  const l = out.length(); out.divideScalar(l);
  if (out.y < 0.55) out.set(0, 1, 0); // vertical wall faces (ramp sides) are handled as walls
  return out;
}
const _basis = new THREE.Matrix4(), _gn = new THREE.Vector3(), MUD_PAINT = new THREE.Color(0x5a3d22);
function maxSteerLock(car) { const v = Math.max(0, car.forwardSpeed); const arcade = !car.isPlayer || SETTINGS.assist === 'arcade'; return 0.6 / (1 + v * (arcade ? 0.085 : 0.07)) * car.cls.steer; }
// Drift: the brake button (INPUT.handbrake) + steering at speed breaks the rear loose, the car then holds a slide angle set by the steering
const DRIFT = { minSpeed: 9, keepSpeed: 6.5, neutral: 0.12, angle: 0.62, coastAngle: 0.42, rearGrip: 0.5, holdDecel: 2.2, brakeDecel: 6.5 };
// relax: metres a tyre rolls before the side force builds up; wheelMass: spinning mass of one wheel as a share of the car;
// tcs: slip (1 = best grip) that traction control allows normally, in a drift and in "pro"
const TYRE = { relax: 0.55, wheelMass: 0.03, tcs: 1.2, tcsDrift: 2.6, tcsPro: 5, brake: 17 };

const REVERSE_AFTER = 0.4; // seconds the car stands with the brake held before it starts to back up
// thrust: push of the nitro on top of the engine, m/s2; `cls.nitro` multiplies it (tuning, see tunedClass)
// Clean drifts refill the tank (fill, % per drift point) and charge the supernitro (charge). A full charge makes the next
// press of nitro a supernitro: it burns for superTime seconds and leaves the ordinary tank alone.
const NITRO = { thrust: 8, superThrust: 15, superTime: 3, fill: 0.5, charge: 0.6 };

// stiff, damp: the wall as a spring (rad/s) and damper (1 = no bounce at all); mu: how hard it rubs; maxDepth: it never gives more, m
const WALL = { stiff: 30, damp: 0.8, mu: 0.16, logMu: 0.3, arenaMu: 0.2, maxDepth: 0.85 };
const WALL_PROBES = [[-1, -1], [-1, -0.5], [-1, 0], [-1, 0.5], [-1, 1], [0, 1], [1, 1], [1, 0.5], [1, 0], [1, -0.5], [1, -1], [0, -1]]; // half widths, half lengths
const _contacts = WALL_PROBES.concat([0, 0, 0, 0]).map(() => ({ p: new THREE.Vector3(), n: new THREE.Vector3(), t: new THREE.Vector3(), pen: 0, mu: 0 }));
const _wj = new THREE.Vector3(), _wp = new THREE.Vector3(), _tqB = { ..._tq }, _cqB = { ..._cq };
function addContact(i, x, z, nx, nz, pen, mu) { const c = _contacts[i]; c.p.set(x, 0, z); c.n.set(nx, 0, nz); c.t.set(-nz, 0, nx); c.pen = pen; c.mu = mu; return i + 1; }

class Racer {
  constructor(id, isPlayer, profile, cls) {
    this.id = this.grid = id; this.slot = null; this.isPlayer = isPlayer; this.profile = profile; this.cls = cls;
    this.model = createCarModel(profile, profile.num || (id === 0 ? 1 : id + 6), cls.scale);
    scene.add(this.model.root);
    this.mass = cls.mass; this.invMass = 1 / this.mass;
    const s = cls.scale; this.halfW = 0.97 * s; this.halfL = 2.18 * s;
    const w = 1.95 * s, h = 1.2 * s, l = 4.4 * s, m = this.mass;
    this.Ilocal = new THREE.Vector3(m / 12 * (h * h + l * l), m / 12 * (w * w + l * l), m / 12 * (w * w + h * h)).multiplyScalar(1.25);
    this.invI = new THREE.Vector3(1 / this.Ilocal.x, 1 / this.Ilocal.y, 1 / this.Ilocal.z);
    this.k = m * GRAVITY / (4 * SUSP_STATIC); this.c = 2 * Math.sqrt(this.k * m / 4) * 0.38;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.ang = new THREE.Vector3();
    this.prevPos = new THREE.Vector3(); this.prevQuat = new THREE.Quaternion();
    this.wheelState = WHEEL_DEFS.map(wd => ({ def: wd, comp: 0, prevComp: 0, len: SUSP_REST, contact: false, surf: 0, spin: 0, spinRate: 0, steer: 0, slip: 0, load: 0, lastMark: null, cx: 0, cy: 0, cz: 0, u: 0, vPrev: null, sy: 0, dirt: 0 }));
    this.tagEl = null;
    if (!isPlayer) {
      const el = document.createElement('div'); el.className = 'rival-tag';
      el.textContent = profile.name;
      $('rival-tags-layer').appendChild(el);
      this.tagEl = el;
    }
    this.brain = null;
    this.reset();
  }
  dispose() { // the league swaps cars all the time, so give the GPU memory back
    const m = this.model;
    for (const o of [m.root, m.shadowMesh, m.scorchMesh]) scene.remove(o);
    m.body.geometry.dispose(); m.shadowMesh.geometry.dispose(); m.scorchMesh.geometry.dispose();
    for (const t of [m.liveryMat, m.topMat]) if (t) t.map.dispose();
    for (const t of [m.paint, m.accent, m.liveryMat, m.topMat, m.headMat, m.tailMat, m.podLampMat, m.flameMat, m.armorMat, m.ramMat, m.shadowMat, m.scorchMesh.material]) if (t) t.dispose();
    if (this.tagEl) this.tagEl.remove();
  }

  // ---------------- state reset ----------------
  reset() {
    const slot = this.slot || gridSlot(this.grid);
    const p = trackPoints[slot.idx], t = trackTangents[slot.idx], r = trackRights[slot.idx];
    if (MODE === 'arena') {
      const sp = arenaSpawn(this.id);
      this.pos.set(sp.x, arenaFloorH(sp.x, sp.z) + COM_H + 0.02, sp.z);
      this.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), sp.yaw);
    } else {
      this.pos.set(p.x + r.x * slot.lat, p.y + liftAt(slot.idx, slot.lat) + COM_H + 0.02, p.z + r.z * slot.lat);
      this.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(t.x, t.z));
    }
    this.vel.set(0, 0, 0); this.ang.set(0, 0, 0);
    this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat);
    this.updateBasis();
    for (const w of this.wheelState) { w.comp = SUSP_STATIC; w.prevComp = SUSP_STATIC; w.len = SUSP_REST - SUSP_STATIC; w.contact = true; w.spin = 0; w.steer = 0; w.lastMark = null; w.u = 0; w.vPrev = null; w.sy = 0; w.dirt = 0; w.surf = 0; }
    this.surface = SNOW; this.mu = SURF[SNOW].mu; this.driveSpeed = 0; this.mud = 0; this.paintMud = 0;
    this.drifting = false; this.driftDir = 0; this.driftK = 0; this.pathRate = 0; this.ptsDrift = 0; this.resetDriftScore();
    this.steer = 0; this.throttle = 0; this.brake = 0; this.handbrake = false; this.turboActive = false; this.braking = false; this.mayReverse = false; this.standTime = 0; this.straightStop = false; this.neutralTime = 0;
    this.speed = 0; this.forwardSpeed = 0; this.lateralSpeed = 0; this.slipAudio = 0; this.gear = 'N';
    this.onGround = true; this.wheelsOnGround = 4; this.airTime = 0; this.upsideTimer = 0; this.stuckTimer = 0; this.wrongWayTimer = 0;
    this.wallFree = 1; this.wallHit = 0; this.onCut = false; this.cuts = 0;
    this.alive = true; this.finished = false; this.finishRank = 0; this.finishTime = 0;
    this.hp = 100; this.turbo = 100; this.superCharge = 0; this.superLeft = 0; this.superActive = false; this.armorTimer = 0; this.ramTimer = 0;
    this.zones = { front: 100, rear: 100, left: 100, right: 100 };
    this.detached = {}; this.fireLightSlot = null; this.lastHitBy = null; this.lastHitTime = -99;
    this.tookFrom = {}; this.wreckedBy = null; this.stopTalking();
    this.ptsFinish = 0; this.ptsKO = 0; this.ptsChips = 0; this.ptsSurvival = 0; this.kos = 0; this.smashed = this.smashPts = 0; this.stormAcc = 0; this.surviveTime = 0;
    this.trackIdx = slot.idx; this.trackS = slot.idx; this.trackTx = t.x; this.trackTz = t.z; this.groundY = p.y; this.lateral = slot.lat; this.lap = 1; this.maxIdxThisLap = 0;
    if (MODE === 'arena') { this.trackIdx = 0; this.trackS = 0; this.lateral = 0; this.groundY = this.pos.y - COM_H; const f = _t1.set(0, 0, 1).applyQuaternion(this.quat); this.trackTx = f.x; this.trackTz = f.z; }
    this.totalProgress = slot.idx / TRACK_SAMPLES - 1; this.gone = this.dropped = false; this.wreckTime = 0;
    this.lapStart = 0; this.bestLap = 0; this.lastLap = 0;
    this.smokeTimer = 0; this.fxTimer = 0; this.airSlamCooldown = 0; this.scrapeTimer = 0;
    this.mass = this.cls.mass; this.invMass = 1 / this.mass;
    const m = this.model;
    m.paint.color.setHex(this.profile.primary); m.paint.roughness = 0.32; m.paint.clearcoat = 1; m.paint.emissive.setHex(0);
    m.accent.color.setHex(this.profile.accent); m.liveryMat.color.setHex(0xffffff); m.liveryMat.roughness = 0.32; if (m.topMat) { m.topMat.color.setHex(0xffffff); m.topMat.roughness = 0.32; }
    m.scorchMesh.visible = false; m.exhaustFlame.visible = false; m.armorAura.visible = false; m.ramGlow.visible = false;
    for (const k in m.parts) m.parts[k].visible = true;
    for (const k in m.wheels) { m.wheels[k].attached = true; m.wheels[k].pivot.visible = true; }
    m.root.visible = m.shadowMesh.visible = true;
    resetDents(m);
    if (this.brain) this.brain.reset();
    this.render(1, 0);
  }
  stopTalking() { this.sayUntil = 0; if (this.tagEl) { this.tagEl.textContent = this.profile.name; this.tagEl.classList.remove('talk'); } }
  get totalPoints() { return this.ptsFinish + this.ptsKO + this.ptsChips + this.ptsDrift + this.ptsSurvival + this.smashPts; }
  get yaw() { return Math.atan2(this._F.x, this._F.z); }
  get x() { return this.pos.x; } get y() { return this.pos.y; } get z() { return this.pos.z; }
  get vx() { return this.vel.x; } get vz() { return this.vel.z; }

  updateBasis() {
    this._F = (this._F || new THREE.Vector3()).set(0, 0, 1).applyQuaternion(this.quat);
    this._S = (this._S || new THREE.Vector3()).set(1, 0, 0).applyQuaternion(this.quat);
    this._U = (this._U || new THREE.Vector3()).set(0, 1, 0).applyQuaternion(this.quat);
  }
  localToWorld(lx, ly, lz, out) { return out.set(lx, ly, lz).applyQuaternion(this.quat).add(this.pos); }
  worldToLocalPoint(p, out) { _qi.copy(this.quat).invert(); return out.copy(p).sub(this.pos).applyQuaternion(_qi); }
  pointVelocity(p, out) { _r.copy(p).sub(this.pos); return out.crossVectors(this.ang, _r).add(this.vel); }
  applyInvInertia(vWorld, out) {
    _qi.copy(this.quat).invert();
    out.copy(vWorld).applyQuaternion(_qi);
    out.x *= this.invI.x; out.y *= this.invI.y; out.z *= this.invI.z;
    return out.applyQuaternion(this.quat);
  }
  applyImpulse(p, j, angScale) { // world point & impulse
    this.vel.addScaledVector(j, this.invMass);
    _r.copy(p).sub(this.pos); _t1.crossVectors(_r, j); this.applyInvInertia(_t1, _t2); this.ang.addScaledVector(_t2, angScale === undefined ? 1 : angScale);
  }
  // effective inverse mass along normal at point (for impulse solving)
  invMassAt(p, n) {
    _r.copy(p).sub(this.pos); _t1.crossVectors(_r, n); this.applyInvInertia(_t1, _t2); _t1.crossVectors(_t2, _r);
    return this.invMass + _t1.dot(n);
  }

  // ---------------- controls ----------------
  gatherControls(dt, canDrive) {
    let throttle = 0, brake = 0, steerIn = 0, handbrake = false, wantTurbo = false;
    if (canDrive && this.alive) {
      if (this.isPlayer && !this.finished) {
        const kb = (INPUT.left ? 1 : 0) - (INPUT.right ? 1 : 0);
        steerIn = Math.abs(INPUT.steerAxis) > 0.08 ? INPUT.steerAxis : (kb || INPUT.touchSteer);
        brake = Math.max(INPUT.down ? 1 : 0, INPUT.brakeAxis);
        // One brake button: with steering it throws the car into a slide, without steering it stops the car in a straight line.
        const pulled = INPUT.handbrake, vF = this.forwardSpeed;
        // the same button is the reverse gear once the car stands: at once with a new press, after a short stop when it is still held
        if (pulled && !this.braking) { this.mayReverse = this.canReverse(); this.standTime = 0; }
        this.braking = pulled;
        if (pulled && !this.mayReverse && Math.abs(vF) <= 0.8 && (this.standTime += dt) > REVERSE_AFTER) this.mayReverse = true;
        this.neutralTime = Math.abs(steerIn) > 0.25 ? 0 : this.neutralTime + dt; // changing sides passes through the middle, that is not letting go
        const slide = pulled && (this.neutralTime === 0 || this.drifting && this.neutralTime < DRIFT.neutral);
        if (pulled && !slide) this.drifting = false; else this.updateDrift(slide, steerIn);
        this.straightStop = pulled && !slide;
        if (pulled && !this.drifting) {
          if (slide && vF > 3) handbrake = true; // too slow for a drift: the locked rear axle still helps to turn
          else if (vF > 0.8 || this.mayReverse) brake = 1;
          else handbrake = true; // stopped: hold the car
        }
        // the slide keeps some power on by itself, so one thumb can go from gas to handbrake
        throttle = handbrake || pulled && !this.drifting ? 0 : Math.max(INPUT.up ? 1 : 0, INPUT.throttleAxis, autoGasOn() && !brake && !document.hidden ? 1 : 0, this.drifting && INPUT.handbrake && !brake ? 0.6 : 0);
        if (pulled || brake || this.turbo <= 3 && !this.superReady()) INPUT.nitro = false; // one press burns until the tank is empty or the brake is pressed
        wantTurbo = INPUT.nitro;
        if (wantTurbo && (this.turbo > 3 || this.superReady()) && !handbrake) throttle = 1; // nitro drives the car by itself, the thumb may leave the gas
      } else if (this.brain) {
        const c = this.brain.drive(dt);
        throttle = c.throttle; brake = c.brake; steerIn = c.steer; handbrake = c.handbrake; wantTurbo = c.turbo;
        if (c.slide) { this.updateDrift(handbrake, steerIn); if (this.drifting) handbrake = false; } else this.drifting = false; // the same drift model as the player's
      }
    } else if (!this.alive) { brake = 1; handbrake = true; }
    else { handbrake = true; }
    if (!canDrive || !this.alive || this.isPlayer && this.finished) this.drifting = this.straightStop = false;
    this.driftK = clamp(this.driftK + (this.drifting ? 7 : this.straightStop ? -8 : -3.5) * dt, 0, 1);
    this.throttle = throttle; this.brake = brake; this.handbrake = handbrake;
    // steering: speed-sensitive lock + counter-steer assist
    const v = Math.max(0, this.forwardSpeed);
    const arcade = !this.isPlayer || SETTINGS.assist === 'arcade';
    let target = steerIn * maxSteerLock(this);
    if (this.onGround && v > 4) {
      const beta = Math.atan2(this.lateralSpeed, Math.max(2, Math.abs(this.forwardSpeed)));
      target += clamp(beta * (arcade ? 0.9 : 0.45), -0.35, 0.35) * (handbrake ? 0.4 : 1 - 0.5 * this.driftK);
    }
    const rate = (this.isPlayer && Math.abs(INPUT.steerAxis) < 0.08 ? 4.5 : 7) * dt;
    this.steer += clamp(target - this.steer, -rate, rate);
    // turbo
    const lit = this.turboActive;
    this.turboActive = wantTurbo && (this.turbo > 3 || this.superReady()) && throttle > 0 && this.alive;
    if (this.turboActive && this.superCharge >= 100) { this.superCharge = 0; this.superLeft = NITRO.superTime; if (this.isPlayer) showToast('Супернітро!', 'gold'); }
    this.superActive = this.turboActive && this.superLeft > 0;
    if (this.turboActive && !lit) this.igniteNitro();
    if (this.superActive) this.superLeft -= dt;
    else if (this.turboActive) this.turbo = Math.max(0, this.turbo - 30 * (this.cls.turboUse || 1) * dt); else this.turbo = Math.min(100, this.turbo + 6.5 * (this.cls.turboFill || 1) * dt);
    return steerIn;
  }

  // the kick at the moment the nitro lights up
  igniteNitro() {
    if (this.isPlayer) STATE.shake = Math.max(STATE.shake, this.superActive ? 0.9 : 0.55);
    if (this.isPlayer || this.superActive) spawnShockwave(this.pos.x - this._F.x * 2, this.pos.y - 0.2, this.pos.z - this._F.z * 2, this.superActive ? 0x8b5cf6 : 0xff8a3d, this.superActive ? 6 : 4);
  }
  superReady() { return this.superCharge >= 100 || this.superLeft > 0; }
  canReverse() { return this.forwardSpeed < 1.5; }
  updateDrift(pulled, steerIn) {
    this.driftHeld = pulled;
    const v = this.forwardSpeed, side = Math.sign(steerIn);
    if (!this.drifting) {
      if (pulled && Math.abs(steerIn) > 0.25 && v > DRIFT.minSpeed && this.onGround) { this.drifting = true; this.driftDir = side; }
      return;
    }
    // flick to the other side with the handbrake still on: swing the slide over
    if (pulled && Math.abs(steerIn) > 0.5 && side !== this.driftDir) this.driftDir = side;
    const held = pulled || (Math.abs(steerIn) > 0.2 && side === this.driftDir);
    if (!held || this.speed < DRIFT.keepSpeed || v < 2) this.drifting = false;
  }
  // points grow with angle, speed and length of the slide; a crash loses what is not banked yet
  scoreDrift(dt) {
    const beta = Math.abs(Math.atan2(this.lateralSpeed, Math.max(2, Math.abs(this.forwardSpeed))));
    const sliding = this.onGround && this.speed > 8 && beta > 0.22 && (this.drifting || this.handbrake) && STATE.phase === 'racing' && !this.finished;
    if (sliding) {
      this.driftTime += dt; this.driftGrace = 0.35;
      this.driftMul = this.driftTime > 3 ? 2 : this.driftTime > 1.5 ? 1.5 : 1;
      this.driftPts = Math.min(PTS.driftMax, this.driftPts + 18 * Math.min(1.4, beta / 0.5) * Math.min(1.5, this.speed / 18) * this.driftMul * dt);
    } else if (this.driftPts > 0) {
      this.driftGrace -= dt;
      if (this.driftGrace <= 0) {
        const pts = Math.round(this.driftPts / 5) * 5;
        if (pts >= 10) { this.ptsDrift += pts; this.chargeNitro(pts); if (this.isPlayer) { spawnDamagePopup(this.pos.x, this.pos.y + 2.2, this.pos.z, `+${pts} дрифт, нітро +${Math.round(pts * NITRO.fill)}%`, '#ffffff'); audio.playChip(pts >= 60); } }
        this.resetDriftScore();
      }
    } else this.driftTime = 0;
  }
  // the reward for a drift that ended clean
  chargeNitro(pts) {
    this.turbo = Math.min(100, this.turbo + pts * NITRO.fill);
    if (!this.isPlayer && !this.human && !knowsSuper(this.profile)) return;
    const was = this.superCharge; this.superCharge = Math.min(100, was + pts * NITRO.charge);
    if (this.isPlayer && was < 100 && this.superCharge >= 100) showToast('Супернітро готове! Тисніть нітро', 'gold');
  }
  resetDriftScore() { this.driftPts = 0; this.driftTime = 0; this.driftMul = 1; this.driftGrace = 0; }

  // ---------------- physics step ----------------
  step(dt, canDrive) {
    if (this.gone) return;
    if (this.remote) return this.netStep(dt);
    if (!this.alive && clearsWrecks() && (this.wreckTime += dt) > 6) return this.vanish(); // on a fast track wrecks are towed away
    this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat);
    if (this.armorTimer > 0) this.armorTimer = Math.max(0, this.armorTimer - dt);
    if (this.ramTimer > 0) this.ramTimer = Math.max(0, this.ramTimer - dt);
    if (this.airSlamCooldown > 0) this.airSlamCooldown -= dt;
    const steerIn = this.gatherControls(dt, canDrive);
    this.updateBasis();
    const F = this._F, S = this._S, U = this._U, m = this.mass;
    _force.set(0, -m * GRAVITY, 0); _torque.set(0, 0, 0);

    const arcade = !this.isPlayer || SETTINGS.assist === 'arcade';
    const cls = this.cls, power = cls.power * (this.turboActive ? 1.45 : 1);
    const Pm = 300 * power, aMax = cls.accel * (this.turboActive ? 1.3 : 1);
    const vF = this.vel.dot(F);
    let engineA = 0;
    if (this.alive) {
      if (this.throttle > 0) engineA = this.throttle * Math.min(aMax, Pm / Math.max(Math.abs(vF), 1));
      if (this.brake > 0 && vF < 0.8) engineA = -this.brake * (vF > -12 ? 8 : 0); // reverse
    }
    const brakeForce = vF <= 0.8 ? 0 : this.drifting ? m * (this.driftHeld ? DRIFT.holdDecel : 0) + m * this.brake * DRIFT.brakeDecel : this.brake * TYRE.brake * (cls.brake || 1) * m;
    // engine braking when coasting (driven wheels), helps lift-off rotation
    const engBrake = (this.alive && this.throttle === 0 && this.brake === 0 && Math.abs(vF) > 1) ? 1.3 * m * Math.min(1, Math.abs(vF) / 8) : 0;
    const pro = !arcade, brakeK = cls.brake || 1;

    // pre-pass: suspension compression (for anti-roll)
    const s = cls.scale;
    let contacts = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.wheelState[i], wd = w.def;
      const wh = this.model.wheels[wd.key];
      if (!wh.attached) { w.contact = false; w.comp = 0; continue; }
      this.localToWorld(wd.x * s, MOUNT_Y, wd.z * s, _p);
      const g = groundAt(_p.x, _p.z, this.trackIdx, _gW, this.pos.y);
      w.surf = g.surf; w.edge = g.edge;
      const uy = Math.max(0.25, U.y);
      if (this.speed > 1) g.h += surfaceBump(g.surf, _p.x, _p.z); // ruts and stones shake the suspension
      const d = (_p.y - g.h) / uy;
      w.prevComp = w.comp;
      if (g.h > _p.y + 0.12 || d - WHEEL_R > SUSP_REST) { w.contact = false; w.comp = 0; w.len = SUSP_REST; }
      else {
        w.len = Math.max(0, d - WHEEL_R); w.comp = SUSP_REST - w.len; w.contact = true; contacts++;
        
      }
      w.mx = _p.x; w.my = _p.y; w.mz = _p.z; w.gh = g.h;
      if (w.contact) { groundNormal(_p.x, _p.z, this.trackIdx, g.h, _gn, this.pos.y); w.nx = _gn.x; w.ny = _gn.y; w.nz = _gn.z; }
    }
    const arb = this.k * 0.7;
    const arbF = (this.wheelState[0].contact && this.wheelState[1].contact) ? (this.wheelState[0].comp - this.wheelState[1].comp) * arb : 0;
    const arbR = (this.wheelState[2].contact && this.wheelState[3].contact) ? (this.wheelState[2].comp - this.wheelState[3].comp) * arb : 0;

    let driveWheels = 0, lost = 0; for (const w of this.wheelState) { if (w.contact) driveWheels++; if (!this.model.wheels[w.def.key].attached) lost++; }
    const driveForce = engineA * m * (1 - 0.12 * lost);
    let slipSum = 0, muSum = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.wheelState[i], wd = w.def;
      w.steer = wd.front ? this.steer : 0;
      if (!w.contact) { w.load = 0; w.slip = 0; w.sy = 0; w.vPrev = null; w.u = lerp(w.u, this.alive ? this.throttle * 14 + vF * 0.8 : 0, 0.05); w.spinRate = w.u / WHEEL_R; continue; }
      const cv = (w.comp - w.prevComp) / dt; // compression velocity: softer bump, firmer rebound
      let Fs = this.k * w.comp + this.c * cv * (cv > 0 ? 0.75 : 1.35);
      Fs += (i === 0 ? arbF : i === 1 ? -arbF : i === 2 ? arbR : -arbR);
      if (w.len < 0.03) Fs += this.k * 6 * (0.03 - w.len);
      Fs = clamp(Fs, 0, m * GRAVITY * 2.6);
      w.load = Fs;
      // the ground pushes along its own normal (along the body axis a car with a sagging nose would be pulled forward for free)
      _p.set(w.mx, w.my, w.mz);
      _t1.set(w.nx, w.ny, w.nz).multiplyScalar(Fs); _force.add(_t1);
      _r.copy(_p).sub(this.pos); _t2.crossVectors(_r, _t1); _torque.add(_t2);
      // contact point & velocity
      _p.addScaledVector(U, -(w.len + WHEEL_R));
      w.cx = _p.x; w.cy = w.gh; w.cz = _p.z;
      this.pointVelocity(_p, _v);
      const cs = Math.cos(w.steer), sn = Math.sin(w.steer);
      // tyre axes projected onto the local ground plane (slopes, banks, ramps)
      _gn.set(w.nx, w.ny, w.nz);
      _wf.copy(F).multiplyScalar(cs).addScaledVector(S, sn); _wf.addScaledVector(_gn, -_wf.dot(_gn)).normalize();
      _ws.copy(S).multiplyScalar(cs).addScaledVector(F, -sn); _ws.addScaledVector(_gn, -_ws.dot(_gn)).normalize();
      const vLong = _v.dot(_wf), vLat = _v.dot(_ws);
      const surf = SURF[w.surf], av = Math.abs(vLong);
      // mud sticks to the tyre and costs grip on hard ground until it is driven off
      w.dirt = clamp(w.dirt + surf.dirt * Math.max(av, Math.abs(w.u)) * dt, 0, 1);
      // load sensitivity: an overloaded tyre gives proportionally less grip (weight transfer matters)
      const loadK = clamp(1.1 - 0.1 * Fs / (m * GRAVITY * 0.25), 0.82, 1.1);
      const mu = surfaceGrip(w.surf, av) * cls.grip * loadK * (1 - (surf.dirt < 0 ? w.dirt * DIRT_GRIP_LOSS : 0)) * (this.alive ? 1 : 0.8) * (pro ? 0.94 : 1);
      muSum += mu;
      w.u += vLong - (w.vPrev === null ? vLong : w.vPrev); w.vPrev = vLong; // the wheel is carried along by the car, so only the slip is solved below
      // slip in units of the slip where this surface grips best: sx along the wheel, sy across (builds up over a short roll)
      const vRef = Math.max(av, 3), sx = (w.u - vLong) / vRef / surf.peakX;
      w.sy += (Math.atan2(vLat, av + 2.5) / surf.peakY - w.sy) * Math.min(1, (av + 5) * dt / TYRE.relax);
      const sy = w.sy, rho = Math.hypot(sx, sy), B = Math.tan(Math.PI / 2 / surf.fall);
      const D = mu * Fs, f = rho > 1e-3 ? D * Math.sin(surf.fall * Math.atan(B * rho)) / rho : D * surf.fall * B;
      let Fx = f * sx, Fy = -f * sy * (wd.front ? 1 : lerp(1, DRIFT.rearGrip, this.driftK));
      const FxCap = Math.abs(w.u - vLong) * (m * 0.25) / dt * 0.9, FyCap = Math.abs(vLat) * (m * 0.25) / dt * 0.9; // never push past rest
      Fx = clamp(Fx, -FxCap, FxCap); Fy = clamp(Fy, -FyCap, FyCap);

      // wheel spin: engine torque against the ground; traction control and ABS trim it (weakly in "pro")
      const share = wd.front ? 0.45 : 0.55, locked = (!wd.front && this.handbrake) || !this.alive;
      let Fd = this.alive ? driveForce * surf.drive * share * 2 / Math.max(2, driveWheels) : 0;
      const over = Math.sign(Fd) * sx - (pro ? TYRE.tcsPro : lerp(TYRE.tcs, TYRE.tcsDrift, this.driftK));
      if (over > 0) Fd *= Math.max(0.12, 1 - over * 0.6);
      let Fb = brakeForce * (wd.front ? 0.3 : 0.2) + engBrake * share * 0.5;
      if (locked) Fb = m * 40;
      else if (!pro && brakeForce > 0) Fb = Math.min(Fb, surf.stop * brakeK * m * (wd.front ? 0.3 : 0.2)) * clamp(1.9 + sx * 0.75, 0.08, 1); // ABS lets go when the wheel runs slower than the road
      const M = m * TYRE.wheelMass, K = dt * f / (vRef * surf.peakX); // implicit step: the contact is much stiffer than the time step
      w.u += dt * (Fd - Fx) / (M + K);
      const stop = dt * Fb / (M + K); w.u = Math.abs(w.u) <= stop ? 0 : w.u - Math.sign(w.u) * stop;
      w.spinRate = w.u / WHEEL_R;
      w.slip = clamp(Math.abs(Math.atan2(vLat, av + 2.5)) * 2.2 + clamp((Math.abs(sx) - 1.3) * 0.35, 0, 0.85) * Math.min(1, Math.max(av, Math.abs(w.u)) / 3), 0, 1);
      slipSum += w.slip;
      // soft ground also has to be ploughed through
      if (av > 0.05) Fx -= Math.sign(vLong) * Math.min((surf.roll * (w.surf === BANK || w.surf === GRASS ? 0.35 + 1.4 * w.edge : 1) * Math.min(1, av) + surf.plough * av) * m * 0.25, av * m * 0.25 / dt * 0.5);
      Fy -= vLat * surf.plough * 1.4 * m * 0.25;
      _t1.copy(_wf).multiplyScalar(Fx).addScaledVector(_ws, Fy);
      _force.add(_t1);
      _p.addScaledVector(U, 0.32); // apply slightly above contact to tame rolling
      _r.copy(_p).sub(this.pos); _t2.crossVectors(_r, _t1); _torque.add(_t2);
    }
    // limited-slip differentials pull the two wheels of an axle together
    for (let i = 0; i < 4; i += 2) {
      const l = this.wheelState[i], r = this.wheelState[i + 1];
      if (l.contact && r.contact && this.throttle > 0) { const e = (r.u - l.u) * Math.min(0.5, dt * 14); l.u += e; r.u -= e; }
    }
    this.driveSpeed = (this.wheelState[0].u + this.wheelState[1].u + this.wheelState[2].u + this.wheelState[3].u) / 4;
    if (contacts) { this.mu = muSum / contacts; const rear = this.wheelState[2].contact ? this.wheelState[2] : this.wheelState[3]; if (rear.contact) this.surface = rear.surf; }
    this.wheelsOnGround = contacts;
    this.onGround = contacts >= 2;
    this.slipAudio = this.onGround ? clamp(slipSum / 4 * (this.speed / 20), 0, 1.2) : 0;

    // nitro pushes the body like a rocket, so it works even where the tyres slip
    if (this.turboActive && this.onGround && !this.drifting) _force.addScaledVector(F, m * (this.superActive ? NITRO.superThrust : NITRO.thrust) * (cls.nitro || 1));

    // aero drag (top speed), downforce
    const topV = cls.top * (this.superActive ? 1.32 : this.turboActive ? 1.18 : 1);
    const cdA = (Pm / topV - 0.3) / (topV * topV) * m;
    const vh = Math.hypot(this.vel.x, this.vel.z);
    _force.x -= this.vel.x * vh * cdA; _force.z -= this.vel.z * vh * cdA;
    if (this.onGround) _force.addScaledVector(U, -vh * vh * 0.18 * m / 100);

    // arcade yaw helper & stability
    const yawRate = this.ang.dot(U);
    if (this.onGround && this.alive) {
      const wb = 2.64 * s;
      const rMax = this.mu * GRAVITY * (this.handbrake ? 2.2 : 1.25) / Math.max(5, Math.abs(vF));
      const targetYaw = clamp(vF * Math.tan(this.steer) / wb, -rMax, rMax);
      const help = (arcade ? 0.45 : 0.2) * (this.handbrake ? 1.5 : 1);
      const err = targetYaw - yawRate;
      _torque.addScaledVector(U, err * this.Ilocal.y * help * 6 * (1 - this.driftK));
      if (this.driftK > 0) {
        // steer the slide angle: into the corner = deeper, neutral = shallower, opposite = straighten up
        const into = steerIn * this.driftDir;
        const depth = (this.driftHeld ? DRIFT.angle : DRIFT.coastAngle) * (pro ? 1.2 : 1) * (this.drifting ? 0.65 + 0.35 * clamp(into, -1, 1) : 0);
        const slide = Math.atan2(this.vel.dot(S), Math.max(2, Math.abs(vF)));
        const want = clamp(this.pathRate + (slide + this.driftDir * depth) * (pro ? 3.2 : 4.2), -2.8, 2.8);
        _torque.addScaledVector(U, (want - yawRate) * this.Ilocal.y * 9 * this.driftK);
        // a held slide also pulls the path tighter than plain steering would
        if (this.drifting && vh > 4) { const pull = this.mu * 4.5 * m * this.driftK * this.driftDir * Math.min(1, Math.abs(slide) / 0.4); _force.x += this.vel.z / vh * pull; _force.z -= this.vel.x / vh * pull; }
      }
      // braking without steering: the nose follows the direction of travel, so the car never swings round
      if (this.straightStop && vh > 1.5 && vF > 0) _torque.addScaledVector(U, (clamp(this.pathRate + Math.atan2(this.vel.dot(S), Math.max(2, vF)) * 4.2, -2.8, 2.8) - yawRate) * this.Ilocal.y * 9 * (1 - this.driftK));
      // stability: if sliding badly sideways and not handbraking, damp yaw
      const beta = Math.atan2(this.vel.dot(S), Math.max(2, Math.abs(vF)));
      if (!this.handbrake && this.driftK < 0.1 && Math.abs(beta) > 0.45) _torque.addScaledVector(U, -yawRate * this.Ilocal.y * (arcade ? 2.2 : 0.8));
    }
    if (!this.onGround) {
      // air control: steer yaws a little, auto-level pitch/roll (arcade)
      _torque.addScaledVector(U, steerIn * this.Ilocal.y * 1.4);
      // throttle lifts the nose, brake drops it (wheel reaction torque) — lets you square up landings
      _torque.addScaledVector(S, (this.brake - this.throttle) * this.Ilocal.x * (arcade ? 0.6 : 1.1));
      const tip = MODE === 'arena' && ARENA.deck && U.y < 0.93 ? 1 : 0; // rolled slowly off the second floor: get level before the ground comes
      const lev = (arcade ? 5 : 1.5) + tip * 16;
      _t1.crossVectors(U, _t2.set(0, 1, 0)); // axis to rotate U toward up
      _torque.addScaledVector(_t1, this.Ilocal.x * lev);
      _t1.copy(this.ang); _t1.addScaledVector(U, -this.ang.dot(U));
      _torque.addScaledVector(_t1, -this.Ilocal.x * (1.2 + tip * 3));
    } else if (U.y < 0.85) {
      // anti-rollover righting torque
      _t1.crossVectors(U, _t2.set(0, 1, 0));
      _torque.addScaledVector(_t1, this.Ilocal.z * (arcade ? 9 : 4) * (1 - U.y));
    }

    // body-ground contact (corners): bottoming out, rollovers, missing wheels
    let scraping = false;
    for (let c = 0; c < 8; c++) {
      const bc = BODY_CORNERS[c];
      this.localToWorld(bc[0] * s, bc[1] * s, bc[2] * s, _p);
      const g = groundAt(_p.x, _p.z, this.trackIdx, _gW, this.pos.y);
      let pen = g.h - _p.y;
      if (pen <= 0) continue;
      if (g.rampIdx >= 0 && pen > 0.7) continue; // corner is inside a ramp wedge: that's a wall hit, handled by resolveRampWalls
      groundNormal(_p.x, _p.z, this.trackIdx, g.h, _gn, this.pos.y); pen *= _gn.y;
      this.pointVelocity(_p, _v);
      const vn = _v.dot(_gn);
      let Fn = pen * m * 260 - vn * m * 14; if (Fn <= 0) continue;
      Fn = Math.min(Fn, m * GRAVITY * 6);
      _t1.copy(_gn).multiplyScalar(Fn);
      _v.addScaledVector(_gn, -vn); // tangential sliding velocity
      const vt = _v.length();
      if (vt > 0.01) { const fr = Math.min((this.alive ? 0.25 : 0.55) * Fn, vt * m * 0.25 / dt) / vt; _t1.addScaledVector(_v, -fr); }
      _force.add(_t1); _r.copy(_p).sub(this.pos); _t2.crossVectors(_r, _t1); _torque.add(_t2);
      if (vt > 6) scraping = true;
      if (pen > 0.6) this.pos.y += (pen - 0.6); // never sink
    }
    if (scraping) { this.scrapeTimer += dt; if (this.scrapeTimer > 0.05) { this.scrapeTimer = 0; emitSparks(this.pos.x, this.pos.y - 0.3, this.pos.z, 2, 5); } }

    // integrate linear
    const vx0 = this.vel.x, vz0 = this.vel.z;
    this.vel.addScaledVector(_force, dt / m);
    // how fast the direction of travel turns (the drift controller follows it)
    const v2 = vx0 * vx0 + vz0 * vz0;
    this.pathRate = v2 > 9 ? lerp(this.pathRate, clamp((vz0 * this.vel.x - vx0 * this.vel.z) / v2 / dt, -2, 2), 0.1) : 0;
    this.pos.addScaledVector(this.vel, dt);
    // integrate angular (body frame inertia)
    this.applyInvInertia(_torque, _t1); this.ang.addScaledVector(_t1, dt);
    const ad = this.onGround ? 0.6 : 0.25; this.ang.multiplyScalar(Math.max(0, 1 - ad * dt));
    if (this.ang.lengthSq() > 144) this.ang.setLength(12);
    _dq.set(this.ang.x * dt * 0.5, this.ang.y * dt * 0.5, this.ang.z * dt * 0.5, 0).multiply(this.quat);
    this.quat.x += _dq.x; this.quat.y += _dq.y; this.quat.z += _dq.z; this.quat.w += _dq.w; this.quat.normalize();
    this.updateBasis();

    // world limits: barrier & ramp walls
    this.resolveBarrier();
    this.resolveRampWalls();
    if (MODE === 'arena' && ARENA.deck) this.resolveSlab();

    // derived values
    this.forwardSpeed = this.vel.dot(this._F); this.lateralSpeed = this.vel.dot(this._S);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (!this.onGround) this.airTime += dt;
    else {
      if (this.airTime > 0.45) this.onLand();
      this.airTime = 0;
    }
    if (!this.alive) this.wreckFx(dt); else { this.scoreDrift(dt); this.driveFx(dt); }
    this.updateProgress(dt);
    this.checkUpsideDown(dt);
    // safety net: never fall through the world
    if (!(this.pos.y > this.groundY - 6)) {
      if (this.alive) this.recover(false);
      else { this.pos.y = groundAt(this.pos.x, this.pos.z, this.trackIdx, _gW, this.pos.y).h + COM_H + 0.3; this.vel.set(0, 0, 0); this.ang.set(0, 0, 0); this.prevPos.copy(this.pos); }
    }
  }

  onLand() {
    const k = clamp(this.airTime / 1.2, 0.3, 1);
    const hard = isHard(this.surface) || this.surface === LAWN;
    emitSnowRing(this.pos.x, this.pos.y - COM_H, this.pos.z, k, hard);
    if (hard && k > 0.5) emitSparks(this.pos.x, this.pos.y - COM_H + 0.1, this.pos.z, Math.round(k * 12), 9);
    if (this.isPlayer) {
      STATE.shake = Math.max(STATE.shake, 0.25 + k * 0.4); audio.playLand(k);
      if (this.airTime > 0.6) { this.turbo = Math.min(100, this.turbo + 20); showToast('Стрибок! +20% нітро', 'gold'); }
    }
  }

  // ---------- edge of the road ----------
  // Points around the body that stick out past the wall become contacts. The wall gives way like a spring with a damper and
  // rubs along the car: a glancing touch straightens the car up and lets it slide on, a head-on one eats the speed without a bounce.
  resolveBarrier() {
    const F = this._F, S = this._S, x = this.pos.x, z = this.pos.z, reach = Math.hypot(this.halfL, this.halfW) + 0.1;
    let n = 0;
    if (MODE === 'arena') {
      if (arenaEdge(x, z).d + reach > 0) for (const [a, b] of WALL_PROBES) {
        const px = x + S.x * a * this.halfW + F.x * b * this.halfL, pz = z + S.z * a * this.halfW + F.z * b * this.halfL, e = arenaEdge(px, pz);
        if (e.d > 0) n = addContact(n, px, pz, e.nx, e.nz, e.d, WALL.arenaMu);
      } else if (ARENA.deck) n = this.deckContacts(reach);
      if (ARENA.city) n = cityContacts(this, n);
    } else {
      const C = TRACK.cut, c = C && inCutBox(C, x, z) ? queryCut(C, x, z, _cqB) : null, nearCut = c && c.dist < C.wall + 4;
      const m = nearCut && c.deep ? null : queryMain(x, z, this.trackIdx, _tqB), byMain = m && m.dist + reach > BARRIER_LAT, byCut = nearCut && (!m || m.dist > HALF_ROAD - 3);
      if (TRACK.town) n = cityContacts(this, n); // trees and lamps on the pavement
      if (!n && !byMain && !(byCut && !m && c.dist + reach > C.wall)) return this.leaveWall();
      for (const [a, b] of WALL_PROBES) {
        const dx = S.x * a * this.halfW + F.x * b * this.halfL, dz = S.z * a * this.halfW + F.z * b * this.halfL;
        const lm = m ? m.lateral + dx * m.rx + dz * m.rz : 0, om = m ? Math.abs(lm) - BARRIER_LAT : 99;
        const lc = byCut ? c.lateral + dx * c.rx + dz * c.rz : 0, oc = byCut ? Math.abs(lc) - C.wall : 99;
        if (om <= 0 || oc <= 0 || n >= _contacts.length) continue; // on the main road or on the side road
        if (oc < om) n = addContact(n, x + dx, z + dz, -c.rx * Math.sign(lc), -c.rz * Math.sign(lc), oc, WALL.logMu);
        else { n = addContact(n, x + dx, z + dz, -m.rx * Math.sign(lm), -m.rz * Math.sign(lm), om, WALL.mu); if (om > 0.05) pushBarrier(m.idx + Math.round((dx * m.tx + dz * m.tz) / SAMPLE_LEN), Math.sign(lm), Math.min(0.9, om)); }
      }
      if (byCut) for (const p of C.posts) n = this.postContact(n, p); // stumps at the corners of the mouths
    }
    if (n) this.solveWall(n); else this.leaveWall();
  }
  postContact(n, p) { // a round post against the box of the car
    const F = this._F, S = this._S, x = this.pos.x, z = this.pos.z;
    const dx = p.x - x, dz = p.z - z, a = clamp(dx * S.x + dz * S.z, -this.halfW, this.halfW), b = clamp(dx * F.x + dz * F.z, -this.halfL, this.halfL);
    const px = x + S.x * a + F.x * b, pz = z + S.z * a + F.z * b, ex = px - p.x, ez = pz - p.z, d = Math.hypot(ex, ez);
    return d < p.r && d > 1e-4 ? addContact(n, px, pz, ex / d, ez / d, p.r - d, WALL.logMu) : n;
  }
  // second floor: pillars for a car below, railings (from either side) for a car on top
  deckContacts(reach) {
    const D = ARENA.deck, F = this._F, S = this._S, lx = this.pos.x - ARENA.cx, lz = this.pos.z - ARENA.cz, y = this.pos.y; let n = 0;
    if (Math.max(Math.abs(lx), Math.abs(lz)) > D.half + reach) return 0;
    if (!onUpperFloor(y)) { for (const p of D.pillars) if (n < _contacts.length && Math.abs(p.x - this.pos.x) < reach + p.r && Math.abs(p.z - this.pos.z) < reach + p.r) n = this.postContact(n, p); return n; }
    if (y > D.h + 1.5) return 0; // flying over them
    for (const [ax, side, from, to] of D.rails) {
      const across = (ax === 'x' ? lx : lz) * side, inside = across < D.half ? 1 : -1; if (Math.abs(across - D.half) > reach) continue;
      for (const [a, b] of WALL_PROBES) {
        const dx = S.x * a * this.halfW + F.x * b * this.halfL, dz = S.z * a * this.halfW + F.z * b * this.halfL, out = ((ax === 'x' ? lx + dx : lz + dz) * side - D.half) * inside, along = ax === 'x' ? lz + dz : lx + dx;
        if (out > 0 && along > from && along < to && n < _contacts.length) n = addContact(n, this.pos.x + dx, this.pos.z + dz, ax === 'x' ? -side * inside : 0, ax === 'x' ? 0 : -side * inside, out, WALL.arenaMu);
      }
    }
    return n;
  }
  // the slab itself: a ceiling for cars below, and an edge for a jump that falls short or a car dropping past it
  resolveSlab() {
    const D = ARENA.deck, y = this.pos.y; if (onUpperFloor(y) || y < D.h - D.slab - 0.95) return;
    if (overDeck(this.pos.x, this.pos.z)) { this.pos.y = D.h - D.slab - 0.95; if (this.vel.y > 0) { if (this.vel.y > 3) { emitSparks(this.pos.x, D.h - D.slab, this.pos.z, 8, 6); if (this.isPlayer) audio.playClang(0.5); } this.vel.y = 0; } return; }
    const lx = this.pos.x - ARENA.cx, lz = this.pos.z - ARENA.cz, a = Math.max(Math.abs(lx), Math.abs(lz)), hatch = a < D.hole;
    let nx = 0, nz = 0, pen = 0; // towards the middle of the hatch, or away from the deck
    for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1], [0, 1], [0, -1]]) {
      const px = lx + this._S.x * sx * this.halfW + this._F.x * sz * this.halfL, pz = lz + this._S.z * sx * this.halfW + this._F.z * sz * this.halfL, b = Math.max(Math.abs(px), Math.abs(pz));
      const d = hatch ? b - D.hole : D.half - b; if (d <= pen) continue;
      pen = d; if (hatch) { nx = Math.abs(px) >= Math.abs(pz) ? -Math.sign(px) : 0; nz = nx ? 0 : -Math.sign(pz); } else { nx = Math.abs(lx) >= Math.abs(lz) ? Math.sign(lx) : 0; nz = nx ? 0 : Math.sign(lz); }
    }
    if (!pen) return;
    const push = Math.min(pen, 6 * FIXED_DT), v = -(this.vel.x * nx + this.vel.z * nz); this.pos.x += nx * push; this.pos.z += nz * push;
    if (v <= 0) return;
    this.vel.x += nx * v * 1.15; this.vel.z += nz * v * 1.15;
    if (v > 5) { _wp.set(this.pos.x - nx * 2, y, this.pos.z - nz * 2); emitSparks(_wp.x, y + 0.3, _wp.z, 14, 9); if (this.isPlayer) { audio.playClang(Math.min(1, v / 18)); STATE.shake = Math.max(STATE.shake, Math.min(0.7, v * 0.035)); } if (v > 9) this.applyDamage(this.zoneOfWorldPoint(_wp), (v - 8) * 0.7, null, _wp); }
  }
  leaveWall() { this.wallFree = Math.min(1, this.wallFree + FIXED_DT); this.wallHit = 0; }
  solveWall(n) {
    const dt = FIXED_DT; let deep = 0, hit = 0, at = null, slide = 0;
    for (let i = 0; i < n; i++) {
      const c = _contacts[i]; c.p.y = this.pos.y - 0.12; // bumper height, a little below the centre of mass
      const inv = this.invMassAt(c.p, c.n), me = 1 / inv, k = me * WALL.stiff * WALL.stiff, d = 2 * me * WALL.damp * WALL.stiff;
      c.g = 1 / (dt * (d + dt * k)); c.bias = c.pen * dt * k * c.g; c.M = 1 / (inv + c.g); c.Mt = 1 / this.invMassAt(c.p, c.t); c.jn = c.jt = 0;
      this.pointVelocity(c.p, _v); c.vn = -_v.dot(c.n); if (c.vn > hit) { hit = c.vn; at = c; } slide = Math.max(slide, Math.abs(_v.dot(c.t)));
      if (c.pen > deep) { deep = c.pen; if (!at) at = c; }
    }
    for (let it = 0; it < 6; it++) for (let i = 0; i < n; i++) {
      const c = _contacts[i];
      this.pointVelocity(c.p, _v); let j = Math.max(0, c.jn + (c.bias - _v.dot(c.n) - c.g * c.jn) * c.M); const dj = j - c.jn; c.jn = j;
      this.applyImpulse(c.p, _wj.copy(c.n).multiplyScalar(dj));
      this.pointVelocity(c.p, _v); const lim = c.jn * c.mu; j = clamp(c.jt - _v.dot(c.t) * c.Mt, -lim, lim); const dt2 = j - c.jt; c.jt = j;
      this.applyImpulse(c.p, _wj.copy(c.t).multiplyScalar(dt2));
    }
    if (deep > WALL.maxDepth) for (let i = 0; i < n; i++) { const c = _contacts[i]; if (c.pen === deep) { this.pos.x += c.n.x * (deep - WALL.maxDepth); this.pos.z += c.n.z * (deep - WALL.maxDepth); break; } }
    if (!at) return;
    // one crash = one bang: a new one counts after a gap, or when another corner slams in much harder
    if (hit > 2.5 && (this.wallFree > 0.2 || hit > this.wallHit * 1.4 + 3)) this.wallImpact(at, hit);
    this.wallHit = Math.max(this.wallHit * 0.97, hit); this.wallFree = 0;
    this.scrapeTimer += dt;
    if (slide > 6 && this.scrapeTimer > 0.06) {
      this.scrapeTimer = 0; const k = Math.min(1, slide / 30);
      if (Math.random() < 0.4 + k * 0.5) emitSparks(at.p.x, at.p.y, at.p.z, 1 + Math.round(k * 2), 5);
      emitSurfaceSpray(this.edgeSurface, at.p.x, at.p.y - 0.4, at.p.z, -this.vel.x * 0.4, -this.vel.z * 0.4, 0.8 + k * 0.5, 0.6);
      if (this.isPlayer && this.alive) { audio.playScrape(0.4 + k * 0.6); STATE.shake = Math.max(STATE.shake, 0.05 + k * 0.07); }
    }
  }
  get edgeSurface() { return inTown() ? PAVING : MODE === 'arena' && ARENA.deck ? STEEL : MODE !== 'arena' && TRACK.season && TRACK.season(this.pos.x, this.pos.z) > 0.5 ? GRASS : SNOW; }
  wallImpact(c, v) {
    this.resetDriftScore(); // a drift counts only when it ends clean
    const p = _wp.copy(c.p), k = Math.min(1, v / 24), hard = MODE === 'arena' ? ARENA.hard : 1;
    emitSparks(p.x, p.y + 0.2, p.z, Math.round((2 + v * 0.8) * (hard > 1 ? 1.8 : 1)), 8);
    for (let i = 0; i < 4 + v * 0.7; i++) emitSurfaceSpray(this.edgeSurface, p.x, p.y - 0.3, p.z, c.n.x * v * 0.7, c.n.z * v * 0.7, 0.8 + k * 0.9, 0.6);
    if (this.isPlayer) { audio.playCrash(0.15 + k * 0.75); if (hard > 1) audio.playClang(0.25 + k * 0.75); STATE.shake = Math.max(STATE.shake, Math.min(0.9, v * 0.04)); }
    // only the speed into the wall hurts, so scraping along costs time but not the car
    if (v > 7) this.applyDamage(this.zoneOfWorldPoint(p), Math.pow(v - 7, 1.2) * 0.62 * hard, null, p);
  }

  resolveRampWalls() {
    const ramps = activeRamps();
    for (let i = 0; i < ramps.length; i++) {
      const r = ramps[i];
      const far = Math.max(12, (r.reach || 0) + 3);
      if (Math.abs(this.pos.x - r.x) > far || Math.abs(this.pos.z - r.z) > far || r.arena && r.y > 0 && !onUpperFloor(this.pos.y)) continue;
      const [lx, lz] = rampLocal(r, this.pos.x, this.pos.z);
      // car extent along ramp axes
      const fl = this._F.x * r.cos - this._F.z * r.sin, fz = this._F.x * r.sin + this._F.z * r.cos;
      const sl = this._S.x * r.cos - this._S.z * r.sin, sz = this._S.x * r.sin + this._S.z * r.cos;
      const ex = Math.abs(fl) * this.halfL + Math.abs(sl) * this.halfW, ez = Math.abs(fz) * this.halfL + Math.abs(sz) * this.halfW;
      const hw = r.wid * 0.5 + ex, hl = r.len * 0.5 + ez;
      if (Math.abs(lx) > hw || Math.abs(lz) > hl) continue;
      const baseY = r.arena ? r.y : queryTrack(this.pos.x, this.pos.z, this.trackIdx, _tqC).y;
      const deckH = rampProfile(r, clamp(lz, -r.len / 2, r.len / 2));
      const carBottom = this.pos.y - COM_H - baseY;
      if (carBottom > deckH - 0.45) continue; // above the deck: fine
      if ((lz < -r.len * 0.5 + 1.2 || r.kind === 'table' && lz > r.len * 0.5 - 1.2) && Math.abs(lx) < r.wid * 0.5) continue; // entering from the front slope
      const penX = hw - Math.abs(lx), penZ = hl - Math.abs(lz);
      let nlx = 0, nlz = 0, pen;
      if (penX < penZ || lz < 0 || r.kind === 'table') { nlx = Math.sign(lx) || 1; pen = penX; } else { nlz = Math.sign(lz) || 1; pen = penZ; }
      const nx = nlx * r.cos + nlz * r.sin, nz = -nlx * r.sin + nlz * r.cos;
      this.pos.x += nx * (pen + 0.02); this.pos.z += nz * (pen + 0.02);
      _p.set(this.pos.x - nx * ex, this.pos.y, this.pos.z - nz * ex);
      this.pointVelocity(_p, _v);
      const vn = _v.x * nx + _v.z * nz;
      if (vn < 0) {
        _t2.set(nx, 0, nz);
        const jn = -(1 + 0.3) * vn / this.invMassAt(_p, _t2);
        _t1.set(nx * jn, 0, nz * jn); this.applyImpulse(_p, _t1, 0.5);
        const imp = -vn;
        if (imp > 4) {
          emitSparks(_p.x, _p.y + 0.3, _p.z, 10, 10);
          if (this.isPlayer) { audio.playCrash(Math.min(0.7, imp / 20)); STATE.shake = Math.max(STATE.shake, Math.min(0.6, imp * 0.035)); }
          if (imp > 9) this.applyDamage(this.zoneOfWorldPoint(_p), (imp - 8) * 0.85, null, _p);
        }
      }
    }
  }

  zoneOfWorldPoint(p) {
    this.worldToLocalPoint(p, _t1);
    const fz = _t1.z / this.halfL, sx = _t1.x / this.halfW;
    if (Math.abs(fz) > Math.abs(sx) * 0.9) return fz >= 0 ? 'front' : 'rear';
    return sx >= 0 ? 'left' : 'right';
  }

  checkUpsideDown(dt) {
    if (!this.alive) return;
    if (this._U.y < 0.25 && this.speed < 4) { this.upsideTimer += dt; if (this.upsideTimer > 1.6) this.recover(true); }
    else this.upsideTimer = 0;
    // hung up on an edge (no wheels touching, not moving): put it back on its wheels
    if (this.wheelsOnGround < 2 && this.speed < 1.2 && Math.abs(this.vel.y) < 0.6) { this.hungTimer = (this.hungTimer || 0) + dt; if (this.hungTimer > 1.5) { this.hungTimer = 0; this.recover(false); } }
    else this.hungTimer = 0;
  }
  recover(flipped) {
    if (MODE === 'arena') {
      if (ARENA.city) { // the nearest open spot, facing the longest free way
        const k = navFree(this.pos.x, this.pos.z, 3.2), x = navX(k), z = navZ(k); let yaw = 0, far = 0;
        for (let i = 0; i < 16; i++) { const a = this.yaw + (i & 1 ? 1 : -1) * (i + 1 >> 1) * Math.PI / 8; let d = 4; while (d < 40 && navLine(x, z, x + Math.sin(a) * d, z + Math.cos(a) * d, CAR_GAP)) d += 6; if (d > far + 7) { far = d; yaw = a; } }
        return this.putDown(x, COM_H + 0.6, z, yaw, flipped);
      }
      let dx = this.pos.x - ARENA.cx, dz = this.pos.z - ARENA.cz, r = Math.hypot(dx, dz) || 1;
      const up = onUpperFloor(this.pos.y) && overDeck(this.pos.x, this.pos.z), rr = Math.min(r, ARENA.flatR - 4, (STATE.stormR || ARENA.wallR) - 4), a0 = Math.atan2(dz, dx);
      let x = ARENA.cx + dx / r * rr, z = ARENA.cz + dz / r * rr;
      // the nearest free spot: around the same circle, then closer to the middle and further out
      search: for (const q of [rr, rr - 4, rr + 4, rr - 8, 11, 24]) for (let k = 0; k < 24; k++) {
        const a = a0 + (k & 1 ? 1 : -1) * (k + 1 >> 1) * 0.13, qx = ARENA.cx + Math.cos(a) * q, qz = ARENA.cz + Math.sin(a) * q;
        if (q > 2 && arenaClear(qx, qz, 2.6, up)) { x = qx; z = qz; break search; }
      }
      return this.putDown(x, (up ? ARENA.deck.h : arenaFloorH(x, z)) + COM_H + 0.6, z, Math.atan2(ARENA.cx - x, ARENA.cz - z), flipped);
    }
    const q = queryTrack(this.pos.x, this.pos.z, this.trackIdx, _tqC);
    const hw = q.cut ? TRACK.cut.half - 1.6 : HALF_ROAD - 3, lat = clamp(q.lateral, -hw, hw) * (flipped ? 1 : 0.4);
    // keep away from ramps
    let x = q.px + q.rx * lat, z = q.pz + q.rz * lat;
    this.pos.set(x, q.y + COM_H + 0.6, z);
    this.quat.setFromAxisAngle(_t1.set(0, 1, 0), Math.atan2(q.tx, q.tz));
    this.vel.set(q.tx * 6, 0, q.tz * 6); this.ang.set(0, 0, 0);
    this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat); this.upsideTimer = 0; this.stuckTimer = 0;
    this.updateBasis();
    if (flipped) this.applyDamage('front', 4, this.lastHitBy && STATE.elapsed - this.lastHitTime < 4 ? this.lastHitBy : null, null, true);
    if (this.isPlayer) showToast('Авто повернуто на трасу', '');
  }

  putDown(x, y, z, yaw, flipped) { // back on the wheels, on an arena
    this.pos.set(x, y, z); this.quat.setFromAxisAngle(_t1.set(0, 1, 0), yaw); this.vel.set(0, 0, 0); this.ang.set(0, 0, 0);
    this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat); this.upsideTimer = 0; this.stuckTimer = 0;
    this.updateBasis();
    if (flipped) this.applyDamage('front', 4, this.lastHitBy && STATE.elapsed - this.lastHitTime < 4 ? this.lastHitBy : null, null, true);
    if (this.isPlayer) showToast('Авто знову на колесах', '');
  }

  // ---------------- per-step effects ----------------
  driveFx(dt) {
    this.fxTimer += dt;
    const F = this._F;
    for (let i = 0; i < 4; i++) {
      const w = this.wheelState[i];
      if (!w.contact) { w.lastMark = null; continue; }
      const surf = SURF[w.surf];
      // tyre tracks (rear wheels always, fronts only when sliding)
      if (!w.def.front || w.slip > 0.45) {
        const slide = Math.max(this.driftK, this.handbrake ? 0.8 : 0);
        let a = clamp(0.07 + w.slip * 0.45 + slide * 0.35, 0, 0.85) * (w.surf === ICE ? 0.6 : 1), tint = surf.mark;
        if (w.surf === MUD) a = clamp(a + 0.4, 0, 0.9);
        else if (w.dirt > 0.08) { tint = SURF[MUD].mark; a = clamp(a + w.dirt * 0.6, 0, 0.85); } // muddy tyres paint the clean road
        else if (isHard(w.surf)) a = clamp((w.slip - 0.25) * 1.1 + slide * 0.35, 0, 0.8);
        if (!tint || a < 0.03) w.lastMark = null;
        else if (!w.lastMark) w.lastMark = [w.cx, w.cy, w.cz];
        else {
          const dx = w.cx - w.lastMark[0], dz = w.cz - w.lastMark[2];
          if (dx * dx + dz * dz > 0.5) {
            addSkidSegment(w.lastMark[0], w.lastMark[1] + 0.035, w.lastMark[2], w.cx, w.cy + 0.035, w.cz, (0.3 + slide * 0.16) * this.cls.scale, a, tint);
            w.lastMark[0] = w.cx; w.lastMark[1] = w.cy; w.lastMark[2] = w.cz;
          }
        }
      }
      // spray
      if (this.fxTimer > 0.03 && !w.def.front) {
        const k = (w.slip * 1.5 + this.driftK * 1.2 + surf.spray * Math.min(1, this.speed / 20)) * (QL === QUALITY_LEVELS[2] ? 0.5 : 1);
        if (k > 0.35 && Math.random() < k) emitSurfaceSpray(w.surf, w.cx, w.cy, w.cz, -this.vel.x * 0.6, -this.vel.z * 0.6, Math.min(1.8, 0.7 + k * 0.4), Math.max(w.slip, this.driftK));
      }
    }
    // the body gets dirty in mud and washes off in water and snow
    const wash = this.surface === MUD ? 0.16 : this.surface === WATER ? -0.5 : isHard(this.surface) || this.surface === GRAVEL || this.surface === LAWN ? 0 : -0.035;
    this.mud = clamp(this.mud + wash * Math.min(1, this.speed / 12) * dt, 0, 1);
    if (Math.abs(this.mud - this.paintMud) > 0.03) { this.paintMud = this.mud; this.model.paint.color.setHex(this.profile.primary).lerp(MUD_PAINT, this.mud * 0.72); }
    if (this.fxTimer > 0.03) {
      this.fxTimer = 0;
      if (this.turboActive) for (const x of [-0.55, 0.55]) { const p = this.localToWorld(x * this.cls.scale, 0.32 - COM_H, -2.4 * this.cls.scale, _p); emitTurboFlame(p.x, p.y, p.z, F.x, F.z, this.superActive); }
      let missing = 0; for (const k in this.model.wheels) if (!this.model.wheels[k].attached) missing++;
      if (missing && this.speed > 6 && Math.random() < 0.5) emitSparks(this.pos.x, this.pos.y - 0.4, this.pos.z, 1, 5);
    }
    if (this.hp < 60) {
      this.smokeTimer += dt;
      const rate = this.hp < 15 ? 0.05 : this.hp < 30 ? 0.08 : 0.14;
      if (this.smokeTimer > rate) {
        this.smokeTimer = 0;
        const p = this.localToWorld(0, 0.9 - COM_H, 1.4 * this.cls.scale, _p);
        if (this.hp < 15) { emitFire(p.x, p.y - 0.4, p.z, 0.7); emitSmoke(p.x, p.y - 0.6, p.z); }
        else if (this.hp < 30) emitSmoke(p.x, p.y - 0.6, p.z);
        else emitSmoke(p.x, p.y - 0.6, p.z, 0.78, 0.8);
      }
    }
  }
  wreckFx(dt) {
    this.model.scorchMesh.position.set(this.pos.x, this.groundY + 0.06, this.pos.z);
    if (this.fireLightSlot && this.fireLightSlot.owner === this) {
      this.fireLightSlot.light.position.set(this.pos.x, this.pos.y + 1.6, this.pos.z);
      this.fireLightSlot.light.intensity = (currentTod.night ? 9 : 4) * (0.8 + Math.sin(STATE.elapsed * 17 + this.id) * 0.15 + Math.random() * 0.15);
    }
    this.smokeTimer += dt;
    if (this.smokeTimer > 0.05) {
      this.smokeTimer = 0;
      emitFire(this.pos.x, this.pos.y + 0.1, this.pos.z, 1.2);
      if (Math.random() < 0.6) emitSmoke(this.pos.x, this.pos.y + 0.4, this.pos.z, 0.06, 1.4);
      if (Math.random() < 0.15) emitSparks(this.pos.x, this.pos.y + 0.6, this.pos.z, 1, 4);
    }
  }

  // ---------------- race progress ----------------
  updateProgress(dt) {
    if (MODE === 'arena') {
      this.groundY = ARENA.deck ? groundAt(this.pos.x, this.pos.z, 0, _gW, this.pos.y).h : arenaFloorH(this.pos.x, this.pos.z); this.trackTx = this._F.x; this.trackTz = this._F.z;
      if (this.alive && STATE.phase === 'racing') this.surviveTime += dt;
      return;
    }
    const q = queryTrack(this.pos.x, this.pos.z, this.trackIdx, _tqC);
    const prevIdx = this.trackIdx;
    this.trackIdx = q.idx; this.trackS = q.s; this.lateral = q.lateral; this.groundY = q.y;
    this.trackTx = q.tx; this.trackTz = q.tz;
    const was = this.onCut; this.onCut = q.cut;
    if (!this.alive) return;
    if (q.cut && !was) this.cutFrom = q.u;
    if (was && !q.cut && this.cutFrom < TRACK.cut.len * 0.35 && this.cutU > TRACK.cut.len * 0.65) this.cuts++;
    if (q.cut) this.cutU = q.u;
    if (q.cut && this.isPlayer && !SETTINGS.cutFound && STATE.phase === 'racing' && q.u > TRACK.cut.len * 0.3) { SETTINGS.cutFound = true; saveSettings(); buildMinimapBase(); showToast('Секретна дорога! Тепер вона є на мапі', 'gold', 3000); }
    const d = idxDelta(this.maxIdxThisLap, this.trackIdx);
    if (d > 0 && d < 40 && this.trackIdx > this.maxIdxThisLap) this.maxIdxThisLap = this.trackIdx;
    if (prevIdx > TRACK_SAMPLES * 0.85 && this.trackIdx < TRACK_SAMPLES * 0.15 && this.maxIdxThisLap > TRACK_SAMPLES * 0.65) this.completeLap();
    // a car that has not reached the line yet (on the grid, or pushed back over it) is a lap behind its position
    this.totalProgress = (this.lap - 1) + q.s / TRACK_SAMPLES - (this.maxIdxThisLap < TRACK_SAMPLES * 0.3 && q.s > TRACK_SAMPLES * 0.7 ? 1 : 0);
    if (QUALI) qualiProgress(prevIdx);
    // wrong-way detection (player)
    const along = this.vel.x * q.tx + this.vel.z * q.tz;
    if (along < -4) this.wrongWayTimer += dt; else this.wrongWayTimer = Math.max(0, this.wrongWayTimer - dt * 2);
  }
  completeLap() {
    if (this.watch) this.watch.lap(STATE.elapsed - this.lapStart);
    if (QUALI) return finishQuali();
    const lapTime = STATE.elapsed - this.lapStart; this.lapStart = STATE.elapsed;
    this.lastLap = lapTime; if (!this.bestLap || lapTime < this.bestLap) { this.bestLap = lapTime; if (this.isPlayer && this.lap >= 1) showToast(`Коло ${fmtTime(lapTime)}`, 'good'); }
    this.lap++; this.maxIdxThisLap = 0;
    if (NET.race) return netLapDone(this);
    if (this.lap <= raceLaps() && !STATE.lapLeaderAwarded[this.lap]) {
      STATE.lapLeaderAwarded[this.lap] = true; this.ptsFinish += PTS.lapLeader;
      addKillfeed(`${this.profile.name}: лідер кола (+${PTS.lapLeader})`, 'gold');
    }
    if (this.lap > raceLaps() && !this.finished) {
      this.finished = true; STATE.finishCounter++; this.finishRank = STATE.finishCounter; this.finishTime = STATE.elapsed;
      const fp = finishPoints(this.finishRank);
      this.ptsFinish += fp; this.ptsSurvival += PTS.survive;
      addKillfeed(`${this.profile.name}: фініш, ${this.finishRank}-е місце (+${fp + PTS.survive})`, 'gold');
      if (STATE.leaderFinishedTimer < 0) STATE.leaderFinishedTimer = 12.0;
      if (this.isPlayer) endRace(`Ви фінішували ${this.finishRank}-м і набрали ${this.totalPoints} очок!`);
    }
    knockoutCheck();
  }

  // ---------------- damage ----------------
  restoreParts() {
    this.zones = { front: 100, rear: 100, left: 100, right: 100 }; this.detached = {};
    const m = this.model; for (const k in m.parts) m.parts[k].visible = true;
    for (const k in m.wheels) { m.wheels[k].attached = true; m.wheels[k].pivot.visible = true; }
    resetDents(m);
  }
  detachPart(key, isWheel) {
    if (this.detached[key]) return; this.detached[key] = true;
    const m = this.model;
    const mesh = isWheel ? m.wheels[key].pivot : m.parts[key];
    if (!mesh) return;
    mesh.updateWorldMatrix(true, true);
    mesh.getWorldPosition(_p);
    if (isWheel) m.wheels[key].attached = false;
    const a = Math.random() * 6.283;
    spawnDebris(mesh, _p.x, _p.y + 0.3, _p.z, this.vel.x * 0.5 + Math.cos(a) * 6, 4 + Math.random() * 4, this.vel.z * 0.5 + Math.sin(a) * 6);
    mesh.visible = false;
  }
  applyDamage(zone, rawAmount, attacker, worldPoint, silent) {
    if (this.remote) return this.alive ? rawAmount / this.cls.armor * (this.armorTimer > 0 ? 0.25 : 1) : 0; // its own browser decides, this is only the number to show
    if (rawAmount > 6 && !silent) this.resetDriftScore();
    if (!this.alive || !Number.isFinite(rawAmount) || rawAmount <= 0.1) return 0;
    let dmg = rawAmount / this.cls.armor;
    if (this.isPlayer && attacker && !attacker.isPlayer && !attacker.human) dmg *= DIFFICULTY[SETTINGS.difficulty].dmgToPlayer;
    if (isDoom()) dmg = doomDamage(this, attacker, dmg);
    if (this.armorTimer > 0) {
      dmg *= 0.25;
      if (this.isPlayer && rawAmount > 4) { triggerHitFlash(true); spawnDamagePopup(this.pos.x, this.pos.y + 2.2, this.pos.z, 'Броня', '#38bdf8'); }
    } else if (this.isPlayer && dmg > 4 && !silent) triggerHitFlash(false);
    if (attacker && attacker !== this) { this.lastHitBy = attacker; this.lastHitTime = STATE.elapsed; if (attacker.watch) attacker.watch.hit(this); if (attacker.brain && attacker.brain.pupil) attacker.brain.pupil.struck(this); if (this.brain) this.brain.onHit(attacker, dmg); this.tookFrom[attacker.id] = (this.tookFrom[attacker.id] || 0) + dmg; if (attacker.isPlayer && dmg > 7) rivalSays(this, 'hit'); }
    this.hp = Math.max(0, this.hp - dmg);
    const at = worldPoint && dmg > 2 ? this.worldToLocalPoint(worldPoint, new THREE.Vector3()) : null;
    if (NET.race) emit({ k: 'dmg', i: this.nid, z: zone, d: dmg, at: at && at.toArray(), by: attacker ? attacker.nid : -1 });
    // knock chips loose
    if (rawAmount > 14 && this.ptsChips >= PTS.chip) {
      const drop = rawAmount > 24 && this.ptsChips >= PTS.chip * 2 ? 2 : 1;
      this.ptsChips = Math.max(0, this.ptsChips - drop * PTS.chip);
      for (let k = 0; k < drop; k++) spawnChip(this.pos.x, this.pos.y + 1.2, this.pos.z, PTS.chip, this.trackIdx, 0, true, false);
      if (NET.race) for (const c of chips.slice(-drop)) { c.uid = `${this.nid}-${NET.race.uid++}`; emit({ k: 'drop', i: this.nid, u: c.uid, x: c.x, y: c.y, z: c.z, vx: c.vx, vz: c.vz }); }
    }
    this.showDamage(zone, dmg, at);
    if (this.hp <= 0) this.eliminate(attacker);
    return dmg;
  }
  // dents, lost parts and worn paint; at = local point of the hit
  showDamage(zone, dmg, at) {
    this.zones[zone] = Math.max(0, this.zones[zone] - dmg * 1.45);
    if (at) {
      _t1.copy(at); _t1.y += COM_H; _t1.divideScalar(this.cls.scale);
      _t2.set(-_t1.x, 0, -_t1.z).normalize();
      dentBody(this.model, _t1, _t2, 0.9 + dmg * 0.02, Math.min(0.32, dmg * 0.012));
    }
    const z = this.zones[zone];
    if (zone === 'front') { if (z < 72) this.detachPart('frontBumper'); if (z < 52) this.detachPart('lightPod'); if (z < 32) this.detachPart('hood'); if (z < 16) this.detachPart(Math.random() < 0.5 ? 'fl' : 'fr', true); }
    else if (zone === 'rear') { if (z < 72) this.detachPart('rearBumper'); if (z < 44) this.detachPart('spoiler'); if (z < 16) this.detachPart(Math.random() < 0.5 ? 'rl' : 'rr', true); }
    else if (zone === 'left') { if (z < 80) this.detachPart('mirrorL'); if (z < 56) this.detachPart('doorL'); if (z < 24) this.detachPart('fl', true); if (z < 10) this.detachPart('rl', true); }
    else if (zone === 'right') { if (z < 80) this.detachPart('mirrorR'); if (z < 56) this.detachPart('doorR'); if (z < 24) this.detachPart('fr', true); if (z < 10) this.detachPart('rr', true); }
    if (this.hp < 35) this.detachPart('roofScoop');
    // paint wear
    const wear = 1 - this.hp / 100;
    this.model.paint.roughness = 0.32 + wear * 0.45; this.model.paint.clearcoat = 1 - wear * 0.8;
  }

  eliminate(attacker) {
    if (!this.alive) return;
    this.alive = false; this.hp = 0; this.armorTimer = 0; this.ramTimer = 0; this.turboActive = false;
    this.mass = this.cls.mass * 1.8; this.invMass = 1 / this.mass;
    const m = this.model;
    m.paint.color.setHex(0x141416); m.paint.roughness = 0.97; m.paint.metalness = 0.05; m.paint.clearcoat = 0; m.paint.emissive.setHex(0x2a0802);
    m.accent.color.setHex(0x18181b); m.liveryMat.color.setHex(0x222222); m.liveryMat.roughness = 1; if (m.topMat) { m.topMat.color.setHex(0x222222); m.topMat.roughness = 1; }
    m.armorAura.visible = false; m.ramGlow.visible = false; m.exhaustFlame.visible = false;
    m.headMat.emissiveIntensity = 0; m.tailMat.emissiveIntensity = 0; m.podLampMat.emissiveIntensity = 0;
    m.scorchMesh.visible = true; m.scorchMesh.rotation.z = -this.yaw;
    this.fireLightSlot = assignFireLight(this);
    this.detachPart('hood'); this.detachPart('frontBumper'); this.detachPart('spoiler'); this.detachPart('doorL');
    if (this.tagEl) this.tagEl.style.display = 'none';
    this.vel.y += 5; this.ang.x += (Math.random() - 0.5) * 3; this.ang.z += (Math.random() - 0.5) * 3;
    emitExplosion(this.pos.x, this.pos.y, this.pos.z);
    const distCam = camera.position.distanceTo(this.pos);
    audio.playExplosion(this.isPlayer ? 0 : Math.max(0, distCam - 40));
    if (this.isPlayer || distCam < 80) STATE.shake = Math.max(STATE.shake, 1.3);
    if (!attacker && this.lastHitBy && STATE.elapsed - this.lastHitTime < 4) attacker = this.lastHitBy;
    if (isDoom() && !this.isPlayer && player.alive && (this.tookFrom[player.id] || 0) > 20) attacker = player; // the player's work, whoever gave the last push
    spawnDamagePopup(this.pos.x, this.pos.y + 2.8, this.pos.z, 'Знищено', '#ef4444');
    if (attacker && attacker.alive && attacker !== this) {
      if (!attacker.remote) { attacker.ptsKO += PTS.ko; attacker.kos++; } // otherwise its own browser counts it
      if (!attacker.remote) attacker.hp = Math.min(100, attacker.hp + (isDoom() ? 35 : 20)); if (!attacker.remote) attacker.turbo = Math.min(100, attacker.turbo + 50);
      if (attacker.isPlayer) { showToast(`KO! +${PTS.ko} очок`, 'gold'); STATE.slowmo = 0.9; }
      addKillfeed(`${attacker.profile.name} вибиває з гонки: ${this.profile.name} (+${PTS.ko})`, '');
      this.wreckedBy = attacker;
      if (attacker.isPlayer) rivalSays(this, 'out'); else if (this.isPlayer) rivalSays(attacker, 'ko');
    } else addKillfeed(`${this.profile.name}: авто знищено`, '');
    if (QUALI) return failQuali();
    if (NET.race && !this.remote) emit({ k: 'out', i: this.nid, by: attacker ? attacker.nid : -1 });
    if (this.isPlayer) this.spectate('Машину знищено', 'Ваша машина знищена', attacker && attacker !== this ? `Вас вибив суперник: ${attacker.profile.name}` : '', 7);
    if (NET.race) return netLastOne();
    const aliveList = allRacers.filter(r => r.alive);
    if ((MODE === 'arena' || isKnockout()) && STATE.phase === 'racing') this.placeOut(aliveList.length + 1);
    if (isDoom() && this.isPlayer) return endRace(doomResult());
    if (isDoom() && aliveList.length === 1 && player.alive) { player.ptsSurvival += PTS.lastAlive; return endRace(doomResult()); }
    if (aliveList.length === 1) {
      const sv = aliveList[0]; sv.ptsSurvival += PTS.lastAlive;
      addKillfeed(`${sv.profile.name}: останній живий (+${PTS.lastAlive})`, 'gold');
      endRace(`На ходу лишається одне авто: ${sv.profile.name} (+${PTS.lastAlive} очок)`);
    } else knockoutCheck();
  }
  placeOut(rank) { this.finishRank = rank; this.ptsFinish += finishPoints(rank); } // placement by order of elimination
  spectate(why, title, text, hold) { startCine(this, hold, title, text); $('spectate-why').textContent = why; $('spectate-bar').style.display = 'flex'; showTouchControls(false); STATE.slowmo = 2; }
  // out of the race and off the track in a cloud of snow
  vanish() {
    this.gone = true; this.vel.set(0, 0, 0); this.model.root.visible = this.model.shadowMesh.visible = this.model.scorchMesh.visible = false; if (this.tagEl) this.tagEl.style.display = 'none';
    if (this.fireLightSlot && this.fireLightSlot.owner === this) { this.fireLightSlot.owner = null; this.fireLightSlot.light.intensity = 0; }
    emitSnowRing(this.pos.x, this.pos.y - COM_H, this.pos.z, 1.6); spawnShockwave(this.pos.x, this.pos.y, this.pos.z, 0xcfe3f5, 7);
  }

  setLights(night) {
    const m = this.model;
    if (!this.alive) return;
    m.headMat.emissiveIntensity = night ? 5 : 0.6; m.podLampMat.emissiveIntensity = night ? 4 : 0.3;
  }

  // ---------------- rendering (interpolated) ----------------
  render(alpha, dt) {
    if (this.gone) return;
    const m = this.model;
    m.root.position.lerpVectors(this.prevPos, this.pos, alpha);
    m.root.quaternion.slerpQuaternions(this.prevQuat, this.quat, alpha);
    m.exhaustFlame.visible = this.turboActive && this.alive;
    if (m.exhaustFlame.visible) { const f = 0.8 + Math.random() * 0.5; m.exhaustFlame.scale.set(1.5, 1.5, f * (this.superActive ? 3.4 : 2.2)); m.flameMat.color.setHex(Math.random() < 0.5 ? 0x7fd8ff : 0xffb36b); }
    m.armorAura.visible = this.armorTimer > 0 && this.alive;
    m.ramGlow.visible = this.ramTimer > 0 && this.alive;
    if (m.armorAura.visible) { m.armorMat.uniforms.time.value = STATE.elapsed; m.armorMat.uniforms.power.value = this.armorTimer < 2 ? (Math.sin(STATE.elapsed * 20) > 0 ? 1 : 0.3) : 1; }
    if (m.ramGlow.visible) m.ramMat.uniforms.time.value = STATE.elapsed;
    if (this.alive) m.tailMat.emissiveIntensity = (this.brake > 0 && this.forwardSpeed > 0.5) ? 6 : (currentTod.night ? 1.6 : 0.5);
    const s = this.cls.scale;
    for (const w of this.wheelState) {
      const wh = m.wheels[w.def.key]; if (!wh.attached) continue;
      wh.pivot.position.y = MOUNT_Y - (w.contact ? w.len : SUSP_REST);
      wh.pivot.rotation.y = w.steer;
      w.spin += w.spinRate * dt; wh.spin.rotation.x = w.spin;
    }
    // ground decals
    const gy = groundAt(m.root.position.x, m.root.position.z, this.trackIdx, _gW, m.root.position.y).h;
    const alt = Math.max(0, m.root.position.y - COM_H - gy);
    m.shadowMesh.position.set(m.root.position.x, gy + 0.05, m.root.position.z);
    if (TRACK.tilt && MODE === 'race') { // lies flat on a banked turn
      groundNormal(m.root.position.x, m.root.position.z, this.trackIdx, gy, _gn); const F = this._F; _t1.crossVectors(F, _gn).normalize(); _t2.crossVectors(_gn, _t1);
      m.shadowMesh.quaternion.setFromRotationMatrix(_basis.makeBasis(_t1, _t2, _gn));
    } else m.shadowMesh.rotation.set(-Math.PI / 2, 0, -this.yaw);
    const sc = (1 + alt * 0.12) * s; m.shadowMesh.scale.set(sc, sc, 1);
    m.shadowMat.opacity = Math.max(0.1, 0.9 - alt * 0.25);
  }
}
