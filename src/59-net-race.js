// =====================================================================
//  ONLINE RACE. Everybody drives their own car with the full physics and tells the others where it is; the host also
//  drives the bots and keeps the results. Cars of the others are guessed forward from their last message, so that all
//  of them are seen where they are now, not where they were when the message left.
//  What happens to a car (damage, wreck, chips, laps) is decided by the browser that drives it.
// =====================================================================
const NET_RATE = 1000 / 30, NET_STRIDE = 31, NET_LATE = 30; // packets per second, numbers per car, seconds to finish after the winner
const raceNow = () => (hostNow() - NET.race.go) / 1000;
const byNid = (nid) => allRacers.find(r => r.nid === nid);
// something happened to a car of ours: tell the others (through the host)
function emit(m) { if (!NET.race) return; m.n = NET.race.n; if (isHost()) cast(m); else if (hostLink()) tell(hostLink(), m); }

// ---------- start ----------
function startNetRace() {
  if (!isHost()) return;
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  shareRoom();
  const names = [], field = NET.players.map(p => { let name = p.name, k = 2; while (names.includes(name)) name = `${p.name.slice(0, 12)} ${k++}`; names.push(name); return { nid: p.seat, name, cls: p.cls, color: p.color }; });
  shuffle(ROSTER.map(r => r.id)).slice(0, NET.cfg.bots).forEach((id, i) => field.push({ nid: NET_SEATS + i, bot: id }));
  const m = { k: 'load', n: ++NET.raceNo, cfg: NET.cfg, field, grid: shuffle(field.map(f => f.nid)) };
  cast(m); loadNetRace(m);
}
function netProfile(f) {
  if (f.bot) return rivalById[f.bot];
  const c = PLAYER_COLORS[f.color];
  return { id: `net-${f.nid}-${f.cls}-${f.color}-${f.name}`, name: f.name, team: f.name, num: f.nid + 1, cls: f.cls, primary: c.p, accent: c.a, hex: cssHex(f.color === 4 ? c.a : c.p) };
}
function loadNetRace(m) {
  const field = (Array.isArray(m.field) ? m.field : []).slice(0, NET_SEATS + NET_BOTS).map(f => (f.bot ? { nid: f.nid | 0, bot: rivalById[f.bot] ? f.bot : ROSTER[0].id } : { nid: f.nid | 0, ...cleanCard(f) }));
  if (!field.some(f => f.nid === NET.seat)) return;
  const cfg = cleanCfg(m.cfg), race = { n: m.n, cfg, field, grid: Array.isArray(m.grid) ? m.grid : [], me: field.find(f => f.nid === NET.seat), go: hostNow() + 1e7, clock: -9, pairs: {}, fins: [], leads: {}, uid: 0, ready: new Set(), since: performance.now(), sent: 0, deadline: 0, endAt: 0 };
  NET.race = race; closeNet(); releaseSettings(); QUALI = GRID = null; STATE.phase = 'netwait';
  ['menu', 'finish-modal', 'pause-modal', 'spectate-bar', 'grid-modal'].forEach(id => $(id).style.display = 'none'); $('hud').style.display = 'none'; openSetup(false);
  audio.init(); audio.resume(); netNote('Готуємо трасу…');
  setTimeout(() => { // the first look at a track takes a moment to build
    if (NET.race !== race) return;
    holdSettings({ track: cfg.track, laps: cfg.laps, tod: cfg.tod, mode: 'race' }); SETTINGS.difficulty = cfg.difficulty;
    if (TRACK.id !== cfg.track) { useTrack(cfg.track); useRacingLine(); buildTrackWorld(); setNightProps(currentTod.night); }
    setMode('race'); applyTimeOfDay(cfg.tod);
    const others = field.filter(f => f !== race.me); setField(others.map(netProfile)); refreshPlayerCar();
    [race.me, ...others].forEach((f, i) => {
      const r = allRacers[i]; r.nid = f.nid; r.human = !f.bot; r.remote = i > 0 && !(isHost() && f.bot); r.net = null; r.netHold = r.leads = 0;
      r.brain = i > 0 && !r.remote ? new BotBrain(r, r.profile) : null;
    });
    clearRaceVisuals(); lineUp(); initPickups();
    for (const r of allRacers) { r.reset(); r.setLights(currentTod.night); }
    camInit = false; netNote('Чекаємо на інших гравців…');
    if (isHost()) { race.ready.add(0); shareRoom(); hostStartIfReady(); } else tell(hostLink(), { k: 'ready', n: race.n });
  }, 60);
}
// the lights go on when everybody has the track, or after 25 s without the slowest one
function hostStartIfReady() {
  const R = NET.race; if (!R || !isHost() || R.started || !R.ready.has(0)) return;
  if (![...NET.peers.keys()].every(s => R.ready.has(s) || !R.field.some(f => f.nid === s)) && performance.now() - R.since < 25000) return;
  R.started = true; const m = { k: 'go', at: hostNow() + 3800 }; emit(m); netGo(m.at);
}
function netGo(at) {
  NET.race.go = at; netNote(''); NET.race.clock = raceNow(); startCountdown();
  $('btn-spec-rematch').hidden = $('btn-spec-results').hidden = $('btn-restart').hidden = true; $('btn-menu').textContent = isHost() ? 'Завершити заїзд' : 'Вийти із заїзду';
}
function lineUpNet() { const g = NET.race.field.length; for (const r of allRacers) { const i = NET.race.grid.indexOf(r.nid); r.grid = i < 0 ? g : i; } }

// ---------- clock and packets ----------
// called before the physics steps of a frame: keep the race clock on the host's one
function syncClock() { const R = NET.race, want = raceNow() - STATE.accumulator, d = want - R.clock; R.clock += Math.abs(d) > 0.1 ? d : d * 0.1; }
function afterFrame() {
  const R = NET.race; if (!R) return;
  const now = performance.now(); if (now - R.sent >= NET_RATE - 4) { R.sent = now; sendStates(); }
  if (isHost() && STATE.phase === 'racing') hostJudge();
}
function sendStates() {
  const own = allRacers.filter(r => !r.remote && !r.gone); if (!own.length || !NET.peers.size) return;
  const b = new Float32Array(2 + own.length * NET_STRIDE); b[0] = NET.race.n; b[1] = own.length; let i = 2;
  for (const r of own) {
    const flags = (r.onGround ? 1 : 0) | (r.turboActive ? 2 : 0) | (r.handbrake ? 4 : 0) | (r.drifting ? 8 : 0) | (r.brake > 0 ? 16 : 0) | (r.armorTimer > 0 ? 32 : 0) | (r.ramTimer > 0 ? 64 : 0) | (r.superActive ? 128 : 0);
    b.set([r.nid, NET.race.clock, flags, r.pos.x, r.pos.y, r.pos.z, r.quat.x, r.quat.y, r.quat.z, r.quat.w, r.vel.x, r.vel.y, r.vel.z, r.ang.x, r.ang.y, r.ang.z,
      r.steer, r.throttle, r.hp, r.turbo, r.lap, r.totalProgress, r.ptsKO, r.ptsChips, r.ptsDrift, r.ptsSurvival, r.bestLap, r.kos, r.ramTimer, r.armorTimer, 0], i);
    i += NET_STRIDE;
  }
  for (const link of NET.peers.values()) if (link.u && link.u.bufferedAmount < 60000) post(link.u, b.buffer);
}
function readStates(buf, link) {
  const R = NET.race; if (!R || buf.byteLength % 4 || buf.byteLength < 8 || buf.byteLength > 4 * (2 + 8 * NET_STRIDE)) return;
  const b = new Float32Array(buf); if (b[0] !== R.n || b.length !== 2 + b[1] * NET_STRIDE || !b.every(Number.isFinite)) return;
  if (isHost()) { // a guest speaks only for its own car; pass it on to the others at once
    if (b[1] !== 1 || b[2] !== link.seat) return;
    for (const [seat, l] of NET.peers) if (seat !== link.seat && l.u && l.u.bufferedAmount < 60000) post(l.u, buf);
  }
  for (let i = 2; i < b.length; i += NET_STRIDE) { const r = byNid(b[i]); if (r && r.remote) r.takeState(b.subarray(i, i + NET_STRIDE)); }
}

// ---------- cars of the others ----------
const _nq = new THREE.Quaternion(), _nv = new THREE.Vector3(), _np = new THREE.Vector3(), _gT = { h: 0, surf: 0, rampIdx: -1, lateral: 0, s: 0, idx: 0 };
Object.assign(Racer.prototype, {
  takeState(b) {
    if (this.net && b[1] <= this.net.t) return; // came late
    const s = this.net || (this.net = { p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(), w: new THREE.Vector3() });
    s.t = b[1]; s.flags = b[2]; s.p.set(b[3], b[4], b[5]); s.q.set(b[6], b[7], b[8], b[9]).normalize(); s.v.set(b[10], b[11], b[12]).clampLength(0, 90); s.w.set(b[13], b[14], b[15]).clampLength(0, 12);
    // height over the ground: kept while the car is guessed forward over a crest or a ramp
    s.over = s.flags & 1 ? s.p.y - groundAt(s.p.x, s.p.z, this.trackIdx, _gT, s.p.y).h : null;
    this.steer = clamp(b[16], -1, 1); this.throttle = b[17]; this.turbo = b[19];
    if (this.alive) { this.hp = clamp(b[18], 0.1, 100); this.lap = b[20]; this.totalProgress = b[21]; this.ramTimer = b[28]; this.armorTimer = b[29]; }
    if (STATE.phase !== 'finished') { this.ptsKO = b[22]; this.ptsChips = b[23]; this.ptsDrift = b[24]; this.ptsSurvival = b[25]; this.bestLap = b[26]; this.kos = b[27]; }
  },
  netStep(dt) {
    if (!this.alive && clearsWrecks() && (this.wreckTime += dt) > 6) return this.vanish();
    this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat);
    for (const k of ['armorTimer', 'ramTimer', 'airSlamCooldown', 'netHold']) if (this[k] > 0) this[k] = Math.max(0, this[k] - dt);
    const s = this.net, f = s ? s.flags : 1;
    if (s) {
      const silent = NET.race.clock - s.t, age = clamp(silent, 0, 0.35), a = s.w.y * age * 0.5, c = Math.cos(a), n = Math.sin(a);
      _nv.copy(s.v); if (silent > 0.6) _nv.set(0, 0, 0); // nothing heard for a while: let it stand
      _np.set(s.p.x + (s.v.x * c + s.v.z * n) * age, s.p.y + s.v.y * age, s.p.z + (s.v.z * c - s.v.x * n) * age);
      if (s.over === null) _np.y -= 0.5 * GRAVITY * age * age;
      const g = groundAt(_np.x, _np.z, this.trackIdx, _gT, _np.y).h; if (s.over !== null) _np.y = g + s.over; else _np.y = Math.max(_np.y, g + 0.2);
      _nq.set(s.w.x * age * 0.5, s.w.y * age * 0.5, s.w.z * age * 0.5, 0).multiply(s.q); _nq.set(s.q.x + _nq.x, s.q.y + _nq.y, s.q.z + _nq.z, s.q.w + _nq.w).normalize();
      if (this.pos.distanceToSquared(_np) > 49) { this.pos.copy(_np); this.prevPos.copy(_np); this.quat.copy(_nq); this.prevQuat.copy(_nq); this.vel.copy(_nv); }
      else { // right after a bump our own guess is fresher than what is still on the way from the other side
        const k = Math.min(1, (this.netHold > 0 ? 2.5 : 11) * dt); this.vel.lerp(_nv, k); this.ang.lerp(s.w, k);
        this.pos.addScaledVector(this.vel, dt).lerp(_np, k);
        _dq.set(this.ang.x * dt * 0.5, this.ang.y * dt * 0.5, this.ang.z * dt * 0.5, 0).multiply(this.quat); this.quat.set(this.quat.x + _dq.x, this.quat.y + _dq.y, this.quat.z + _dq.z, this.quat.w + _dq.w).normalize().slerp(_nq, k);
      }
    }
    this.updateBasis();
    this.speed = this.vel.length(); this.forwardSpeed = this.driveSpeed = this.vel.dot(this._F); this.lateralSpeed = this.vel.dot(this._S);
    this.onGround = !!(f & 1); this.turboActive = this.alive && !!(f & 2); this.superActive = this.turboActive && !!(f & 128); this.handbrake = !!(f & 4); this.drifting = !!(f & 8); this.brake = f & 16 ? 1 : 0;
    this.driftK = clamp(this.driftK + (this.drifting ? 7 : -3.5) * dt, 0, 1);
    const slip = clamp(Math.abs(Math.atan2(this.lateralSpeed, Math.abs(this.forwardSpeed) + 2.5)) * 2.2, 0, 1), sc = this.cls.scale;
    for (const w of this.wheelState) {
      w.steer = w.def.front ? this.steer : 0; w.spinRate = this.alive ? this.forwardSpeed / WHEEL_R : 0; w.slip = slip;
      this.localToWorld(w.def.x * sc, MOUNT_Y, w.def.z * sc, _p); const g = groundAt(_p.x, _p.z, this.trackIdx, _gW, this.pos.y), d = _p.y - g.h - WHEEL_R;
      w.contact = d < SUSP_REST; w.len = clamp(d, 0, SUSP_REST); w.surf = g.surf; w.cx = _p.x; w.cy = g.h; w.cz = _p.z;
    }
    this.surface = this.wheelState[2].surf;
    if (this.alive) this.driveFx(dt); else this.wreckFx(dt);
    const q = queryTrack(this.pos.x, this.pos.z, this.trackIdx, _tqC);
    this.trackIdx = q.idx; this.trackS = q.s; this.lateral = q.lateral; this.groundY = q.y; this.trackTx = q.tx; this.trackTz = q.tz; this.onCut = q.cut;
  }
});

// ---------- bumps between cars of two browsers ----------
// Each side sees the same bump a little differently and works out its own car. It also tells the other side, in case that
// one missed it; whoever has already felt this bump ignores the report.
const pairOf = (a, b) => Math.min(a.nid, b.nid) * 16 + Math.max(a.nid, b.nid);
function bumpKnown(a, b, power, src) {
  const P = NET.race.pairs, key = pairOf(a, b), was = P[key], now = NET.race.clock;
  if (was && now - was.t < 0.6 && was.power >= power * 0.5 && (src === 'net' || was.src === 'net')) return true;
  if (was && now - was.t < 0.35 && was.power >= power * 0.8) return true; // still the same bump: the other car has not heard of it yet
  P[key] = { t: now, power, src }; return false;
}
// the push came with the report; the late picture of the other car must not push once more
function justPushed(a, b) { const was = NET.race.pairs[pairOf(a, b)]; return !!was && was.src === 'net' && NET.race.clock - was.t < 0.3; }
function reportHit(from, to, power, dmg, zone, dv, spin, point, slam) {
  to.netHold = 0.12 + Math.min(0.3, ((hostLink() || NET.peers.get(to.nid) || { rtt: 80 }).rtt + 40) / 1000);
  to.worldToLocalPoint(point, _nv); emit({ k: 'hit', a: from.nid, b: to.nid, p: power, d: dmg, z: zone, v: dv, w: spin, at: [_nv.x, _nv.y, _nv.z], s: slam ? 1 : 0 });
}
const ZONES = ['front', 'rear', 'left', 'right'];
const netPoint = (a) => (Array.isArray(a) ? new THREE.Vector3(netNum(a[0], -3, 3), netNum(a[1], -3, 3), netNum(a[2], -3, 3)) : null);
function takeHit(m) {
  const r = byNid(m.b), from = byNid(m.a), power = netNum(m.p, 0, 60), lp = netPoint(m.at), v = Array.isArray(m.v) ? m.v : [0, 0, 0];
  if (!r || !from || !from.remote || r.remote || !lp || !ZONES.includes(m.z) || bumpKnown(r, from, power, 'net')) return;
  r.vel.x += netNum(v[0], -25, 25); r.vel.y += netNum(v[1], -4, 4); r.vel.z += netNum(v[2], -25, 25); r.ang.y += netNum(m.w, -5, 5);
  const p = r.localToWorld(lp.x, lp.y, lp.z, new THREE.Vector3()), k = Math.min(1, power / 22);
  if (m.s) emitExplosion(p.x, p.y + 0.5, p.z); else emitSparks(p.x, p.y + 0.2, p.z, Math.round(5 + k * 16), 12);
  if (r.isPlayer) { audio.playCrash(k); STATE.shake = Math.max(STATE.shake, Math.min(1, k)); }
  const d = netNum(m.d, 0, 70); if (d > 1) r.applyDamage(m.z, d, from, p);
}

// ---------- events ----------
function raceMessage(m, seat) {
  if (m.k === 'load') { if (!isHost()) { loadNetRace(m); } return; }
  const R = NET.race; if (!R || m.n !== R.n) return;
  if (isHost()) {
    if (m.k === 'ready') { R.ready.add(seat); return hostStartIfReady(); }
    if (m.k === 'quit') return removeRacer(seat);
    if (m.k === 'hit') { if (m.a !== seat) return; const to = byNid(m.b); if (!to) return; if (to.remote) { const l = NET.peers.get(to.nid); if (l) tell(l, m); } else takeHit(m); return; }
    if (m.i !== seat || !['dmg', 'out', 'lap', 'fin', 'pick', 'bonus', 'drop'].includes(m.k)) return;
    if (m.k !== 'lap') cast(m, seat);
  }
  const r = byNid(m.i);
  if (m.k === 'go') return isHost() ? undefined : netGo(netNum(m.at, 0, 1e12));
  if (m.k === 'end') return netEnd(m);
  if (m.k === 'abort') return isHost() ? undefined : toLobby();
  if (m.k === 'hit') return takeHit(m);
  if (!r) return;
  if (m.k === 'lead') return netLead(r, m.l);
  if (m.k === 'gone') return dropRacer(r);
  if (!r.remote) return;
  const by = byNid(m.by);
  switch (m.k) {
    case 'dmg': if (!r.alive || !ZONES.includes(m.z)) return; { const d = netNum(m.d, 0, 100); r.showDamage(m.z, d, netPoint(m.at)); if (by === player && d > 7) rivalSays(r, 'hit'); } break;
    case 'out': r.lastHitBy = null; r.eliminate(by || null); break;
    case 'lap': if (isHost()) claimLead(r, m.l); break;
    case 'fin': netFinish(r, netNum(m.t, 0, 1e5)); break;
    case 'pick': { const c = chips.find(c => c.uid === m.c); if (c) takeChip(c); } break;
    case 'bonus': { const b = bonuses[m.b]; if (b && b.active) { if (b.def.type === 'repair') r.restoreParts(); takeBonus(b, r); } } break;
    case 'drop': spawnChip(netNum(m.x, -2e3, 2e3), netNum(m.y, -50, 200), netNum(m.z, -2e3, 2e3), PTS.chip, r.trackIdx, 0, true, false); Object.assign(chips[chips.length - 1], { uid: String(m.u), vx: netNum(m.vx, -9, 9), vz: netNum(m.vz, -9, 9) }); break;
  }
}
function claimLead(r, lap) { const R = NET.race; if (lap > raceLaps() || R.leads[lap]) return; R.leads[lap] = true; emit({ k: 'lead', i: r.nid, l: lap }); netLead(r, lap); }
function netLead(r) { r.leads = (r.leads || 0) + 1; netRanks(); addKillfeed(`${r.profile.name}: лідер кола (+${PTS.lapLeader})`, 'gold'); }
// a car of ours has crossed the line
function netLapDone(r) {
  if (r.lap <= raceLaps()) { if (isHost()) claimLead(r, r.lap); else emit({ k: 'lap', i: r.nid, l: r.lap }); return; }
  if (r.finished) return;
  r.ptsSurvival += PTS.survive; const t = STATE.elapsed; emit({ k: 'fin', i: r.nid, t }); netFinish(r, t);
}
function netFinish(r, t) {
  const R = NET.race; if (r.finished) return;
  r.finished = true; r.finishTime = t; R.fins.push(r); netRanks();
  addKillfeed(`${r.profile.name}: фініш, ${r.finishRank}-е місце`, 'gold');
  if (r === player) { player.brain = new BotBrain(player, AUTOPILOT); showTouchControls(false); $('pause-modal').style.display = 'none'; showToast(`Фініш! ${r.finishRank}-е місце. Чекаємо на інших`, 'gold', 4000); audio.playBonus(); }
  else if (R.fins.length === 1 && player.alive) showToast(`${r.profile.name} на фініші. Лишилось ${NET_LATE} с`, '', 3200);
  if (R.fins.length === 1) R.deadline = R.clock + NET_LATE;
}
function netRanks() {
  NET.race.fins.sort((a, b) => a.finishTime - b.finishTime).forEach((r, i) => { r.finishRank = i + 1; });
  for (const r of allRacers) r.ptsFinish = (r.leads || 0) * PTS.lapLeader + (r.finished ? finishPoints(r.finishRank) : 0);
}
// after every wreck: the last car running gets its bonus from the browser that drives it
function netLastOne() { const alive = allRacers.filter(r => r.alive); if (alive.length === 1 && !alive[0].remote && STATE.phase === 'racing') alive[0].ptsSurvival += PTS.lastAlive; }
function removeRacer(seat) { // host: a player has left
  const R = NET.race, r = R && byNid(seat); if (!r || !r.remote || !r.human) return;
  emit({ k: 'gone', i: seat }); dropRacer(r);
}
function dropRacer(r) { if (r.gone || r.finished) return; const was = r.alive; r.alive = false; r.vanish(); addKillfeed(`${r.profile.name}: виходить із заїзду`, ''); if (was) netLastOne(); }

// ---------- end ----------
function hostJudge() {
  const R = NET.race, alive = allRacers.filter(r => r.alive), driving = alive.filter(r => r.human && !r.finished);
  if (R.deadline && R.clock > R.deadline) return endRace('Час на фініш вийшов.');
  if (driving.length && alive.length > 1) return void (R.endAt = 0);
  if (!R.endAt) R.endAt = R.clock + 1.6; else if (R.clock > R.endAt) endRace(alive.length === 1 && !alive[0].finished ? `На ходу лишається одне авто: ${alive[0].profile.name}.` : 'Усі гравці завершили заїзд.');
}
const NET_COLS = ['ptsFinish', 'ptsKO', 'ptsChips', 'ptsDrift', 'ptsSurvival', 'bestLap', 'finishRank'];
const castResults = (sorted, reason) => { emit({ k: 'end', why: reason, rows: sorted.map(r => [r.nid, ...NET_COLS.map(c => r[c])]) }); shareRoom(); };
function netEnd(m) {
  if (isHost() || !Array.isArray(m.rows) || STATE.phase === 'finished') return;
  const order = [];
  for (const row of m.rows) { const r = byNid(row[0]); if (!r || order.includes(r)) continue; NET_COLS.forEach((c, i) => { r[c] = netNum(row[i + 1], 0, 1e5); }); if (r.alive) r.finished = true; order.push(r); }
  if (order.length === allRacers.length) endRace(String(m.why).slice(0, 120), order);
}
// back to a game with one player: forget who drove what
function exitNetRace() {
  NET.race = null; netNote(''); fieldKey = '';
  for (const r of allRacers) { r.remote = r.human = false; r.net = null; r.leads = 0; }
  $('btn-spec-rematch').hidden = $('btn-spec-results').hidden = $('btn-restart').hidden = false; $('btn-menu').textContent = 'Меню';
  $('pause-modal').style.display = 'none';
}
// "leave" in the pause menu
function quitNetRace() {
  if (isHost() && STATE.phase === 'racing') { $('pause-modal').style.display = 'none'; return endRace('Господар завершив заїзд.'); }
  if (isHost()) emit({ k: 'abort' }); else emit({ k: 'quit' });
  toLobby();
}
function toLobby() { exitNetRace(); showMenu(); setField(quickField()); if (NET.role) { if (isHost()) shareRoom(); openNet(); } }
function hiddenTick() {
  if (!NET.race) return;
  const now = performance.now(), dt = Math.min((now - lastTime) / 1000, 0.1); lastTime = now; advance(dt); updatePickups(simRuns() && STATE.phase !== 'countdown' ? dt : 0); afterFrame();
}
