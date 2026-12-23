// =====================================================================
//  «ЗАЛІЗНА АРЕНА» — asphalt, steel walls and a second floor to drive on and under
//  Local axes: x east, z south (towards the usual camera), origin in the middle of the deck.
// =====================================================================
ARENAS.iron = {
  id: 'iron', name: 'Залізна', cx: 72, cz: 2, flatR: 56, wallR: 56, outR: 63, rimH: 0, iceR: 0, stormMin: 40, spawnR: 46, octagon: true, hard: 1.3, drifts: [],
  zone: { a: 0xff4a10, b: 0xffc24a, label: 'Вогонь ', warn: 'Вогонь! Назад до центру', toast: 'Вогняне кільце! Тримайтеся центру', feed: 'Вогонь звужує арену' },
  group: new THREE.Group()
};
{
  // the upper floor: a square ring; reach = how far below its top a car still counts as standing on it, slab = thickness
  const H = 4.4, half = 18, D = ARENAS.iron.deck = { h: H, half, hole: 5, slab: 0.5, reach: 0.9,
    pillars: [[-13, -13], [13, -13], [-13, 13], [13, 13], [-6.2, -6.2], [6.2, -6.2], [-6.2, 6.2], [6.2, 6.2]].map(([x, z]) => ({ x: ARENAS.iron.cx + x, z: ARENAS.iron.cz + z, r: 0.55 })),
    // railings: which edge (axis, side) and the stretch along it. East and west stay open for the catapults and the drop-off ramps
    rails: [['z', -1, -18, -4.6], ['z', -1, 4.6, 18], ['z', 1, -18, -4.6], ['z', 1, 4.6, 18], ['x', 1, -18, -7.5], ['x', -1, 7.5, 18]] };
  // x, z of the middle, heading in degrees (0 = south, 90 = east); way: the drive up to the deck; y: the floor it stands on; mega: [metres past the lip, height] of the big chip
  const ramp = (x, z, deg, len, wid, h, more) => { const yaw = deg * Math.PI / 180; return { arena: true, x: ARENAS.iron.cx + x, z: ARENAS.iron.cz + z, y: 0, len, wid, h, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw), trackIdx: 0, lat: 0, ...more }; };
  ARENAS.iron.ramps = [
    ramp(0, half + 7.5, 180, 15, 9, H, { way: true }), ramp(0, -half - 7.5, 0, 15, 9, H, { way: true }),
    // catapults: at 60 km/h and more the car flies over the gap onto the second floor
    ramp(half + 12.5, 0, -90, 11, 7.2, 3.6, { kind: 'kick', mega: [4, 6.0] }), ramp(-half - 12.5, 0, 90, 11, 7.2, 3.6, { kind: 'kick', mega: [4, 6.0] }),
    // curved kickers and flat-topped tables on the outer lane
    ramp(28, 28, -67, 10, 7, 2.7, { kind: 'kick', mega: [9, 5.4] }), ramp(-28, -28, 113, 10, 7, 2.7, { kind: 'kick', mega: [9, 5.4] }),
    ramp(29, -29, 45, 23, 7.4, 2.5, { kind: 'table', mega: [-11.5, 4.4] }), ramp(-29, 29, 225, 23, 7.4, 2.5, { kind: 'table', mega: [-11.5, 4.4] }),
    // off the second floor
    ramp(half - 3, 11, 90, 6, 5.6, 1.1, { kind: 'kick', y: H, mega: [8, H + 2.6] }), ramp(3 - half, -11, -90, 6, 5.6, 1.1, { kind: 'kick', y: H, mega: [8, H + 2.6] })
  ];
  ARENAS.iron.ramps.forEach((r, i) => { r.id = i; r.reach = Math.hypot(r.len, r.wid) / 2; });
}
// is this point over the slab of the second floor (not over the hatch, not past the edge)
function overDeck(x, z) {
  const D = ARENA.deck; if (!D) return false;
  const a = Math.max(Math.abs(x - ARENA.cx), Math.abs(z - ARENA.cz)); return a <= D.half && a >= D.hole;
}
const onUpperFloor = (y) => !!ARENA.deck && y > ARENA.deck.h - ARENA.deck.reach; // by the height of a car's centre
function ironGround(x, z, o, y) {
  const up = onUpperFloor(y);
  o.h = 0; o.surf = ASPHALT; o.rampIdx = -1; o.lateral = 0; o.s = 0; o.idx = 0;
  if (up && overDeck(x, z)) { o.h = ARENA.deck.h; o.surf = STEEL; }
  for (let i = 0; i < ARENA.ramps.length; i++) {
    const r = ARENA.ramps[i];
    if (r.y > 0 && !up || Math.abs(x - r.x) > r.reach || Math.abs(z - r.z) > r.reach) continue;
    const [lx, lz] = rampLocal(r, x, z);
    if (Math.abs(lx) <= r.wid * 0.5 && Math.abs(lz) <= r.len * 0.5) { o.h = r.y + rampProfile(r, lz); o.surf = STEEL; o.rampIdx = i; break; }
  }
  return o;
}
// room for a car: nothing solid within `gap` metres
function arenaClear(x, z, gap, up) {
  for (const r of ARENA.ramps) {
    if (up !== r.y > 0) continue;
    const [lx, lz] = rampLocal(r, x, z); if (Math.abs(lx) < r.wid / 2 + gap && Math.abs(lz) < r.len / 2 + gap) return false;
  }
  const D = ARENA.deck; if (!D) return true;
  if (!up) return D.pillars.every(p => Math.hypot(x - p.x, z - p.z) > p.r + gap);
  const a = Math.max(Math.abs(x - ARENA.cx), Math.abs(z - ARENA.cz)); return a < D.half - gap && a > D.hole + gap;
}
// the way to a goal on the other floor: up one of the two drives, or down through the nearest opening
const _way = { x: 0, z: 0, ramp: null, lined: false, vt: 30 };
function floorRoute(car, tx, tz, up) {
  const A = ARENA, px = car.pos.x, pz = car.pos.z, F = car._F; let best = null, bd = 1e9;
  if (!up) {
    const far = A.deck.half + 7;
    for (const [x, z] of [[0, 0], [far, 11], [-far, -11], [0, far], [0, -far]]) {
      const ex = A.cx + x, ez = A.cz + z, d = Math.hypot(ex - px, ez - pz) + Math.hypot(ex - tx, ez - tz);
      if (d < bd) { bd = d; _way.x = ex; _way.z = ez; }
    }
    _way.ramp = null; _way.lined = false; _way.vt = 22; return _way;
  }
  for (const r of A.ramps) {
    if (!r.way) continue;
    const [lx, lz] = rampLocal(r, px, pz), d = Math.hypot(lx, lz + r.len / 2 + 7) + (r === car.brain.wayUp ? -12 : 0);
    if (d < bd) { bd = d; best = r; }
  }
  const m = car.brain.lineUp(car.brain.wayUp = best, 13);
  _way.x = car.brain.aimX; _way.z = car.brain.aimZ; _way.ramp = best; _way.lined = m > 0; _way.vt = m ? 20 : 19; return _way;
}

// ---------------------------------------------------------------------
//  visuals
// ---------------------------------------------------------------------
const DECK_MATS = []; let deckShade = 1;
function tilePaint(size, paint, relief) { // colour and normal map from a painter (u, v) -> [r, g, b, height]
  const c = new Uint8Array(size * size * 4), h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const p = paint(x / size, y / size), k = (y * size + x) * 4; c[k] = clamp(p[0], 0, 255); c[k + 1] = clamp(p[1], 0, 255); c[k + 2] = clamp(p[2], 0, 255); c[k + 3] = 255; h[y * size + x] = p[3]; }
  const map = new THREE.DataTexture(c, size, size, THREE.RGBAFormat); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.anisotropy = renderer.capabilities.getMaxAnisotropy(); map.needsUpdate = true;
  return { map, normal: normalMapFromHeight(size, (u, v) => h[Math.min(size - 1, Math.round(v * size)) * size + Math.min(size - 1, Math.round(u * size))], relief) };
}
function hazardStripes(ctx, x, y, w, h, step) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.fillStyle = '#14181f'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#f5b916';
  for (let k = -h; k < w + h; k += step * 2) { ctx.beginPath(); ctx.moveTo(x + k, y + h); ctx.lineTo(x + k + h, y); ctx.lineTo(x + k + h + step, y); ctx.lineTo(x + k + step, y + h); ctx.fill(); }
  ctx.restore();
}
function ironFloorPaint() { // lines, stains and rubber on the asphalt, 116 x 116 m
  return canvasTex(2048, 2048, (ctx, w) => {
    const px = w / 116, c = w / 2, rnd = mulberry32(41), P = (m) => c + m * px, D = ARENAS.iron.deck;
    for (let i = 0; i < 260; i++) { const x = rnd() * w, y = rnd() * w, s = 20 + rnd() * 90, g = ctx.createRadialGradient(x, y, 0, x, y, s), a = 0.05 + rnd() * 0.12; const t = rnd() < 0.7 ? '10,12,16' : '150,158,170'; g.addColorStop(0, `rgba(${t},${a})`); g.addColorStop(1, `rgba(${t},0)`); ctx.fillStyle = g; ctx.fillRect(x - s, y - s, s * 2, s * 2); }
    ctx.lineCap = 'round';
    for (let i = 0; i < 90; i++) { // old skid marks, two wheels at a time
      const a = rnd() * 6.28, r = 24 + rnd() * 28, x = P(Math.cos(a) * r), y = P(Math.sin(a) * r), R = (6 + rnd() * 26) * px, s = rnd() * 6.28, l = 0.3 + rnd() * 1.2;
      ctx.strokeStyle = `rgba(8,9,12,${0.16 + rnd() * 0.26})`; ctx.lineWidth = 0.26 * px; for (const d of [0, 1.6 * px]) { ctx.beginPath(); ctx.arc(x, y, R + d, s, s + l); ctx.stroke(); }
    }
    const oct = (ap, col, lw, dash) => { const R = ap / Math.cos(Math.PI / 8); ctx.beginPath(); for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4; ctx.lineTo(P(Math.cos(a) * R), P(Math.sin(a) * R)); } ctx.closePath(); ctx.strokeStyle = col; ctx.lineWidth = lw * px; ctx.setLineDash(dash ? dash.map(v => v * px) : []); ctx.stroke(); ctx.setLineDash([]); };
    oct(54.6, 'rgba(245,185,22,0.85)', 0.35); oct(53.8, 'rgba(245,185,22,0.85)', 0.35); oct(49.5, 'rgba(235,240,248,0.55)', 0.22, [3, 3]);
    // where to line up for every ramp: chevrons in front of the foot
    for (const r of ARENAS.iron.ramps) {
      if (r.y || r.kind === 'table') continue;
      ctx.save(); ctx.translate(P(r.x - ARENAS.iron.cx), P(r.z - ARENAS.iron.cz)); ctx.rotate(-r.yaw + Math.PI);
      const foot = r.len / 2 * px; hazardStripes(ctx, -r.wid / 2 * px, foot + 0.3 * px, r.wid * px, 0.8 * px, 0.7 * px);
      ctx.strokeStyle = r.way ? 'rgba(255,107,44,0.95)' : 'rgba(245,185,22,0.8)'; ctx.lineWidth = 0.5 * px; ctx.lineJoin = 'miter';
      for (let k = 0; k < 3; k++) { const y = foot + (3 + k * 1.9) * px; ctx.globalAlpha = 1 - k * 0.27; ctx.beginPath(); ctx.moveTo(-1.9 * px, y + 1.2 * px); ctx.lineTo(0, y); ctx.lineTo(1.9 * px, y + 1.2 * px); ctx.stroke(); }
      ctx.globalAlpha = 1; ctx.restore();
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(235,240,248,0.75)'; ctx.font = `900 ${2.3 * px}px "Roboto Condensed", sans-serif`;
    for (const z of [43.6, -43.6]) ctx.fillText('2 ПОВЕРХ', P(0), P(z));
    ctx.fillStyle = 'rgba(235,240,248,0.32)'; ctx.font = `900 ${3.6 * px}px "Roboto Condensed", sans-serif`; ctx.fillText('ЗАЛІЗНА', P(-15), P(39)); ctx.fillText('АРЕНА', P(14.5), P(39));
    // under the hatch
    ctx.strokeStyle = 'rgba(239,68,68,0.9)'; ctx.lineWidth = 0.45 * px; for (const R of [1.2, 2.8, 4.4]) { ctx.beginPath(); ctx.arc(c, c, R * px, 0, 6.29); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(235,240,248,0.45)'; ctx.lineWidth = 0.25 * px; ctx.strokeRect(P(-D.half), P(-D.half), D.half * 2 * px, D.half * 2 * px);
    ctx.fillStyle = 'rgba(235,240,248,0.85)';
    for (let id = 0; id < 6; id++) { const a = (90 + id * 60) * deg; ctx.save(); ctx.translate(P(Math.cos(a) * 46), P(Math.sin(a) * 46)); ctx.rotate(a + Math.PI / 2); ctx.fillRect(-1.6 * px, 2.6 * px, 3.2 * px, 0.35 * px); ctx.restore(); }
  });
}
function deckPaint(D) {
  return canvasTex(1024, 1024, (ctx, w) => {
    const px = w / (D.half * 2), c = w / 2, b = 0.7 * px, o = (D.hole + 0.9) * px;
    hazardStripes(ctx, c - o, c - o, o * 2, 0.9 * px, b); hazardStripes(ctx, c - o, c + o - 0.9 * px, o * 2, 0.9 * px, b); hazardStripes(ctx, c - o, c - o, 0.9 * px, o * 2, b); hazardStripes(ctx, c + o - 0.9 * px, c - o, 0.9 * px, o * 2, b);
    for (const [x, z0, z1] of [[0, -7.5, 18], [w - 0.7 * px, -18, 7.5]]) hazardStripes(ctx, x, c + (x ? -7.5 : z0) * px, 0.7 * px, (x ? 25.5 : z1 + 0) * px, b);
    ctx.fillStyle = 'rgba(238,243,250,0.85)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `900 ${6 * px}px "Roboto Condensed", sans-serif`;
    ctx.fillText('2', c - 11.6 * px, c + 12 * px); ctx.fillText('2', c + 11.6 * px, c - 11.2 * px);
    const rnd = mulberry32(9); ctx.lineWidth = 0.26 * px;
    for (let i = 0; i < 22; i++) { ctx.strokeStyle = `rgba(10,11,14,${0.15 + rnd() * 0.25})`; const x = rnd() * w, y = rnd() * w, R = (4 + rnd() * 12) * px, s = rnd() * 6.28; for (const d of [0, 1.6 * px]) { ctx.beginPath(); ctx.arc(x, y, R + d, s, s + 0.4 + rnd() * 0.7); ctx.stroke(); } }
    ctx.clearRect(c - D.hole * px, c - D.hole * px, D.hole * 2 * px, D.hole * 2 * px);
  });
}
function buildIronArena() {
  const C = ARENA, D = C.deck, W = C.wallR, side = 2 * W * Math.tan(Math.PI / 8), grp = new THREE.Group(); grp.position.set(C.cx, 0, C.cz); scene.add(grp);
  const std = (o) => new THREE.MeshStandardMaterial(o), box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const put = (g, m, x, y, z, ry, to) => { const q = new THREE.Mesh(g, m); q.position.set(x, y, z); q.rotation.y = ry || 0; q.castShadow = q.receiveShadow = true; (to || grp).add(q); return q; };
  const flat = (w, d, m, y, to) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); const q = new THREE.Mesh(g, m); q.position.y = y; q.receiveShadow = true; (to || grp).add(q); return q; };
  buildArenaTerrain(82);
  const before = new Set(scene.children), known = new Set(NIGHT_EMISSIVES.map(e => e.mat));
  // --- materials
  const asph = tilePaint(512, (u, v) => SURF_PAINT[1](u, v), 1.6);
  const asphMat = std({ map: asph.map, normalMap: asph.normal, roughness: 0.88, metalness: 0 });
  const tread = tilePaint(256, (u, v) => { // chequer plate: raised lozenges, alternating direction
    const x = u * 8, y = v * 8, odd = (Math.floor(x) + Math.floor(y)) & 1, a = x % 1 - 0.5, b = y % 1 - 0.5, p = odd ? a + b : a - b, q = odd ? a - b : a + b, k = smoothstep(0.17, 0.09, Math.abs(p)) * smoothstep(0.62, 0.45, Math.abs(q)), n = tileFbm(u, v, 5, 33), t = 92 + n * 30 + k * 34;
    return [t, t * 1.03, t * 1.1, k];
  }, 1.6);
  tread.map.repeat.set(0.5, 0.5); tread.normal.repeat.set(0.5, 0.5);
  const plate = canvasTex(512, 256, (ctx, w, h) => {
    const rnd = mulberry32(5); ctx.fillStyle = '#707b8b'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)'; ctx.fillRect(rnd() * w, rnd() * h, 40 + rnd() * 120, 1.5); }
    for (let i = 0; i < 26; i++) { const x = rnd() * w, y = 60 + rnd() * 60, l = 40 + rnd() * 120, g = ctx.createLinearGradient(0, y, 0, y + l); g.addColorStop(0, `rgba(120,62,28,${0.25 + rnd() * 0.35})`); g.addColorStop(1, 'rgba(120,62,28,0)'); ctx.fillStyle = g; ctx.fillRect(x, y, 3 + rnd() * 12, l); }
    for (let i = 0; i < 30; i++) { ctx.strokeStyle = `rgba(210,220,232,${0.2 + rnd() * 0.4})`; ctx.lineWidth = 1 + rnd() * 2; const x = rnd() * w, y = 120 + rnd() * 90; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 30 + rnd() * 120, y + (rnd() - 0.5) * 16); ctx.stroke(); }
    hazardStripes(ctx, 0, 0, w, 44, 32);
    ctx.fillStyle = 'rgba(20,24,32,0.8)'; ctx.fillRect(0, 44, w, 4); ctx.fillRect(0, 0, 5, h); ctx.fillRect(w - 5, 0, 5, h);
    for (const y of [66, h - 18]) for (let x = 22; x < w; x += 52) { ctx.fillStyle = '#3b4454'; ctx.beginPath(); ctx.arc(x, y + 1.5, 7, 0, 7); ctx.fill(); ctx.fillStyle = '#a9b5c6'; ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 7); ctx.fill(); }
  });
  const plateMat = std({ map: plate, roughness: 0.42, metalness: 0.55 }), beam = std({ color: 0x2c3442, roughness: 0.5, metalness: 0.6 }), pipe = std({ color: 0xf5b916, roughness: 0.45, metalness: 0.3 });
  // --- asphalt: tiled plate under everything, paint on top
  {
    const g = new THREE.CircleGeometry(79 / Math.cos(Math.PI / 8), 8, Math.PI / 8); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 7, p.getZ(i) / 7);
    const f = new THREE.Mesh(g, asphMat); f.receiveShadow = true; grp.add(f);
    const paint = flat(116, 116, std({ map: ironFloorPaint(), transparent: true, depthWrite: false, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0.012); paint.renderOrder = -2;
  }
  // --- steel walls: plates between posts, a pipe on top
  {
    const n = 8, len = side / n, plates = new THREE.InstancedMesh(box(len, 2.5, 0.35), [plateMat, plateMat, beam, beam, plateMat, plateMat], n * 8), posts = new THREE.InstancedMesh(box(0.5, 3.1, 0.7), beam, n * 8), o = new THREE.Object3D();
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4, nx = Math.cos(a), nz = Math.sin(a);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5 - n / 2) * len, e = (i - n / 2) * len; o.rotation.set(0, -a - Math.PI / 2, 0);
        o.position.set(nx * (W + 0.2) - nz * t, 1.25, nz * (W + 0.2) + nx * t); o.updateMatrix(); plates.setMatrixAt(k * n + i, o.matrix);
        o.position.set(nx * (W + 0.55) - nz * e, 1.55, nz * (W + 0.55) + nx * e); o.updateMatrix(); posts.setMatrixAt(k * n + i, o.matrix);
      }
      put(box(side + 0.5, 0.26, 0.26), pipe, nx * (W + 0.45), 3.05, nz * (W + 0.45), -a - Math.PI / 2);
    }
    for (const im of [plates, posts]) { im.castShadow = im.receiveShadow = true; im.frustumCulled = false; grp.add(im); }
  }
  // --- second floor. Its materials fade when the player drives underneath
  {
    const M = (o) => { const m = std({ transparent: true, ...o }); DECK_MATS.push(m); return m; };
    const top = M({ map: tread.map, normalMap: tread.normal, roughness: 0.45, metalness: 0.45 }), edge = M({ color: 0x343d4d, roughness: 0.5, metalness: 0.5 }), yellow = M({ color: 0xf5b916, roughness: 0.45, metalness: 0.3 });
    const deck = new THREE.Group(); grp.add(deck);
    const s = new THREE.Shape(); s.moveTo(-D.half, -D.half); s.lineTo(D.half, -D.half); s.lineTo(D.half, D.half); s.lineTo(-D.half, D.half);
    const q = new THREE.Path(); q.moveTo(-D.hole, -D.hole); q.lineTo(-D.hole, D.hole); q.lineTo(D.hole, D.hole); q.lineTo(D.hole, -D.hole); s.holes.push(q);
    const g = new THREE.ExtrudeGeometry(s, { depth: D.slab, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, D.h - D.slab, 0);
    const slab = put(g, [top, edge], 0, 0, 0, 0, deck); slab.renderOrder = -1;
    const paint = flat(D.half * 2, D.half * 2, M({ map: deckPaint(D), roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), D.h + 0.012, deck); paint.renderOrder = 0;
    for (const v of [-13, -6.2, 6.2, 13]) for (const [w, d, x, z] of [[36, 0.4, 0, v], [0.4, 36, v, 0]]) { if (Math.abs(v) < 5) continue; put(box(w, 0.45, d), edge, x, D.h - D.slab - 0.22, z, 0, deck).renderOrder = -1; }
    const parts = []; // railings
    for (const [ax, sd, a, b] of D.rails) {
      const l = b - a, m = (a + b) / 2, e = sd * (D.half - 0.12), add = (w, h, d, u, y) => { const r = ax === 'x' ? box(d, h, w) : box(w, h, d); r.translate(ax === 'x' ? e : u, D.h + y, ax === 'x' ? u : e); parts.push(r); };
      add(l, 0.16, 0.16, m, 1.0); add(l, 0.12, 0.12, m, 0.58); add(l, 0.24, 0.1, m, 0.14);
      const n = Math.max(2, Math.round(l / 2.2)); for (let i = 0; i <= n; i++) add(0.16, 1.05, 0.2, a + 0.1 + (l - 0.2) * i / n, 0.52);
    }
    put(mergeGeometries(parts), yellow, 0, 0, 0, 0, deck).renderOrder = -1;
    // pillars and lamps below
    const lamp = std({ color: 0xffffff, emissive: 0xffe2b0, emissiveIntensity: 0.5 }); NIGHT_EMISSIVES.push({ mat: lamp, day: 0.5, night: 4 });
    const foot = std({ map: canvasTex(128, 128, (ctx) => hazardStripes(ctx, 0, 0, 128, 128, 22)), roughness: 0.5, metalness: 0.2 });
    for (const p of D.pillars) { const x = p.x - C.cx, z = p.z - C.cz; put(box(0.8, D.h - D.slab, 0.8), beam, x, (D.h - D.slab) / 2, z); put(box(1.0, 1.1, 1.0), foot, x, 0.55, z); }
    for (const [x, z] of [[-9.6, 0], [9.6, 0], [0, -9.6], [0, 9.6]]) put(x ? box(0.3, 0.12, 7) : box(7, 0.12, 0.3), lamp, x, D.h - D.slab - 0.5, z).castShadow = false;
  }
  const way = std({ color: 0xaab4c4, map: plate, roughness: 0.6, metalness: 0.15, side: THREE.DoubleSide });
  buildRampMeshes(C.ramps.filter(r => !r.y), () => 0, way); buildRampMeshes(C.ramps.filter(r => r.y), () => D.h);
  // --- around: stands on the slanted sides, stacks of containers on the straight ones
  {
    const conc = std({ color: 0x737d8e, roughness: 0.85, side: THREE.DoubleSide }), crowdPos = [], cont = [], rnd = mulberry32(17);
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4, nx = Math.cos(a), nz = Math.sin(a), ry = -a - Math.PI / 2, at = (out, along) => [nx * out - nz * along, nz * out + nx * along];
      if (k % 2) for (let s = 0; s < 7; s++) {
        const out = W + 3 + s * 1.9, h = 2.4 + s * 0.95, w = side - 4 + s * 1.1, [x, z] = at(out, 0); put(box(w, h, 1.9), conc, x, h / 2, z, ry);
        for (let t = -w / 2 + 1; t < w / 2 - 0.6; t += 1.12) if (rnd() < 0.78) { const [cx, cz] = at(out, t); crowdPos.push([C.cx + cx, h + 0.45, C.cz + cz]); }
      } else for (let row = 0; row < 2; row++) for (let i = -3; i <= 3; i++) {
        if (row === 0 && i === 0) continue; // the gate
        const [x, z] = at(W + 5.5 + row * 3.4, i * 6.5 + (rnd() - 0.5) * 0.5), n = 1 + row + Math.floor(rnd() * 2);
        for (let y = 0; y < n; y++) cont.push([x, 1.3 + y * 2.62, z, ry + (rnd() - 0.5) * 0.05, y === n - 1]);
      }
    }
    const cim = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.28, 0.5, 2, 6), std({ roughness: 0.8 }), crowdPos.length), o = new THREE.Object3D(), pal = [0xef4444, 0x3b82f6, 0xfacc15, 0x22c55e, 0xf97316, 0xffffff, 0x111827, 0xa855f7];
    crowdPos.forEach((c, i) => { o.position.set(c[0], c[1], c[2]); o.updateMatrix(); cim.setMatrixAt(i, o.matrix); cim.setColorAt(i, new THREE.Color(pal[Math.floor(rnd() * pal.length)])); });
    cim.frustumCulled = false; scene.add(cim); crowds.push({ mesh: cim, base: crowdPos });
    const ribs = canvasTex(256, 64, (ctx, w, h) => { for (let x = 0; x < w; x++) { const v = 205 + Math.sin(x / w * Math.PI * 2 * 20) * 45; ctx.fillStyle = `rgb(${v},${v},${v})`; ctx.fillRect(x, 0, 1, h); } });
    const im = new THREE.InstancedMesh(box(6.1, 2.6, 2.5), std({ map: ribs, roughness: 0.6, metalness: 0.2 }), cont.length), caps = new THREE.InstancedMesh(box(6.0, 0.22, 2.4), std({ color: 0xf2f6fb, roughness: 0.85 }), cont.length), cols = [0xb4402e, 0x2d5f9a, 0x3b7a57, 0xc98a1b, 0x59636f, 0x8c3b2a];
    cont.forEach((c, i) => { o.position.set(c[0], c[1], c[2]); o.rotation.set(0, c[3], 0); o.scale.setScalar(1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, new THREE.Color(cols[Math.floor(rnd() * cols.length)])); o.position.y += 1.38; if (!c[4]) o.scale.setScalar(0); o.updateMatrix(); caps.setMatrixAt(i, o.matrix); });
    for (const m of [im, caps]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; grp.add(m); }
    // advertising along the front of the stands
    for (const k of [5, 7, 1, 3]) {
      const a = k * Math.PI / 4, tex = canvasTex(1536, 72, (ctx, w, h) => { ctx.fillStyle = '#10151e'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.font = '900 42px "Roboto Condensed", sans-serif'; for (let i = 0; i < 3; i++) { const id = (k + i * 2) % 9; drawSponsor(ctx, id, i * w / 3 + 24, 4, 64); ctx.fillText(SPONSORS[id][0], i * w / 3 + 100, h / 2 + 3, w / 3 - 120); } });
      const m = std({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.15, roughness: 0.6 }); NIGHT_EMISSIVES.push({ mat: m, day: 0.15, night: 0.8 });
      put(new THREE.PlaneGeometry(side - 5, 1.75), m, Math.cos(a) * (W + 2), 4.0, Math.sin(a) * (W + 2), -a - Math.PI / 2).castShadow = false;
    }
    // the name over the north gate
    const tex = canvasTex(1024, 192, (ctx, w, h) => { ctx.fillStyle = '#12161f'; ctx.fillRect(0, 0, w, h); hazardStripes(ctx, 0, 0, w, 22, 20); hazardStripes(ctx, 0, h - 22, w, 22, 20); ctx.fillStyle = '#fff'; ctx.font = '900 118px "Roboto Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('ЗАЛІЗНА АРЕНА', w / 2, h / 2 + 6); });
    const sm = std({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25, roughness: 0.5 }); NIGHT_EMISSIVES.push({ mat: sm, day: 0.25, night: 0.9 });
    put(box(24, 4.5, 0.6), [beam, beam, beam, beam, sm, beam], 0, 9.5, -W - 4); for (const x of [-10, 10]) put(box(0.8, 9, 0.8), beam, x, 4.5, -W - 4.4);
  }
  // floodlights: at night the arena's own materials glow a little instead of paying for more lamps
  for (const e of NIGHT_EMISSIVES) known.add(e.mat);
  for (const c of [grp, ...scene.children.filter(c => !before.has(c))]) c.traverse(o => { for (const m of [].concat(o.material || [])) if (m.isMeshStandardMaterial && !known.has(m)) {
    known.add(m); if (m.map) { m.emissive.setHex(0xffffff); m.emissiveMap = m.map; } else m.emissive.copy(m.color); m.emissiveIntensity = 0; NIGHT_EMISSIVES.push({ mat: m, day: 0, night: o.isInstancedMesh ? 0.1 : 0.26 });
  } });
  buildArenaLights(W + 19, 0.1);
  buildArenaForest(100);
}
// per frame: torches on the corners of the wall, the deck turns to glass over the player's car
let torchTimer = 0;
function updateIronArena(dt, car) {
  const A = ARENA, D = A.deck; if (!D || MODE !== 'arena') return;
  torchTimer += dt;
  if (torchTimer > 0.05) { torchTimer = 0; const R = (A.wallR + 0.5) / Math.cos(Math.PI / 8); for (let k = 0; k < 8; k++) if (Math.random() < 0.7) { const a = (k + 0.5) * Math.PI / 4; emitFire(A.cx + Math.cos(a) * R, 3.0, A.cz + Math.sin(a) * R, 1.5); } }
  const p = car.model.root.position, c = camera.position; let hide = false;
  if (!onUpperFloor(p.y)) {
    const t = c.y > D.h ? clamp((D.h - p.y) / Math.max(0.1, c.y - p.y), 0, 1) : 0, x = lerp(p.x, c.x, t) - A.cx, z = lerp(p.z, c.z, t) - A.cz;
    hide = c.y > D.h && Math.abs(x) < D.half + 1.5 && Math.abs(z) < D.half + 1.5;
  }
  const want = hide ? 0.2 : 1; if (Math.abs(deckShade - want) < 0.004 && deckShade === want) return;
  deckShade = Math.abs(deckShade - want) < 0.01 ? want : lerp(deckShade, want, 1 - Math.exp(-9 * dt));
  for (const m of DECK_MATS) { m.opacity = deckShade; m.depthWrite = deckShade > 0.95 && !m.polygonOffset; }
}
