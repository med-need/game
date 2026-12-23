// =====================================================================
//  CHIPS & BONUSES
// =====================================================================
const chips = [], bonuses = [];
const chipGeo = (() => { const g = new THREE.CylinderGeometry(0.9, 0.9, 0.22, 24); g.rotateX(Math.PI / 2); return g; })();
const chipGoldMat = new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0xffa800, emissiveIntensity: 0.9, roughness: 0.22, metalness: 0.85 });
const chipMegaMat = new THREE.MeshStandardMaterial({ color: 0xff8a3d, emissive: 0xff5a00, emissiveIntensity: 1.6, roughness: 0.2, metalness: 0.85 });
const _gC = { h: 0, surf: 0, rampIdx: -1, lateral: 0, s: 0, idx: 0 };

function spawnChip(x, y, z, points, trackIdx, lat, dropped, respawnable, rampRef) {
  const isMega = points >= PTS.mega;
  const mesh = new THREE.Mesh(chipGeo, isMega ? chipMegaMat : chipGoldMat);
  if (isMega) mesh.scale.setScalar(1.4);
  mesh.position.set(x, y, z); mesh.castShadow = true; scene.add(mesh);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: isMega ? 0xff7a2a : 0xffc940, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.setScalar(isMega ? 5 : 3.2); mesh.add(glow);
  const q = MODE === 'arena' ? { idx: 0, lateral: 0 } : queryTrack(x, z, trackIdx, _tqT);
  chips.push({ uid: chips.length, mesh, x, y, z, baseY: y, points, trackIdx: q.idx, lat: q.lateral, isMega, rampRef,
    vx: dropped ? (Math.random() - 0.5) * 10 : 0, vy: dropped ? 6.5 : 0, vz: dropped ? (Math.random() - 0.5) * 10 : 0,
    cut: !!q.cut, active: true, respawnTimer: 0, respawnable: !!respawnable, bob: Math.random() * 6.28 });
}
const BONUS_DEFS = [
  { type: 'armor', name: 'Броня', color: 0x38bdf8, icon: '🛡️' },
  { type: 'repair', name: 'Ремонт', color: 0x22c55e, icon: '🔧' },
  { type: 'turbo', name: 'Нітро', color: 0xff8a3d, icon: '⚡' },
  { type: 'ram', name: 'Таран', color: 0xef4444, icon: '💥' }
];
function clearPickups() {
  while (chips.length) scene.remove(chips.pop().mesh);
  while (bonuses.length) scene.remove(bonuses.pop().grp);
}
function spawnBonus(x, y, z, def, trackIdx, lat) {
  const grp = new THREE.Group();
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.05, 0), new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 1.4, roughness: 0.15, metalness: 0.3, flatShading: true }));
  core.castShadow = true;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.09, 8, 32), new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending }));
  ring.rotation.x = Math.PI / 2;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: def.color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })); glow.scale.setScalar(5);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.4, 6, 16, 1, true), new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 1.6;
  grp.add(core, ring, glow, beam); grp.position.set(x, y, z); scene.add(grp);
  bonuses.push({ grp, core, ring, def, x, y, z, trackIdx, lat, active: true, respawnTimer: 0, bob: Math.random() * 6.28 });
}
function initPickups() { if (MODE === 'arena') initArenaPickups(); else initTrackPickups(); }
function initArenaPickups() {
  clearPickups();
  if (ARENA.deck) return initIronPickups();
  if (ARENA.city) return initCityPickups();
  ARENA.ramps.forEach(r => {
    const d = r.len * 0.5 + 9;
    spawnChip(r.x + r.sin * d, r.h + 2.6, r.z + r.cos * d, PTS.mega, 0, 0, false, true, r);
  });
  for (let i = 0; i < 10; i++) {
    const a = (i * 36 + 8) * Math.PI / 180, rr = i % 2 ? 40 : 17;
    const x = ARENA.cx + Math.cos(a) * rr, z = ARENA.cz + Math.sin(a) * rr;
    spawnChip(x, arenaFloorH(x, z) + 1.15, z, PTS.chip, 0, 0, false, true);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i * 60 + 35) * Math.PI / 180, rr = i % 2 ? 34 : 46;
    const x = ARENA.cx + Math.cos(a) * rr, z = ARENA.cz + Math.sin(a) * rr;
    spawnBonus(x, arenaFloorH(x, z) + 1.4, z, BONUS_DEFS[[1, 0, 3, 2, 1, 3][i]], 0, 0);
  }
  spawnBonus(ARENA.cx, 1.4, ARENA.cz, BONUS_DEFS[1], 0, 0); // repair on the ice: risky to grab
}
function initIronPickups() {
  const A = ARENA, D = A.deck, polar = (deg, r) => [Math.cos(deg * Math.PI / 180) * r, Math.sin(deg * Math.PI / 180) * r];
  const chip = ([x, z], y, pts) => spawnChip(A.cx + x, y, A.cz + z, pts || PTS.chip, 0, 0, false, true), bonus = ([x, z], y, k) => spawnBonus(A.cx + x, y + 1.4, A.cz + z, BONUS_DEFS[k], 0, 0);
  for (const r of A.ramps) if (r.mega) { const d = r.len * 0.5 + r.mega[0]; spawnChip(r.x + r.sin * d, r.mega[1], r.z + r.cos * d, PTS.mega, 0, 0, false, true, r); }
  chip([0, 0], D.h - 0.2, PTS.mega); // in the hatch: drop through it
  for (let k = 0; k < 8; k++) chip(polar(22.5 + k * 45, 47), 1.15);
  for (const p of [[-9.6, 0], [9.6, 0], [0, 9.6], [0, -9.6]]) chip(p, 1.15); // under the deck
  for (const p of [[0, 11.5], [0, -11.5], [11.5, -2], [-11.5, 2]]) chip(p, D.h + 1.15);
  bonus([-12, 12], D.h, 0); bonus([12, -12], D.h, 3); // the best ones are upstairs
  [[67.5, 1], [157.5, 2], [247.5, 1], [337.5, 2]].forEach(([a, k]) => bonus(polar(a, 34), 0, k));
}
function initCityPickups() {
  const A = ARENA, chip = (x, z) => spawnChip(A.cx + x, 1.15, A.cz + z, PTS.chip, 0, 0, false, true), bonus = (k, x, z) => spawnBonus(A.cx + x, 1.4, A.cz + z, BONUS_DEFS[k], 0, 0);
  for (const r of A.ramps) { const d = r.len * 0.5 + r.mega[0]; spawnChip(r.x + r.sin * d, r.mega[1], r.z + r.cos * d, PTS.mega, 0, 0, false, true, r); }
  for (const [x, z] of [[-18, 20], [18, 20], [-18, -14], [18, -14], [0, 38], [-34, 46], [34, 46], [-112, 58], [112, 58], [0, 114], [-18, -76], [18, -76], [-112, -114], [-50, -34], [50, -34], [58, 1], [-82, 66], [70, 78], [-92, -34], [114, 0], [-44, -70], [90, -52]]) chip(x, z);
  // 0 armour, 1 repair, 2 turbo, 3 ram: one of each near the square, the rest in the yards
  for (const [k, x, z] of [[1, 0, -36], [3, 0, 26], [1, 60, 8], [0, -92, -84], [1, -84, 112], [2, -102, 46], [2, 102, 46], [3, 104, -98], [1, 102, 76], [0, -50, -68], [3, -70, -112], [0, 60, 90], [2, 0, 72], [1, -72, 6]]) bonus(k, x, z);
}
function initTrackPickups() {
  clearPickups();
  RAMPS.forEach(r => {
    // mega chip floats where a good jump peaks: beyond the lip
    const fwdX = Math.sin(r.yaw), fwdZ = Math.cos(r.yaw);
    const d = r.len * 0.5 + 9;
    spawnChip(r.x + fwdX * d, r.y + r.h + 2.4, r.z + fwdZ * d, PTS.mega, r.trackIdx, r.lat, false, true, r);
  });
  for (let i = 0; i < 11; i++) {
    const idx = (i * 44 + 18) % TRACK_SAMPLES;
    if (RAMPS.some(r => Math.abs(idxDelta(r.trackIdx, idx)) < 14)) continue;
    const lat = ((i % 3) - 1) * 5.5, p = trackPoints[idx], r = trackRights[idx];
    spawnChip(p.x + r.x * lat, p.y + liftAt(idx, lat) + 1.15, p.z + r.z * lat, PTS.chip, idx, lat, false, true);
  }
  if (TRACK.cut) for (const f of [0.3, 0.52, 0.74]) { const C = TRACK.cut, p = C.points[Math.round(f * C.n)]; spawnChip(p.x, p.y + 1.15, p.z, PTS.chip, 0, 0, false, true); }
  for (let i = 0; i < 8; i++) {
    const idx = (i * 60 + 44) % TRACK_SAMPLES, lat = i % 2 === 0 ? -5.2 : 5.2;
    const p = trackPoints[idx], r = trackRights[idx], def = BONUS_DEFS[i % 4];
    if (RAMPS.some(q => Math.abs(idxDelta(q.trackIdx, idx)) < 6)) continue;
    spawnBonus(p.x + r.x * lat, p.y + liftAt(idx, lat) + 1.4, p.z + r.z * lat, def, idx, lat);
  }
}
function takeChip(c) {
  for (let k = 0; k < 8; k++) fxAdd.spawn(c.x, c.y, c.z, (Math.random() - 0.5) * 6, Math.random() * 5, (Math.random() - 0.5) * 6, 2.5, 1.8, 0.4, 0.4, 6, 0.3, 0, 1, 1);
  if (c.respawnable) { c.active = false; c.mesh.visible = false; c.respawnTimer = 16; } else { scene.remove(c.mesh); chips.splice(chips.indexOf(c), 1); }
}
function takeBonus(b, r) {
  addKillfeed(`${r.profile.name}: ${b.def.name.toLowerCase()}`, 'bonus');
  spawnShockwave(b.x, b.y - 1, b.z, b.def.color, 4);
  b.active = false; b.grp.visible = false; b.respawnTimer = 14;
}
function updatePickups(dt) {
  for (let i = chips.length - 1; i >= 0; i--) {
    const c = chips[i];
    if (!c.active) { if (c.respawnable) { c.respawnTimer -= dt; if (c.respawnTimer <= 0) { c.active = true; c.mesh.visible = true; } } continue; }
    c.bob += dt * 3.5;
    if (c.vy || c.vx || c.vz) {
      c.vy -= GRAVITY * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      const g = groundAt(c.x, c.z, c.trackIdx, _gC, c.y); c.trackIdx = g.idx; c.lat = g.lateral;
      if (inTown() && citySolid(c.x, c.z)) { c.x -= c.vx * dt; c.z -= c.vz * dt; c.vx *= -0.4; c.vz *= -0.4; }
      if (c.y < g.h + 1.1) { c.y = g.h + 1.1; c.vy = 0; c.vx *= 0.5; c.vz *= 0.5; if (Math.abs(c.vx) < 0.2) { c.vx = 0; c.vz = 0; } }
    }
    c.mesh.position.set(c.x, c.y + Math.sin(c.bob) * 0.22, c.z); c.mesh.rotation.y += dt * 2.8;
    for (const r of allRacers) {
      if (!r.alive || r.remote) continue;
      const dx = r.pos.x - c.x, dz = r.pos.z - c.z;
      if (dx * dx + dz * dz < 2.7 * 2.7 && Math.abs(r.pos.y - c.y) < 2.3) {
        r.ptsChips += c.points;
        if (r.isPlayer) { audio.playChip(c.isMega); spawnDamagePopup(r.pos.x, r.pos.y + 2.4, r.pos.z, `+${c.points}`, c.isMega ? '#ff8a3d' : '#facc15'); }
        if (NET.race) emit({ k: 'pick', i: r.nid, c: c.uid });
        if (r.watch) r.watch.took(c); takeChip(c); break;
      }
    }
  }
  for (const b of bonuses) {
    if (!b.active) { b.respawnTimer -= dt; if (b.respawnTimer <= 0) { b.active = true; b.grp.visible = true; } continue; }
    b.bob += dt * 3; b.grp.position.y = b.y + Math.sin(b.bob) * 0.3; b.core.rotation.y += dt * 2.2; b.ring.rotation.z += dt * 1.2;
    for (const r of allRacers) {
      if (!r.alive || r.remote) continue;
      const dx = r.pos.x - b.x, dz = r.pos.z - b.z;
      if (dx * dx + dz * dz < 9 && Math.abs(r.pos.y - b.y) < 3) {
        const t = b.def.type;
        if (t === 'armor') r.armorTimer = 10; else if (t === 'repair') { r.hp = Math.min(100, r.hp + 40); r.restoreParts(); r.model.paint.roughness = 0.32 + (1 - r.hp / 100) * 0.45; }
        else if (t === 'turbo') r.turbo = 100; else if (t === 'ram') r.ramTimer = 9;
        if (r.isPlayer) { audio.playBonus(); showToast(b.def.name, 'good'); }
        if (NET.race) emit({ k: 'bonus', i: r.nid, b: bonuses.indexOf(b) });
        if (r.watch) r.watch.took(b); takeBonus(b, r); break;
      }
    }
  }
}

// =====================================================================
//  RACERS
// =====================================================================
let allRacers = [];
let player = null;
let fieldKey = '';
function buildRacers() {
  player = makePlayer(); allRacers = [player];
  setField(quickField());
}
function makePlayer() {
  const spec = playerSpec(), r = new Racer(0, true, spec.prof, spec.cls);
  r.specKey = spec.key; r.setLights(currentTod.night);
  return r;
}
function rebuildPlayer() { allRacers[0].dispose(); player = allRacers[0] = makePlayer(); }
// puts these five drivers on the grid; a profile carries its class (index) or a tuned car
function setField(profiles) {
  const key = profiles.map(p => p.id + (typeof p.cls === 'number' ? '' : JSON.stringify(CAREER.rivals[p.id].up))).join();
  if (key === fieldKey) { profiles.forEach((p, i) => { allRacers[i + 1].profile = p; }); return; }
  fieldKey = key;
  for (const r of allRacers.splice(1)) r.dispose();
  profiles.forEach((p, i) => { const r = new Racer(i + 1, false, p, typeof p.cls === 'number' ? CAR_CLASSES[p.cls] : p.cls); r.setLights(currentTod.night); allRacers.push(r); });
}

// =====================================================================
//  CAR ↔ CAR COLLISIONS (OBB SAT + impulses + zonal asymmetric damage)
// =====================================================================
const _n = new THREE.Vector3(), _cp = new THREE.Vector3(), _jv = new THREE.Vector3(), _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _tmpc = new THREE.Vector3();
function obbAxes(c) { const fx = c._F.x, fz = c._F.z, fl = Math.hypot(fx, fz) || 1; return [fx / fl, fz / fl, -fz / fl, fx / fl]; } // [fwd x,z, side x,z]
function contactPoint(a, b, out) {
  // average of a's corners inside b and b's corners inside a
  let n = 0; out.set(0, 0, 0);
  const test = (p, q) => {
    const [qfx, qfz, qsx, qsz] = obbAxes(q);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      p.localToWorld(sx * p.halfW, 0, sz * p.halfL, _tmpc);
      const dx = _tmpc.x - q.pos.x, dz = _tmpc.z - q.pos.z;
      if (Math.abs(dx * qfx + dz * qfz) <= q.halfL + 0.05 && Math.abs(dx * qsx + dz * qsz) <= q.halfW + 0.05) { out.add(_tmpc); n++; }
    }
  };
  test(a, b); test(b, a);
  if (n) out.divideScalar(n); else out.addVectors(a.pos, b.pos).multiplyScalar(0.5);
  out.y = (a.pos.y + b.pos.y) * 0.5;
  return out;
}
function resolveCollisions() {
  const n = allRacers.length;
  for (let i = 0; i < n; i++) {
    const a = allRacers[i]; if (a.gone) continue;
    for (let j = i + 1; j < n; j++) {
      const b = allRacers[j]; if (b.gone || a.remote && b.remote) continue;
      const far = a.remote ? a : b.remote ? b : null, near = far === a ? b : a; // online: the car that another browser drives
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d2 = dx * dx + dz * dz;
      if (d2 > 30) continue;
      const dy = a.pos.y - b.pos.y;
      // air slam: landing on top of a rival
      if (Math.abs(dy) > 0.9 && Math.abs(dy) < 2.8 && d2 < 10) {
        const top = dy > 0 ? a : b, bot = dy > 0 ? b : a;
        if (top.vel.y < -2 && bot.alive && top.alive && top.airSlamCooldown <= 0) {
          if (far && bumpKnown(a, b, 15, 'own')) continue;
          top.vel.y = 8.5; top.airSlamCooldown = 1.0; top.ptsChips += PTS.airSlam;
          bot.vel.y -= 2; bot.applyDamage('left', 45, top, bot.pos);
          if (far === bot) reportHit(top, bot, 15, 45, 'left', [0, -2, 0], 0, bot.pos, true);
          emitExplosion(bot.pos.x, bot.pos.y + 0.5, bot.pos.z);
          audio.playCrash(1, camera.position.distanceTo(bot.pos) - 40); STATE.shake = Math.max(STATE.shake, (top.isPlayer || bot.isPlayer) ? 1.3 : 0.4);
          spawnDamagePopup(bot.pos.x, bot.pos.y + 2.6, bot.pos.z, 'Удар зверху', '#ff8a3d');
          addKillfeed(`${top.profile.name}: приземлення на дах, ${bot.profile.name} (+${PTS.airSlam})`, 'gold');
          continue;
        }
      }
      if (Math.abs(dy) > 1.5) continue;
      const A = obbAxes(a), B = obbAxes(b);
      const axes = [[A[0], A[1]], [A[2], A[3]], [B[0], B[1]], [B[2], B[3]]];
      let minO = Infinity, nx = 0, nz = 0, sep = false;
      for (const [ax, az] of axes) {
        const pa = Math.abs(A[0] * ax + A[1] * az) * a.halfL + Math.abs(A[2] * ax + A[3] * az) * a.halfW;
        const pb = Math.abs(B[0] * ax + B[1] * az) * b.halfL + Math.abs(B[2] * ax + B[3] * az) * b.halfW;
        const dist = dx * ax + dz * az, o = pa + pb - Math.abs(dist);
        if (o <= 0) { sep = true; break; }
        if (o < minO) { minO = o; const sg = dist >= 0 ? 1 : -1; nx = ax * sg; nz = az * sg; }
      }
      if (sep) continue;
      // positional correction
      const imA = a.invMass, imB = b.invMass, ims = imA + imB;
      const corr = (minO + 0.005) / ims;
      a.pos.x -= nx * corr * imA; a.pos.z -= nz * corr * imA; b.pos.x += nx * corr * imB; b.pos.z += nz * corr * imB;
      if (far && justPushed(a, b)) continue;
      // impulse
      contactPoint(a, b, _cp); _n.set(nx, 0, nz);
      a.pointVelocity(_cp, _va); b.pointVelocity(_cp, _vb);
      const rvx = _vb.x - _va.x, rvz = _vb.z - _va.z;
      const vn = rvx * nx + rvz * nz;
      if (vn >= 0) continue;
      const zoneA = a.zoneOfWorldPoint(_cp), zoneB = b.zoneOfWorldPoint(_cp);
      const isASide = zoneA === 'left' || zoneA === 'right', isBSide = zoneB === 'left' || zoneB === 'right';
      const dl = Math.sqrt(d2) || 1, ux = dx / dl, uz = dz / dl;
      const aRam = a.alive && zoneA === 'front' && (A[0] * ux + A[1] * uz) > 0.45 && (a.vel.x * ux + a.vel.z * uz) > 3.5;
      const bRam = b.alive && zoneB === 'front' && -(B[0] * ux + B[1] * uz) > 0.45 && -(b.vel.x * ux + b.vel.z * uz) > 3.5;
      const sideRamA = aRam && isBSide, sideRamB = bRam && isASide;
      const e = sideRamA || sideRamB ? 0.12 : 0.25;
      const k = a.invMassAt(_cp, _n) + b.invMassAt(_cp, _n);
      const jn = -(1 + e) * vn / k, vx0 = far ? far.vel.x : 0, vz0 = far ? far.vel.z : 0, w0 = far ? far.ang.y : 0;
      const aRec = sideRamA ? 0.35 : sideRamB ? 1.5 : 1.0, bRec = sideRamB ? 0.35 : sideRamA ? 1.5 : 1.0;
      const ramA = a.ramTimer > 0 && zoneA === 'front' ? 1.45 : 1, ramB = b.ramTimer > 0 && zoneB === 'front' ? 1.45 : 1;
      _jv.set(-nx * jn * aRec * ramB, 0, -nz * jn * aRec * ramB); a.applyImpulse(_cp, _jv);
      _jv.set(nx * jn * bRec * ramA, 0, nz * jn * bRec * ramA); b.applyImpulse(_cp, _jv);
      // tangential friction
      const tvx = rvx - vn * nx, tvz = rvz - vn * nz, tl = Math.hypot(tvx, tvz);
      if (tl > 0.1) { const jt = Math.min(jn * 0.3, tl / k); _jv.set(tvx / tl * jt, 0, tvz / tl * jt); a.applyImpulse(_cp, _jv); _jv.multiplyScalar(-1); b.applyImpulse(_cp, _jv); }
      if (sideRamA) b.ang.y += (Math.random() < 0.5 ? -1 : 1) * 0.8 + Math.sign(b.ang.y) * 0.6;
      if (sideRamB) a.ang.y += (Math.random() < 0.5 ? -1 : 1) * 0.8 + Math.sign(a.ang.y) * 0.6;

      const impact = -vn;
      if (impact > 2.5) {
        const nk = Math.min(1, impact / 22);
        emitSparks(_cp.x, _cp.y + 0.2, _cp.z, Math.round(5 + nk * 16), 12);
        const dcam = Math.min(camera.position.distanceTo(a.pos), camera.position.distanceTo(b.pos));
        if (a.isPlayer || b.isPlayer) { STATE.shake = Math.max(STATE.shake, Math.min(1.0, nk * 0.9)); audio.playCrash(nk, 0); }
        else audio.playCrash(nk * 0.7, Math.max(0, dcam - 30));
        if (impact > 4.0) {
          if (far && bumpKnown(a, b, impact, 'own')) continue;
          const base = Math.min(30, (impact - 3.2) * 1.25);
          let dA = 0, dB = 0, msg = '';
          if (sideRamA) { dB = base * 1.8; dA = base * 0.06; msg = 'У бік'; if (b.alive) a.ptsChips += Math.min(60, Math.round(25 + dB)); }
          else if (sideRamB) { dA = base * 1.8; dB = base * 0.06; msg = 'У бік'; if (a.alive) b.ptsChips += Math.min(60, Math.round(25 + dA)); }
          else if (aRam && zoneB === 'rear') { dB = base * 1.35; dA = base * 0.12; msg = 'Ззаду'; if (b.alive) a.ptsChips += 25; }
          else if (bRam && zoneA === 'rear') { dA = base * 1.35; dB = base * 0.12; msg = 'Ззаду'; if (a.alive) b.ptsChips += 25; }
          else if (zoneA === 'front' && zoneB === 'front') {
            const sA = a.speed * a.mass * (a.turboActive ? 1.25 : 1) * (a.ramTimer > 0 ? 1.5 : 1), sB = b.speed * b.mass * (b.turboActive ? 1.25 : 1) * (b.ramTimer > 0 ? 1.5 : 1);
            if (sA > sB * 1.15) { dB = base * 1.35; dA = base * 0.35; } else if (sB > sA * 1.15) { dA = base * 1.35; dB = base * 0.35; } else { dA = dB = base * 0.8; }
            msg = 'Лобовий';
          } else { dA = dB = base * 0.25; }
          if (a.ramTimer > 0 && zoneA === 'front') { dB *= 2; dA = 0; }
          if (b.ramTimer > 0 && zoneB === 'front') { dA *= 2; dB = 0; }
          if (far) reportHit(near, far, impact, far === a ? dA : dB, far === a ? zoneA : zoneB, [far.vel.x - vx0, 0, far.vel.z - vz0], far.ang.y - w0, _cp);
          if (b.alive && dB > 1) { const d = b.applyDamage(zoneB, dB, a.alive ? a : null, _cp); if (a.isPlayer && d >= 8) spawnDamagePopup(b.pos.x, b.pos.y + 2.3, b.pos.z, `${msg ? msg + ' ' : ''}-${Math.round(d)}`, '#facc15'); }
          if (a.alive && dA > 1) { const d = a.applyDamage(zoneA, dA, b.alive ? b : null, _cp); if (b.isPlayer && d >= 8) spawnDamagePopup(a.pos.x, a.pos.y + 2.3, a.pos.z, `${msg ? msg + ' ' : ''}-${Math.round(d)}`, '#facc15'); }
        }
      }
    }
  }
}

// =====================================================================
//  HUD
// =====================================================================
const mmCanvas = $('minimap-canvas'), mmCtx = mmCanvas.getContext('2d');
let mmBounds, mmScale, mmOX, mmOZ;
const mmX = (x) => mmOX + (x - mmBounds.minX) * mmScale, mmY = (z) => mmOZ + (z - mmBounds.minZ) * mmScale;
const mmBase = document.createElement('canvas'); mmBase.width = mmBase.height = 300;
function ironMinimap(c) {
  const A = ARENA, D = A.deck, R = A.outR; mmBounds = { minX: A.cx - R, maxX: A.cx + R, minZ: A.cz - R, maxZ: A.cz + R }; mmScale = 262 / (2 * R); mmOX = mmOZ = 19;
  const cx = mmX(A.cx), cy = mmY(A.cz), oct = (ap) => { const q = ap / Math.cos(Math.PI / 8) * mmScale; c.beginPath(); for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4; c.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } c.closePath(); };
  oct(A.wallR); c.fillStyle = 'rgba(70,78,92,0.92)'; c.fill(); c.strokeStyle = '#c3cedd'; c.lineWidth = 5; c.stroke();
  const ramp = (r) => { c.save(); c.translate(mmX(r.x), mmY(r.z)); c.rotate(-r.yaw); c.fillStyle = r.way ? '#ff6b2c' : '#facc15'; c.fillRect(-r.wid * mmScale / 2, -r.len * mmScale / 2, r.wid * mmScale, r.len * mmScale); c.restore(); };
  A.ramps.forEach(r => { if (!r.y) ramp(r); });
  const h = D.half * mmScale, o = D.hole * mmScale; c.fillStyle = 'rgba(159,176,198,0.95)'; c.beginPath(); c.rect(cx - h, cy - h, h * 2, h * 2); c.rect(cx - o, cy - o, o * 2, o * 2); c.fill('evenodd');
  A.ramps.forEach(r => { if (r.y) ramp(r); });
}
function buildMinimapBase() {
  const c = mmBase.getContext('2d'); c.clearRect(0, 0, 300, 300);
  if (MODE === 'arena' && ARENA.deck) return ironMinimap(c);
  if (MODE === 'arena' && ARENA.city) return cityMinimap(c);
  if (MODE === 'arena') {
    const R = ARENA.wallR + 1;
    mmBounds = { minX: ARENA.cx - R, maxX: ARENA.cx + R, minZ: ARENA.cz - R, maxZ: ARENA.cz + R };
    mmScale = 250 / (2 * R); mmOX = mmOZ = 25;
    const cx = mmX(ARENA.cx), cy = mmY(ARENA.cz);
    c.fillStyle = 'rgba(0,0,0,0.45)'; c.beginPath(); c.arc(cx, cy, R * mmScale + 5, 0, 6.28); c.fill();
    c.fillStyle = 'rgba(226,240,255,0.85)'; c.beginPath(); c.arc(cx, cy, ARENA.wallR * mmScale, 0, 6.28); c.fill();
    c.strokeStyle = 'rgba(220,38,38,0.7)'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, ARENA.flatR * mmScale, 0, 6.28); c.stroke();
    c.fillStyle = 'rgba(56,189,248,0.75)'; c.beginPath(); c.arc(cx, cy, ARENA.iceR * mmScale, 0, 6.28); c.fill();
    ARENA.drifts.forEach(d => { c.fillStyle = 'rgba(255,255,255,0.95)'; c.beginPath(); c.arc(mmX(d.x), mmY(d.z), d.rad * mmScale * 0.9, 0, 6.28); c.fill(); c.strokeStyle = 'rgba(148,163,184,0.7)'; c.lineWidth = 1; c.stroke(); });
    ARENA.ramps.forEach(r => { c.save(); c.translate(mmX(r.x), mmY(r.z)); c.rotate(-r.yaw); c.fillStyle = '#facc15'; c.fillRect(-r.wid * mmScale / 2, -r.len * mmScale / 2, r.wid * mmScale, r.len * mmScale); c.restore(); });
    return;
  }
  mmBounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  trackPoints.forEach(p => { mmBounds.minX = Math.min(mmBounds.minX, p.x); mmBounds.maxX = Math.max(mmBounds.maxX, p.x); mmBounds.minZ = Math.min(mmBounds.minZ, p.z); mmBounds.maxZ = Math.max(mmBounds.maxZ, p.z); });
  mmScale = Math.min(220 / (mmBounds.maxX - mmBounds.minX), 220 / (mmBounds.maxZ - mmBounds.minZ));
  mmOX = (300 - (mmBounds.maxX - mmBounds.minX) * mmScale) / 2; mmOZ = (300 - (mmBounds.maxZ - mmBounds.minZ) * mmScale) / 2;
  {
  const path = () => { c.beginPath(); for (let i = 0; i <= TRACK_SAMPLES; i += 3) { const p = trackPoints[i % TRACK_SAMPLES]; i ? c.lineTo(mmX(p.x), mmY(p.z)) : c.moveTo(mmX(p.x), mmY(p.z)); } c.closePath(); };
  if (TRACK.cut && SETTINGS.cutFound) { // shown once the player has driven it
    const C = TRACK.cut; c.beginPath(); for (let i = 0; i <= C.n; i += 4) { const p = C.points[i]; i ? c.lineTo(mmX(p.x), mmY(p.z)) : c.moveTo(mmX(p.x), mmY(p.z)); }
    c.lineJoin = 'round'; c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 9; c.stroke(); c.strokeStyle = SURF[MUD].color; c.lineWidth = 5; c.stroke();
  }
  if (TRACK.city) { c.fillStyle = 'rgba(228,221,208,0.5)'; for (const b of TRACK.city.blocks) if (b.fl) c.fillRect(mmX(b.x0), mmY(b.z0), (b.x1 - b.x0) * mmScale, (b.z1 - b.z0) * mmScale); }
  path(); c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 16; c.lineJoin = 'round'; c.stroke();
  path(); c.strokeStyle = 'rgba(226,240,255,0.85)'; c.lineWidth = 10; c.stroke();
  if (TRACK.map) { // stretches in the colours of their surface
    c.lineWidth = 10; c.lineCap = 'butt';
    for (let i = 0; i < TRACK_SAMPLES; i += 2) {
      const p = trackPoints[i], q = trackPoints[idxWrap(i + 3)]; c.strokeStyle = SURF[roadSurface(i, 0)].color;
      c.beginPath(); c.moveTo(mmX(p.x), mmY(p.z)); c.lineTo(mmX(q.x), mmY(q.z)); c.stroke();
    }
  }
  ICE_PATCHES.forEach(ip => { const p = trackPoints[ip.ic]; c.fillStyle = 'rgba(56,189,248,0.8)'; c.beginPath(); c.arc(mmX(p.x), mmY(p.z), 4, 0, 6.28); c.fill(); });
  RAMPS.forEach(r => { c.fillStyle = '#facc15'; c.fillRect(mmX(r.x) - 3, mmY(r.z) - 3, 6, 6); });
  const p0 = trackPoints[0], r0 = trackRights[0];
  c.strokeStyle = '#111827'; c.lineWidth = 4; c.beginPath(); c.moveTo(mmX(p0.x - r0.x * 8), mmY(p0.z - r0.z * 8)); c.lineTo(mmX(p0.x + r0.x * 8), mmY(p0.z + r0.z * 8)); c.stroke();
}
}
function drawMinimap() {
  mmCtx.clearRect(0, 0, 300, 300); mmCtx.drawImage(mmBase, 0, 0);
  if (MODE === 'arena' && stormOn()) { mmCtx.strokeStyle = '#ef4444'; mmCtx.lineWidth = 3; mmCtx.setLineDash([6, 4]); mmCtx.beginPath(); mmCtx.arc(mmX(ARENA.cx), mmY(ARENA.cz), STATE.stormR * mmScale, 0, 6.28); mmCtx.stroke(); mmCtx.setLineDash([]); }
  for (const c of chips) { if (!c.active || MODE !== 'arena') continue; mmCtx.fillStyle = c.isMega ? '#ff8a3d' : '#facc15'; mmCtx.beginPath(); mmCtx.arc(mmX(c.x), mmY(c.z), 2.5, 0, 6.28); mmCtx.fill(); }
  for (const b of bonuses) { if (!b.active) continue; mmCtx.fillStyle = '#' + b.def.color.toString(16).padStart(6, '0'); mmCtx.beginPath(); mmCtx.arc(mmX(b.x), mmY(b.z), 4, 0, 6.28); mmCtx.fill(); }
  for (let i = 1; i < allRacers.length; i++) {
    const r = allRacers[i]; if (r.gone) continue; const x = mmX(r.pos.x), y = mmY(r.pos.z);
    if (!r.alive) { mmCtx.strokeStyle = '#ef4444'; mmCtx.lineWidth = 3; mmCtx.beginPath(); mmCtx.moveTo(x - 5, y - 5); mmCtx.lineTo(x + 5, y + 5); mmCtx.moveTo(x + 5, y - 5); mmCtx.lineTo(x - 5, y + 5); mmCtx.stroke(); }
    else { mmCtx.beginPath(); mmCtx.arc(x, y, 6, 0, 6.28); mmCtx.fillStyle = r.profile.hex; mmCtx.fill(); mmCtx.strokeStyle = MODE === 'arena' && onUpperFloor(r.pos.y) ? '#ffffff' : '#0b1220'; mmCtx.lineWidth = 2; mmCtx.stroke(); } // white ring: on the second floor
  }
  if (player.alive) {
    mmCtx.save(); mmCtx.translate(mmX(player.pos.x), mmY(player.pos.z)); mmCtx.rotate(Math.PI - player.yaw);
    mmCtx.beginPath(); mmCtx.moveTo(0, -10); mmCtx.lineTo(7, 7); mmCtx.lineTo(0, 3); mmCtx.lineTo(-7, 7); mmCtx.closePath();
    mmCtx.fillStyle = '#ff6b2c'; mmCtx.fill(); mmCtx.strokeStyle = '#fff'; mmCtx.lineWidth = 2; mmCtx.stroke(); mmCtx.restore();
  }
}
const el = {};
['hud-lap', 'hud-pos', 'hud-alive', 'hud-points', 'hud-lb', 'hud-hp', 'turbo-bar-fill', 'super-bar-fill', 'hp-bar-fill', 'drift', 'speed-value', 'active-bonuses', 'hud-time', 'hud-laptime', 'hud-best', 'gear', 'surface', 'wrong-way', 'storm-warn'].forEach(id => el[id] = $(id));
const schZones = { front: $('sch-z-front'), rear: $('sch-z-rear'), left: $('sch-z-left'), right: $('sch-z-right') };
const schWheels = { fl: $('sch-w-fl'), fr: $('sch-w-fr'), rl: $('sch-w-rl'), rr: $('sch-w-rr') };
const zoneColor = (v) => v > 60 ? '#22c55e' : v > 30 ? '#f59e0b' : '#ef4444';
let hudCache = {};
function setText(e, key, v) { if (hudCache[key] !== v) { hudCache[key] = v; e.innerHTML = v; } }
function raceOrder() {
  if (MODE === 'arena') return allRacers.slice().sort((a, b) => (a.alive !== b.alive) ? (a.alive ? -1 : 1) : (a.alive ? b.totalPoints - a.totalPoints : a.finishRank - b.finishRank));
  if (isKnockout()) return allRacers.slice().sort((a, b) => (a.alive !== b.alive) ? (a.alive ? -1 : 1) : (a.alive ? b.totalProgress - a.totalProgress : a.finishRank - b.finishRank));
  return allRacers.slice().sort((a, b) => (a.alive !== b.alive) ? (a.alive ? -1 : 1) : (a.finished !== b.finished ? (a.finished ? -1 : 1) : (a.finished ? a.finishRank - b.finishRank : b.totalProgress - a.totalProgress))); }
function updateHUD() {
  const order = raceOrder(), alive = allRacers.filter(r => r.alive).length;
  const arena = MODE === 'arena';
  const pos = arena ? allRacers.slice().sort((a, b) => b.totalPoints - a.totalPoints).indexOf(player) + 1 : order.indexOf(player) + 1;
  if (arena) { const left = Math.max(0, arenaDuration() - STATE.elapsed); setText(el['hud-lap'], 'lap', `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`); }
  else setText(el['hud-lap'], 'lap', QUALI ? '1<span>/1</span>' : isKnockout() ? String(player.lap) : `${Math.min(SETTINGS.laps, player.lap)}<span>/${SETTINGS.laps}</span>`);
  const n = allRacers.length;
  setText(el['hud-pos'], 'pos', isDoom() ? `${huntersLeft()}<span>/${n - 1}</span>` : `${QUALI ? QUALI.place : pos}<span>/${isKnockout() && !QUALI && player.alive ? alive : n}</span>`);
  setText(el['hud-alive'], 'alive', `${alive}<span>/${n}</span>`);
  updateRulesHUD(order);
  setText(el['hud-points'], 'pts', String(player.totalPoints));
  const hp = Math.ceil(player.hp);
  setText(el['hud-hp'], 'hp', String(hp)); el['hp-bar-fill'].style.width = `${hp}%`; el['hp-bar-fill'].style.background = zoneColor(hp);
  const turbo = Math.round(player.turbo);
  if (hudCache.turbo !== turbo) { hudCache.turbo = turbo; el['turbo-bar-fill'].style.width = `${turbo}%`; $('tc-nitro').style.setProperty('--charge', `${turbo}%`); }
  const kmh = Math.round(player.speed * 3.6);
  setText(el['speed-value'], 'spd', String(kmh));
  const blast = player.turboActive ? player.superActive ? 'on super' : 'on' : '';
  if (hudCache.blast !== blast) { hudCache.blast = blast; $('nitro-fx').className = blast; }
  if (blast) STATE.shake = Math.max(STATE.shake, player.superActive ? 0.16 : 0.09);
  $('tc-nitro').classList.toggle('boost', player.turboActive);
  const ready = player.superReady(), sup = Math.round(player.superLeft > 0 ? player.superLeft / NITRO.superTime * 100 : player.superCharge);
  if (hudCache.sup !== sup) { hudCache.sup = sup; el['super-bar-fill'].style.width = `${sup}%`; $('tc-nitro').style.setProperty('--super', `${sup}%`); }
  if (hudCache.superOn !== ready) { hudCache.superOn = ready; $('tc-nitro').classList.toggle('super', ready); $('tc-nitro-label').textContent = ready ? 'Супер' : 'Нітро'; }
  const dp = Math.round(player.driftPts / 5) * 5, showDrift = dp >= 5 && player.alive;
  if (hudCache.driftOn !== showDrift) { hudCache.driftOn = showDrift; el['drift'].style.display = showDrift ? 'block' : 'none'; }
  if (showDrift) setText(el['drift'], 'drift', `Дрифт ${dp}${player.driftMul > 1 ? ` <i>×${String(player.driftMul).replace('.', ',')}</i>` : ''}`);
  setText(el['gear'], 'gear', player.gear || 'N');
  if (hudCache.surf !== player.surface) { hudCache.surf = player.surface; el['surface'].textContent = SURF[player.surface].name; el['surface'].style.setProperty('--c', SURF[player.surface].color); }
  if (STATE.phase !== 'countdown' && STATE.elapsed > 1.2) $('countdown').style.display = 'none';
  if (STATE.frame % 6 === 0) {
    setText(el['hud-time'], 'time', fmtTime(STATE.elapsed) === '—' ? '0:00.0' : fmtTime(STATE.elapsed));
    if (arena) {
      const t0 = arenaDuration() * 0.25, shrinking = stormOn();
      setText(el['hud-laptime'], 'lt', shrinking ? `${Math.round(STATE.stormR * 2)} м` : `через ${Math.max(0, Math.ceil(t0 - STATE.elapsed))}с`);
      setText(el['hud-best'], 'best', String(player.kos));
    } else {
      setText(el['hud-laptime'], 'lt', fmtTime(STATE.elapsed - player.lapStart) === '—' ? '0:00.0' : fmtTime(STATE.elapsed - player.lapStart));
      setText(el['hud-best'], 'best', fmtTime(player.bestLap));
    }
    for (const z in schZones) schZones[z].setAttribute('fill', zoneColor(player.zones[z]));
    for (const k in schWheels) schWheels[k].setAttribute('fill', player.model.wheels[k].attached ? '#4ade80' : '#334155');
    let bh = '';
    if (player.armorTimer > 0) bh += `<div class="bonus-pill" style="background:#7dd3fc">Броня ${Math.ceil(player.armorTimer)}</div>`;
    if (player.ramTimer > 0) bh += `<div class="bonus-pill" style="background:#ff9a76">Таран ${Math.ceil(player.ramTimer)}</div>`;
    setText(el['active-bonuses'], 'bon', bh);
    el['wrong-way'].style.display = (!arena && player.wrongWayTimer > 1.5 && player.alive && STATE.phase === 'racing') ? 'block' : 'none';
    if (arena) el['storm-warn'].style.display = (player.alive && STATE.phase === 'racing' && Math.hypot(player.pos.x - ARENA.cx, player.pos.z - ARENA.cz) > STATE.stormR) ? 'block' : 'none';
  }
  if (STATE.frame % 5 === 0) drawMinimap();
  if (STATE.frame % 12 === 0) {
    const pts = allRacers.slice().sort((a, b) => b.totalPoints - a.totalPoints), big = pts.length > 8, short = big ? pts.filter((r, i) => i < 7 || r === player && i > 7 || i === 7 && pts.indexOf(player) < 8) : pts;
    setText(el['hud-lb'], 'lb', rulesBoard(order) || short.map(r => `<div class="lb ${r.isPlayer ? 'me' : ''} ${r.alive ? '' : 'dead'}"><span>${big ? `${pts.indexOf(r) + 1}. ` : ''}${esc(r.profile.name)}</span><span>${r.totalPoints}</span></div>`).join(''));
  }
}
const dmgPopups = [];
const popupsLayer = $('popups-layer'), hitFlashEl = $('hit-flash');
let hitFlashTimer = null, hurtPulse = 0;
function triggerHitFlash(shield) {
  hitFlashEl.className = shield ? 'shield' : ''; hitFlashEl.style.opacity = '1'; if (!shield) hurtPulse = 1;
  clearTimeout(hitFlashTimer); hitFlashTimer = setTimeout(() => hitFlashEl.style.opacity = '0', 150);
}
function spawnDamagePopup(x, y, z, text, color) {
  if (dmgPopups.length > 14) { dmgPopups[0].el.remove(); dmgPopups.shift(); }
  const d = document.createElement('div'); d.className = 'dmg-popup'; d.style.color = color || '#facc15'; d.textContent = text;
  popupsLayer.appendChild(d); dmgPopups.push({ el: d, x, y, z, life: 0, maxLife: 1.1 });
}
const _proj = new THREE.Vector3();
function updatePopupsAndTags(dt) {
  const w = window.innerWidth, h = window.innerHeight;
  const near = focusCar().model.root.position;
  for (let i = 1; i < allRacers.length; i++) {
    const r = allRacers[i];
    if (!r.alive || r.gone || (STATE.phase !== 'racing' && STATE.phase !== 'countdown')) { r.tagEl.style.display = 'none'; continue; }
    // only the cars nearby, faded out at the edge of that circle
    const far = r.model.root.position.distanceTo(near), seen = clamp((TAG_RANGE - far) / 6, 0, 1);
    if (!seen) { r.tagEl.style.display = 'none'; continue; }
    r.tagEl.style.opacity = seen;
    _proj.copy(r.model.root.position); _proj.y += 2.4; _proj.project(camera);
    if (_proj.z > 1 || Math.abs(_proj.x) > 1.05 || Math.abs(_proj.y) > 1.05) { r.tagEl.style.display = 'none'; continue; }
    r.tagEl.style.display = 'flex'; if (r.sayUntil && STATE.elapsed > r.sayUntil) r.stopTalking();
    const hp = Math.ceil(r.hp); if (r.tagHp !== hp) { r.tagHp = hp; r.tagEl.style.setProperty('--hp', `${hp}%`); r.tagEl.style.setProperty('--hpc', zoneColor(hp)); }
    r.tagEl.style.transform = `translate3d(${((_proj.x * 0.5 + 0.5) * w - 40) | 0}px,${((-_proj.y * 0.5 + 0.5) * h - 18) | 0}px,0)`;
  }
  for (let i = dmgPopups.length - 1; i >= 0; i--) {
    const p = dmgPopups[i]; p.life += dt;
    if (p.life >= p.maxLife) { p.el.remove(); dmgPopups.splice(i, 1); continue; }
    p.y += 2.2 * dt; _proj.set(p.x, p.y, p.z).project(camera);
    if (_proj.z > 1) { p.el.style.opacity = '0'; continue; }
    const sc = p.life < 0.12 ? 0.6 + p.life / 0.12 * 0.6 : 1.2 - Math.min(0.2, (p.life - 0.12));
    p.el.style.transform = `translate3d(${((_proj.x * 0.5 + 0.5) * w - 50) | 0}px,${((-_proj.y * 0.5 + 0.5) * h) | 0}px,0) scale(${sc.toFixed(2)})`;
    p.el.style.opacity = String(1 - Math.max(0, p.life - 0.6) / (p.maxLife - 0.6));
  }
}
function addKillfeed(text, cls) {
  const kf = $('killfeed'), d = document.createElement('div'); d.className = 'kf ' + (cls || ''); d.textContent = text;
  kf.prepend(d); while (kf.children.length > 5) kf.lastChild.remove();
  setTimeout(() => d.remove(), 5500);
}
let toastTimer = null;
function showToast(msg, cls, ms) {
  const t = $('hud-toast'); t.textContent = msg; t.className = 'show ' + (cls || '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms || 1800);
}

// =====================================================================
//  MENU
// =====================================================================
const statBars = (c) => Object.entries(c.stats).map(([k, v]) => `<div class="sbar"><span>${k}</span><i style="--v:${v}%"></i></div>`).join('');
const TAG_RANGE = 34; // metres from the player's car up to which rivals show their name and condition
function applySteeringMode() { $('touch-controls').classList.toggle('stick-mode', SETTINGS.steering === 'stick'); }
function selectCar(i) { SETTINGS.carClass = i; saveSettings(); syncMenu(); rebuildPlayer(); }
function buildMenu() {
  const cc = $('car-cards');
  cc.innerHTML = CAR_CLASSES.map((c, i) => `<button class="car-card" data-i="${i}">${c.name[0] + c.name.slice(1).toLowerCase()}</button>`).join('');
  cc.querySelectorAll('.car-card').forEach(b => b.addEventListener('click', () => selectCar(+b.dataset.i)));
  const sw = $('swatches');
  sw.innerHTML = PLAYER_COLORS.map((c, i) => c.cost ? '' : swatch(c, `data-i="${i}" aria-label="Колір ${i + 1}"`)).join('');
  sw.querySelectorAll('.sw').forEach(b => b.addEventListener('click', () => { SETTINGS.color = +b.dataset.i; saveSettings(); syncMenu(); rebuildPlayer(); }));
  document.querySelectorAll('.mode[data-mode]').forEach(b => b.addEventListener('click', () => { if (careerTab()) closeCareer(b.dataset.mode); else if (b.dataset.mode !== SETTINGS.mode) pickMode(b.dataset.mode); }));
  $('btn-tab-career').addEventListener('click', () => { if (!careerTab()) openCareer(); });
  $('track-seg').innerHTML = Object.entries(TRACK_DEFS).map(([id, t]) => `<button data-v="${id}">${t.name.replace('Крижане Кільце', 'Кільце')}</button>`).join('');
  $('arena-seg').innerHTML = Object.values(ARENAS).reverse().map(a => `<button data-v="${a.id}">${a.name}</button>`).join('');
  document.querySelectorAll('.seg').forEach(seg => {
    const key = seg.dataset.opt;
    seg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      let v = b.dataset.v; if (key === 'laps' || key === 'camera' || key === 'cars') v = +v; if (key === 'autoGas') { setAutoGas(v === 'true'); return; } if (key === 'pupils') v = v === 'true'; if (key === 'sound') { if (SETTINGS.sound !== (v === 'true')) toggleSound(); return; }
      if (key === 'arena') { if (v !== SETTINGS.arena) setArena(v); return; }
      if (key === 'track') { if (v !== SETTINGS.track) setTrack(v); return; }
      SETTINGS[key] = v; saveSettings(); syncMenu();
      if (key === 'tod') applyTimeOfDay(v);
      if (key === 'cars') setMode(SETTINGS.mode);
      if (key === 'quality') { CONFIG.autoLevel = 0; applyQualitySettings(); setNightProps(currentTod.night); }
      if (key === 'camera') setCamera(v);
      if (key === 'steering') { releaseTouch(); applySteeringMode(); }
    }));
  });
  syncMenu();
}
function syncMenu() {
  $('menu').classList.toggle('tab-career', careerTab()); $('btn-tab-career').classList.toggle('on', careerTab());
  document.querySelectorAll('.car-card').forEach(b => b.classList.toggle('on', +b.dataset.i === SETTINGS.carClass));
  $('swatches').querySelectorAll('.sw').forEach(b => b.classList.toggle('on', +b.dataset.i === SETTINGS.color));
  document.querySelectorAll('.seg[data-opt]').forEach(seg => seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(seg.dataset.opt === 'autoGas' ? autoGasOn() : SETTINGS[seg.dataset.opt]) === b.dataset.v)));
  for (const id of ['btn-sound', 'btn-menu-sound']) $(id).classList.toggle('mute', !SETTINGS.sound);
  $('tc-auto').classList.toggle('on', autoGasOn()); $('tc-auto').setAttribute('aria-pressed', autoGasOn());
  syncPupils();
  const car = CAR_CLASSES[SETTINGS.carClass];
  $('car-info').innerHTML = `<p>${car.desc}</p><div class="car-stats">${statBars(car)}</div>`;
  const label = (key) => document.querySelector(`#setup-sheet .seg[data-opt="${key}"] .on`).textContent.toLowerCase();
  const length = isKnockout() ? 'до останнього' : MODE === 'arena' ? `${SETTINGS.laps} хв` : `${SETTINGS.laps} ${SETTINGS.laps < 5 ? 'кола' : 'кіл'}`;
  $('setup-summary').textContent = `${label('difficulty')}, ${length}, ${label('tod')}`;
  document.querySelectorAll('.mode[data-mode]').forEach(b => b.classList.toggle('on', !careerTab() && b.dataset.mode === SETTINGS.mode));
  $('track-row').hidden = careerTab() || MODE === 'arena'; $('cars-row').hidden = $('track-row').hidden || !TRACK_DEFS[SETTINGS.track].grid;
  $('arena-row').hidden = $('rule-row').hidden = careerTab() || MODE !== 'arena';
  $('menu').classList.toggle('no-laps', isKnockout());
  $('laps-label').textContent = MODE === 'arena' ? 'Раунд, хв' : 'Кола'; if (el['hud-laptime']) hudLabels();
  $('btn-start-game').textContent = isDoom() ? 'Прийняти бій' : MODE === 'arena' ? 'На арену' : 'Старт';
}
// the scenery of a track is built the first time it is chosen, so show the choice before the short pause
function setTrack(id) {
  SETTINGS.track = id; saveSettings(); syncMenu();
  setTimeout(() => {
    if (STATE.phase !== 'menu' || SETTINGS.track !== id) return;
    useTrack(id); useRacingLine(); buildTrackWorld(); setNightProps(currentTod.night); setMode(SETTINGS.mode);
  }, 30);
}
function setArena(id) {
  SETTINGS.arena = id; saveSettings(); syncMenu();
  setTimeout(() => { if (STATE.phase === 'menu' && SETTINGS.arena === id && MODE === 'arena') setMode('arena'); }, 30);
}
// a mode chosen in the menu; knockout remembers its own track, the oval to begin with
function pickMode(m) {
  const was = SETTINGS.track;
  if (m === SETTINGS.mode) ; else if (m === 'knockout') { SETTINGS.raceTrack = was; SETTINGS.track = SETTINGS.koTrack || 'oval'; } else if (isKnockout()) { SETTINGS.koTrack = was; SETTINGS.track = SETTINGS.raceTrack || 'thaw'; }
  setMode(m); if (SETTINGS.track !== TRACK.id) setTrack(SETTINGS.track);
}
function hudLabels() {
  const lbl = (id) => el[id].previousElementSibling; el['storm-warn'].textContent = ARENA.zone.warn;
  lbl('hud-pos').textContent = isDoom() ? 'Ворогів' : 'Місце'; lbl('hud-lap').textContent = MODE === 'arena' ? 'Час' : 'Коло';
  el['hud-laptime'].previousSibling.textContent = MODE === 'arena' ? ARENA.zone.label : 'Коло ';
  el['hud-best'].previousSibling.textContent = MODE === 'arena' ? 'KO ' : 'Краще ';
  $('hud').classList.toggle('doom', isDoom());
}
// switch map + rules ('race' | 'knockout' | 'arena')
function setMode(m) {
  SETTINGS.mode = m === 'arena' || m === 'knockout' ? m : 'race'; MODE = m === 'arena' ? 'arena' : 'race'; saveSettings();
  if (STATE.phase === 'menu' && !careerTab()) setField(quickField());
  if (MODE === 'arena') useArena(SETTINGS.arena);
  applyWorldVisibility(); clearPickups(); buildMinimapBase();
  hudLabels();
  el['storm-warn'].style.display = 'none';
  STATE.stormR = ARENA.outR; setStormVisual(STATE.stormR, 0);
  clearRaceVisuals();
  lineUp(); for (const r of allRacers) r.reset();
  camInit = false;
  syncMenu();
}
function showMenu() {
  stopCine();
  STATE.phase = 'menu'; openSetup(false); releaseSettings();
  $('menu').style.display = 'flex'; $('hud').style.display = 'none'; ['finish-modal', 'pause-modal', 'grid-modal'].forEach(id => $(id).style.display = 'none');
  showTouchControls(false);
  clearRaceVisuals(); QUALI = GRID = null; lineUp();
  for (const r of allRacers) r.reset();
  saveMemo(); syncMenu(); if (careerTab()) renderCareer(); refreshPlayerCar();
}

// =====================================================================
//  GAME FLOW
// =====================================================================
function clearRaceVisuals() {
  clearDebris(); resetTown(); resetFireLights(); clearSkids(); resetBarrier(); resetReeds(); fxAdd.clear(); fxAlpha.clear();
  $('killfeed').innerHTML = ''; dmgPopups.forEach(p => p.el.remove()); dmgPopups.length = 0;
}
// load the track and the field, then the starting grid (races) or straight off (arena)
function startRace() {
  const swap = TRACK.id !== SETTINGS.track;
  if (swap) { useTrack(SETTINGS.track); useRacingLine(); buildTrackWorld(); setNightProps(currentTod.night); }
  if (swap || (MODE === 'arena') !== (SETTINGS.mode === 'arena') || MODE === 'arena' && ARENA.id !== SETTINGS.arena) setMode(SETTINGS.mode);
  if (currentTod !== TOD_PRESETS[SETTINGS.tod]) applyTimeOfDay(SETTINGS.tod);
  STATE.phase = 'countdown';
  setField(RUN ? eventField(RUN.e).map(rivalProfile) : quickField());
  audio.init(); audio.resume();
  refreshPlayerCar(); QUALI = null; lineUp();
  if (MODE === 'arena') launchRace(); else openGrid(makeGrid());
}
function launchRace() {
  QUALI = null; lineUp();
  clearRaceVisuals(); initPickups(); hudLabels(); startDoom();
  ['menu', 'finish-modal', 'pause-modal', 'spectate-bar', 'grid-modal'].forEach(id => $(id).style.display = 'none');
  for (const r of allRacers) {
    if (r.isPlayer) r.brain = null; else r.brain = isDoom() ? new HunterBrain(r, r.profile) : MODE === 'arena' ? new ArenaBrain(r, r.profile) : new BotBrain(r, r.profile);
    r.reset(); r.setLights(currentTod.night);
  }
  startCountdown(); announcePupils();
  if (isKnockout()) showToast(koIntro(), '', 3800);
  else if (isDoom()) showToast(doomIntro(), '', 3800);
  else if (RUN) showToast(isCup(RUN.e) ? `${RUN.e.name}, заїзд ${RUN.round + 1}` : `Третя зірка: ${goalText(RUN.e.goal)}`, '', 3400);
  else if ((SETTINGS.driveHints || 0) < 3) { SETTINGS.driveHints = (SETTINGS.driveHints || 0) + 1; saveSettings(); showToast('Гальмо з поворотом пускає в занос, а коли авто стоїть, везе назад', '', 3400); }
}
function startCountdown() {
  stopCine();
  ['grid-modal', 'pause-modal', 'spectate-bar'].forEach(id => $(id).style.display = 'none');
  $('hud').style.display = 'block'; showTouchControls(true); camInit = false; lastTime = performance.now();
  STATE.stormR = ARENA.outR; setStormVisual(STATE.stormR, 0); STATE.stormWarned = false;
  Object.assign(STATE, { phase: 'countdown', countdown: 3.4, elapsed: 0, shake: 0, leaderFinishedTimer: -1, finishCounter: 0, lapLeaderAwarded: {}, slowmo: 0, accumulator: 0, koLap: 2 });
  hudCache = {};
  $('countdown').style.display = 'flex'; lastBeep = 4;
}
let lastBeep = 4;
function updateCountdown(dt) {
  if (NET.race) STATE.countdown = 0.4 - raceNow(); else STATE.countdown -= dt;
  const n = Math.ceil(STATE.countdown - 0.4);
  const lights = $('cd-lights').children;
  if (n !== lastBeep && n >= 0) {
    lastBeep = n;
    if (n > 0) { audio.playBeep(false); $('cd-num').textContent = String(n); $('cd-lights').classList.remove('go'); for (let i = 0; i < 3; i++) lights[i].classList.toggle('on', i < 4 - n); }
    else { audio.playBeep(true); $('cd-num').textContent = 'Старт'; $('cd-lights').classList.add('go'); }
  }
  if (STATE.countdown <= 0.4 && STATE.phase === 'countdown') { STATE.phase = 'racing'; for (const r of allRacers) r.lapStart = 0; }
}
// online the host decides; a guest gets the drivers in the order of the results
// ---------- the last scene ----------
// After a wreck or the finish the camera stays with the car and slowly comes closer, a big caption says what happened.
// `hold`: seconds before the camera glides on to the leaders; the results wait for the scene to end (a tap skips it)
let CINE = null, resultsTimer = 0;
function startCine(car, hold, title, text) {
  CINE = { car, hold, t: 0 }; $('finale-title').textContent = title; $('finale-text').textContent = text || '';
  $('finale').classList.remove('show'); void $('finale').offsetWidth; $('finale').classList.add('show');
}
function stopCine() { CINE = null; camGlide = 9; clearTimeout(resultsTimer); resultsTimer = 0; $('finale').classList.remove('show'); }
function showResults() { clearTimeout(resultsTimer); resultsTimer = 0; if (STATE.phase !== 'finished') return; $('finale').classList.remove('show'); $('finish-modal').style.display = 'flex'; }
window.addEventListener('pointerdown', () => { if (STATE.phase === 'finished' && resultsTimer && CINE && CINE.t > 1) showResults(); });

// ---------- results ----------
// first to last as they came home: finishers, then the wrecks by the distance they covered
const arrivals = () => allRacers.slice().sort((a, b) => (a.finishRank || 99) - (b.finishRank || 99) || b.totalProgress - a.totalProgress);
// time in the race; a car still on its way when the race was stopped gets an estimate from its average speed
function raceTime(r) {
  if (MODE === 'arena') return fmtTime(r.surviveTime || STATE.elapsed);
  if (r.dropped) return `вибув, коло ${r.lap}`; if (!r.alive) return 'знищено'; if (isKnockout()) return 'на трасі';
  return r.finishTime ? fmtTime(r.finishTime) : '≈' + fmtTime(Math.max(STATE.elapsed + 0.1, STATE.elapsed * raceLaps() / Math.max(0.2, r.totalProgress)));
}
function endRace(reason, order, now) {
  if (STATE.phase === 'finished' || NET.race && !isHost() && !order) return;
  if (NET.race) STATE.finishCounter = NET.race.fins.length;
  STATE.phase = 'finished';
  $('spectate-bar').style.display = 'none'; showTouchControls(false);
  // remaining alive racers get finish points by current order (arena: by health left)
  allRacers.filter(r => r.alive && !r.finished).sort((a, b) => isDoom() ? b.isPlayer - a.isPlayer || b.hp - a.hp : MODE === 'arena' ? b.hp - a.hp : b.totalProgress - a.totalProgress).forEach(r => {
    STATE.finishCounter++; r.finishRank = STATE.finishCounter; r.ptsFinish += finishPoints(STATE.finishCounter); r.ptsSurvival += PTS.survive; r.finished = true;
  });
  if (player.alive) player.brain = MODE === 'arena' ? new ArenaBrain(player, AUTOPILOT) : new BotBrain(player, AUTOPILOT);
  const ko = isKnockout() || isDoom(), sorted = order || allRacers.slice().sort((a, b) => ko ? a.finishRank - b.finishRank : b.totalPoints - a.totalPoints);
  const came = arrivals(), place = came.indexOf(player) + 1, won = place === 1, pts = sorted.indexOf(player) + 1, first = came[0], race = MODE === 'race' && !isKnockout();
  const title = isDoom() ? won ? 'Ви вижили!' : 'Вас наздогнали' : !player.alive && !player.dropped ? 'Ваша машина знищена' : race ? won ? 'Ви прийшли першим!' : `Ви прийшли ${place}-м` : won ? 'Перемога!' : `${place}-е місце`;
  $('finish-title').textContent = title; $('finish-reason').textContent = reason;
  $('res-col-time').textContent = MODE === 'arena' ? 'Протримався' : 'Час'; $('res-col-lap').hidden = MODE === 'arena';
  $('results-tbody').innerHTML = came.map((r, i) => `<tr class="${r.isPlayer ? 'me' : ''}"><td>${i + 1}</td><td class="pilot">${faceHtml(r.isPlayer ? null : r.profile.id)}${esc(r.profile.name)}</td><td>${raceTime(r)}</td>${MODE === 'arena' ? '' : `<td>${fmtTime(r.bestLap)}</td>`}<td>${r.kos}</td><td class="tot">${r.totalPoints}</td></tr>`).join('');
  $('finish-points').innerHTML = `${player.smashed ? `<b>Зруйновано:</b> ${player.smashed}. ` : ''}<b>Ваші очки:</b> ${[['місце', player.ptsFinish], ['KO', player.ptsKO], ['фішки й тарани', player.ptsChips], ['дрифт', player.ptsDrift], ['руйнування', player.smashPts], ['виживання', player.ptsSurvival]].filter(p => p[1]).map(p => `${p[0]} ${p[1]}`).join(', ') || '0'}.${ko ? '' : ` <b>Перемога за очками:</b> ${sorted[0] === player ? 'ваша' : `${esc(sorted[0].profile.name)}, ви ${pts}-й`}.`}${pupilResult()}`; saveMemo();
  $('btn-rematch').textContent = 'Реванш'; $('btn-finish-menu').textContent = 'Меню'; $('btn-finish-menu').hidden = false; $('career-result').hidden = true;
  $('finish-modal').classList.toggle('career-m', !!RUN);
  finishArt(won ? 'win' : player.alive || player.dropped ? '' : 'wreck');
  if (RUN) showCareerResult(careerFinish(sorted));
  if (NET.race) { $('btn-rematch').textContent = isHost() ? 'Ще заїзд' : 'До кімнати'; $('btn-finish-menu').textContent = 'До кімнати'; $('btn-finish-menu').hidden = !isHost(); if (isHost()) castResults(sorted, reason); }
  const watching = CINE && CINE.t < CINE.hold, wrecked = !player.alive && !player.dropped, star = player.alive ? player : wrecked && watching || isDoom() ? player : first.gone ? player : first;
  startCine(star, Infinity, player.alive || star === player ? title : 'Заїзд завершено', isDoom() ? reason : first === player ? race ? `Час ${raceTime(player)}` : '' : `${race ? 'Першим прийшов' : 'Переміг'}: ${first.profile.name}${race && first.alive ? `, ${raceTime(first)}` : ''}`);
  STATE.slowmo = Math.max(STATE.slowmo, 1.4);
  if (now) showResults(); else resultsTimer = setTimeout(showResults, wrecked && star === player ? 6000 : 4500);
  try { const best = +localStorage.getItem('zr3d2-best') || 0; if (player.totalPoints > best) localStorage.setItem('zr3d2-best', String(player.totalPoints)); } catch (e) {}
}
function togglePause() {
  if (NET.race) { if (STATE.phase === 'racing' || STATE.phase === 'countdown') { const m = $('pause-modal').style, open = m.display !== 'flex'; releaseTouch(); m.display = open ? 'flex' : 'none'; syncMenu(); } return; } // the others are still driving
  if (STATE.phase === 'racing' || STATE.phase === 'countdown') { STATE.prevPhase = STATE.phase; STATE.phase = 'paused'; releaseTouch(); $('btn-to-grid').hidden = !QUALI; $('pause-modal').style.display = 'flex'; syncMenu(); }
  else if (STATE.phase === 'paused') { STATE.phase = STATE.prevPhase; $('pause-modal').style.display = 'none'; lastTime = performance.now(); }
}
function setCamera(i) { SETTINGS.camera = i; saveSettings(); const p = CAMERA_PRESETS[i]; $('camera-label').textContent = p.name; camera.fov = p.fov; camera.updateProjectionMatrix(); }
function cycleCamera() { setCamera((SETTINGS.camera + 1) % CAMERA_PRESETS.length); showToast('Камера: ' + CAMERA_PRESETS[SETTINGS.camera].name.toLowerCase(), ''); }
function setAutoGas(on) { SETTINGS.autoGas = on; saveSettings(); syncMenu(); }
function toggleSound() { SETTINGS.sound = !SETTINGS.sound; saveSettings(); audio.setMuted(!SETTINGS.sound); syncMenu(); }

// =====================================================================
//  INPUT (keyboard, touch, gamepad)
// =====================================================================
window.addEventListener('keydown', (e) => {
  const k = e.code;
  if (e.target.tagName === 'INPUT') return; // typing a name
  if (STATE.phase === 'grid' && k === 'Enter') { if (e.target.tagName === 'BUTTON') return; e.preventDefault(); gridPrimary(); return; }
  if (STATE.phase === 'menu' && k === 'Enter') { if (NUI.open) return; if (e.target.tagName === 'BUTTON') return; e.preventDefault(); mainAction(); return; }
  if (k === 'KeyW' || k === 'ArrowUp') INPUT.up = true;
  if (k === 'KeyS' || k === 'ArrowDown') INPUT.down = true;
  if (k === 'KeyA' || k === 'ArrowLeft') INPUT.left = true;
  if (k === 'KeyD' || k === 'ArrowRight') INPUT.right = true;
  if (k === 'Space') { INPUT.handbrake = true; e.preventDefault(); }
  if (e.repeat) return;
  if (k === 'KeyW' || k === 'ArrowUp') gasPressed();
  if (k === 'ShiftLeft' || k === 'ShiftRight') lightNitro();
  if (k === 'KeyG') { setAutoGas(!autoGasOn()); showToast(autoGasOn() ? 'Автогаз увімкнено' : 'Автогаз вимкнено', ''); }
  if (k === 'KeyC') cycleCamera();
  if (k === 'KeyM') toggleSound();
  if (k === 'Escape' || k === 'KeyP') togglePause();
  if (k === 'KeyR' && STATE.phase === 'racing' && player.alive) player.recover(false);
});
window.addEventListener('keyup', (e) => {
  const k = e.code;
  if (k === 'KeyW' || k === 'ArrowUp') INPUT.up = false;
  if (k === 'KeyS' || k === 'ArrowDown') INPUT.down = false;
  if (k === 'KeyA' || k === 'ArrowLeft') INPUT.left = false;
  if (k === 'KeyD' || k === 'ArrowRight') INPUT.right = false;
  if (k === 'Space') INPUT.handbrake = false;
});
window.addEventListener('blur', () => { for (const k of ['up', 'down', 'left', 'right', 'handbrake']) INPUT[k] = false; releaseTouch(); if (STATE.phase === 'racing' && !NET.race) togglePause(); });
let padPrev = {};
function pollGamepad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const gp = pads && Array.from(pads).find(p => p && p.connected);
  if (!gp) { INPUT.steerAxis = 0; INPUT.throttleAxis = 0; INPUT.brakeAxis = 0; return; }
  const ax = gp.axes[0] || 0; INPUT.steerAxis = Math.abs(ax) > 0.12 ? -ax : 0;
  const bt = (i) => gp.buttons[i] ? gp.buttons[i].value || (gp.buttons[i].pressed ? 1 : 0) : 0;
  INPUT.throttleAxis = bt(7); INPUT.brakeAxis = bt(6);
  const press = (i) => { const p = gp.buttons[i] && gp.buttons[i].pressed; const was = padPrev[i]; padPrev[i] = p; return p && !was; };
  if (bt(0) > 0.5) INPUT.handbrake = true; else if (padPrev.hb) INPUT.handbrake = false; padPrev.hb = bt(0) > 0.5;
  const nitro = bt(2) > 0.5 || bt(1) > 0.5; if (nitro && !padPrev.tb) lightNitro(); padPrev.tb = nitro;
  if (press(9)) { if (NUI.open) return; if (STATE.phase === 'menu') mainAction(); else if (STATE.phase === 'grid') gridPrimary(); else if (STATE.phase === 'finished') { if (resultsTimer) showResults(); else finishPrimary(); } else togglePause(); }
  if (press(3)) cycleCamera();
}
$('btn-start-game').addEventListener('click', startRace);
$('btn-rematch').addEventListener('click', finishPrimary);
$('btn-spec-rematch').addEventListener('click', startRace);
$('btn-spec-results').addEventListener('click', () => endRace(player.dropped ? `Ви вибули на ${player.lap}-му колі.` : 'Ваша машина знищена під час заїзду.', null, true));
$('btn-camera').addEventListener('click', cycleCamera);
$('btn-sound').addEventListener('click', toggleSound);
$('btn-menu-sound').addEventListener('click', toggleSound);
$('btn-pause').addEventListener('click', togglePause);
$('btn-resume').addEventListener('click', togglePause);
$('btn-restart').addEventListener('click', () => { if (QUALI) startQuali(); else launchRace(); });
$('btn-to-grid').addEventListener('click', () => { $('pause-modal').style.display = 'none'; openGrid(); });
$('btn-grid-go').addEventListener('click', launchRace);
$('btn-quali').addEventListener('click', startQuali);
$('btn-grid-menu').addEventListener('click', showMenu);
$('btn-menu').addEventListener('click', () => (NET.race ? quitNetRace() : showMenu()));
$('btn-finish-menu').addEventListener('click', finishSecondary);
window.addEventListener('resize', () => { applyQualitySettings(); fxAdd.mat.uniforms.scale.value = fxAlpha.mat.uniforms.scale.value = window.innerHeight * 0.9; snowMatFall.uniforms.scale.value = window.innerHeight; });

// =====================================================================
//  CAMERA & SHADOW FOLLOW
// =====================================================================
const _camPos = new THREE.Vector3(0, 40, 40), _camTarget = new THREE.Vector3(), _camDes = new THREE.Vector3(), _camLook = new THREE.Vector3();
let camYaw = 0, camInit = false, camGlide = 9, camFocus = null; // camGlide: seconds since the camera left one car for another
function focusCar() {
  if (CINE && CINE.t < CINE.hold && STATE.phase !== 'menu') return CINE.car;
  if (player.alive || STATE.phase === 'menu') return player;
  return raceOrder().find(r => r.alive) || player;
}
function updateCamera(dt) {
  const fc = focusCar(); const fp = fc.model.root.position;
  if (STATE.phase === 'menu') {
    STATE.orbitAngle += dt * 0.16;
    if (isCompact()) { frameCarInStage(fp, STATE.orbitAngle); _camLook.set(fp.x, fp.y + 0.4, fp.z); camera.lookAt(_camLook); }
    else {
    if (camera.view) camera.clearViewOffset();
    const wide = window.innerWidth > 820;
    const ox = fp.x + Math.cos(STATE.orbitAngle) * 12.5, oz = fp.z + Math.sin(STATE.orbitAngle) * 12.5;
    camera.position.set(ox, fp.y + 5.2, oz);
    _camLook.set(fp.x, fp.y + 0.4, fp.z);
    if (wide) { // shift the car to the right third of the screen
      const rx = Math.cos(STATE.orbitAngle + Math.PI / 2), rz = Math.sin(STATE.orbitAngle + Math.PI / 2);
      _camLook.x += rx * 3.4; _camLook.z += rz * 3.4;
    }
    camera.lookAt(_camLook);
    }
    camInit = false;
  } else {
    if (camera.view) camera.clearViewOffset();
    const p = CAMERA_PRESETS[SETTINGS.camera], scene = CINE && CINE.t < CINE.hold;
    if (CINE) { const on = CINE.t < CINE.hold; CINE.t += dt; if (on && CINE.t >= CINE.hold) $('finale').classList.remove('show'); }
    if (camFocus !== fc) { if (camInit && camFocus) camGlide = 0; camFocus = fc; } else camGlide += dt;
    if (scene) { // closer and closer, with a slow swing round the car
      const iso = CAMERA_PRESETS[0], k = lerp(0.95, 0.6, smoothstep(0, 5, CINE.t)), a = 0.42 - Math.sin(CINE.t * 0.16) * 0.5, d = iso.back * 1.08 * k;
      _camDes.set(fp.x - Math.sin(a) * d, fp.y + iso.height * k, fp.z + Math.cos(a) * d); _camLook.set(fp.x, fp.y + 0.5, fp.z);
    } else if (p.mode === 'iso') {
      const sz = fc.speed * p.speedZoom;
      const lx = fp.x + fc.vel.x * p.lookAhead, lz = fp.z + fc.vel.z * p.lookAhead;
      _camDes.set(lx - (p.back * 0.42 + sz * 0.22), fp.y + p.height + sz * 0.48, lz + (p.back + sz * 0.46));
      _camLook.set(lx, fp.y * 0.85 + 0.5, lz);
    } else {
      const vy = Math.atan2(fc.vel.x, fc.vel.z), fy = fc.yaw;
      const tgt = fc.speed > 4 && Math.cos(vy - fy) > 0 ? lerpAngle(fy, vy, 0.4) : fy;
      camYaw = camInit ? lerpAngle(camYaw, tgt, 1 - Math.exp(-4 * dt)) : tgt;
      const back = p.back + fc.speed * 0.06 + (fc.turboActive ? 1.6 : 0);
      _camDes.set(fp.x - Math.sin(camYaw) * back, fp.y + p.height, fp.z - Math.cos(camYaw) * back);
      _camLook.set(fp.x + Math.sin(camYaw) * 6, fp.y + 1.0, fp.z + Math.cos(camYaw) * 6);
      // keep camera above ground
      const g = groundAt(_camDes.x, _camDes.z, fc.trackIdx, _gW, fp.y); if (_camDes.y < g.h + 1.5) _camDes.y = g.h + 1.5;
      if (MODE === 'arena' && ARENA.deck && !onUpperFloor(fp.y)) { // stay under the ceiling together with the car
        const near = (x, z) => 1 - smoothstep(0, 9, Math.max(Math.abs(x - ARENA.cx), Math.abs(z - ARENA.cz)) - ARENA.deck.half);
        _camDes.y = lerp(_camDes.y, Math.min(_camDes.y, fp.y + 2.4), Math.max(near(fp.x, fp.z), near(_camDes.x, _camDes.z)));
      }
    }
    if (!camInit) { _camPos.copy(_camDes); _camTarget.copy(_camLook); camInit = true; }
    const soft = smoothstep(0, 3.5, camGlide), ease = scene && !fc.alive ? 1.6 : 1; // never a jump from car to car
    _camPos.lerp(_camDes, 1 - Math.exp(-(scene ? 3 / ease : p.mode === 'iso' ? 6 : 8) * lerp(0.2, 1, soft) * dt));
    _camTarget.lerp(_camLook, 1 - Math.exp(-(p.mode === 'iso' || scene ? 8 : 12) * lerp(0.2, 1, soft) * dt));
    let sx = 0, sy = 0, sz2 = 0;
    if (STATE.shake > 0.01) {
      const s = STATE.shake * (p.mode === 'iso' ? 1 : 0.4);
      sx = (Math.random() - 0.5) * s * 1.3; sy = (Math.random() - 0.5) * s; sz2 = (Math.random() - 0.5) * s * 1.3;
      STATE.shake = Math.max(0, STATE.shake - dt * 3.5);
    }
    camera.position.set(_camPos.x + sx, _camPos.y + sy, _camPos.z + sz2);
    camera.lookAt(_camTarget);
    // portrait phones see a narrow slice of the road: widen it; short landscape screens: move closer
    const fovFit = camera.aspect < 0.8 ? 9 : window.innerHeight < 520 ? -7 : 0;
    const targetFov = (scene ? CAMERA_PRESETS[0].fov : p.fov) + fovFit + (fc.turboActive ? (fc.superActive ? 24 : 17) : 0) + fc.speed * (p.mode === 'chase' ? 0.18 : 0.04);
    if (Math.abs(camera.fov - targetFov) > 0.05) { camera.fov = lerp(camera.fov, targetFov, 1 - Math.exp(-3 * dt)); camera.updateProjectionMatrix(); }
  }
  // texel-snapped shadow frustum around the focus
  const texel = SHADOW_RADIUS * 2 / sunLight.shadow.mapSize.x;
  const cx = Math.round(fp.x / texel) * texel, cz = Math.round(fp.z / texel) * texel;
  sunLight.position.set(cx + sunDir.x * 120, fp.y + sunDir.y * 120, cz + sunDir.z * 120);
  sunLight.target.position.set(cx, fp.y, cz);
  skyDome.position.copy(camera.position);
  snowMatFall.uniforms.center.value.copy(_camTarget.lengthSq() > 0 ? _camTarget : fp);
}

// =====================================================================
//  PERF MONITOR & MAIN LOOP
// =====================================================================
let fpsFrames = 0, fpsAcc = 0, lowFpsTime = 0;
function updatePerf(dt) {
  fpsFrames++; fpsAcc += dt;
  if (fpsAcc < 0.5) return;
  const fps = Math.round(fpsFrames / fpsAcc);
  if (SETTINGS.quality === 'auto' && (STATE.phase === 'racing' || STATE.phase === 'menu')) {
    if (fps < 46) { lowFpsTime += fpsAcc; if (lowFpsTime >= 2.5 && CONFIG.autoLevel < 2) { CONFIG.autoLevel++; applyQualitySettings(); setNightProps(currentTod.night); lowFpsTime = 0; } }
    else lowFpsTime = Math.max(0, lowFpsTime - fpsAcc);
  }
  fpsFrames = 0; fpsAcc = 0;
}
// shrinking blizzard, storm damage, round timer
function updateArena(dt) {
  STATE.stormR = isDoom() ? ARENA.outR : stormRadius(STATE.elapsed);
  for (const r of allRacers) {
    if (!r.alive) continue;
    const d = Math.hypot(r.pos.x - ARENA.cx, r.pos.z - ARENA.cz);
    if (d > STATE.stormR) {
      r.stormAcc += (6 + (d - STATE.stormR) * 0.35) * dt;
      if (r.stormAcc >= 1.5) { r.applyDamage(['left', 'right', 'front', 'rear'][(Math.random() * 4) | 0], r.stormAcc, null, null, true); r.stormAcc = 0; }
    }
  }
  if (!STATE.stormWarned && stormOn()) { STATE.stormWarned = true; showToast(ARENA.zone.toast, 'gold'); addKillfeed(ARENA.zone.feed, 'bonus'); }
  if (STATE.elapsed >= arenaDuration()) endRace(isDoom() ? doomResult() : 'Час раунду вийшов! Вижили: ' + allRacers.filter(r => r.alive).map(r => r.profile.name).join(', ') + '.');
}
function simStep(dt) {
  const racing = STATE.phase === 'racing';
  if (NET.race) { NET.race.clock += dt; if (racing) STATE.elapsed = Math.max(0, NET.race.clock); } else if (racing) STATE.elapsed += dt;
  if (racing) {
    if (STATE.leaderFinishedTimer > 0) { STATE.leaderFinishedTimer -= dt; if (STATE.leaderFinishedTimer <= 0) endRace('Заїзд завершено після фінішу лідера!'); }
  }
  if (racing && MODE === 'arena') updateArena(dt);
  const canDrive = racing || STATE.phase === 'finished';
  for (const r of allRacers) r.step(dt, canDrive);
  if (racing) watchPlayer(dt);
  resolveCollisions();
  if (inTown()) updateTown(dt);
  stepDebris(dt);
}
let lastTime = performance.now();
function animate(now) {
  if (window.__zrStop) { lastTime = now; requestAnimationFrame(animate); return; }
  requestAnimationFrame(animate);
  animateBody(now);
}
const simRuns = () => STATE.phase === 'racing' || STATE.phase === 'finished' || STATE.phase === 'countdown';
function advance(frameDt) {
  if (STATE.phase === 'countdown') updateCountdown(frameDt);
  if (!simRuns()) return;
  STATE.accumulator = Math.min(FIXED_DT * MAX_STEPS, STATE.accumulator + frameDt);
  if (NET.race) syncClock();
  while (STATE.accumulator >= FIXED_DT) { simStep(FIXED_DT); STATE.accumulator -= FIXED_DT; }
  if (STATE.phase !== 'countdown') STATE.countdown -= frameDt;
}
function animateBody(now) {
  let frameDt = Math.min((now - lastTime) / 1000, 0.1); lastTime = now;
  STATE.frame++; updatePerf(frameDt);
  pollGamepad();
  if (STATE.slowmo > 0 && !NET.race) { STATE.slowmo -= frameDt; frameDt *= 0.35; }
  const simActive = simRuns();
  advance(frameDt);
  if (simActive && STATE.phase !== 'countdown' && $('countdown').style.display !== 'none' && STATE.countdown < -0.8) $('countdown').style.display = 'none';
  const alpha = simActive ? STATE.accumulator / FIXED_DT : 1;
  if (STATE.phase !== 'paused') {
    for (const r of allRacers) r.render(alpha, frameDt);
    renderDebris(alpha, frameDt);
    flushSkids(); updateBarrier(frameDt); updateReeds(frameDt);
    updatePickups(simActive && STATE.phase !== 'countdown' ? frameDt : 0);
    fxAdd.update(frameDt); fxAlpha.update(frameDt); updateShockwaves(frameDt); afterFrame();
    if (simActive) { updateHUD(); updatePopupsAndTags(frameDt); updateRecoverButton(frameDt); }
    snowMatFall.uniforms.time.value += frameDt;
    if (inTown()) updateCity(frameDt, focusCar());
    snowMatFall.uniforms.amount.value = inTown() ? 0 : MODE === 'race' && TRACK.season ? 1 - smoothstep(0.15, 0.6, TRACK.season(_camTarget.x, _camTarget.z)) : MODE === 'arena' ? (ARENA.deck ? 0.5 : 1) : 1; // it does not snow in spring, let alone in summer
    if (MODE === 'arena' && stormMat) {
      stormMat.uniforms.time.value += frameDt; stormMat.uniforms.night.value = currentTod.night ? 1 : 0;
      updateIronArena(frameDt, focusCar());
      const shrinking = stormOn() && (STATE.phase === 'racing' || STATE.phase === 'finished');
      setStormVisual(STATE.stormR, shrinking ? 1 : 0);
    }
    animateCrowd(now / 1000); updateTower(); updateBeams();
  }
  audio.update(player, (STATE.phase === 'racing' || STATE.phase === 'countdown') && player.alive, frameDt);
  updateCamera(frameDt);
  hurtPulse = Math.max(0, hurtPulse - frameDt * 2.5);
  if (composer) {
    vignettePass.uniforms.hurt.value = Math.max(hurtPulse * 0.6, player.alive && STATE.phase === 'racing' ? clamp((30 - player.hp) / 30, 0, 1) * (0.45 + 0.2 * Math.sin(now / 160)) : 0);
    vignettePass.uniforms.time.value = (now / 1000) % 100;
    composer.render();
  } else renderer.render(scene, camera);
}

// =====================================================================
//  BOOT
// =====================================================================
async function boot() {
  window.__zrBooting = true;
  const tick = () => new Promise(r => setTimeout(r, 0));
  try {
    bootProgress(0.1, 'Завантаження шрифтів…');
    await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]);
    try { await Promise.race([document.fonts.load('900 54px "Roboto Condensed"', 'Зимове 3D'), new Promise(r => setTimeout(r, 1200))]); } catch (e) {}
    await Promise.race([artReady, new Promise(r => setTimeout(r, 2000))]);
    bootProgress(0.25, 'Будуємо трасу й арену…'); await tick();
    buildWorld();
    buildMinimapBase();
    bootProgress(0.7, 'Готуємо машини…'); await tick();
    applyQualitySettings();
    CAREER = loadCareer();
    buildRacers();
    applyTimeOfDay(SETTINGS.tod);
    setCamera(SETTINGS.camera);
    buildMenu(); applySteeringMode();
    setMode(SETTINGS.mode);
    bootProgress(0.9, 'Прогрів шейдерів…'); await tick();
    renderer.compile(scene, camera);
    bootProgress(1, 'Готово');
    showMenu();
    window.__gameReady = true; openInvite();
    requestAnimationFrame((t) => { lastTime = t; animate(t); });
    setTimeout(() => { const b = $('boot'); if (b) b.classList.add('hide'); }, Math.max(250, 1500 - performance.now())); // on fast machines let the splash be seen
  } catch (err) {
    console.error(err);
    showFatalError('Помилка ініціалізації: ' + (err && err.message ? err.message : String(err)));
  }
}

// debug / test hooks
window.__zr = { citySolid, get CITY() { return CITY; }, resetTown, Watcher, Pupil, likely, forgetMemo, get MEMO() { return MEMO; }, set MEMO(m) { MEMO = m; memoRev++; }, get bonuses() { return bonuses; }, get chips() { return chips; },
  STATE, SETTINGS, INPUT, get racers() { return allRacers; }, get player() { return player; }, startRace, launchRace, startQuali, openGrid, endRace, showMenu, pickMode, get GRID() { return GRID; }, get QUALI() { return QUALI; }, qualiRun,
  simulate(seconds) { const n = Math.round(seconds / FIXED_DT); for (let i = 0; i < n; i++) { if (STATE.phase === 'countdown') { updateCountdown(FIXED_DT); } simStep(FIXED_DT); updatePickups(FIXED_DT); } },
  get RL() { return RL; }, get TRACK() { return TRACK; }, get TRACK_LENGTH() { return TRACK_LENGTH; }, SURF, roadSurface, queryTrack, get ARENA() { return ARENA; }, ARENAS, setArena, onUpperFloor, groundAt, setMode, setTrack, get mode() { return MODE; },
    frame(n) { let t = lastTime; window.__zrStop = false; for (let i = 0; i < (n || 1); i++) { t += 16.7; animateBody(t); } window.__zrStop = true; },
  get career() { return CAREER; }, set career(c) { CAREER = c; }, CUI, startEvent, renderCareer, refreshPlayerCar, newCareer, EVENTS, ROSTER, BotBrain, ArenaBrain, releaseSettings, buyUpgrade, UPGRADES, eventLock, standings, tunedClass, CAR_CLASSES,
  camera, scene, renderer, NET, createRoom, joinRoom, startNetRace, toLobby, quitNetRace, tick: hiddenTick
};
boot();
