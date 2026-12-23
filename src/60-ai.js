// =====================================================================
//  AI: racing line + speed profile + utility brain + lane-scoring avoidance
// =====================================================================
let RL = null; // racing line of the current track
function useRacingLine() { RL = TRACK.line || (TRACK.line = computeRacingLine()); }
// grip the bots count on, and what a metre of lane on each surface costs them
const botGrip = (id) => Math.pow(surfaceGrip(id, 24) / SURF[SNOW].mu, 0.75);
const LANE_COST = SURF.map((s, id) => clamp((1 - botGrip(id)) * 3 + s.roll * 0.45 + s.plough * 12, -0.5, 4));
function computeRacingLine() {
  const RL = { off: new Float32Array(TRACK_SAMPLES), curv: new Float32Array(TRACK_SAMPLES), vmax: new Float32Array(TRACK_SAMPLES) };
  const N = TRACK_SAMPLES, lim = HALF_ROAD - 2.8, off = RL.off;
  const px = new Float32Array(N), pz = new Float32Array(N);
  const upd = () => { for (let i = 0; i < N; i++) { px[i] = trackPoints[i].x + trackRights[i].x * off[i]; pz[i] = trackPoints[i].z + trackRights[i].z * off[i]; } };
  for (let it = 0; it < 500; it++) {
    upd();
    for (let i = 0; i < N; i++) {
      const a = idxWrap(i - 4), b = idxWrap(i + 4);
      const mx = (px[a] + px[b]) * 0.5, mz = (pz[a] + pz[b]) * 0.5;
      const t = (mx - trackPoints[i].x) * trackRights[i].x + (mz - trackPoints[i].z) * trackRights[i].z;
      off[i] = clamp(lerp(off[i], t, 0.45), -lim, lim);
    }
  }
  // light smoothing
  for (let k = 0; k < 6; k++) { const c = Float32Array.from(off); for (let i = 0; i < N; i++) off[i] = (c[idxWrap(i - 1)] + c[i] * 2 + c[idxWrap(i + 1)]) / 4; }
  upd();
  const aLat = 11.0, aBrake = 10.0, grip = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = idxWrap(i - 5), b = idxWrap(i + 5);
    const ax = px[a] - px[i], az = pz[a] - pz[i], bx = px[b] - px[i], bz = pz[b] - pz[i];
    const cross = Math.abs(ax * bz - az * bx), la = Math.hypot(ax, az), lb = Math.hypot(bx, bz), lc = Math.hypot(px[b] - px[a], pz[b] - pz[a]);
    const k = 2 * cross / Math.max(1e-6, la * lb * lc);
    RL.curv[i] = k;
    grip[i] = botGrip(roadSurface(i, off[i]));
    RL.vmax[i] = Math.min(58, Math.sqrt((aLat * grip[i] + (TRACK.tilt ? TRACK.tilt[i] * GRAVITY * 0.9 : 0)) / Math.max(k, 1e-4))); // a banked turn holds the car
  }
  for (let pass = 0; pass < 2; pass++) for (let i = N - 1; i >= 0; i--) {
    const nx = RL.vmax[idxWrap(i + 1)];
    RL.vmax[i] = Math.min(RL.vmax[i], Math.sqrt(nx * nx + 2 * aBrake * Math.min(1.1, grip[i]) * SAMPLE_LEN));
  }
  return RL;
}
useRacingLine();

// career: an old score with the player makes them the preferred target, respect does the opposite
const spite = (P) => clamp(-(P.feel || 0) / 80, -0.35, 1);


// ---------- drifting ----------
// How much a driver likes to go sideways: 0 = never, 1 = every bend that allows it. A roster entry may set its own `drift`
const DRIFT_TASTE = { 'лихач': 0.95, 'каскадер': 0.9, 'берсерк': 0.7, 'мисливець': 0.65, 'гонщик': 0.5, 'збирач': 0.45, 'блокувальник': 0.4, 'чистюля': 0.2 };
const driftTaste = (P) => (P.drift !== undefined ? P.drift : DRIFT_TASTE[P.style] || 0.5) * (SETTINGS.difficulty === 'easy' ? 0.6 : 1);
// drivers who love to slide also know the supernitro: they collect it with clean drifts and save it for a straight or a ram
const knowsSuper = (P) => (P.drift !== undefined ? P.drift : DRIFT_TASTE[P.style] || 0.5) >= 0.6;
const SLIDE = { from: 9.5 }; // sideways pull of a bend, m/s² per unit of grip, from which a slide is worth it
// Keeps a slide going towards a point: `turn` = angle from the direction of travel to it, `dist` = metres to it, `fast` = quicker than wanted.
// A slide turns the path at about 16 m/s² x grip, so the depth is set by how much of that the bend needs. Returns null once the car should straighten up.
function holdSlide(car, turn, dist, fast) {
  const side = car.drifting ? car.driftDir : Math.sign(turn), need = 2 * car.speed * Math.sin(clamp(turn * side, -1.57, 1.57)) / Math.max(6, dist), can = 16 * car.mu / Math.max(8, car.speed), use = turn * side > 1.3 ? 1.5 : need / can;
  if (!car.onGround || car.speed < DRIFT.keepSpeed + 1 || use < 0.4) return null;
  const into = car.drifting ? clamp((use - 0.75) * 3.5, -0.4, 1) : 1, pull = !car.drifting || fast || into < 0.25; // off the handbrake the slide keeps its speed, but needs lock to stay alive
  return { steer: side * into, handbrake: pull, throttle: fast ? 0.35 : 1, brake: 0, turbo: false, slide: true };
}

const leadingHuman = () => allRacers.filter(r => r.human && r.alive).sort((a, b) => b.totalProgress - a.totalProgress)[0];
const _cqA = { ..._cq };
class BotBrain {
  constructor(car, prof) { this.car = car; this.prof = prof; this.pupil = prof.pupil && pupilsOn() ? new Pupil(this, prof) : null; this.reset(); }
  get line() { return this.pupil ? this.pupil.line : RL; } // a pupil keeps to the player's line, see 62-pupils.js
  reset() {
    this.goal = 'race'; this.target = null; this.goalScore = 0;
    this.plannedLane = this.car.lateral || 0; this.chosenLane = this.plannedLane;
    this.thinkTimer = Math.random() * 0.2; this.stuckTimer = 0; this.reverseTimer = 0; this.grudge = {};
    this.wobblePhase = Math.random() * 10; this.mistakeTimer = 4 + Math.random() * 8; this.mistake = 0;
    this.takeRamp = null; this.viaCut = false; this.cutLap = 0; this.bend = 0; this.slide = false; this.rest = 0;
  }
  onHit(attacker, dmg) { this.grudge[attacker.id] = (this.grudge[attacker.id] || 0) + dmg * this.prof.grudge; }
  dsTo(idx) { return idxDelta(this.car.trackIdx, idx) * SAMPLE_LEN; }

  think() {
    const car = this.car, P = this.prof, dc = DIFFICULTY[SETTINGS.difficulty];
    let best = 'race', bestU = 1.0, bestT = null;
    const cur = (g, t) => (g === this.goal && t === this.target) ? 0.18 : 0;
    // survival
    if (car.hp < 42) {
      let nb = null, nd = 1e9;
      for (const b of bonuses) { if (!b.active || (b.def.type !== 'repair' && b.def.type !== 'armor')) continue; const ds = this.dsTo(b.trackIdx); if (ds > 4 && ds < 170 && ds < nd) { nd = ds; nb = b; } }
      if (nb) { const u = 1.25 + (42 - car.hp) / 42 * 1.6 + cur('survive', nb); if (u > bestU) { bestU = u; best = 'survive'; bestT = nb; } }
    }
    // attack
    const leaderPts = Math.max(...allRacers.map(r => r.totalPoints));
    for (const o of allRacers) {
      if (o === car || !o.alive || o.finished || o.onCut !== car.onCut) continue;
      const ds = this.dsTo(o.trackIdx); if (ds < -8 || ds > 48) continue;
      let sc = P.agg * dc.aggMul * (P.style === 'берсерк' || P.style === 'мисливець' ? 1.2 : 1);
      sc *= 1 + (o.hp < 45 ? 0.8 : 0) + (car.ramTimer > 0 ? 0.9 : 0) + Math.min(1.2, (this.grudge[o.id] || 0) * 0.025) + (o.isPlayer ? 0.12 + spite(P) : o.human ? 0.12 : 0) + (o.totalPoints >= leaderPts && leaderPts > 0 ? 0.2 : 0);
      sc *= 1 - Math.max(0, ds) / 60;
      if (car.hp < 35 && car.armorTimer <= 0) sc *= 0.4;
      if (o.armorTimer > 0) sc *= 0.35;
      sc += cur('attack', o);
      if (sc > 0.6 && sc > bestU) { bestU = sc; best = 'attack'; bestT = o; }
    }
    // defend (blockers)
    if (P.style === 'блокувальник') {
      for (const o of allRacers) { if (o === car || !o.alive) continue; const ds = this.dsTo(o.trackIdx); if (ds > -14 && ds < -2.5 && o.speed > car.speed - 2) { const u = 0.95 + cur('defend', o); if (u > bestU) { bestU = u; best = 'defend'; bestT = o; } } }
    }
    // ramps
    if (car.speed > 18) for (const r of RAMPS) {
      const ds = this.dsTo(r.trackIdx); if (ds < 22 || ds > 95) continue;
      const mega = chips.find(c => c.isMega && c.rampRef === r && c.active);
      const u = P.rampBias * 1.05 + (mega ? 0.3 : 0) + cur('ramp', r);
      if (u > bestU) { bestU = u; best = 'ramp'; bestT = r; }
    }
    // chips
    let nc = null, ncd = 1e9;
    for (const c of chips) { if (!c.active || c.isMega || c.vy || c.cut) continue; const ds = this.dsTo(c.trackIdx); if (ds > 6 && ds < 75 && ds < ncd) { ncd = ds; nc = c; } }
    if (nc) { const u = P.chipBias * 0.95 * (1 - Math.abs(nc.lat - this.plannedLane) / 22) + cur('chip', nc); if (u > bestU) { bestU = u; best = 'chip'; bestT = nc; } }
    if (this.pupil) { const p = { goal: best, t: bestT, u: bestU }; if (['attack', 'chip', 'ramp'].some(g => g === best && this.pupil.knows(g === 'attack' ? 'hit' : g))) Object.assign(p, { goal: 'race', t: null, u: 1 }); this.pupil.think(p); best = p.goal; bestT = p.t; bestU = p.u; }
    this.goal = best; this.target = bestT; this.goalScore = bestU;
    this.takeRamp = best === 'ramp' ? bestT : (this.takeRamp && this.dsTo(this.takeRamp.trackIdx) > -8 && this.dsTo(this.takeRamp.trackIdx) < 40 ? this.takeRamp : null);
  }

  drive(dt) {
    const car = this.car, P = this.prof, dc = DIFFICULTY[SETTINGS.difficulty];
    if (this.pupil) this.pupil.refresh();
    this.thinkTimer -= dt;
    if (this.thinkTimer <= 0) { this.thinkTimer = 0.18 + dc.reaction * 0.6 + Math.random() * 0.08; this.think(); }
    const v = car.speed, C = TRACK.cut;
    if (C) { // the few who know the bog road make up their mind before every pass
      const da = this.dsTo(C.i0);
      if (!car.onCut && da > 12 && da < 110 && this.cutLap !== car.lap) { this.cutLap = car.lap; this.viaCut = car.hp > 30 && Math.random() < (this.pupil && this.pupil.cut >= 0 ? this.pupil.cut : P.cut ? 0.7 : 0); }
      if (this.viaCut && !car.onCut && da < -(C.in * C.step + 25)) this.viaCut = false;
      if (car.onCut || (this.viaCut && da < 60)) return this.driveCut(dt, da);
    }
    const look = Math.round((this.pupil && this.pupil.bins ? clamp(6 + v * 0.3, 8, 20) : clamp(7 + v * 0.42, 8, 28)) / SAMPLE_LEN);
    const lookIdx = idxWrap(car.trackIdx + look);
    let desired = this.line.off[lookIdx];
    let attackTarget = null;

    // ---- goal → desired lane ----
    const t = this.target;
    if (this.goal === 'survive' || this.goal === 'chip') {
      const ds = this.dsTo(t.trackIdx); const w = smoothstep(80, 25, ds); desired = lerp(desired, t.lat, w);
      if (!t.active) this.thinkTimer = 0;
    } else if (this.goal === 'attack' && t && t.alive) {
      attackTarget = t;
      const ds = this.dsTo(t.trackIdx);
      const lead = clamp(ds / Math.max(8, v - t.speed + 8), 0, 1.2);
      const predLat = t.lateral + (t.vel.x * trackRights[t.trackIdx].x + t.vel.z * trackRights[t.trackIdx].z) * lead;
      desired = ds < 4 ? predLat + Math.sign(predLat - car.lateral) * 1.2 : predLat;
    } else if (this.goal === 'defend' && t) {
      desired = lerp(this.line.off[lookIdx], t.lateral, 0.75);
    }
    if (this.takeRamp) { const ds = this.dsTo(this.takeRamp.trackIdx); if (ds < 75 && ds > -6) desired = this.takeRamp.lat; }

    // ---- lane scoring: obstacle avoidance & overtaking ----
    const lim = HALF_ROAD - 2.4;
    let bestL = desired, bestC = 1e9;
    for (let L = -lim; L <= lim + 0.01; L += 0.8) {
      let c = (L - desired) * (L - desired) * 0.09 + (L - this.chosenLane) * (L - this.chosenLane) * 0.03;
      for (const o of allRacers) {
        if (o === car || o === attackTarget || o.onCut || o.gone) continue;
        const ds = this.dsTo(o.trackIdx); if (ds < -2 || ds > 48) continue;
        const closing = v - (o.alive ? o.speed : 0);
        if (o.alive && closing < -1 && ds > 6) continue;
        const ol = o.lateral, margin = car.halfW + o.halfW + (o.alive ? (P.style === 'чистюля' ? 1.9 : 1.3) : 2.4);
        const dl = Math.abs(L - ol);
        if (dl < margin) c += (o.alive ? 40 : 160) * (1 - Math.max(0, ds) / 50) * (1 - dl / margin * 0.6);
      }
      if (TRACK.city) for (const b of TRACK.city.cars) { // parked cars that stand, or were pushed, on the road
        if (Math.abs(b.lat) > HALF_ROAD + 1) continue; const ds = this.dsTo(b.trackIdx); if (ds < -2 || ds > 48) continue;
        const dl = Math.abs(L - b.lat), margin = car.halfW + b.halfW + 0.7; if (dl < margin) c += 90 * (1 - Math.max(0, ds) / 50) * (1 - dl / margin * 0.6);
      }
      for (const r of RAMPS) {
        if (r === this.takeRamp) continue;
        const ds = this.dsTo(r.trackIdx); if (ds < -r.len * 0.6 - 3 || ds > 55) continue;
        const margin = r.wid * 0.5 + car.halfW + 1.2;
        if (Math.abs(L - r.lat) < margin) c += 220 * (1 - Math.max(0, ds) / 60);
      }
      // prefer the lane with the better surface over the next 50 m
      if (P.skill > 0.91) for (let m = 6; m <= 48; m += 7) c += LANE_COST[roadSurface(idxWrap(car.trackIdx + Math.round(m / SAMPLE_LEN)), L)] * 0.55;
      if (c < bestC) { bestC = c; bestL = L; }
    }
    this.chosenLane = bestL;
    const laneRate = 7 * dt;
    this.plannedLane += clamp(this.chosenLane - this.plannedLane, -laneRate, laneRate);

    // ---- speed target ----
    let vt = Infinity;
    const brakeLook = Math.round(clamp(v * 1.4, 10, 80) / SAMPLE_LEN);
    for (let k = 0; k <= brakeLook; k += 2) vt = Math.min(vt, this.line.vmax[idxWrap(car.trackIdx + k)] + k * SAMPLE_LEN * 0.18);
    vt *= dc.pace * P.skill * (car.cls.top / 44.5) ** 0.5 * (car.cls.pace || 1);
    vt *= 1 - Math.min(0.25, Math.abs(this.plannedLane - this.line.off[lookIdx]) * 0.012);
    if (attackTarget && this.dsTo(attackTarget.trackIdx) < 18) vt *= 1.08;
    if (this.takeRamp) { const ds = this.dsTo(this.takeRamp.trackIdx); if (ds > 0 && ds < 60) vt = Math.max(vt, 30); }
    // rubber band relative to the player (only easy/normal)
    const pacer = NET.race ? leadingHuman() : player;
    if (dc.rubber > 0 && pacer && pacer.alive) {
      const gap = (pacer.totalProgress - car.totalProgress) * TRACK_LENGTH;
      vt *= 1 + clamp(gap / 150, -1, 1) * dc.rubber;
    }
    if (this.mistake > 0) { this.mistake -= dt; vt *= 1.12; }
    else { this.mistakeTimer -= dt; if (this.mistakeTimer <= 0) { this.mistakeTimer = 6 + Math.random() * 14 / dc.pace; if (Math.random() < (1 - P.skill) * 4 + dc.reaction + (P.wild || 0) * 0.3) this.mistake = 0.8; } }

    // ---- steering: pure pursuit on the planned lane ----
    const p = trackPoints[lookIdx], r = trackRights[lookIdx];
    const lane = this.pupil ? this.pupil.trim(this.plannedLane, this.plannedLane - this.line.off[lookIdx]) : this.plannedLane;
    return this.follow(dt, p.x + r.x * lane, p.z + r.z * lane, vt, this.line.vmax[idxWrap(car.trackIdx + Math.round(60 / SAMPLE_LEN))], attackTarget);
  }

  // the bog road: approach lane, then its centre line, then back onto the racing line
  driveCut(dt, da) {
    const car = this.car, P = this.prof, dc = DIFFICULTY[SETTINGS.difficulty], C = TRACK.cut, v = car.speed, look = clamp(6 + v * 0.36, 7, 17);
    const c = queryCut(C, car.pos.x, car.pos.z, _cqA), on = car.onCut || (c.u > 0.5 && c.dist < 5), u = on ? c.u + look : look - Math.max(0, da);
    // keep off the cars and wrecks ahead
    let off = 0, vt = Infinity;
    for (const o of allRacers) {
      if (o === car || o.gone || o.onCut !== car.onCut) continue;
      const ds = (o.pos.x - car.pos.x) * car._F.x + (o.pos.z - car.pos.z) * car._F.z, sd = (o.pos.x - car.pos.x) * c.rx + (o.pos.z - car.pos.z) * c.rz;
      if (ds < 1 || ds > 20 || Math.abs(sd) > 3.2) continue;
      if (!o.alive || o.speed < 4) { off = (c.lateral + sd) > 0 ? -2.6 : 2.6; vt = Math.min(vt, 9 + ds * 0.5); } else if (ds < 9) vt = Math.min(vt, o.speed + 1);
    }
    let x, z;
    if (u < 0) { const i = idxWrap(car.trackIdx + Math.round(look / SAMPLE_LEN)), p = trackPoints[i], r = trackRights[i]; const l = lerp(C.lat0, car.lateral, clamp((da - 15) / 60, 0, 1)); x = p.x + r.x * l; z = p.z + r.z * l; }
    else if (u > C.len) { const i = idxWrap(C.i1 + Math.round((u - C.len) / SAMPLE_LEN)), p = trackPoints[i], r = trackRights[i], l = lerp(C.lat1, this.line.off[i], clamp((u - C.len) / 25, 0, 1)); x = p.x + r.x * l; z = p.z + r.z * l; }
    else { const f = u / C.step, i = Math.min(C.n - 1, Math.floor(f)), p = C.points[i], q = C.points[i + 1], r = C.rights[i]; x = lerp(p.x, q.x, f - i) + r.x * off; z = lerp(p.z, q.z, f - i) + r.z * off; }
    // speed: braking into the bends of the side road
    if (!C.vmax) {
      const g = Math.min(1, botGrip(MUD)) * 11, n = C.n; C.vmax = new Float32Array(n + 1).fill(50);
      for (let i = 4; i <= n - 4; i++) { const a = C.tangents[i - 4], b = C.tangents[i + 4], k = Math.acos(clamp(a.x * b.x + a.z * b.z, -1, 1)) / (8 * C.step); C.vmax[i] = Math.min(50, Math.sqrt(g / Math.max(k, 1e-4))); }
      for (let i = n - 1; i >= 0; i--) C.vmax[i] = Math.min(C.vmax[i], Math.sqrt(C.vmax[i + 1] ** 2 + 2 * 5 * C.step));
    }
    const cu = on ? c.u : -Math.max(0, da);
    if (cu > -40) { const i = clamp(Math.round(Math.max(0, cu) / C.step), 0, C.n); vt = Math.min(vt, Math.sqrt(C.vmax[i] ** 2 + 2 * 7 * Math.max(0, -cu))); }
    if (!on) for (let k = 0; k <= 20; k += 2) vt = Math.min(vt, this.line.vmax[idxWrap(car.trackIdx + k)] + k * SAMPLE_LEN * 0.18);
    vt *= dc.pace * P.skill * (car.cls.pace || 1);
    this.plannedLane = this.chosenLane = car.onCut ? C.lat1 : car.lateral;
    return this.follow(dt, x, z, vt, 0, null);
  }

  // throw the car sideways through a tight bend. One roll of the dice per bend, by the driver's taste
  slideBend(gx, gz, vt, alpha, prey) {
    const car = this.car, v = car.speed, i = car.trackIdx; let k = 0; for (let j = 2; j <= 8; j += 2) k = Math.max(k, this.line.curv[idxWrap(i + j)]);
    if (k < 1 / 75) { if (this.bend) this.bend = 0; } else if (!this.bend) this.bend = Math.random() < (this.pupil ? this.pupil.bendTaste() : driftTaste(this.prof)) ? 1 : -1;
    const turn = wrapAngle(Math.atan2(gx - car.pos.x, gz - car.pos.z) - Math.atan2(car.vel.x, car.vel.z)), dist = Math.hypot(gx - car.pos.x, gz - car.pos.z);
    if (!car.drifting) {
      const tight = v * v * k > SLIDE.from * car.mu;
      if (this.bend !== 1 || !tight || v < 13 || turn * Math.sign(alpha) < 0.12 || car.onCut || car.hp < 25 || this.takeRamp || prey || Math.abs(car.lateral) > HALF_ROAD - 2.5 || STATE.phase !== 'racing') return null;
      for (const o of allRacers) if (o !== car && !o.gone && Math.abs(o.pos.x - car.pos.x) + Math.abs(o.pos.z - car.pos.z) < 8) return null; // nobody alongside
    }
    const s = holdSlide(car, turn, dist, v > vt + 1); if (!s && car.drifting) this.bend = -1; // one slide per bend
    return s;
  }

  // steering, pedals, turbo and getting unstuck on the way to a point
  follow(dt, gx, gz, vt, ahead, attackTarget) {
    const car = this.car, P = this.prof, v = car.speed, tx = gx - car.pos.x, tz = gz - car.pos.z;
    const F = car._F, S = car._S;
    const alpha = Math.atan2(tx * S.x + tz * S.z, tx * F.x + tz * F.z);
    const Ld = Math.max(6, Math.hypot(tx, tz)), wb = 2.64 * car.cls.scale;
    const delta = Math.atan(2 * wb * Math.sin(alpha) / Ld);
    const maxLock = maxSteerLock(car);
    let steer = delta / maxLock;
    const yawRate = car.ang.dot(car._U);
    steer -= yawRate * 0.08;
    this.wobblePhase += dt * 1.7;
    steer += Math.sin(this.wobblePhase) * (1 - P.skill) * 0.6;
    steer = clamp(steer, -1, 1);

    // ---- throttle / brake ----
    let throttle = 0, brake = 0, turbo = false, handbrake = false;
    if (v < vt - 0.5) throttle = 1; else if (v > vt + 1.5) brake = clamp((v - vt) / 7, 0.2, 1);
    else throttle = 0.4;
    const rearSlip = (car.wheelState[2].slip + car.wheelState[3].slip) * 0.5;
    if (rearSlip > 0.65 && throttle > 0) throttle = 0.55;
    if (Math.abs(alpha) > 1.2 && v > 12) { throttle = 0; brake = 0.6; }

    const s = this.slideBend(gx, gz, vt, alpha, attackTarget); if (s) return s;

    // turbo decisions
    if (car.turbo > 35 && throttle > 0.9) {
      if (ahead > v + (P.wild ? 2 : 8) && Math.abs(alpha) < 0.15 && car.turbo > (P.wild ? 36 : 55)) turbo = true;
      if (attackTarget && this.dsTo(attackTarget.trackIdx) < 20 && this.dsTo(attackTarget.trackIdx) > 2) turbo = true;
      if (this.takeRamp && this.dsTo(this.takeRamp.trackIdx) < 45 && v < 33) turbo = true;
    }
    this.rest = Math.max(0, this.rest - dt);
    if (car.superLeft > 0) { if (Math.abs(alpha) > 0.25 || v > vt + 1) this.rest = 0.9; turbo = this.rest <= 0; } // once lit, let it burn, off for a bend and on again after it
    else if (car.superReady()) turbo = throttle > 0.9 && Math.abs(alpha) < 0.12 && ahead > v + 3 && v > 12; // a full supernitro waits for a straight

    if (this.pupil && !car.superReady()) { const b = this.pupil.bin(2); if (b) turbo = b[4] > 0.15 ? turbo || car.turbo > 10 && Math.abs(alpha) < 0.35 && brake === 0 : turbo && (b[4] > 0.06 || !!attackTarget); if (turbo) throttle = 1; } // nitro where the player burns it

    // ---- stuck / wrong way recovery ----
    const along = F.x * car.trackTx + F.z * car.trackTz;
    if (this.reverseTimer > 0) {
      this.reverseTimer -= dt;
      return { throttle: 0, brake: 1, steer: -Math.sign(alpha || 1), handbrake: false, turbo: false };
    }
    if (STATE.phase === 'racing' && v < 2.5 && (throttle > 0 || along < 0)) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 1.3) { this.stuckTimer = 0; this.reverseTimer = 1.1; this.stuckCount = (this.stuckCount || 0) + 1; if (this.stuckCount > 3) { this.stuckCount = 0; car.recover(false); } }
    } else { this.stuckTimer = Math.max(0, this.stuckTimer - dt); if (v > 8) this.stuckCount = 0; }
    if (along < -0.2 && v < 10) { steer = alpha > 0 ? 1 : -1; throttle = 0.7; }
    return { throttle, brake, steer, handbrake, turbo };
  }
}

// =====================================================================
//  AI for «Зимова Арена»: target selection, intercept & side-ram aiming,
//  wall / storm / obstacle avoidance, ramp runs, handbrake turns
// =====================================================================
class ArenaBrain {
  constructor(car, prof) { this.car = car; this.pupil = prof.pupil && pupilsOn() && !isDoom() ? new Pupil(this, prof) : null; this.prof = this.pupil ? this.pupil.prof() : prof; this.reset(); }
  reset() {
    this.goal = 'roam'; this.target = null; this.goalScore = 0;
    this.thinkTimer = Math.random() * 0.3; this.stuckTimer = 0; this.reverseTimer = 0; this.stuckCount = 0; this.grudge = {};
    this.wobblePhase = Math.random() * 10; this.roamDir = Math.random() < 0.5 ? 1 : -1; this.lastSteer = 0;
    this.path = null; this.roamAt = null; this.flick = 0; this.orbitTimer = 0; this.detour = 0; this.detourSide = 1; this.runup = 0; this.runX = 0; this.runZ = 0; this.wayUp = null; this.upAt = -4 - Math.random() * 12;
  }
  foes() { return allRacers; }
  onHit(attacker, dmg) { this.grudge[attacker.id] = (this.grudge[attacker.id] || 0) + dmg * this.prof.grudge; }
  dist(x, z) { return Math.hypot(x - this.car.pos.x, z - this.car.pos.z); }
  // steer onto the axis of a ramp and up it. Sets the point to drive at; returns 0 = still coming round, 1 = lined up, 2 = on the ramp
  lineUp(r, back) {
    const car = this.car, [lx, lz] = rampLocal(r, car.pos.x, car.pos.z), foot = -r.len / 2, off = Math.abs(lx), facing = car._F.x * r.sin + car._F.z * r.cos, half = r.wid / 2 - car.halfW;
    const set = (x, z) => { this.aimX = r.x + x * r.cos + z * r.sin; this.aimZ = r.z - x * r.sin + z * r.cos; };
    this.aimPast = lz - r.len / 2;
    if (lz > foot && off < half + 0.6 && facing > 0.6 && car.pos.y > r.y + 0.3 && (this.aimPast < 1.5 || car.airTime > 0.05)) { set(0, lz + 9); return 2; }
    const gap = foot - lz; // metres left to the foot
    if (gap > 0 && facing > (r.wid > 8 ? 0.72 : 0.82) && off < half - 0.2 + gap * 0.14) { set(0, lz + clamp(gap, 6, 11)); return 1; }
    if (gap > 5 + off * 0.5 || gap > back * 0.7) { set(0, foot - clamp(off * 1.15 - 2, facing > 0.3 ? 0 : 6, back)); return 0; } // merge: the further to the side, the further back onto the axis
    set((Math.sign(lx) || 1) * Math.min(r.wid / 2 + 8, Math.max(off, r.wid / 2 + 5)), foot - back * 0.85); return 0; // beside or past it: drive round to the front
  }
  // the same, but a goal on the other floor costs the drive up or the way down. y: height of the goal
  cost(x, z, y) { const up = onUpperFloor(y); return this.dist(x, z) + (up === onUpperFloor(this.car.pos.y) ? 0 : up ? 18 : 10); }

  think() {
    const car = this.car, P = this.prof, dc = DIFFICULTY[SETTINGS.difficulty];
    let best = 'roam', bestU = 0.32, bestT = null;
    const cur = (g, t) => (g === this.goal && t === this.target) ? 0.2 : 0;
    const safeR = STATE.stormR || ARENA.wallR;
    const inSafe = (x, z) => Math.hypot(x - ARENA.cx, z - ARENA.cz) < safeR - 4;
    // survive: repair / armour
    if (car.hp < 45) for (const b of bonuses) {
      if (!b.active || (b.def.type !== 'repair' && b.def.type !== 'armor') || !inSafe(b.x, b.z)) continue;
      const u = 1.2 + (45 - car.hp) / 45 * 1.6 - this.cost(b.x, b.z, b.y) / 120 + cur('survive', b);
      if (u > bestU) { bestU = u; best = 'survive'; bestT = b; }
    }
    // attack
    const leaderPts = Math.max(...allRacers.map(r => r.totalPoints));
    const styleK = (P.style === 'берсерк' || P.style === 'мисливець') ? 1.25 : 1;
    const opening = STATE.elapsed < 5; // first seconds: spread out and grab pick-ups instead of a head-on pile-up
    for (const o of this.foes()) {
      if (o === car || !o.alive || opening) continue;
      const d = this.cost(o.pos.x, o.pos.z, o.pos.y);
      let sc = P.agg * dc.aggMul * styleK * 1.15;
      sc *= 1 + (o.hp < 40 ? 0.7 : 0) + (car.ramTimer > 0 ? 0.8 : 0) + Math.min(1.2, (this.grudge[o.id] || 0) * 0.025) + (o.isPlayer ? 0.15 + spite(P) : 0) + (o.totalPoints >= leaderPts && leaderPts > 0 ? 0.2 : 0);
      sc /= 1 + d / 45;
      if (this.pupil) sc *= this.pupil.keen('hit', () => rivalView(car, o, placeOf(car, o.pos.x, o.pos.z)));
      if (car.hp < 35 && car.armorTimer <= 0) sc *= 0.45;
      if (o.armorTimer > 0) sc *= 0.35;
      if (o.ramTimer > 0 && car.ramTimer <= 0) sc *= 0.6;
      // don't all pile on the same car (unless it is nearly dead)
      let hunters = 0; for (const h of allRacers) if (h !== car && h.brain && h.brain.goal === 'attack' && h.brain.target === o) hunters++;
      if (o.hp > 30) sc /= 1 + hunters * 0.4;
      sc += cur('attack', o);
      if (sc > 0.3 && sc > bestU) { bestU = sc; best = 'attack'; bestT = o; }
    }
    // chips
    for (const c of chips) {
      if (!c.active || c.isMega || c.vy || !inSafe(c.x, c.z)) continue;
      const d = this.cost(c.x, c.z, c.y); if (d > 50) continue;
      const u = P.chipBias * 0.8 * (1 - d / 65) * (this.pupil ? this.pupil.keenThing(c, 'chip') : 1) + cur('chip', c);
      if (u > bestU) { bestU = u; best = 'chip'; bestT = c; }
    }
    // offensive pick-ups when healthy
    if (car.hp >= 45) for (const b of bonuses) {
      if (!b.active || !inSafe(b.x, b.z)) continue;
      const want = b.def.type === 'ram' ? 0.5 + P.agg * 0.4 : b.def.type === 'turbo' ? (car.turbo < 40 ? 0.55 : 0.2) : b.def.type === 'armor' ? 0.45 : 0.15;
      const u = want * (1 - this.cost(b.x, b.z, b.y) / 70) * (this.pupil ? this.pupil.keenThing(b, b.def.type) : 1) + cur('bonus', b);
      if (u > bestU) { bestU = u; best = 'bonus'; bestT = b; }
    }
    // ramp runs for the mega chips
    for (const r of ARENA.ramps) {
      if (r.way || !inSafe(r.x, r.z)) continue;
      const mega = chips.find(c => c.isMega && c.rampRef === r && c.active);
      const u = P.rampBias * 0.75 * (this.pupil ? this.pupil.keenThing(r, 'ramp') : 1) + (mega ? 0.25 : -0.2) - this.cost(r.x, r.z, r.y + 1) / 140 + cur('ramp', r);
      if (u > bestU) { bestU = u; best = 'ramp'; bestT = r; }
    }
    // the second floor is worth a visit now and then: good pick-ups, and a jump down on somebody's roof
    if (ARENA.deck) {
      const up = onUpperFloor(car.pos.y); if (up) this.upAt = STATE.elapsed;
      const spot = this.deckSpot || (this.deckSpot = { x: ARENA.cx, z: ARENA.cz + 11, y: ARENA.deck.h + 1, active: true });
      const u = up ? 0 : (0.4 + P.rampBias * 0.5) * (this.pupil ? Math.min(1.3, this.pupil.keenThing(ARENA.ramps[0], 'ramp')) : 1) * clamp((STATE.elapsed - this.upAt) / 16, 0, 1.15) - this.cost(spot.x, spot.z, spot.y) / 260 + cur('climb', spot);
      if (u > bestU && car.hp > 25) { bestU = u; best = 'climb'; bestT = spot; }
    }
    this.goal = best; this.target = bestT; this.goalScore = bestU;
  }

  drive(dt) {
    const car = this.car, P = this.prof, dc = DIFFICULTY[SETTINGS.difficulty];
    this.thinkTimer -= dt;
    if (this.thinkTimer <= 0) { this.thinkTimer = 0.2 + dc.reaction * 0.7 + Math.random() * 0.1; this.think(); }
    const F = car._F, S = car._S, v = car.speed, px = car.pos.x, pz = car.pos.z, up = onUpperFloor(car.pos.y);
    const C = ARENA, safeR = STATE.stormR || C.wallR;
    let tx, tz, vt = 26, t = this.target, aim = null, launching = false, own = null, hold = false;

    if (this.goal === 'attack' && t && t.alive && this.runup > 0) {
      // too close and too sideways to hit: drive off to gain a run-up, then charge again
      this.runup -= dt; tx = this.runX; tz = this.runZ; vt = 30;
    } else if (this.goal === 'attack' && t && t.alive) {
      aim = t;
      const d = this.dist(t.pos.x, t.pos.z);
      const relA = Math.abs(Math.atan2((t.pos.x - px) * S.x + (t.pos.z - pz) * S.z, (t.pos.x - px) * F.x + (t.pos.z - pz) * F.z));
      if (d < 22 && relA > 0.75) this.orbitTimer += dt; else this.orbitTimer = Math.max(0, this.orbitTimer - dt * 2);
      if (this.orbitTimer > 1.6 || (d < 9 && relA > 1.6 && v < 6)) {
        this.orbitTimer = 0; this.runup = 1.3 + Math.random() * 0.5;
        const ax = px - t.pos.x, az = pz - t.pos.z, al = Math.hypot(ax, az) || 1;
        // away from the target, bent toward the arena centre so we don't run into the wall
        let rx = px + ax / al * 26, rz = pz + az / al * 26;
        if (!C.city) { rx = lerp(rx, C.cx, 0.35); rz = lerp(rz, C.cz, 0.35); }
        this.runX = rx; this.runZ = rz;
      }
      const closing = Math.max(8, v + 4);
      const lead = clamp(d / closing, 0, 1.4) * (0.6 + P.skill * 0.4);
      tx = t.pos.x + t.vel.x * lead; tz = t.pos.z + t.vel.z * lead;
      // aim at the side door: maximum damage, minimum recoil
      const sideSign = Math.sign((px - t.pos.x) * t._S.x + (pz - t.pos.z) * t._S.z) || 1;
      const sideW = d > 8 ? 1.4 : 0.6;
      tx += t._S.x * sideSign * sideW; tz += t._S.z * sideSign * sideW;
      vt = 48;
    } else if ((this.goal === 'survive' || this.goal === 'chip' || this.goal === 'bonus' || this.goal === 'climb') && t) {
      if (!t.active || this.goal === 'climb' && up) { this.thinkTimer = 0; }
      tx = t.x; tz = t.z;
      const d = this.dist(tx, tz); vt = d < 14 ? 16 + d : 34;
    } else if (this.goal === 'ramp' && t) {
      const m = this.lineUp(t, t.y ? 11 : 18);
      tx = this.aimX; tz = this.aimZ; vt = m ? 50 : 22; launching = m > 0; own = m >= 0 ? t : null;
      if (m === 2 && this.aimPast > 2) this.thinkTimer = 0; // over the lip: pick something new
    } else if (this.goal === 'go' && t) { // a place to be, chosen by the hunters of Judgment Day
      tx = t.x; tz = t.z; vt = t.vt || 30; const d = this.dist(tx, tz);
      if (d < 4.5) { if (t.hold) hold = true; else this.thinkTimer = 0; } else if (t.hold) vt = Math.min(vt, 7 + d * 0.8);
    } else if (C.city) { // roam from one open place to the next
      if (!this.roamAt || this.dist(this.roamAt.x, this.roamAt.z) < 9 || Math.hypot(this.roamAt.x - C.cx, this.roamAt.z - C.cz) > safeR - 6) this.roamAt = randomSpot(C.cx, C.cz, Math.min(safeR - 8, 112));
      tx = this.roamAt.x; tz = this.roamAt.z; vt = 26;
    } else {
      // roam: cruise along a ring, scanning for prey
      const a = Math.atan2(pz - C.cz, px - C.cx) + 0.55 * this.roamDir, rr = up ? 11.5 : clamp(safeR - 14, 16, C.roamR || 30);
      tx = C.cx + Math.cos(a) * rr; tz = C.cz + Math.sin(a) * rr; vt = 24;
    }

    // the goal is on the other floor: head for the way up or down instead
    let route = null;
    if (C.deck && t && this.goal !== 'roam' && this.runup <= 0) {
      const ty = this.goal === 'attack' ? (t.alive ? t.pos.y : 0) : this.goal === 'ramp' ? t.y + 1 : t.y, high = onUpperFloor(ty) || this.goal !== 'ramp' && !up && ty > C.deck.h - 1.8;
      const flying = car.airTime > 0.1 || this.goal === 'attack' && t.airTime > 0.1; // wait until both are down
      if (high !== up && !flying) { route = floorRoute(car, tx, tz, high); aim = null; launching = false; own = route.ramp; launching = route.lined; tx = route.x; tz = route.z; vt = route.vt; }
    }
    // keep goals inside the safe zone
    { if (C.city) { const h = CITY.half - 3; tx = clamp(tx, C.cx - h, C.cx + h); tz = clamp(tz, C.cz - h, C.cz + h); }
      const dx = tx - C.cx, dz = tz - C.cz, r = Math.hypot(dx, dz), lim = Math.min(C.city ? 999 : C.wallR - 5, safeR - (own ? 1.5 : 5));
      if (r > lim) { tx = C.cx + dx / r * lim; tz = C.cz + dz / r * lim; } }
    const myR = Math.hypot(px - C.cx, pz - C.cz);
    if (myR > safeR - (own ? 0 : 2)) { tx = C.cx; tz = C.cz; vt = 40; this.goal = 'storm'; this.thinkTimer = Math.max(this.thinkTimer, 0.4); }

    // round the houses
    let via = null;
    if (C.city && !hold && !launching) {
      via = navSteer(this, tx, tz, dt, this.bold || 1);
      if (via) { tx = via.x; tz = via.z; vt = Math.min(Math.max(vt, 24), via.vt); if (aim) vt = Math.min(38, via.vt); aim = null; }
      if (v > 9) { // whatever the plan, do not fly into a wall
        const ux = car.vel.x / v, uz = car.vel.z / v; let d = 3; while (d < 34 && cityFree(px + ux * d, pz + uz * d, 1.2)) d += 2.5;
        if (d < 34 && !(aim && d > this.dist(aim.pos.x, aim.pos.z))) vt = Math.min(vt, Math.sqrt(2 * 9 * Math.max(0, d - 4)) * (this.bold || 1) + 6);
      }
    }

    // wall avoidance: look ahead along the velocity
    const look = clamp(v * 0.75, 4, 26);
    const ax = px + (v > 3 ? car.vel.x / v : F.x) * look, az = pz + (v > 3 ? car.vel.z / v : F.z) * look;
    const ar = Math.hypot(ax - C.cx, az - C.cz), wallLim = C.wallR - 6;
    if (!C.city && (C.deck ? arenaEdge(ax, az).d > -6 : ar > wallLim) && !aim && !launching) { const k = clamp((C.deck ? _edge.d + 6 : ar - wallLim) / 8, 0, 0.85); tx = lerp(tx, C.cx, k); tz = lerp(tz, C.cz, k); }
    const radialV = ((px - C.cx) * car.vel.x + (pz - C.cz) * car.vel.z) / Math.max(1, myR);
    if (!C.city && myR > C.wallR - 12 && radialV > 9 && !aim) vt = Math.min(vt, 20);

    // just backed out of a dead end: go round it instead of straight at the goal again
    if (this.detour > 0 && this.reverseTimer <= 0) { this.detour -= dt; const k = this.detourSide; if (C.city && !cityFree(px + S.x * k * 5 + F.x * 3, pz + S.z * k * 5 + F.z * 3, 1.2)) this.detourSide = -k; tx = px + S.x * this.detourSide * 12 + F.x * 5; tz = pz + S.z * this.detourSide * 12 + F.z * 5; aim = null; vt = Math.min(vt, 16); }
    // local frame towards the goal
    let dxg = tx - px, dzg = tz - pz;
    const fwd = dxg * F.x + dzg * F.z, lat = dxg * S.x + dzg * S.z;
    let alpha = Math.atan2(lat, fwd);
    const Ld = Math.max(5, Math.hypot(dxg, dzg));

    // obstacle avoidance (wrecks, ramp sides, other cars that are not the target)
    let bias = 0;
    const avoid = (ox, oz, rad, w) => {
      const rx = ox - px, rz = oz - pz, ahead = rx * F.x + rz * F.z;
      if (ahead < 0 || ahead > 24) return;
      const side = rx * S.x + rz * S.z, m = rad + car.halfW + 1.1;
      if (Math.abs(side) > m) return;
      bias += -(Math.sign(side) || 1) * w * (1 - ahead / 26) * (1 - Math.abs(side) / m * 0.5);
    };
    for (const o of allRacers) { if (o === car || o === aim || C.deck && Math.abs(o.pos.y - car.pos.y) > 2.6) continue; if (!o.alive) avoid(o.pos.x, o.pos.z, 2.6, 1.4); else if (this.goal !== 'attack') avoid(o.pos.x, o.pos.z, 2.0, 0.5); }
    if (C.deck && Math.abs(px - C.cx) < 26 && Math.abs(pz - C.cz) < 26) {
      if (!up) for (const p of C.deck.pillars) avoid(p.x, p.z, p.r + 0.3, 1.3);
      else if (!route || Math.hypot(tx - C.cx, tz - C.cz) > 6) avoid(C.cx, C.cz, C.deck.hole + 0.6, 1.5); // the hatch
    }
    for (const r of C.ramps) {
      if (C.city || r === own && (launching || this.aimPast < -r.len - 1) || C.deck && r.y > 0 !== up) continue; // in the town the map knows them
      // treat the ramp as three circles along its axis (solid walls)
      for (const k of [-0.33, 0, 0.33]) avoid(r.x + r.sin * r.len * k, r.z + r.cos * r.len * k, r.wid * 0.5, 1.2);
    }

    // speed: corner limit from the pursuit arc, then personality & difficulty
    const R = Ld / Math.max(0.05, 2 * Math.abs(Math.sin(alpha)));
    vt = Math.min(vt, Math.sqrt(10.5 * R) + 4);
    // and slow enough that the speed-sensitive steering lock can still make the arc
    const wb0 = 2.64 * car.cls.scale, needLock = Math.atan(wb0 / Math.max(1, R));
    if (Math.abs(alpha) < 1.25) vt = Math.min(vt, Math.max(7, (0.6 * car.cls.steer / Math.max(0.05, needLock) - 1) / 0.085));
    vt *= dc.pace * (0.9 + P.skill * 0.1) * Math.sqrt(car.cls.top / 44.5) * (car.cls.pace || 1);

    // steering: pure pursuit + bias + yaw damping
    const wb = 2.64 * car.cls.scale, maxLock = maxSteerLock(car);
    let steer = Math.atan(2 * wb * Math.sin(alpha) / Ld) / maxLock + bias;
    steer -= car.ang.dot(car._U) * 0.08;
    this.wobblePhase += dt * 1.7; steer += Math.sin(this.wobblePhase) * (1 - P.skill) * 0.5;
    steer = clamp(steer, -1, 1);

    if (hold) { this.stuckTimer = 0; return { throttle: 0, brake: v > 1.5 ? 1 : 0, steer: 0, handbrake: v < 4, turbo: false }; }
    const slide = this.slideTurn(tx, tz, vt, launching || this.reverseTimer > 0, !!aim, via); if (slide) return slide;
    let throttle = 0, brake = 0, handbrake = false, turbo = false;
    if (v < vt - 0.5) throttle = 1; else if (v > vt + 2) brake = clamp((v - vt) / 8, 0.2, 1); else throttle = 0.45;
    // goal behind: handbrake turn when fast, full lock when slow
    if (Math.abs(alpha) > 1.25) {
      steer = Math.sign(alpha);
      if (v > 11) { handbrake = true; throttle = 0.35; brake = 0; } else { throttle = 0.85; brake = 0; }
    }
    if (C.city && Math.abs(alpha) > 0.75 && !launching) { // a tight place: turn slowly, and back up rather than nose into a house
      const room = (sx, sz, m) => { let d = 2; while (d < m && cityFree(px + sx * d, pz + sz * d, 1)) d += 1.25; return d; }, k = Math.sign(alpha), c = Math.cos(0.6), q = Math.sin(0.6) * k;
      const front = Math.min(room(F.x, F.z, 14), room(F.x * c + S.x * q, F.z * c + S.z * q, 14));
      if (this.reverseTimer > 0) { if (Math.abs(alpha) < 0.9 && front > 7 || room(-F.x, -F.z, 5) < 4) this.reverseTimer = Math.min(this.reverseTimer, 0.05); }
      else if (front < 13) {
        handbrake = false; if (v > 7.5) { throttle = 0; brake = clamp((v - 6) / 6, 0.25, 1); } else { throttle = v < 5.5 ? 0.8 : 0.2; brake = 0; }
        if (front < 4.6 && v < 4 && room(-F.x, -F.z, 6) > 5) { this.reverseTimer = 1.5; this.stuckTimer = 0; }
      }
    }
    const rearSlip = (car.wheelState[2].slip + car.wheelState[3].slip) * 0.5;
    if (rearSlip > 0.7 && throttle > 0 && !handbrake) throttle = 0.6;
    if (aim && car.turbo > 30 && Math.abs(alpha) < 0.14 && this.dist(aim.pos.x, aim.pos.z) < 34 && !(this.pupil && this.pupil.nitro >= 0 && this.wobblePhase % 5 / 5 > this.pupil.nitro)) turbo = true; // a pupil: for the share of the time the player does
    if (car.superLeft > 0) turbo = Math.abs(alpha) < 0.3 && brake === 0;
    else if (car.superReady() && aim && throttle > 0.9 && Math.abs(alpha) < 0.12 && this.dist(aim.pos.x, aim.pos.z) < 45) turbo = true;
    if (launching && car.turbo > 15 && Math.abs(alpha) < 0.12 && v < 34) turbo = true;

    // stuck: back off with opposite lock
    if (this.reverseTimer > 0) {
      this.reverseTimer -= dt;
      return { throttle: 0, brake: 1, steer: -Math.sign(alpha || 1), handbrake: false, turbo: false };
    }
    if (STATE.phase === 'racing' && v < 2.2 && throttle > 0) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 1.1) { this.stuckTimer = 0; this.reverseTimer = 0.9; this.stuckCount++; if (C.deck || C.city) { this.detour = 1.1; if (this.stuckCount > 1) this.detourSide *= -1; } if (this.stuckCount > 3) { this.stuckCount = 0; car.recover(false); } }
    } else { this.stuckTimer = Math.max(0, this.stuckTimer - dt); if (v > 8) this.stuckCount = 0; }
    return { throttle, brake, steer, handbrake, turbo };
  }

  // swing the tail out to turn round or to get through a corner. Taste decides about gentle bends, a goal far to the side always gets a slide
  slideTurn(tx, tz, vt, no, prey, via) {
    const car = this.car, v = car.speed, dist = Math.hypot(tx - car.pos.x, tz - car.pos.z), turn = v > 2 ? wrapAngle(Math.atan2(tx - car.pos.x, tz - car.pos.z) - Math.atan2(car.vel.x, car.vel.z)) : 0, a = Math.abs(turn);
    if (no || a < 0.35) this.flick = 0; else if (!this.flick) this.flick = Math.random() < driftTaste(this.prof) ? 1 : -1;
    if (!car.drifting) {
      if (no || v < 10 || car.forwardSpeed < 8 || !car.onGround || car.hp < 12 || a < 0.65 || a < 1.3 && (this.flick !== 1 || prey) || prey && dist < 14) return null;
      // is there room for the arc
      const s = Math.sign(turn), R = v * v / (16 * car.mu) + 2, hx = car.vel.x / v, hz = car.vel.z / v;
      for (const [f, q] of [[0.5, 0.15], [0.85, 0.5], [1, 0.9]]) { const x = car.pos.x + hx * R * f + hz * s * R * q, z = car.pos.z + hz * R * f - hx * s * R * q; if (ARENA.city ? !cityFree(x, z, 2) : arenaEdge(x, z).d > -4) return null; }
    } else if (no) return null;
    return holdSlide(car, turn, dist, v > vt + 2 && !via);
  }
}
// an open spot in the town
function randomSpot(cx, cz, r) {
  for (let i = 0; i < 30; i++) { const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * r, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (Math.max(Math.abs(x - ARENA.cx), Math.abs(z - ARENA.cz)) < CITY.half - 5 && cityFree(x, z, 3)) return { x, z }; }
  return { x: ARENA.cx, z: ARENA.cz + 32 };
}
