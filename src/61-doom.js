// =====================================================================
//  «СУДНИЙ ДЕНЬ» — an arena round where everybody is after the player, each in a way of their own
//  No shrinking zone: the player lives until the clock runs out, or wrecks them all
// =====================================================================
const isDoom = () => MODE === 'arena' && SETTINGS.arenaRule === 'doom';
const DOOM = { botDmg: 0.35, wallDmg: 0.5, toPlayer: 0.42, fromPlayer: 1.5, hitMax: { easy: 9, normal: 12.5, hard: 18 }, daze: 1.1, sayGap: 5, pack: { easy: 0.3, normal: 0.42, hard: 0.62 } }; // hunters are gentle to each other: the wreckage is the player's to make
// short: on the board. say: first sight of the prey, and what they mutter while busy
const ROLES = {
  brute: { short: 'пре напролом', styles: ['берсерк', 'лихач'], see: ['Іду на тебе!', 'Стій на місці!', 'Зараз буде боляче!'] },
  seeker: { short: 'вишукує', styles: ['мисливець'], see: ['Ось ти де!', 'Бачу тебе!', 'Знайшлася пропажа'], lost: ['Де ж ти?', 'Далеко не втік', 'Чую мотор...'] },
  thinker: { short: 'вичікує', styles: ['гонщик', 'чистюля'], see: ['Тепер моя черга', 'Ти помилився', 'Саме час'], lost: ['Не поспішаю', 'Ще трохи...'] },
  looter: { short: 'збирає бонуси', styles: ['збирач', 'каскадер'], see: ['Тепер я готовий!', 'Бонуси є, ходи сюди'], lost: ['Спершу бонуси', 'Це я заберу'] },
  ambusher: { short: 'у засідці', styles: ['блокувальник'], see: ['А я тебе чекаю!', 'Попався!', 'Далі не проїдеш'], lost: ['Тс-с...', 'Сам приїде'] }
};
// roles follow the characters; with five or more hunters every kind of trouble is there
function castRoles(bots) {
  const kinds = Object.keys(ROLES), count = (k) => bots.filter(r => r.role === k).length;
  for (const r of bots) r.role = kinds.find(k => ROLES[k].styles.includes(r.profile.style)) || 'brute';
  for (const k of kinds) {
    if (count(k)) continue;
    const most = kinds.slice().sort((a, b) => count(b) - count(a))[0]; if (count(most) < 2) break;
    const fit = (r) => k === 'brute' ? r.profile.agg : k === 'looter' ? r.profile.chipBias : k === 'thinker' ? r.profile.skill : 1 - Math.abs(r.profile.agg - 0.5);
    bots.filter(r => r.role === most).sort((a, b) => fit(b) - fit(a))[0].role = k;
  }
}
let doomSaid = -99;
function hunterSays(r, what) {
  const list = ROLES[r.role][what]; if (!list || STATE.phase !== 'racing' || STATE.elapsed - Math.max(lastSay, doomSaid) < DOOM.sayGap) return;
  doomSaid = STATE.elapsed; tagSay(r, list[Math.floor(Math.random() * list.length)]);
}

class HunterBrain extends ArenaBrain {
  constructor(car, prof) { super(car, prof); this.bold = car.role === 'brute' ? 1.3 : 1; }
  reset() {
    super.reset();
    this.sees = false; this.last = null; this.seenAt = -99; this.hearAt = 2 + Math.random() * 3; // seeker
    this.strike = 0; this.wait = 4 + Math.random() * 4; this.side = Math.random() < 0.5 ? 1 : -1; this.spot = null; this.spotAt = -99; this.clock = 0; this.restUntil = 0;
  }
  foes() { return this.angry && player.alive ? [player] : []; }
  onHit(attacker, dmg) { super.onHit(attacker, dmg); if (attacker.isPlayer) { this.last = { x: player.pos.x, z: player.pos.z }; this.seenAt = STATE.elapsed; this.strike = Math.max(this.strike, 3); } }
  go(x, z, vt, hold) { this.goal = 'go'; this.target = { x, z, y: 0, vt, hold: !!hold }; }
  // only so many come at once, the rest circle and wait for an opening; whoever has just hit drives off for another run
  charge() {
    const now = STATE.elapsed, far = this.dist(player.pos.x, player.pos.z);
    if (now < this.restUntil) { const k = 26 / Math.max(1, far); this.go(player.pos.x + (this.car.pos.x - player.pos.x) * k, player.pos.z + (this.car.pos.z - player.pos.z) * k, 28); return; }
    let pack = 0; for (const o of allRacers) if (o !== this.car && o.alive && o.brain && o.brain.goal === 'attack') pack++;
    if (this.car.role !== 'brute' && this.goal !== 'attack' && pack >= Math.max(1, Math.round((allRacers.length - 1) * DOOM.pack[SETTINGS.difficulty]))) {
      const a = Math.atan2(this.car.pos.z - player.pos.z, this.car.pos.x - player.pos.x) + this.side * 0.6; let x = player.pos.x + Math.cos(a) * 27, z = player.pos.z + Math.sin(a) * 27; if (!openAt(x, z)) { this.side *= -1; const s = openSpot(player.pos.x, player.pos.z, 34); x = s.x; z = s.z; }
      if (this.goal !== 'go' || this.dist(this.target.x, this.target.z) < 8 || far > 40) this.go(x, z, 24); return;
    }
    this.goal = 'attack'; this.target = player;
  }
  // pick-ups, repairs and ramps the ordinary way; true when there is something worth it
  shop(min) { this.angry = false; super.think(); return this.goal !== 'roam' && this.goalScore > (min || 0); }

  think() {
    const car = this.car, now = STATE.elapsed, dt = now - this.clock; this.clock = now;
    if (!player.alive) { this.go(player.pos.x + Math.cos(car.id * 1.3) * 11, player.pos.z + Math.sin(car.id * 1.3) * 11, 26); return; }
    const far = this.dist(player.pos.x, player.pos.z), saw = this.sees; this.sees = canSee(car, player, ARENA.city ? 90 : 70);
    if (this.sees) { this.last = { x: player.pos.x + player.vel.x, z: player.pos.z + player.vel.z }; this.seenAt = now; }
    this.strike = Math.max(0, this.strike - dt);
    if (now < 2.5 && car.role !== 'looter') { this.go(lerp(car.pos.x, player.pos.x, 0.3), lerp(car.pos.z, player.pos.z, 0.3), 22); return; }
    this[car.role](dt, far, saw);
    if (this.goal === 'attack' && far < 45 && this.sees && !this.told) { this.told = true; hunterSays(car, 'see'); } else if (this.goal !== 'attack' && far > 30) this.told = false;
  }
  // straight at the player, whatever it costs
  brute() { this.charge(); }
  // follows its eyes; when the player is out of sight, goes where it saw or heard the car last and combs the yards around
  seeker(dt, far, saw) {
    const now = STATE.elapsed;
    if (this.car.hp < 30 && this.shop(1.1) && this.goal === 'survive') return;
    if (this.sees || now - this.seenAt < 0.8) { this.charge(); this.spot = null; return; }
    if (saw) hunterSays(this.car, 'lost');
    if (now > this.hearAt) { // an engine somewhere over there
      this.hearAt = now + 6 + Math.random() * 3; const off = Math.min(26, 6 + far * 0.18), a = Math.random() * 6.283;
      if (player.speed > 6) { this.last = { x: player.pos.x + Math.cos(a) * off, z: player.pos.z + Math.sin(a) * off }; this.spot = null; }
    }
    if (!this.spot && this.last) this.spot = this.last;
    if (!this.spot || this.dist(this.spot.x, this.spot.z) < 7) { const c = this.last || ARENA; this.spot = openSpot(c.x ?? c.cx, c.z ?? c.cz, 38); }
    this.go(this.spot.x, this.spot.z, 30);
  }
  // keeps to the player's flank out of reach, and strikes when the player is slow, busy or weak
  thinker(dt, far) {
    const car = this.car, p = player, armed = p.ramTimer > 0 || p.armorTimer > 0;
    if (car.hp < 50 && this.strike <= 0 && this.shop(1) && this.goal === 'survive') return;
    if (this.strike > 0 && !armed) { this.charge(); return; }
    this.wait -= dt;
    const busy = allRacers.some(o => o !== car && !o.isPlayer && o.alive && Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) < 9);
    const away = (car.pos.x - p.pos.x) * p._F.x + (car.pos.z - p.pos.z) * p._F.z < 0; // behind the player's back
    if (!armed && far < 48 && this.sees && (p.speed < 7 || busy || p.hp < 40 || car.ramTimer > 0 || away && this.wait < 3 || this.wait <= 0)) { this.strike = 5; this.wait = 6 + Math.random() * 4; this.charge(); return; }
    if (car.ramTimer <= 0 && far > 25 && this.shop(0.55) && this.goal === 'bonus') return;
    if (Math.random() < 0.04) { this.side *= -1; hunterSays(car, 'lost'); }
    const v = Math.max(1, p.speed), ux = p.speed > 3 ? p.vel.x / v : p._F.x, uz = p.speed > 3 ? p.vel.z / v : p._F.z, gap = armed ? 38 : 25, x = p.pos.x + p.vel.x * 0.9 + uz * this.side * gap - ux * 6, z = p.pos.z + p.vel.z * 0.9 - ux * this.side * gap - uz * 6;
    if (!openAt(x, z)) this.side *= -1;
    this.go(x, z, clamp(p.speed + 6, 14, 34));
  }
  // bonuses and chips first; comes for the player with a ram on, or when there is little left to finish
  looter(dt, far) {
    const car = this.car, p = player, ready = car.ramTimer > 0 || car.armorTimer > 3 || p.hp < 35;
    if (ready && p.armorTimer <= 0) this.strike = Math.max(this.strike, 2);
    if (this.strike > 0 || far < 14 && this.sees) { this.charge(); return; }
    if (this.shop()) { if (Math.random() < 0.01) hunterSays(car, 'lost'); return; }
    const s = openSpot(ARENA.cx, ARENA.cz, ARENA.city ? 100 : 40); if (this.goal !== 'go') this.go(s.x, s.z, 28);
  }
  // stands by something the player will want and jumps out
  ambusher(dt, far) {
    const p = player, now = STATE.elapsed;
    if (this.strike > 0 || this.sees && far < (p.speed > 14 ? 34 : 26)) { if (this.strike <= 0) this.strike = 5; this.charge(); this.spot = null; return; }
    if (!this.spot || now - this.spotAt > 11 || far > 85 && now - this.spotAt > 5) {
      const px = p.pos.x + p.vel.x * 1.5, pz = p.pos.z + p.vel.z * 1.5; let best = null, bs = -1e9;
      for (const b of [...bonuses, ...chips]) {
        if (!b.active || b.vy || b.isMega || onUpperFloor(b.y)) continue; const dp = Math.hypot(b.x - px, b.z - pz), s = -Math.abs(dp - 38) - this.dist(b.x, b.z) * 0.35 + (b.def ? 14 : 0) + Math.random() * 10; if (s > bs) { bs = s; best = b; }
      }
      const c = best || openSpot(p.pos.x, p.pos.z, 45), a = Math.random() * 6.283; let x = c.x + Math.cos(a) * 7, z = c.z + Math.sin(a) * 7; if (!openAt(x, z)) { x = c.x; z = c.z; }
      this.spot = { x, z }; this.spotAt = now; if (Math.random() < 0.3) hunterSays(this.car, 'lost');
    }
    this.go(this.spot.x, this.spot.z, 30, true);
  }
}
const openAt = (x, z) => ARENA.city ? Math.max(Math.abs(x - ARENA.cx), Math.abs(z - ARENA.cz)) < CITY.half - 4 && cityFree(x, z, 2) : arenaEdge(x, z).d < -6;
function openSpot(x, z, r) {
  if (ARENA.city) return randomSpot(x, z, r);
  for (let i = 0; i < 20; i++) { const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * r, u = x + Math.cos(a) * d, w = z + Math.sin(a) * d; if (openAt(u, w)) return { x: u, z: w }; }
  return { x: ARENA.cx + 20, z: ARENA.cz };
}

// ---------- the round ----------
function startDoom() { if (!isDoom()) return; castRoles(allRacers.filter(r => !r.isPlayer)); doomSaid = dazed = -99; }
const doomIntro = () => `Судний день: усі проти вас. Протримайтеся ${SETTINGS.laps} хв`;
const huntersLeft = () => allRacers.filter(r => !r.isPlayer && r.alive).length;
let dazed = -99; // when the player last took a real hit: the next blows of the same pile-up count for little
function doomDamage(car, attacker, dmg) { // how much of a hit counts
  if (car.isPlayer) {
    if (!attacker || attacker === car) return dmg;
    dmg = Math.min(DOOM.hitMax[SETTINGS.difficulty], dmg * DOOM.toPlayer) * Math.sqrt(5 / Math.max(5, allRacers.length - 1)); if (STATE.elapsed - dazed < DOOM.daze) dmg *= 0.2;
    if (dmg > 4) { dazed = STATE.elapsed; if (attacker.brain) attacker.brain.restUntil = STATE.elapsed + (attacker.role === 'brute' ? 1.4 : 2.8); }
    return dmg;
  }
  return dmg * (attacker && attacker !== car ? attacker.isPlayer ? DOOM.fromPlayer : DOOM.botDmg : DOOM.wallDmg);
}
function doomBoard() {
  const bots = allRacers.filter(r => !r.isPlayer).sort((a, b) => (b.alive - a.alive) || a.id - b.id);
  return bots.map(r => `<div class="lb role ${r.alive ? '' : 'dead'}"><span>${esc(r.profile.name)}</span><i>${r.alive ? ROLES[r.role].short : ''}</i><span>${r.alive ? Math.ceil(r.hp) : ''}</span></div>`).join('');
}
const doomResult = () => {
  const n = player.kos, ko = n ? `, вибито мисливців: ${n}` : '';
  if (player.alive) return huntersLeft() ? `Ви протрималися ${SETTINGS.laps} хв проти всіх${ko}.` : `Мисливців більше немає${ko}.`;
  const by = player.wreckedBy ? ` Вас дістав суперник: ${player.wreckedBy.profile.name}.` : '';
  return `Ви протрималися ${fmtTime(STATE.elapsed).replace(/\.\d+$/, '')}${ko}.${by}`;
};
