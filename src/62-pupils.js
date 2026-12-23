// =====================================================================
//  PUPILS — rivals who learn to drive by watching the player
//  Two things are remembered, in this browser only:
//   • laps: where on the road the player drives, how fast, where they brake, slide and burn nitro (per stretch of every track)
//   • decisions: a rival, chip, bonus or ramp came up — what was the situation, and did the player go for it?
//  A pupil drives the remembered lap instead of the ordinary racing line, and in a similar situation decides the way the player did.
//  The driving itself (steering, avoiding wrecks, getting unstuck) stays with BotBrain and ArenaBrain.
// =====================================================================
const MEMO_KEY = 'zr3d-pupils', BINS = 120, BIN = TRACK_SAMPLES / BINS, KEEP = 80; // KEEP: decisions of one kind, the oldest are forgotten
// how often an ordinary bot goes for it: the guess while there is little to go by (measured with a Watcher on the bots)
const USUAL = { race: { hit: 0.13, chip: 0.1, ramp: 0.15, repair: 0.2, armor: 0.06, turbo: 0.06, ram: 0.2 }, arena: { hit: 0.22, chip: 0.17, ramp: 0.08, repair: 0.2, armor: 0.2, turbo: 0.1, ram: 0.35 } };
const FAST = 1.2; // how far above the ordinary cornering speed a pupil follows a quick player
const PUPIL_PACE = { easy: 0.93, normal: 1, hard: 1.04 };
const emptyMemo = () => ({ v: 1, laps: 0, seen: 0, tracks: {}, acts: { race: {}, arena: {} }, arena: { drift: [0, 0], nitro: [0, 0] } });
let MEMO = (() => { try { const m = JSON.parse(localStorage.getItem(MEMO_KEY) || 'null'); if (m && m.v === 1) return m; } catch (e) {} return emptyMemo(); })(), memoRev = 0;
function saveMemo() { try { localStorage.setItem(MEMO_KEY, JSON.stringify(MEMO)); } catch (e) {} }
function forgetMemo() { MEMO = emptyMemo(); memoRev++; saveMemo(); }
const pupilsOn = () => SETTINGS.pupils !== false;
const trackMemo = (make) => { const t = MEMO.tracks[TRACK.id], len = Math.round(TRACK_LENGTH); return t && t.len === len ? t : make ? (MEMO.tracks[TRACK.id] = { len, laps: 0, best: 0, cut: [0, 0], bins: Array(BINS).fill(0) }) : null; };
const pupilKnows = () => (MODE === 'arena' ? !isDoom() && (MEMO.acts.arena.hit || []).length >= 6 : !!(trackMemo() && trackMemo().laps));
const activePupils = () => pupilsOn() && pupilKnows() ? allRacers.filter(r => !r.isPlayer && r.profile.pupil) : [];

// ---------- what a situation looks like: a few numbers from 0 to 1 ----------
const share = (x) => Math.round(clamp(x, 0, 1) * 100) / 100;
function placeOf(car, x, z, idx, lat) { // how far ahead and how far to the side
  if (MODE === 'race') return { gap: idxDelta(car.trackIdx, idx) * SAMPLE_LEN, side: Math.abs(lat - car.lateral) / 10 };
  const dx = x - car.pos.x, dz = z - car.pos.z;
  return { gap: Math.hypot(dx, dz), side: Math.abs(Math.atan2(dx * car._S.x + dz * car._S.z, dx * car._F.x + dz * car._F.z)) / 1.6 };
}
const rivalView = (car, o, p) => [share(p.gap / 40), share(p.side), share((car.speed - o.speed) / 30 + 0.5), share(car.hp / 100), share(o.hp / 100), car.ramTimer > 0 ? 1 : 0];
const thingView = (car, p) => [share(p.gap / 80), share(p.side), share(car.hp / 100), share(car.turbo / 100), share(car.speed / 45)];
// share of similar situations in which the player went for it; the closer the situation, the more it counts
function likely(kind, view) {
  const list = MEMO.acts[MODE][kind] || [], usual = USUAL[MODE][kind]; let yes = usual * 1.5, all = 1.5;
  for (const e of list) { let d = 0; for (let i = 0; i < view.length; i++) d += (view[i] - e[i + 1]) ** 2; const w = Math.exp(-d / 0.12); all += w; yes += w * e[0]; }
  return yes / all;
}

// ---------- watching ----------
class Watcher {
  constructor(car, memo) { this.car = car; this.memo = memo; this.begin(); }
  begin() { this.open = new Map(); this.rest = new Map(); this.clock = 0; this.last = -1; this.lapBins = new Map(); this.shaky = 6; this.hp = 100; this.idx = this.car.trackIdx; this.wasCut = false; this.cutDone = false; this.newLaps = this.newActs = 0; }
  step(dt) {
    const car = this.car, now = STATE.elapsed; if (now < this.last) this.begin(); this.last = now;
    if (!car.alive || car.finished) return;
    if (MODE === 'race') this.watchLap(dt);
    if ((this.clock += dt) < 0.1) return; this.clock = 0;
    if (isDoom() || QUALI) return;
    this.watchChoices(now); if (MODE === 'arena') this.watchHabits();
  }
  // one sample of the lap; stretches spoilt by a crash, a standstill or the start do not count
  watchLap(dt) {
    const car = this.car, jump = Math.abs(idxDelta(this.idx, car.trackIdx)); this.idx = car.trackIdx;
    if (car.hp < this.hp - 3 || jump > 8 || car.speed < 6) this.shaky = Math.max(this.shaky, 2); this.hp = car.hp;
    if (car.onCut) this.wasCut = true;
    if ((this.shaky -= dt) > 0 || car.onCut || !car.onGround && car.airTime > 0.4) return;
    const k = Math.floor(car.trackIdx / BIN); let b = this.lapBins.get(k); if (!b) this.lapBins.set(k, b = [0, 0, 0, 0, 0, 0]);
    b[0]++; b[1] += car.lateral; b[2] += car.speed; b[3] += car.brake > 0.1 || car.throttle < 0.1 ? 1 : 0; b[4] += car.turboActive ? 1 : 0; b[5] += car.drifting ? 1 : 0;
  }
  // a finished lap goes into the memory; recent laps count more, slow ones less
  lap(time) {
    const bins = this.lapBins, cut = this.wasCut; this.lapBins = new Map(); this.wasCut = false;
    if (this.memo || bins.size < BINS * 0.6) return;
    const m = trackMemo(true), k = Math.sqrt(44.5 / this.car.cls.top), good = !m.best || time < m.best * 1.06 ? 1 : 0.5, r2 = (x) => Math.round(x * 100) / 100;
    for (const [i, b] of bins) {
      const s = [b[1] / b[0], b[2] / b[0] * k, b[3] / b[0], b[4] / b[0], b[5] / b[0]], o = m.bins[i];
      if (!o) { m.bins[i] = [1, ...s.map(r2)]; continue; }
      const a = Math.max(0.2, 1 / (o[0] + 1)) * good; for (let j = 0; j < 5; j++) o[j + 1] = r2(lerp(o[j + 1], s[j], a)); o[0] = Math.min(9, o[0] + 1);
    }
    if (TRACK.cut) { m.cut[0]++; if (cut) m.cut[1]++; }
    if (time > 5) m.best = m.best ? Math.min(m.best, r2(time)) : r2(time);
    m.laps++; MEMO.laps++; this.newLaps++; memoRev++; saveMemo();
  }
  // everything worth going for opens a question, and what the player does next answers it
  watchChoices(now) {
    const car = this.car, race = MODE === 'race', near = race ? 8 : 6;
    const look = (t, kind, x, z, y, idx, lat, from, to, live) => {
      const p = placeOf(car, x, z, idx, lat), c = this.open.get(t);
      if (c) {
        c.min = Math.min(c.min, p.gap); const passed = race ? p.gap < -2 : p.side > 1 && p.gap > c.min + 5;
        if (!live) this.open.delete(t); else if (passed || now - c.t > (race ? 7 : 5) || p.gap > to * 1.5) this.answer(t, c.min < Math.max(18, from + 8) ? 0 : -1);
      } else if (live && p.gap > from && p.gap < to && (race || p.side < 0.85 && Math.abs(y - car.pos.y) < 3) && !(this.rest.get(t) > now)) this.open.set(t, { kind, t: now, min: p.gap, view: kind === 'hit' ? rivalView(car, t, p) : thingView(car, p) });
    };
    for (const o of allRacers) if (o !== car && !o.gone) look(o, 'hit', o.pos.x, o.pos.z, o.pos.y, o.trackIdx, o.lateral, 3, 40, o.alive && !o.finished && o.onCut === car.onCut);
    if (car.onCut) return;
    for (const c of chips) if (!c.isMega && !c.vy && !c.cut) look(c, 'chip', c.x, c.z, c.y, c.trackIdx, c.lat, near, race ? 75 : 45, c.active);
    for (const b of bonuses) look(b, b.def.type, b.x, b.z, b.y, b.trackIdx, b.lat, near, race ? 100 : 55, b.active);
    for (const r of race ? RAMPS : ARENA.ramps) {
      if (r.way) continue;
      if (this.open.has(r)) { const [lx, lz] = rampLocal(r, car.pos.x, car.pos.z); if (Math.abs(lx) < r.wid / 2 && Math.abs(lz) < r.len / 2) { this.answer(r, 1); continue; } }
      look(r, 'ramp', r.x, r.z, (r.y || 0) + 1, r.trackIdx, r.lat, near + 8, race ? 95 : 50, true);
    }
  }
  answer(t, yes) {
    const c = this.open.get(t); this.open.delete(t); this.rest.set(t, STATE.elapsed + 3); if (!c || yes < 0) return;
    const list = this.memo ? this.memo[c.kind] || (this.memo[c.kind] = []) : MEMO.acts[MODE][c.kind] || (MEMO.acts[MODE][c.kind] = []);
    list.push([yes, ...c.view]); if (!this.memo) { if (list.length > KEEP) list.shift(); MEMO.seen++; this.newActs++; }
  }
  took(t) { if (this.open.has(t)) this.answer(t, 1); }
  // a knock counts as a choice only when it was this car that drove into the other one
  hit(o) {
    const a = this.car, dx = o.pos.x - a.pos.x, dz = o.pos.z - a.pos.z, l = Math.hypot(dx, dz) || 1;
    if (this.open.has(o) && (a.vel.x * dx + a.vel.z * dz) / l > -(o.vel.x * dx + o.vel.z * dz) / l + 1) this.answer(o, 1);
  }
  watchHabits() {
    const car = this.car, H = MEMO.arena, note = (h, yes) => { h[0] += yes ? 1 : 0; h[1]++; if (h[1] > 3000) { h[0] /= 2; h[1] /= 2; } };
    if (this.memo || car.speed < 9) return;
    note(H.drift, car.drifting);
    if (car.turbo > 20 || car.turboActive) for (const o of allRacers) if (o !== car && o.alive) { const p = placeOf(car, o.pos.x, o.pos.z); if (p.gap < 34 && p.gap > 5 && p.side < 0.12) { note(H.nitro, car.turboActive); break; } }
  }
}
function watchPlayer(dt) {
  if (!player.watch) player.watch = new Watcher(player);
  for (const r of allRacers) if (r.watch) r.watch.step(dt);
}

// ---------- driving like the player ----------
class Pupil {
  constructor(brain, prof) {
    this.brain = brain; this.own = prof; this.rolls = new Map(); this.rev = -1; this.line = RL; this.bins = null;
    if (MODE === 'arena') { const [d, n] = MEMO.arena.drift, [f, m] = MEMO.arena.nitro; this.drift = n > 200 ? clamp(d / n * 1.4, 0, 1) : undefined; this.nitro = m > 20 ? f / m : -1; } // ordinary bots slide about 40% of the time there
  }
  // for the arena: the bot's own character, an even one where it has seen the player decide (keen() then tips the scales)
  prof() {
    const p = { ...this.own }; if (this.drift !== undefined) p.drift = this.drift;
    if (this.knows('hit')) { p.agg = 0.6; p.style = 'гонщик'; } if (this.knows('chip')) p.chipBias = 0.65; if (this.knows('ramp')) p.rampBias = 0.45;
    return p;
  }
  knows(kind) { return (MEMO.acts[MODE][kind] || []).length >= 6; }
  // the remembered lap in the shape of a racing line
  refresh() {
    if (this.rev === memoRev) return; this.rev = memoRev;
    const m = trackMemo(); if (!m || !m.laps) { this.line = RL; this.bins = null; return; }
    const N = TRACK_SAMPLES, lim = HALF_ROAD - 2.4, off = Float32Array.from(RL.off), vmax = Float32Array.from(RL.vmax), at = (i) => m.bins[(i + BINS) % BINS];
    const pace = PUPIL_PACE[SETTINGS.difficulty] * this.own.skill / 0.955 / (DIFFICULTY[SETTINGS.difficulty].pace * this.own.skill); // drive() multiplies by the last two again
    for (let i = 0; i < N; i++) {
      const f = (i + 0.5) / BIN - 0.5, k = Math.floor(f), a = at(k), b = at(k + 1), t = f - k; if (!a && !b) continue;
      const p = a || b, q = b || a, w = a && b ? 1 : a ? 1 - t : t, mix = (j) => lerp(p[j], q[j], t);
      off[i] = lerp(RL.off[i], clamp(mix(1), -lim, lim), w);
      const free = 1.08 - 0.08 * Math.min(1, mix(3) * 2); // on the gas the target may run ahead, where the player braked it is their speed
      vmax[i] = lerp(RL.vmax[i], clamp(mix(2) * free * pace, RL.vmax[i] * 0.7, RL.vmax[i] * FAST), w);
    }
    for (let n = 0; n < 4; n++) { const c = Float32Array.from(off); for (let i = 0; i < N; i++) off[i] = (c[idxWrap(i - 2)] + c[i] * 2 + c[idxWrap(i + 2)]) / 4; }
    this.line = { off, vmax, curv: RL.curv }; this.bins = m.bins; this.cut = TRACK.cut && m.cut[0] ? m.cut[1] / m.cut[0] : -1;
  }
  // aiming at a point ahead cuts the corners, so a pupil also corrects by how far it is off the line right now. aside: metres it means to be off it (overtaking, a chip)
  trim(lane, aside) {
    const car = this.brain.car; if (!this.bins || car.speed < 12) return lane;
    for (const r of RAMPS) { const ds = this.brain.dsTo(r.trackIdx); if (ds > -10 && ds < 60) return lane; } // a ramp has solid sides: no leaning towards it
    const lim = HALF_ROAD - 2.4; return clamp(lane + clamp(this.line.off[car.trackIdx] + aside - car.lateral, -8, 8) * 0.7, -lim, lim);
  }
  bin(ahead) { return this.bins && this.bins[Math.floor(idxWrap(this.brain.car.trackIdx + ahead) / BIN)] || null; }
  bendTaste() { let most = -1; for (let i = 0; i <= 16; i += BIN) { const b = this.bin(i); if (b) most = Math.max(most, b[5]); } return most < 0 ? driftTaste(this.own) : most > 0.3 ? 0.95 : most * 2; }
  // one roll for every rival, chip, bonus or ramp that comes up, by what the player did in such situations
  wants(t, kind, view) {
    const now = STATE.elapsed; let r = this.rolls.get(t);
    if (!r || now > r.until || now < r.at) this.rolls.set(t, r = { at: now, until: now + (kind === 'hit' ? 6 : 8), yes: Math.random() < likely(kind, view()) });
    return r.yes;
  }
  struck(o) { this.rolls.set(o, { at: STATE.elapsed, until: STATE.elapsed + 3, yes: false }); } // hit once, then drive on
  // race: replaces the utilities of BotBrain.think for the kinds it has seen enough of
  think(best) {
    const b = this.brain, car = b.car, take = (goal, t, u) => { if (goal === b.goal && t === b.target) u += 0.18; if (u > best.u) { best.u = u; best.goal = goal; best.t = t; } };
    const thing = (t, kind, goal, from, to, base) => { const p = placeOf(car, t.x, t.z, t.trackIdx, t.lat); if (p.gap > from && p.gap < to && this.wants(t, kind, () => thingView(car, p))) take(goal, t, base - p.gap / 250); };
    if (this.knows('hit')) for (const o of allRacers) {
      if (o === car || !o.alive || o.finished || o.onCut !== car.onCut) continue;
      const p = placeOf(car, o.pos.x, o.pos.z, o.trackIdx, o.lateral); if (p.gap > -5 && p.gap < 40 && this.wants(o, 'hit', () => rivalView(car, o, p))) take('attack', o, 1.6 - p.gap / 80);
    }
    if (this.knows('chip')) for (const c of chips) if (c.active && !c.isMega && !c.vy && !c.cut) thing(c, 'chip', 'chip', 6, 75, 1.4);
    for (const x of bonuses) if (x.active && this.knows(x.def.type)) thing(x, x.def.type, 'chip', 4, 100, 1.5);
    if (car.speed > 14 && this.knows('ramp')) for (const r of RAMPS) thing(r, 'ramp', 'ramp', 18, 95, 1.5);
  }
  // arena: how much more (or less) than the others it cares for this one
  keen(kind, view) { return this.knows(kind) ? clamp((likely(kind, view()) / USUAL.arena[kind]) ** 1.3, 0.2, 2.5) : 1; }
  keenThing(t, kind) { return this.knows(kind) ? this.keen(kind, () => thingView(this.brain.car, placeOf(this.brain.car, t.x, t.z))) : 1; }
}

// ---------- telling the player ----------
const plural = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;
const lapsAndActs = (l, a) => [l && plural(l, 'коло', 'кола', 'кіл'), a && plural(a, 'рішення', 'рішення', 'рішень')].filter(Boolean).join(' і ');
function announcePupils() { const p = activePupils(); if (p.length) addKillfeed(`Їдуть, як ви: ${p.map(r => r.profile.name).join(', ')}`, 'bonus'); }
function pupilResult() { const w = player.watch, s = pupilsOn() && w ? lapsAndActs(w.newLaps, w.newActs) : ''; return s ? ` <b>Учні запам'ятали:</b> ${s}.` : ''; }
let forgetArmed = false;
function syncPupils() {
  const box = $('pupil-note'); if (!box) return;
  const known = Object.keys(MEMO.tracks).filter(id => TRACK_DEFS[id] && MEMO.tracks[id].laps).map(id => `«${TRACK_DEFS[id].name}»`), sum = lapsAndActs(MEMO.laps, MEMO.seen);
  box.innerHTML = `<p><b>${ROSTER.filter(r => r.pupil).map(r => r.name).join(', ')}</b> дивляться, як ви їздите, і переймають лінію, гальмування, заноси, нітро й рішення в бою. ${sum ? `Бачили: ${sum}${known.length ? `. Траси: ${known.join(', ')}` : ''}.` : 'Поки нічого не бачили: проїдьте хоча б коло.'}</p>${sum ? `<button class="ghost" id="btn-forget">${forgetArmed ? 'Точно забути?' : 'Забути все'}</button>` : ''}`;
  const b = $('btn-forget'); if (b) b.addEventListener('click', () => { if (forgetArmed) forgetMemo(); forgetArmed = !forgetArmed; syncPupils(); });
}
