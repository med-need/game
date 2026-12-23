// =====================================================================
//  A TOWN THAT BREAKS: trees, lamps, letters, stalls, beds and parked cars, in the arena and on the track «Нововолинськ»
// =====================================================================
// need: speed into the thing, m/s, from which it gives way (below that it is solid); m: kilograms the car has to push out of its way;
// hurt: damage per m/s above `need`; pts, nitro: what it brings
const BREAKS = {
  lamp: { need: 3, m: 60, hurt: 0.1, pts: 3, nitro: 2 }, tree: { need: 8, m: 240, hurt: 0.28, pts: 5, nitro: 4 }, letter: { need: 3, m: 80, hurt: 0.08, pts: 3, nitro: 2 },
  gate: { need: 6, m: 220, hurt: 0.2, pts: 8, nitro: 4 }, kiosk: { need: 5, m: 260, hurt: 0.2, pts: 10, nitro: 6 }, stop: { need: 5, m: 200, hurt: 0.2, pts: 10, nitro: 6 },
  small: { pts: 1, nitro: 1 }, car: { pts: 20, nitro: 12 }
};
const SMASH_MAX = 150; // points one car can earn by breaking things in a race
const PROP_SIZE = [1.1, 0.6, 0.5, 2.1], PROP_DEEP = [0.35, 0.6, 0.5, 1.1];

function smashReward(car, kind) {
  if (car.remote || !car.alive || STATE.phase !== 'racing' || QUALI) return;
  const B = BREAKS[kind]; car.smashed++; car.smashPts = Math.min(SMASH_MAX, car.smashPts + B.pts); car.turbo = Math.min(100, car.turbo + B.nitro);
  if (car.isPlayer && B.pts >= 5) spawnDamagePopup(car.pos.x, car.pos.y + 2.4, car.pos.z, `+${B.pts}`, '#facc15');
}
// a car runs into something breakable (contacts n0..n). True: it broke, and the car goes on with what speed is left
function breakThrough(car, o, n0, n) {
  const B = BREAKS[o.weak]; let v = 0, at = null;
  for (let i = n0; i < n; i++) { const c = _contacts[i]; c.p.y = car.pos.y - 0.12; car.pointVelocity(c.p, _v); const q = -_v.dot(c.n); if (q > v) { v = q; at = c; } }
  if (v < B.need) return false;
  const me = 1 / car.invMassAt(at.p, at.n); _wp.copy(at.p); car.applyImpulse(at.p, _wj.copy(at.n).multiplyScalar(v * me * B.m / (me + B.m)));
  const dmg = (v - B.need) * B.hurt; if (dmg > 0.8) car.applyDamage(car.zoneOfWorldPoint(_wp), dmg, null, _wp);
  if (B.m > 150) car.resetDriftScore();
  smash(o, car); return true;
}
const leaf = (x, y, z, vx, vz, c) => fxAlpha.spawn(x + (Math.random() - 0.5) * 3, y, z + (Math.random() - 0.5) * 3, vx * 0.3 + (Math.random() - 0.5) * 6, 1 + Math.random() * 4, vz * 0.3 + (Math.random() - 0.5) * 6, c[0], c[1], c[2], 0.9 + Math.random() * 0.8, 5, 0.2 + Math.random() * 0.22, 0, 1, 1.4);
const LEAF = [[0.1, 0.27, 0.05], [0.16, 0.36, 0.07], [0.07, 0.2, 0.04]], PETAL = [[0.9, 0.62, 0.04], [0.78, 0.08, 0.09], [0.9, 0.9, 0.9], [0.78, 0.26, 0.5]], DUST = [0.5, 0.47, 0.42];
const _chunk = { geo: null, mats: {} };
function chunks(list, x, y, z, vx, vz) { // pieces of a broken thing: [w, h, d, colour]
  if (!_chunk.geo) _chunk.geo = new THREE.BoxGeometry(1, 1, 1);
  for (const [w, h, d, hex] of list) { const m = new THREE.Mesh(_chunk.geo, _chunk.mats[hex] || (_chunk.mats[hex] = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.75 }))); m.scale.set(w, h, d); spawnDebris(m, x + (Math.random() - 0.5) * 2, y + Math.random(), z + (Math.random() - 0.5) * 2, vx * 0.6 + (Math.random() - 0.5) * 7, 3 + Math.random() * 5, vz * 0.6 + (Math.random() - 0.5) * 7); }
}
const loud = (car, x, z) => (car && car.isPlayer ? 0 : Math.max(0, Math.hypot(camera.position.x - x, camera.position.z - z) - 25));
function smash(o, car) {
  if (o.down) return; const x = o.r ? o.x : (o.x0 + o.x1) / 2, z = o.r ? o.z : (o.z0 + o.z1) / 2, vx = car.vel.x, vz = car.vel.z, l = Math.hypot(vx, vz) || 1, mine = car.isPlayer;
  o.down = true; CITY.dirty = true;
  if (o.weak === 'tree' || o.weak === 'lamp') {
    const t = o.it, tree = o.weak === 'tree';
    CITY.falling.push({ o, x, z, dx: vx / l, dz: vz / l, a: 0.04, w: 0.5 + l * 0.05, t: 0, slide: Math.min(9, l * 0.3), flat: tree ? (t.k ? 1.42 : 1.3) : 1.5 });
    if (tree) { for (let k = 0; k < 16; k++) leaf(x, 3 + Math.random() * 3, z, vx, vz, LEAF[k % 3]); setPart(CITY.stumps, t.nth, x, z, t.yaw, t.s); chunks([[0.2, 0.2, 0.9, 0x8a6a48], [0.15, 0.15, 0.7, 0x5a4636]], x, 0.6, z, vx, vz); }
    else { setPart(CITY.lampPool, t.slot, x, z, 0, 0); emitSparks(x, 1, z, 12, 9); audio.playClang(mine ? 0.5 : 0.12); }
  } else if (o.weak === 'letter') { o.mesh.visible = false; spawnDebris(o.mesh, x, 1.4 + (o.lift || 0), z, vx * 0.7 + (Math.random() - 0.5) * 4, 4 + Math.random() * 4, vz * 0.7 + (Math.random() - 0.5) * 4); emitSparks(x, 1, z, 6, 7); }
  else if (o.weak === 'gate') { for (const g of CITY.blocks) if (g.weak === 'gate') { g.down = true; navRefresh((g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2); chunks([[1.2, 1.6, 1.2, 0x1f6fb5], [1.2, 1.3, 1.2, 0x1f6fb5]], (g.x0 + g.x1) / 2, 0.8, g.z0, vx, vz); } CITY.gate.visible = false; chunks([[9, 1.1, 0.4, 0x1f6fb5], [8, 1.1, 0.4, 0x1f6fb5], [6, 1.1, 0.4, 0xffe14d]], x, 4.5, z, vx * 0.4, vz * 0.4); }
  else { // a stall or a bus stop
    o.mesh.visible = false; for (let k = 0; k < 14; k++) leaf(x, 0.5 + Math.random() * 2, z, vx, vz, DUST);
    chunks(o.weak === 'kiosk' ? [[2.4, 1.6, 0.12, 0x2f86c9], [2, 1.8, 0.12, 0x2f86c9], [1.2, 1.4, 0.1, 0x2f86c9], [3, 0.16, 1.6, 0xf4f4f0], [2.2, 0.16, 1.4, 0xf4f4f0], [0.5, 0.4, 0.4, 0xd8a24a], [0.5, 0.4, 0.4, 0xb3562f], [0.4, 0.4, 0.5, 0x4d8a34]] : [[2.6, 2, 0.06, 0x7fa8bf], [2.2, 1.8, 0.06, 0x7fa8bf], [3.4, 0.2, 1.6, 0xd8413a], [2.6, 0.2, 1.4, 0xd8413a], [0.14, 2.3, 0.14, 0x2d3338], [1.8, 0.1, 0.4, 0x9a6a3c]], x, 1, z, vx, vz);
    emitSparks(x, 1, z, 14, 9);
  }
  navRefresh(x, z); smashReward(car, o.weak);
  const B = BREAKS[o.weak], far = loud(car, x, z); if (far < 60) audio.playCrash(B.m > 150 ? 0.7 : 0.35, far); if (mine) STATE.shake = Math.max(STATE.shake, B.m > 150 ? 0.5 : 0.25);
}
function smashSmall(p, car) { // benches, pots, parasols; beds and bushes are run flat
  p.down = true; CITY.dirty = true; const v = car.vel, bush = p.s !== undefined;
  if (bush) { setPart(p.im, p.slot, p.x, p.z, p.yaw, p.s, 0.22); for (let k = 0; k < 8; k++) leaf(p.x, 0.6 + Math.random(), p.z, v.x, v.z, LEAF[k % 3]); }
  else if (p.k === 3) { setPart(CITY.propMesh[3], p.slot, p.x, p.z, p.yaw, 0); setPart(CITY.crushed, p.slot, p.x, p.z, p.yaw, 1); for (let k = 0; k < 18; k++) leaf(p.x, 0.4 + Math.random() * 0.6, p.z, v.x * 1.4, v.z * 1.4, k % 5 ? PETAL[k % 4] : [0.08, 0.05, 0.03]); chunks([[0.9, 0.22, 0.2, 0xc9c6bf]], p.x, 0.3, p.z, v.x, v.z); }
  else { setPart(CITY.propMesh[p.k], p.slot, p.x, p.z, p.yaw, 0); spawnDebris(new THREE.Mesh(CITY.propGeo[p.k], CITY.propMat), p.x, 0.6, p.z, v.x * 0.75 + (Math.random() - 0.5) * 5, 4 + Math.random() * 4, v.z * 0.75 + (Math.random() - 0.5) * 5); if (p.k === 1) for (let k = 0; k < 6; k++) leaf(p.x, 0.8, p.z, v.x, v.z, PETAL[k % 4]); }
  if (!car.remote) car.vel.multiplyScalar(p.k === 3 || bush ? 0.985 : 0.965);
  if (car.isPlayer) { audio.playCrash(0.2); STATE.shake = Math.max(STATE.shake, 0.16); }
  smashReward(car, 'small');
}
const _partO = new THREE.Object3D();
function setPart(im, i, x, z, yaw, s, sy) { if (!im) return; const o = _partO; o.position.set(x, 0, z); o.rotation.set(0, yaw || 0, 0); o.scale.set(s, sy === undefined ? s : s * sy, s); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.instanceMatrix.needsUpdate = true; }
// a tree or a lamp turning over round its foot; later it sinks into the ground
const _tipAxis = new THREE.Vector3(), _tipQ = new THREE.Quaternion(), _tipY = new THREE.Vector3(0, 1, 0);
function stepFalling(dt) {
  for (let i = CITY.falling.length - 1; i >= 0; i--) {
    const f = CITY.falling[i], t = f.o.it; f.t += dt; const resting = f.a >= f.flat && f.w === 0; if (resting && f.t < 8 && f.slide < 0.1) continue;
    if (!resting) { f.w += 5.5 * Math.sin(f.a + 0.1) * dt; f.a += f.w * dt; if (f.a > f.flat) { f.a = f.flat; if (f.w > 1) { f.w *= -0.22; if (f.o.weak === 'tree') for (let k = 0; k < 6; k++) leaf(f.x + f.dx * 5, 0.8, f.z + f.dz * 5, 0, 0, LEAF[k % 3]); } else f.w = 0; } }
    f.slide *= Math.exp(-2.5 * dt); f.x += f.dx * f.slide * dt; f.z += f.dz * f.slide * dt;
    const gone = f.t > 12, o = _partO; o.position.set(f.x, -Math.max(0, f.t - 8) * 1.1, f.z); _tipAxis.set(f.dz, 0, -f.dx); o.quaternion.setFromAxisAngle(_tipAxis, f.a).multiply(_tipQ.setFromAxisAngle(_tipY, t.yaw)); o.scale.setScalar(gone ? 0 : t.s || 1); o.updateMatrix();
    t.im.setMatrixAt(t.slot, o.matrix); t.im.instanceMatrix.needsUpdate = true; if (gone) CITY.falling.splice(i, 1);
  }
}

// ---------- parked cars: bodies that slide and turn on the flat, and blow up when they have had enough ----------
class ParkedCar {
  constructor(x, z, yaw, n) { Object.assign(this, { x0: x, z0: z, yaw0: yaw, n, halfW: 0.95, halfL: 2.15, m: 900, inertia: 1650, pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), _F: new THREE.Vector3(), tint: [0xe8ebee, 0xa61f24, 0x23364f, 0x9aa1a8, 0x1e1f22, 0x3a6a4b, 0xd8c9a0, 0xe08a2c, 0x5b8fc0][n % 9], trackIdx: 0, lat: 0 }); this.reset(); }
  get x() { return this.pos.x; } get z() { return this.pos.z; } set z(v) { this.pos.z = this.z0 = v; }
  reset() { this.pos.set(this.x0, 0.5, this.z0); this.vel.set(0, 0, 0); this.yaw = this.yaw0; this.w = 0; this.hp = 100; this.moved = this.awake = this.burnt = false; this.fire = 0; this.lastBy = null; this.turn(); }
  turn() { this._F.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  localToWorld(x, y, z, out) { const s = this._F.x, c = this._F.z; return out.set(this.pos.x + x * c + z * s, this.pos.y + y, this.pos.z - x * s + z * c); }
  pointVelocity(p, out) { return out.set(this.vel.x + this.w * (p.z - this.pos.z), this.vel.y, this.vel.z - this.w * (p.x - this.pos.x)); }
  invMassAt(p, n) { const c = (p.z - this.pos.z) * n.x - (p.x - this.pos.x) * n.z; return 1 / this.m + c * c / this.inertia; }
  push(p, x, z) { this.vel.x += x / this.m; this.vel.z += z / this.m; this.w += ((p.z - this.pos.z) * x - (p.x - this.pos.x) * z) / this.inertia; this.awake = true; if (!this.moved) { this.moved = CITY.dirty = true; navRefresh(this.x0, this.z0); } }
}
function parkCar(town, x, z, yaw, n) { town.cars.push(new ParkedCar(x, z, yaw, n)); }
function hitParked(r, b) {
  const dx = b.pos.x - r.pos.x, dz = b.pos.z - r.pos.z; if (dx * dx + dz * dz > 27 || Math.abs(r.pos.y - b.pos.y) > 1.35) return;
  const A = obbAxes(r), B = obbAxes(b); let min = Infinity, nx = 0, nz = 0;
  for (const [ax, az] of [[A[0], A[1]], [A[2], A[3]], [B[0], B[1]], [B[2], B[3]]]) {
    const o = Math.abs(A[0] * ax + A[1] * az) * r.halfL + Math.abs(A[2] * ax + A[3] * az) * r.halfW + Math.abs(B[0] * ax + B[1] * az) * b.halfL + Math.abs(B[2] * ax + B[3] * az) * b.halfW - Math.abs(dx * ax + dz * az);
    if (o <= 0) return; if (o < min) { min = o; const s = dx * ax + dz * az >= 0 ? 1 : -1; nx = ax * s; nz = az * s; }
  }
  const share = r.remote ? 0 : b.stuck ? 0.9 : 0.35; r.pos.x -= nx * min * share; r.pos.z -= nz * min * share; b.pos.x += nx * min * (1 - share); b.pos.z += nz * min * (1 - share); b.awake = true;
  contactPoint(r, b, _cp); _n.set(nx, 0, nz); r.pointVelocity(_cp, _va); b.pointVelocity(_cp, _vb);
  const rx = _vb.x - _va.x, rz = _vb.z - _va.z, vn = rx * nx + rz * nz; if (vn >= 0) return;
  const j = -1.15 * vn / (r.invMassAt(_cp, _n) + b.invMassAt(_cp, _n)), tx = rx - vn * nx, tz = rz - vn * nz, tl = Math.hypot(tx, tz), f = tl > 0.1 ? Math.min(j * 0.25, tl * 250) / tl : 0;
  _jv.set(-nx * j + tx * f, 0, -nz * j + tz * f); if (!r.remote) r.applyImpulse(_cp, _jv); b.push(_cp, -_jv.x, -_jv.z);
  const v = -vn; if (v < 2.5) return;
  const far = loud(r, b.pos.x, b.pos.z); emitSparks(_cp.x, 0.7, _cp.z, Math.round(3 + v * 0.6), 10); if (far < 70) audio.playCrash(Math.min(1, v / 22), far); if (r.isPlayer) STATE.shake = Math.max(STATE.shake, Math.min(0.8, v * 0.035));
  b.lastBy = r; if (v > 4 && !b.burnt) { b.hp -= (v - 3) * 5 * (r.ramTimer > 0 ? 2 : 1); if (v > 9) chunks([[0.9, 0.3, 0.1, b.tint]], _cp.x, 0.6, _cp.z, r.vel.x, r.vel.z); }
  if (v > 7 && !r.remote && r.alive) { r.resetDriftScore(); const zone = r.zoneOfWorldPoint(_cp); r.applyDamage(zone, (v - 7) * 0.45 * (r.ramTimer > 0 && zone === 'front' ? 0 : 1), null, _cp); }
  if (b.hp <= 0 && !b.burnt) blowParked(b);
}
function blowParked(b) {
  b.burnt = true; b.fire = 7; b.vel.y = 6.5; b.w += (Math.random() - 0.5) * 5; paintParked(b);
  emitExplosion(b.pos.x, b.pos.y, b.pos.z); const d = Math.hypot(camera.position.x - b.pos.x, camera.position.z - b.pos.z); audio.playExplosion(Math.max(0, d - 30)); if (d < 60) STATE.shake = Math.max(STATE.shake, 0.8);
  chunks([[1.3, 0.1, 1.1, 0x1b1b1e], [0.5, 0.5, 0.2, 0x17181a], [0.5, 0.5, 0.2, 0x17181a], [1.1, 0.8, 0.1, 0x26262a]], b.pos.x, 1, b.pos.z, b.vel.x, b.vel.z);
  if (b.lastBy) smashReward(b.lastBy, 'car');
  for (const r of allRacers) { const e = Math.hypot(r.pos.x - b.pos.x, r.pos.z - b.pos.z); if (e < 6 && r.alive && !r.gone && !r.remote) r.applyDamage(r.zoneOfWorldPoint(b.pos), 7 * (1 - e / 8), r === b.lastBy ? null : b.lastBy, null); }
}
function stepParked(b, dt) {
  if (b.fire > 0) { b.fire -= dt; if (STATE.frame % 2 && Math.random() < 0.25) { emitFire(b.pos.x, 0.8, b.pos.z, 0.8); if (Math.random() < 0.3) emitSmoke(b.pos.x, 1.2, b.pos.z, 0.1, 1); } }
  if (!b.awake) return; b.stuck = false;
  const F = b._F, air = b.pos.y > 0.52 || b.vel.y > 0; let f = b.vel.x * F.x + b.vel.z * F.z, s = b.vel.x * F.z - b.vel.z * F.x;
  if (!air) { const q = Math.hypot(f, s); f -= Math.sign(f) * Math.min(Math.abs(f), (b.burnt ? 7 : 4) * dt); s -= Math.sign(s) * Math.min(Math.abs(s), 10 * dt); b.w -= Math.sign(b.w) * Math.min(Math.abs(b.w), 4 * dt); if (Math.abs(s) > 3 && Math.random() < 0.2) emitSurfaceSpray(ASPHALT, b.pos.x, 0, b.pos.z, 0, 0, 1, 1); if (q < 0.05 && Math.abs(b.w) < 0.05) b.awake = false; }
  b.vel.x = f * F.x + s * F.z; b.vel.z = f * F.z - s * F.x; b.w = clamp(b.w, -7, 7);
  const x = b.pos.x, z = b.pos.z, yaw = b.yaw; b.vel.y -= GRAVITY * dt; b.pos.y += b.vel.y * dt; if (b.pos.y < 0.5) { b.pos.y = 0.5; b.vel.y = b.vel.y < -3 ? -b.vel.y * 0.25 : 0; }
  b.pos.x += b.vel.x * dt; b.pos.z += b.vel.z * dt; b.yaw += b.w * dt; b.turn();
  const stop = (nx, nz, d) => { b.pos.x += nx * d; b.pos.z += nz * d; const v = b.vel.x * nx + b.vel.z * nz; if (v < 0) { b.vel.x -= nx * v * 1.2; b.vel.z -= nz * v * 1.2; b.w *= 0.6; } b.stuck = true; };
  if (CITY.track) { // the barriers of the track
    const q = queryMain(b.pos.x, b.pos.z, b.trackIdx, _tqP), ext = Math.abs(F.x * q.rx + F.z * q.rz) * b.halfL + Math.abs(F.z * q.rx - F.x * q.rz) * b.halfW, over = q.dist + ext - BARRIER_LAT; b.trackIdx = q.idx; b.lat = q.lateral;
    if (over > 0) stop(-q.rx * Math.sign(q.lateral), -q.rz * Math.sign(q.lateral), Math.min(over, 0.3));
  } else {
    const A = ARENAS.city, lx = b.pos.x - A.cx, lz = b.pos.z - A.cz, ex = Math.abs(F.x) * b.halfL + Math.abs(F.z) * b.halfW, ez = Math.abs(F.z) * b.halfL + Math.abs(F.x) * b.halfW;
    if (Math.abs(lx) + ex > CITY.half) stop(-Math.sign(lx), 0, Math.abs(lx) + ex - CITY.half); if (Math.abs(lz) + ez > CITY.half) stop(0, -Math.sign(lz), Math.abs(lz) + ez - CITY.half);
  }
  // houses, trunks and lamps: go back a step and lose most of the speed
  for (const [a, c] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1]]) { b.localToWorld(a * b.halfW, 0, c * b.halfL, _tmpc); if (!citySolid(_tmpc.x, _tmpc.z)) continue; b.pos.x = x; b.pos.z = z; b.yaw = yaw; b.turn(); b.vel.x *= -0.25; b.vel.z *= -0.25; b.w *= -0.3; b.stuck = true; break; }
  for (const o of CITY.cars) if (o !== b) { const dx = o.pos.x - b.pos.x, dz = o.pos.z - b.pos.z, d = Math.hypot(dx, dz); if (d < 2.7 && d > 0.01) { const nx = dx / d, nz = dz / d, v = (b.vel.x - o.vel.x) * nx + (b.vel.z - o.vel.z) * nz; b.pos.x -= nx * (2.7 - d) * 0.5; b.pos.z -= nz * (2.7 - d) * 0.5; if (v > 0) { _cp.set(b.pos.x + nx * 1.3, 0.5, b.pos.z + nz * 1.3); b.push(_cp, -nx * v * 480, -nz * v * 480); o.push(_cp, nx * v * 480, nz * v * 480); } } }
  drawParked(b);
}
const _tqP = { ..._tq };
function drawParked(b) { if (!CITY.carMesh) return; const o = _partO; o.position.set(b.pos.x, b.pos.y - 0.5, b.pos.z); o.rotation.set(0, b.yaw, 0); o.scale.setScalar(1); o.updateMatrix(); for (const m of CITY.carMesh) { m.setMatrixAt(b.slot, o.matrix); m.instanceMatrix.needsUpdate = true; } }
const _parkC = new THREE.Color();
function paintParked(b) { if (!CITY.carMesh) return; CITY.carMesh[0].setColorAt(b.slot, _parkC.setHex(b.burnt ? 0x17171a : b.tint)); CITY.carMesh[0].instanceColor.needsUpdate = true; }

// ---------- every step, and back to a whole town before a race ----------
function updateTown(dt) {
  for (const r of allRacers) {
    if (r.gone) continue; const key = nearKey(r.pos.x, r.pos.z);
    if (r.speed > 1.5 && r.pos.y < 2) { const list = CITY.small.get(key); if (list) for (const p of list) {
      if (p.down || Math.abs(r.pos.x - p.x) > 4.6 || Math.abs(r.pos.z - p.z) > 4.6) continue;
      const dx = p.x - r.pos.x, dz = p.z - r.pos.z, a = Math.abs(dx * r._S.x + dz * r._S.z), b = Math.abs(dx * r._F.x + dz * r._F.z), bush = p.s !== undefined;
      let ea = 0.35, eb = 0.35; if (bush) ea = eb = 0.5; else if (p.k === 3) { const c = Math.abs(Math.cos(p.yaw - r.yaw)), s = Math.abs(Math.sin(p.yaw - r.yaw)); ea = PROP_SIZE[3] * c + PROP_DEEP[3] * s; eb = PROP_SIZE[3] * s + PROP_DEEP[3] * c; }
      if (a < r.halfW + ea && b < r.halfL + eb) smashSmall(p, r);
    } }
    if (r.remote) { const list = CITY.near.get(key); if (list) for (const o of list) { // a friend's car, driven in another browser: only show what it breaks
      if (!o.weak || o.down || r.speed < BREAKS[o.weak].need) continue; const x = o.r ? o.x : clamp(r.pos.x, o.x0, o.x1), z = o.r ? o.z : clamp(r.pos.z, o.z0, o.z1), dx = x - r.pos.x, dz = z - r.pos.z;
      if (Math.abs(dx * r._S.x + dz * r._S.z) < r.halfW + (o.r || 0) && Math.abs(dx * r._F.x + dz * r._F.z) < r.halfL + (o.r || 0)) smash(o, r);
    } }
    for (const b of CITY.cars) if (Math.abs(b.pos.x - r.pos.x) < 5.2 && Math.abs(b.pos.z - r.pos.z) < 5.2) hitParked(r, b);
  }
  stepFalling(dt); for (const b of CITY.cars) stepParked(b, dt);
}
function resetTown() {
  if (!inTown() || !CITY.dirty) return; CITY.dirty = false; CITY.falling.length = 0; const redo = [];
  for (const p of CITY.posts) if (p.down) { p.down = false; const t = p.it; setPart(t.im, t.slot, t.x, t.z, t.yaw, t.s || 1); if (p.weak === 'tree') setPart(CITY.stumps, t.nth, t.x, t.z, 0, 0); else setPart(CITY.lampPool, t.slot, t.x, t.z, 0, 1); redo.push(p); }
  for (const b of CITY.blocks) if (b.down) { b.down = false; if (b.mesh) b.mesh.visible = true; redo.push({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 }); } CITY.gate.visible = true;
  for (const p of CITY.props) if (p.down) { p.down = false; setPart(CITY.propMesh[p.k], p.slot, p.x, p.z, p.yaw, 1); if (p.k === 3) setPart(CITY.crushed, p.slot, p.x, p.z, 0, 0); }
  for (const t of CITY.trees) if (t.down) { t.down = false; setPart(t.im, t.slot, t.x, t.z, t.yaw, t.s); }
  for (const b of CITY.cars) if (b.moved) { b.reset(); if (CITY.track) seatParked(b); paintParked(b); drawParked(b); redo.push({ x: b.x0, z: b.z0 }); }
  for (const p of redo) navRefresh(p.x, p.z);
}
const seatParked = (b) => { const q = queryMain(b.pos.x, b.pos.z, -1, _tqP); b.trackIdx = q.idx; b.lat = q.lateral; };

// ---------- how all of it looks ----------
function buildLamps(mesh, glow, std) { // with pools of light at night
  const Q = new QuadMesh(), c = new THREE.Color(0x2f3a44), n = CITY.lamps.length, pg = new THREE.PlaneGeometry(22, 22); { const g = new THREE.CylinderGeometry(0.08, 0.13, 6.6, 6); g.translate(0, 3.3, 0); Q.add(g, c); Q.box(-0.9, 0.9, 6.5, 6.62, -0.06, 0.06, c); }
  const hm = std({ color: 0xffffff, emissive: 0xffdf9e, emissiveIntensity: 0.1 }); glow(hm, 0.1, 5); const heads = new QuadMesh(); for (const d of [-0.85, 0.85]) heads.box(d - 0.35, d + 0.35, 6.37, 6.5, -0.16, 0.16, new THREE.Color(1, 1, 1));
  const inst = (g, m) => { const im = new THREE.InstancedMesh(g, m, n); im.frustumCulled = false; scene.add(im); return im; }, pole = inst(Q.geometry(), std({ vertexColors: true, roughness: 0.5, metalness: 0.4 })), head = inst(heads.geometry(), hm); pole.castShadow = true;
  pg.rotateX(-Math.PI / 2); pg.translate(0, 0.12, 0); const pools = inst(pg, new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffcf8a, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false })); pools.renderOrder = 2; pools.visible = false; lightPools.push(pools); CITY.lampPool = pools;
  const both = { setMatrixAt(i, m) { pole.setMatrixAt(i, m); head.setMatrixAt(i, m); }, instanceMatrix: { set needsUpdate(v) { pole.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = v; } } }; // pole and lights move together
  CITY.lamps.forEach((l, i) => { l.slot = i; l.im = both; setPart(both, i, l.x, l.z, l.yaw, 1); setPart(pools, i, l.x, l.z, 0, 1); });
}
function buildBreakables(mesh, glow, std) {
  const col = (h) => new THREE.Color(h), race = !!CITY.track, wood = col(0x9a6a3c), iron = col(0x2d3338), stone = col(0xc9c6bf), bench = new QuadMesh(), pot = new QuadMesh(), sun = new QuadMesh(), bed = new QuadMesh(), flat = new QuadMesh(), rnd = mulberry32(12), dark = col(0x33404a), soil = col(0x3d2a1c);
  CITY.falling = [];
  bench.box(-1.1, 1.1, 0.42, 0.52, -0.3, 0.3, wood); bench.box(-1.1, 1.1, 0.6, 1.0, -0.36, -0.28, wood); for (const x of [-0.85, 0.85]) bench.box(x - 0.06, x + 0.06, 0, 0.45, -0.3, 0.3, iron);
  { const g = new THREE.CylinderGeometry(0.62, 0.42, 0.65, 10); g.translate(0, 0.33, 0); pot.add(g, col(0xb8b2a8)); const f = new THREE.IcosahedronGeometry(0.55, 1); f.scale(1, 0.7, 1); f.translate(0, 0.8, 0); pot.add(f, col(0x4d8a34)); for (let i = 0; i < 7; i++) { const b = new THREE.IcosahedronGeometry(0.14, 0); b.translate(Math.cos(i * 0.9) * 0.4, 1.02, Math.sin(i * 0.9) * 0.4); pot.add(b, col(i & 1 ? 0xe5484d : 0xf2cf2f)); } }
  { const p = new THREE.CylinderGeometry(0.05, 0.05, 2.5, 6); p.translate(0, 1.25, 0); sun.add(p, iron); const g = new THREE.ConeGeometry(1.9, 0.75, 8); g.translate(0, 2.55, 0); sun.add(g, col(0xf5f3ee)); const t = new THREE.CylinderGeometry(0.7, 0.7, 0.07, 12); t.translate(0, 0.8, 0); sun.add(t, wood); }
  { // a flower bed in a stone frame, and what is left of it
    const W = PROP_SIZE[3], D = PROP_DEEP[3], e = 0.16; for (const [a, b, c, d] of [[-W, W, -D, -D + e], [-W, W, D - e, D], [-W, -W + e, -D, D], [W - e, W, -D, D]]) bed.box(a, b, 0, 0.3, c, d, stone); bed.box(-W + e, W - e, 0, 0.22, -D + e, D - e, soil);
    flat.box(-W * 1.1, W * 1.1, 0, 0.07, -D * 0.95, D * 0.95, soil); flat.box(-W, W * 0.2, 0, 0.12, -D, -D + e, stone); flat.box(W * 0.3, W, 0, 0.1, D - e, D, stone);
    const pal = [0xf2cf2f, 0xe5484d, 0xf5f5f5, 0xe58ac0].map(col), green = col(0x4d8a34); for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) { const x = lerp(-W + 0.4, W - 0.4, i / 8) + (rnd() - 0.5) * 0.15, z = lerp(-D + 0.35, D - 0.35, j / 3) + (rnd() - 0.5) * 0.12, h = 0.38 + rnd() * 0.14; bed.box(x - 0.13, x + 0.13, 0.2, h, z - 0.13, z + 0.13, green); const f = new THREE.IcosahedronGeometry(0.17, 0); f.scale(1, 0.7, 1); f.translate(x, h + 0.07, z); bed.add(f, pal[Math.min(3, Math.floor(i / 9 * 4))]); if (rnd() < 0.3) flat.box(x - 0.12, x + 0.12, 0.05, 0.1, z - 0.1, z + 0.1, pal[(i + j) & 3]); }
  }
  CITY.propMat = std({ vertexColors: true, roughness: 0.8 }); CITY.propGeo = [bench, pot, sun, bed].map(q => q.geometry()); const inst = (g, m, n) => { const im = new THREE.InstancedMesh(g, m, Math.max(1, n)); im.count = n; im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im); return im; };
  CITY.propMesh = CITY.propGeo.map((g, k) => { const own = CITY.props.filter(p => p.k === k); own.forEach((p, i) => { p.slot = i; }); return inst(g, CITY.propMat, own.length); }); for (const p of CITY.props) setPart(CITY.propMesh[p.k], p.slot, p.x, p.z, p.yaw, 1);
  const beds = CITY.props.filter(p => p.k === 3); CITY.crushed = inst(flat.geometry(), CITY.propMat, beds.length); beds.forEach(p => setPart(CITY.crushed, p.slot, p.x, p.z, 0, 0));
  { const g = new THREE.CylinderGeometry(0.3, 0.38, 0.45, 8), top = new THREE.CylinderGeometry(0.27, 0.27, 0.03, 8), q = new QuadMesh(), own = CITY.trees.filter(t => t.k < 2); g.translate(0, 0.2, 0); top.translate(0, 0.44, 0); q.add(g, col(0x5a4636)); q.add(top, col(0xd2ab78)); CITY.stumps = inst(q.geometry(), CITY.propMat, own.length); own.forEach((t, i) => { t.nth = i; setPart(CITY.stumps, i, t.x, t.z, 0, 0); }); }
  { // the name of the town, a mesh per letter
    const own = CITY.blocks.filter(b => b.weak === 'letter'), n = own.length, t = canvasTex(128 * n, 224, (ctx, W, H) => { ctx.fillStyle = '#ffffff'; ctx.font = '900 262px "Roboto Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; own.forEach((b, i) => { ctx.fillText(b.ch, 64 + i * 128, 206, 118); }); }), m = std({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25, roughness: 0.6, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide }); glow(m, 0.25, 0.9);
    own.forEach((b, i) => { const q = new QuadMesh(), u0 = i / n, u1 = (i + 1) / n; for (let k = 0; k < 6; k++) q.quad([-0.78, -1.35, 0.3 - k * 0.1], [0.78, -1.35, 0.3 - k * 0.1], [0.78, 1.35, 0.3 - k * 0.1], [-0.78, 1.35, 0.3 - k * 0.1], [u0, 0, u1, 1], col(k && k < 5 ? 0x8f9dad : 0xffffff)); b.lift = race ? 1.3 : 0.1; b.mesh = mesh(q.geometry(), m); b.mesh.position.set((b.x0 + b.x1) / 2, 1.35 + b.lift, (b.z0 + b.z1) / 2); if (race) { const p = new QuadMesh(); p.box(-0.1, 0.1, -2.7, -1.2, -0.1, 0.1, dark); b.mesh.add(new THREE.Mesh(p.geometry(), CITY.propMat)); } });
  }
  const paint = std({ vertexColors: true, roughness: 0.75 });
  for (const b of CITY.blocks) if (b.weak === 'kiosk' || b.weak === 'stop') {
    const q = new QuadMesh(), hx = (b.x1 - b.x0) / 2, hz = (b.z1 - b.z0) / 2, turned = Math.abs(Math.sin(b.yaw || 0)) > 0.7, w = turned ? hz : hx, d = turned ? hx : hz;
    if (b.weak === 'kiosk') { q.box(-w, w, 0, 0.5, -d, d, stone); q.box(-w + 0.1, w - 0.1, 0.5, 2.5, -d + 0.1, d - 0.1, col(0x2f86c9)); q.box(-w * 0.7, w * 0.7, 1.1, 2.1, d - 0.12, d - 0.04, col(0x22303f)); q.box(-w - 0.5, w + 0.5, 2.5, 3, -d - 0.5, d + 0.5, white0); q.box(-w - 0.5, w + 0.5, 2.55, 2.75, d + 0.5, d + 0.54, col(0xd8413a)); }
    else { const glass = col(0x7fa8bf); q.box(-w, w, 0, 2.4, d - 0.2, d, glass); q.box(-w, -w + 0.2, 0, 2.4, -d, d, glass); q.box(w - 0.2, w, 0, 2.4, -d, d, glass); q.box(-w - 0.3, w + 0.3, 2.4, 2.7, -d - 0.5, d + 0.2, col(0xd8413a)); q.box(-w * 0.6, w * 0.6, 0.4, 0.5, d - 0.7, d - 0.25, wood); }
    b.mesh = mesh(q.geometry(), paint); b.mesh.position.set((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2); b.mesh.rotation.y = b.yaw || 0;
  }
  { // the gate of the park
    const own = CITY.blocks.filter(b => b.weak === 'gate'), h = race ? 7.4 : 5, blue = col(0x1f6fb5), q = new QuadMesh(), x0 = Math.min(...own.map(b => b.x0)), x1 = Math.max(...own.map(b => b.x1)), z = (own[0].z0 + own[0].z1) / 2, w = race ? 26 : 20, th = w * 0.055, t = canvasTex(1024, 57, (ctx, W, H) => { ctx.fillStyle = '#1f6fb5'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#ffe14d'; ctx.font = `900 ${H * 0.86}px "Roboto Condensed", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('МІСЬКИЙ ПАРК', W / 2, H * 0.54); });
    CITY.gate = new THREE.Group(); scene.add(CITY.gate); for (const b of own) q.box(b.x0, b.x1, 0, h, b.z0, b.z1, blue); q.box(x0, x1, h, h + th + 0.2, z - 0.4, z + 0.4, blue);
    const body = new THREE.Mesh(q.geometry(), paint), m = std({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.1, roughness: 0.6 }); body.castShadow = true; glow(m, 0.1, 0.9); CITY.gate.add(body);
    for (const s of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, th), m); p.position.set((x0 + x1) / 2, h + th / 2 + 0.1, z + s * 0.43); p.rotation.y = s > 0 ? 0 : Math.PI; CITY.gate.add(p); }
  }
  { // parked cars: painted body, and everything that keeps its own colour
    const body = new QuadMesh(), rest = new QuadMesh(), w = new THREE.Color(1, 1, 1), black = col(0x17181a); body.add(BASE_BODY_GEO, w); body.add(BASE_ROOF_GEO, w); rest.add(BASE_GLASS_GEO, col(0x1d2935));
    for (const x of [-0.84, 0.84]) for (const z of [-1.32, 1.32]) { const g = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 12); g.rotateZ(Math.PI / 2); g.translate(x, 0.34, z); rest.add(g, black); const hub = new THREE.CylinderGeometry(0.19, 0.19, 0.28, 8); hub.rotateZ(Math.PI / 2); hub.translate(x * 1.01, 0.34, z); rest.add(hub, col(0xaeb4ba)); }
    for (const x of [-0.58, 0.58]) { rest.box(x - 0.17, x + 0.17, 0.56, 0.72, 2.0, 2.16, col(0xf5f1dc)); rest.box(x - 0.17, x + 0.17, 0.68, 0.84, -2.18, -2.0, col(0xb3201c)); } rest.box(-0.8, 0.8, 0.34, 0.5, 1.98, 2.2, black); rest.box(-0.8, 0.8, 0.36, 0.52, -2.2, -2.0, black);
    const n = CITY.cars.length; CITY.carMesh = [inst(body.geometry(), std({ vertexColors: true, roughness: 0.36, metalness: 0.25 }), n), inst(rest.geometry(), std({ vertexColors: true, roughness: 0.3 }), n)];
    CITY.cars.forEach((b, i) => { b.slot = i; if (race) seatParked(b); paintParked(b); drawParked(b); });
  }
}

// =====================================================================
//  TRACK «НОВОВОЛИНСЬК»: the road through the town and what stands along it
// =====================================================================
function trackGap(x, z) { let d = 1e9; for (let i = 0; i < TRACK_SAMPLES; i += 2) { const p = trackPoints[i], e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < d) d = e; } return Math.sqrt(d); }
// is a house (or a board) in the way of something `gap` metres round a point
const townBusy = (x, z, gap) => CITY.blocks.some(b => !b.weak && x > b.x0 - gap && x < b.x1 + gap && z > b.z0 - gap && z < b.z1 + gap);
// room for a house or a tree of the outskirts, local x, z: clear of the road, the stand and the houses of the plan
function townRoom(lx, lz, w, d) {
  const x = lx + ARENAS.city.cx, z = lz + ARENAS.city.cz, p = trackPoints[idxWrap(-12)], r = trackRights[idxWrap(-12)], gx = p.x + r.x * 29, gz = p.z + r.z * 29; if (Math.abs(x - gx) < w / 2 + 12 && Math.abs(z - gz) < d / 2 + 19) return false;
  if (CITY.blocks.some(b => x + w / 2 > b.x0 - 5 && x - w / 2 < b.x1 + 5 && z + d / 2 > b.z0 - 5 && z - d / 2 < b.z1 + 5)) return false;
  const nx = Math.ceil(w / 8), nz = Math.ceil(d / 8); for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) if (trackGap(x + (i / nx - 0.5) * w, z + (j / nz - 0.5) * d) < 21) return false;
  return true;
}
function furnishTrack(T) {
  for (const k of ['trees', 'lamps', 'props', 'cars']) T[k] = T[k].filter(o => trackGap(o.x, o.z) > 18.2);
  const rnd = mulberry32(1951), kinds = TRACK.town, at = (i, lat) => { const p = trackPoints[idxWrap(i)], r = trackRights[idxWrap(i)]; return [p.x + r.x * lat, p.z + r.z * lat]; }, along = (i) => Math.atan2(trackTangents[idxWrap(i)].x, trackTangents[idxWrap(i)].z);
  const ramp = (i, gap) => RAMPS.some(r => Math.abs(idxDelta(r.trackIdx, i)) < gap), grid = (i) => i > TRACK_SAMPLES - 36 || i < 6, put = (list, o) => T[list].push(o);
  const tree = (i, lat, k, s) => { const [x, z] = at(i, lat); put('trees', { x, z, k, s }); }, prop = (i, lat, k, turn) => { const [x, z] = at(i, lat); put('props', { x, z, k, yaw: along(i) + (turn || 0), down: false }); };
  let n = 0;
  for (const side of [-1, 1]) for (let i = side > 0 ? 3 : 0; i < TRACK_SAMPLES; i += 5) {
    const kind = kinds[i], step = Math.floor(i / 5) + (side > 0 ? 2 : 0), face = side * -Math.PI / 2, L = (v) => side * v; // things face the road
    if (kind === TOWN_STREET) {
      if (step % 4 === 0) { const [x, z] = at(i, L(13.9)); put('lamps', { x, z, yaw: along(i) }); } else if (step % 4 === 2) tree(i, L(13.4), 0, 0.85 + rnd() * 0.25);
      else if (step % 8 === 1) prop(i, L(12.6), 3, Math.PI / 2); else if (step % 8 === 5) { prop(i, L(13.2), 0, face); prop(i + 1, L(13), 1); }
      if (step % 5 === 3 && !grid(i) && !ramp(i, 14)) { const [x, z] = at(i + 1, L(11)); parkCar(T, x, z, along(i + 1) + (side < 0 ? Math.PI : 0), n++); }
    } else if (kind === TOWN_SQUARE) { if (step % 2) prop(i, L(12.8), 3, Math.PI / 2); else { prop(i, L(13.2), step % 4 ? 2 : 0, face); prop(i + 2, L(12.6), 1); } }
    else if (kind === TOWN_STADIUM) { if (step % 2) prop(i, L(12), 1); else tree(i, L(13.6), 2, 1); }
    else { if (step % 3 === 0) tree(i, L(12.8 + rnd()), rnd() < 0.7 ? 0 : 1, 0.85 + rnd() * 0.3); else if (step % 3 === 1) prop(i, L(11.4), 3, Math.PI / 2); else { prop(i, L(11.8), 0, face); tree(i + 2, L(13.4), 2, 0.9); } }
  }
  // stalls and bus stops on the pavement, where the road runs straight along an axis
  for (const [i, side, weak] of [[70, 1, 'stop'], [104, -1, 'kiosk'], [178, 1, 'kiosk'], [196, -1, 'stop'], [236, 1, 'kiosk'], [430, 1, 'stop']]) {
    const g = trackTangents[i], ax = Math.abs(g.x) > Math.abs(g.z); if (Math.min(Math.abs(g.x), Math.abs(g.z)) > 0.12 || kinds[i] !== TOWN_STREET || ramp(i, 8)) continue;
    const [x, z] = at(i, side * 12.9), w = weak === 'kiosk' ? 5 : 7, d = weak === 'kiosk' ? 2.6 : 2, hx = (ax ? w : d) / 2, hz = (ax ? d : w) / 2, near = (o) => Math.hypot(o.x - x, o.z - z) < 6;
    for (const k of ['trees', 'lamps', 'props', 'cars']) T[k] = T[k].filter(o => !near(o));
    const r = trackRights[i], back = Math.atan2(-r.x * side, -r.z * side) + (weak === 'stop' ? Math.PI : 0); T.blocks.push({ x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz, h: 3, fl: 0, kind: weak, weak, down: false, yaw: Math.round(back / (Math.PI / 2)) * Math.PI / 2 });
  }
}
function buildTownRoad() {
  const { paint, mats } = townGround(), lane = (from, to, lats, surf, y, order) => {
    const g = planUV(trackRibbon(from, to, lats, () => y, () => [0, 0]), paint[surf][1]), key = `${surf}/${order}`, m = roadMats[key] || (roadMats[key] = Object.assign(mats[surf].clone(), { polygonOffset: true, polygonOffsetFactor: -order, polygonOffsetUnits: -order }));
    const q = new THREE.Mesh(g, m); q.receiveShadow = true; q.renderOrder = -3; scene.add(q);
  }, roadMats = {}, kinds = TRACK.town, even = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
  const cut = kinds.findIndex((k, i) => k !== kinds[idxWrap(i - 1)]), runs = []; for (let a = cut; a < cut + TRACK_SAMPLES;) { let b = a; while (b < cut + TRACK_SAMPLES && kinds[idxWrap(b)] === kinds[idxWrap(a)]) b++; runs.push([a, b, kinds[idxWrap(a)]]); a = b; }
  const L = new QuadMesh(), white = new THREE.Color(0xe9ebea), red = new THREE.Color(0xc23a34), P = (i, lat, y) => { const p = trackPoints[idxWrap(i)], r = trackRights[idxWrap(i)]; return [p.x + r.x * lat, y, p.z + r.z * lat]; }, strip = (i, j, a, b, c) => { for (let k = i; k < j; k++) L.quad(P(k, a, 0.022), P(k, b, 0.022), P(k + 1, b, 0.022), P(k + 1, a, 0.022), null, c); };
  for (const [a, b, kind] of runs) {
    const [w, core, side] = TOWN_LANES[kind], out = BARRIER_LAT + 1.2;
    if (w) { lane(a, b, even(-out, -w, 2), side, 0.008, 3); lane(a, b, even(w, out, 2), side, 0.008, 3); lane(a, b, even(-w, w, 6), core, 0.012, 5); } else lane(a, b, even(-out, out, 8), core, 0.012, 5);
    if (kind === TOWN_STREET) { // dashes, edge lines, and a crossing at every second lamp or so
      for (let i = a; i < b - 2; i += 5) strip(i, i + 2, -0.12, 0.12, white); for (const s of [-1, 1]) strip(a, b, s * 8.05 - 0.08, s * 8.05 + 0.08, white);
      for (let i = a + 12; i < b - 6; i += 44) if (i % TRACK_SAMPLES > 8 && !RAMPS.some(r => Math.abs(idxDelta(r.trackIdx, idxWrap(i))) < 8)) for (let k = -8; k < 8; k++) strip(i, i + 2, k + 0.02, k + 0.98, k & 1 ? white : red);
    } else if (kind === TOWN_STADIUM) for (const v of [-9, -6, -3, 0, 3, 6, 9]) strip(a, b, v - 0.07, v + 0.07, white);
    if (w) for (const s of [-1, 1]) { const lats = [w - 0.02, w, w + 0.2, w + 0.22].map(v => v * s); if (s < 0) lats.reverse(); const g = trackRibbon(a, b, lats, (p, l) => (Math.abs(Math.abs(l) - w - 0.1) < 0.105 ? 0.06 : 0), () => [0, 0]), m = new THREE.Mesh(g, roadMats.curb || (roadMats.curb = new THREE.MeshStandardMaterial({ color: 0xd3d0c8, roughness: 0.9 }))); m.receiveShadow = true; scene.add(m); }
  }
  const lines = new THREE.Mesh(L.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 })); lines.receiveShadow = true; lines.renderOrder = -2; scene.add(lines);
}
planTown(CITY); // the arena; the track plans its own town when it is first chosen
