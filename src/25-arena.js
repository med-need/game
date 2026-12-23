// =====================================================================
//  ARENAS: what both share, and «Зимова арена», the open snow bowl. The steel one is in 26-arena-iron.js
// =====================================================================
// flatR, rimH: where the floor starts to rise and how high; wallR: distance to the wall; outR: the shrinking zone starts here, beyond every corner
const ARENAS = {
  snow: {
    id: 'snow', name: 'Зимова', cx: 72, cz: 2, flatR: 44, wallR: 60, outR: 63, rimH: 3.2, iceR: 12.5, stormMin: 19, hard: 1,
    zone: { a: 0xd1e6ff, b: 0xffffff, label: 'Буря ', warn: 'Хуртовина! Назад до центру', toast: 'Хуртовина! Тримайтеся центру', feed: 'Хуртовина звужує арену' }
  }
};
let ARENA = ARENAS.snow; // the current one
const deg = Math.PI / 180;

// four ramps on a ring, pointing counter-clockwise along the ring
ARENAS.snow.ramps = [0, 90, 180, 270].map((a, i) => {
  const ang = (a + 20) * deg, R = 31;
  const x = ARENA.cx + Math.cos(ang) * R, z = ARENA.cz + Math.sin(ang) * R;
  const fx = -Math.sin(ang), fz = Math.cos(ang); // CCW tangent
  const yaw = Math.atan2(fx, fz);
  return { arena: true, id: i, x, z, y: 0, len: 11.0, wid: 7.2, h: 2.4, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw), trackIdx: 0, lat: 0 };
});
// soft snow drifts: humps of deep snow between the ramps
ARENAS.snow.drifts = [65, 155, 245, 335].map((a, i) => ({ x: ARENA.cx + Math.cos(a * deg) * 25, z: ARENA.cz + Math.sin(a * deg) * 25, rad: 6.0 + (i % 2) * 1.2, h: 0.85 }));

function arenaDriftH(x, z) {
  let h = 0;
  for (const d of ARENA.drifts) {
    const dx = x - d.x, dz = z - d.z, q = (dx * dx + dz * dz) / (d.rad * d.rad);
    if (q < 4) h += d.h * Math.exp(-q * 1.6);
  }
  return h;
}
function arenaFloorH(x, z) {
  const dx = x - ARENA.cx, dz = z - ARENA.cz, r = Math.hypot(dx, dz);
  let h = 0;
  if (r > ARENA.flatR) { const t = Math.min(1.15, (r - ARENA.flatR) / (ARENA.wallR - ARENA.flatR)); h = ARENA.rimH * t * t; }
  return h + arenaDriftH(x, z);
}
// metres past the wall (minus = inside) and the direction back in; an octagon has flat sides, a bowl is round
const _edge = { d: 0, nx: 0, nz: 0 };
function arenaEdge(x, z) {
  const dx = x - ARENA.cx, dz = z - ARENA.cz, e = _edge;
  if (ARENA.city) { const a = Math.abs(dx), b = Math.abs(dz); e.d = Math.max(a, b) - ARENA.wallR; e.nx = a > b ? -Math.sign(dx) : 0; e.nz = a > b ? 0 : -Math.sign(dz); return e; }
  if (!ARENA.octagon) { const r = Math.hypot(dx, dz) || 1; e.d = r - ARENA.wallR; e.nx = -dx / r; e.nz = -dz / r; return e; }
  const a = Math.abs(dx), b = Math.abs(dz), c = (a + b) * Math.SQRT1_2, sx = Math.sign(dx) || 1, sz = Math.sign(dz) || 1, m = Math.max(a, b, c);
  e.d = m - ARENA.wallR; if (m === c) { e.nx = -sx * Math.SQRT1_2; e.nz = -sz * Math.SQRT1_2; } else if (m === a) { e.nx = -sx; e.nz = 0; } else { e.nx = 0; e.nz = -sz; }
  return e;
}
function arenaGround(x, z, o, y) {
  if (window.__zrFlat) { o.h = 0; o.surf = window.__zrFlat - 1; o.rampIdx = -1; o.lateral = 0; o.s = 0; o.idx = 0; return o; } // physics test bench
  if (ARENA.deck) return ironGround(x, z, o, y);
  if (ARENA.city) return cityGround(x, z, o);
  const dx = x - ARENA.cx, dz = z - ARENA.cz, r = Math.hypot(dx, dz);
  let h = arenaFloorH(x, z);
  o.surf = 0; o.rampIdx = -1; o.lateral = 0; o.s = 0; o.idx = 0;
  if (r < ARENA.iceR) o.surf = 1;
  else if (arenaDriftH(x, z) > 0.22 || r > ARENA.flatR + 5) o.surf = 2;
  for (let i = 0; i < ARENA.ramps.length; i++) {
    const rp = ARENA.ramps[i];
    if (Math.abs(x - rp.x) > 9 || Math.abs(z - rp.z) > 9) continue;
    const [lx, lz] = rampLocal(rp, x, z);
    if (Math.abs(lx) <= rp.wid * 0.5 && Math.abs(lz) <= rp.len * 0.5) { h = rampProfile(rp, lz); o.surf = 3; o.rampIdx = i; break; }
  }
  o.h = h;
  return o;
}
function activeRamps() { return MODE === 'arena' ? ARENA.ramps : RAMPS; }
function arenaSpawn(id) {
  if (ARENA.spawns) { const s = ARENA.spawns[id % ARENA.spawns.length]; return { x: ARENA.cx + s[0], z: ARENA.cz + s[1], yaw: s[2] * deg }; }
  const a = (90 + id * 60) * deg, R = ARENA.spawnR || 37;
  const x = ARENA.cx + Math.cos(a) * R, z = ARENA.cz + Math.sin(a) * R;
  return { x, z, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) };
}
function arenaDuration() { return ({ 2: 120, 3: 180, 5: 300 })[SETTINGS.laps] || 180; }
function stormRadius(t) {
  const d = arenaDuration(), t0 = d * 0.25, t1 = d * 0.82;
  const k = clamp((t - t0) / (t1 - t0), 0, 1);
  return lerp(ARENA.outR, ARENA.stormMin, k);
}
const stormOn = () => STATE.stormR < ARENA.outR - 0.1;

// ---------------------------------------------------------------------
//  visuals
// ---------------------------------------------------------------------
const crowds = [];       // shared with the race grandstand (animateCrowd)
const raceGroup = new THREE.Group(), arenaGroup = new THREE.Group();
function captureInto(group, fn) {
  const before = new Set(scene.children);
  fn();
  for (const c of scene.children.slice()) if (!before.has(c)) group.add(c);
  scene.add(group);
}
for (const id in ARENAS) ARENAS[id].group = new THREE.Group();
let stormWall = null, stormMat = null, stormFloor = null, stormFloorMat = null;
// make an arena current; its scenery is built the first time it is chosen
function useArena(id) {
  const A = ARENA = ARENAS[id] || ARENAS.snow;
  if (!stormWall) captureInto(arenaGroup, buildStorm);
  if (A.city) cityPrepare();
  if (!A.built) { A.built = true; captureInto(A.group, A.city ? buildCity : A.deck ? buildIronArena : buildArena); arenaGroup.add(A.group); setNightProps(currentTod.night); }
  stormMat.uniforms.colA.value.setHex(A.zone.a, THREE.LinearSRGBColorSpace); stormMat.uniforms.colB.value.setHex(A.zone.b, THREE.LinearSRGBColorSpace);
  Object.assign(stormFloorMat.uniforms.bowl.value, { x: A.flatR, y: A.wallR, z: A.rimH, w: A.octagon ? 1 : A.city ? 2 : 0 });
}

function createArenaFloorTexture() {
  return canvasTex(2048, 2048, (ctx, w, h) => {
    const R = ARENA.wallR + 0.5, px = w / (2 * R), c = w / 2;
    ctx.fillStyle = '#e9eef4'; ctx.fillRect(0, 0, w, h);
    const rnd = mulberry32(77);
    // packed snow mottling + grooming arcs
    for (let i = 0; i < 2600; i++) { const x = rnd() * w, y = rnd() * h, s = 6 + rnd() * 26; ctx.fillStyle = `rgba(${150 + rnd() * 40},${170 + rnd() * 30},${195 + rnd() * 30},${0.05 + rnd() * 0.06})`; ctx.beginPath(); ctx.ellipse(x, y, s, s * (0.4 + rnd()), rnd() * 3, 0, 6.28); ctx.fill(); }
    ctx.lineWidth = 3;
    for (let r = 4; r < R; r += 2.2) { ctx.strokeStyle = `rgba(120,140,170,${0.04 + rnd() * 0.04})`; ctx.beginPath(); ctx.arc(c, c, r * px, 0, 6.28); ctx.stroke(); }
    const ring = (r, col, wid, dash) => { ctx.strokeStyle = col; ctx.lineWidth = wid * px; ctx.setLineDash(dash ? dash.map(v => v * px) : []); ctx.beginPath(); ctx.arc(c, c, r * px, 0, 6.28); ctx.stroke(); ctx.setLineDash([]); };
    ring(ARENA.iceR + 1.0, 'rgba(220,38,38,0.75)', 0.45);
    ring(ARENA.iceR + 1.8, 'rgba(37,99,235,0.6)', 0.25);
    ring(22, 'rgba(37,99,235,0.45)', 0.3, [3, 2]);
    ring(ARENA.flatR, 'rgba(220,38,38,0.7)', 0.5);
    ring(ARENA.flatR + 0.9, 'rgba(250,250,250,0.9)', 0.3);
    // spoke lines between the drifts
    ctx.strokeStyle = 'rgba(37,99,235,0.35)'; ctx.lineWidth = 0.35 * px;
    for (let k = 0; k < 8; k++) { const a = k * 45 * deg; ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * (ARENA.iceR + 2.5) * px, c + Math.sin(a) * (ARENA.iceR + 2.5) * px); ctx.lineTo(c + Math.cos(a) * (ARENA.flatR - 1) * px, c + Math.sin(a) * (ARENA.flatR - 1) * px); ctx.stroke(); }
    // spawn marks
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let id = 0; id < 6; id++) { const s = arenaSpawn(id); const x = c + (s.x - ARENA.cx) * px, y = c + (s.z - ARENA.cz) * px; ctx.save(); ctx.translate(x, y); ctx.rotate(-s.yaw + Math.PI); ctx.fillRect(-1.6 * px, -0.2 * px, 3.2 * px, 0.4 * px); ctx.restore(); }
    // names painted on the floor
    ctx.font = `900 ${Math.round(3.4 * px)}px "Roboto Condensed", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const [a, txt] of [[90, 'ЗИМОВА АРЕНА'], [270, 'ЗИМОВЕ РАЛІ 3D']]) {
      const x = c + Math.cos(a * deg) * 37 * px, y = c + Math.sin(a * deg) * 37 * px;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a === 90 ? 0 : Math.PI); ctx.fillStyle = 'rgba(14,30,60,0.22)'; ctx.fillText(txt, 0, 0); ctx.restore();
    }
  });
}

function buildArena() {
  const C = ARENA, R = C.wallR;
  buildArenaTerrain(R + 1);
  // --- arena floor (radial grid so the bowl and drifts are smooth)
  {
    const rings = []; for (let r = 0; r < C.flatR - 6; r += 1.6) rings.push(r); for (let r = C.flatR - 6; r <= R + 0.6; r += 0.8) rings.push(Math.min(r, R + 0.6));
    const SEG = 160, pos = [], uv = [], col = [], idx = [];
    rings.forEach((r, ri) => {
      for (let k = 0; k <= SEG; k++) {
        const a = k / SEG * Math.PI * 2, x = C.cx + Math.cos(a) * r, z = C.cz + Math.sin(a) * r;
        pos.push(x, arenaFloorH(x, z) + 0.02, z);
        uv.push(0.5 + (x - C.cx) / (2 * (R + 0.5)), 0.5 - (z - C.cz) / (2 * (R + 0.5)));
        const fresh = clamp(arenaDriftH(x, z) * 1.6 + smoothstep(C.flatR + 1, C.flatR + 8, r), 0, 1);
        const v = lerp(0.9, 1.0, fresh); col.push(v * 0.985, v * 0.99, v);
        if (ri > 0 && k < SEG) { const a0 = (ri - 1) * (SEG + 1) + k, b0 = a0 + 1, c0 = ri * (SEG + 1) + k, d0 = c0 + 1; idx.push(a0, c0, b0, b0, c0, d0); }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    // keep normals pointing up (winding safety)
    const nrm = g.attributes.normal; for (let i = 0; i < nrm.count; i++) if (nrm.getY(i) < 0) nrm.setXYZ(i, -nrm.getX(i), -nrm.getY(i), -nrm.getZ(i));
    const detail = ROAD_TEX.normal.clone(); detail.repeat.set(16, 16); detail.wrapS = detail.wrapT = THREE.RepeatWrapping; detail.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ map: createArenaFloorTexture(), vertexColors: true, normalMap: detail, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.9, metalness: 0 });
    const floor = new THREE.Mesh(g, mat); floor.receiveShadow = true; scene.add(floor);
  }
  // --- ice rink
  {
    const g = new THREE.CircleGeometry(C.iceR * 1.08, 64); g.rotateX(-Math.PI / 2);
    const tex = createIceTexture(321);
    const m = new THREE.MeshPhysicalMaterial({ map: tex, transparent: true, roughness: 0.05, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const ice = new THREE.Mesh(g, m); ice.position.set(C.cx, 0.05, C.cz); ice.receiveShadow = true; ice.renderOrder = 1; scene.add(ice);
  }
  // --- wall: red/white barrier blocks + banner band + top rail
  {
    const N = 190, blk = new THREE.BoxGeometry(0.8, 1.05, 2 * Math.PI * (R + 0.5) / N * 0.95);
    const im = new THREE.InstancedMesh(blk, new THREE.MeshStandardMaterial({ roughness: 0.45 }), N);
    const o = new THREE.Object3D(), cRed = new THREE.Color(0xd9262b), cWhite = new THREE.Color(0xf4f6f8);
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2, x = C.cx + Math.cos(a) * (R + 0.5), z = C.cz + Math.sin(a) * (R + 0.5);
      o.position.set(x, arenaFloorH(x, z) + 0.45, z); o.rotation.set(0, -a, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, i % 2 ? cRed : cWhite);
    }
    im.castShadow = true; im.receiveShadow = true; scene.add(im);
    const banner = canvasTex(4096, 128, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0f1b33'); g.addColorStop(1, '#16274a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#ff6b2c'; ctx.fillRect(0, 0, w, 8); ctx.fillRect(0, h - 8, w, 8);
      ctx.font = '900 56px "Roboto Condensed", sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      const items = ['ЗИМОВА АРЕНА', 0, 7, 'КРИЖАНИЙ ТАРАН', 8, 4]; // numbers are sponsors
      items.forEach((it, k) => {
        const x = (k + 0.5) * w / 6, ad = SPONSORS[it]; ctx.fillStyle = ad ? '#7dd3fc' : '#ffffff';
        if (!ad) { ctx.fillText(it, x, h / 2 + 2); return; }
        const tw = ctx.measureText(ad[0]).width; ctx.fillText(ad[0], x + 52, h / 2 + 2); drawSponsor(ctx, it, x - tw / 2 - 52, 14, 100);
      });
    });
    banner.wrapS = THREE.RepeatWrapping; banner.repeat.set(-4, 1); // seen from inside: mirror back
    const bm = new THREE.MeshStandardMaterial({ map: banner, emissive: 0xffffff, emissiveMap: banner, emissiveIntensity: 0.12, roughness: 0.6, side: THREE.BackSide });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(R + 1.05, R + 1.05, 1.6, 160, 1, true), bm);
    band.position.set(C.cx, C.rimH + 1.15 + 0.6, C.cz); scene.add(band);
    NIGHT_EMISSIVES.push({ mat: bm, day: 0.12, night: 0.7 });
    const rail = new THREE.Mesh(new THREE.TorusGeometry(R + 1.05, 0.12, 6, 180), new THREE.MeshStandardMaterial({ color: 0x9aa6b8, metalness: 0.8, roughness: 0.3 }));
    rail.rotation.x = Math.PI / 2; rail.position.set(C.cx, C.rimH + 2.75, C.cz); scene.add(rail);
  }
  // --- stands (4 arcs with entrance gaps) + crowd
  {
    const conc = new THREE.MeshStandardMaterial({ color: 0x8b95a8, roughness: 0.85 });
    const seatCols = [0x1d4ed8, 0xdc2626, 0x1d4ed8, 0xf8fafc];
    const crowdPos = [];
    const r0 = R + 1.6, base = C.rimH + 0.2;
    for (let q = 0; q < 4; q++) {
      const th0 = q * Math.PI / 2 + 0.12, thL = Math.PI / 2 - 0.24;
      const seatMat = new THREE.MeshStandardMaterial({ color: seatCols[q], roughness: 0.7 });
      for (let s = 0; s < 7; s++) {
        const ri = r0 + s * 2.0, ro = ri + 2.0, top = base + 0.9 + s * 0.9;
        const ring = new THREE.Mesh(new THREE.RingGeometry(ri, ro, 48, 1, th0, thL), s % 2 ? conc : seatMat);
        ring.rotation.x = -Math.PI / 2; ring.position.set(C.cx, top, C.cz); ring.receiveShadow = true;
        // RingGeometry angles run counter-clockwise in XY; after rotation the z axis flips — mirror to match world angles
        ring.scale.set(1, -1, 1); scene.add(ring);
        const riser = new THREE.Mesh(new THREE.CylinderGeometry(ri, ri, 0.9, 48, 1, true, Math.PI / 2 - th0 - thL, thL), conc);
        riser.position.set(C.cx, top - 0.45, C.cz); riser.material.side = THREE.DoubleSide; riser.castShadow = true; scene.add(riser);
        const n = Math.floor(thL * (ri + 1) / 1.15);
        for (let k = 0; k < n; k++) if (Math.random() < 0.72) {
          const a = th0 + (k + 0.5) / n * thL, rr = ri + 1.0 + (Math.random() - 0.5) * 0.4;
          crowdPos.push([C.cx + Math.cos(a) * rr, top + 0.45, C.cz + Math.sin(a) * rr]);
        }
      }
      // back wall
      const back = new THREE.Mesh(new THREE.CylinderGeometry(r0 + 14.2, r0 + 14.2, 4.5, 48, 1, true, Math.PI / 2 - th0 - thL, thL), conc);
      back.material = conc.clone(); back.material.side = THREE.DoubleSide; back.position.set(C.cx, base + 7.2, C.cz); back.castShadow = true; scene.add(back);
    }
    const cim = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.28, 0.5, 2, 6), new THREE.MeshStandardMaterial({ roughness: 0.8 }), crowdPos.length);
    const o = new THREE.Object3D(), pal = [0xef4444, 0x3b82f6, 0xfacc15, 0x22c55e, 0xf97316, 0xffffff, 0x111827, 0xa855f7];
    crowdPos.forEach((c, k) => { o.position.set(c[0], c[1], c[2]); o.updateMatrix(); cim.setMatrixAt(k, o.matrix); cim.setColorAt(k, new THREE.Color(pal[k % pal.length])); });
    scene.add(cim); crowds.push({ mesh: cim, base: crowdPos });
  }
  buildArenaLights(R + 19);
  // --- entrance arches in the gaps
  {
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1b2438, roughness: 0.45, metalness: 0.6 });
    const sign = canvasTex(1024, 128, (ctx, w, h) => { ctx.fillStyle = '#0b1220'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#ff6b2c'; ctx.fillRect(0, 0, w, 10); ctx.fillRect(0, h - 10, w, 10); ctx.fillStyle = '#fff'; ctx.font = '900 58px "Roboto Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('ЗИМОВА АРЕНА', w / 2, h / 2 + 3); });
    const sm = new THREE.MeshStandardMaterial({ map: sign, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.2, roughness: 0.5 });
    NIGHT_EMISSIVES.push({ mat: sm, day: 0.2, night: 0.8 });
    for (let q = 0; q < 4; q++) {
      const a = q * Math.PI / 2, rr = R + 8;
      const g = new THREE.Group(); g.position.set(C.cx + Math.cos(a) * rr, C.rimH, C.cz + Math.sin(a) * rr); g.rotation.y = -a + Math.PI / 2;
      for (const px of [-4.6, 4.6]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, 8, 0.8), darkMetal); p.position.set(px, 4, 0); p.castShadow = true; g.add(p); }
      const b = new THREE.Mesh(new THREE.BoxGeometry(10.4, 1.7, 0.5), [darkMetal, darkMetal, darkMetal, darkMetal, sm, sm]); b.position.set(0, 7.6, 0); b.castShadow = true; g.add(b);
      scene.add(g);
    }
  }
  // --- ramps
  buildRampMeshes(C.ramps, () => 0);
  buildArenaForest(96);
}
// outer terrain (stands sit on it), hills beyond
function buildArenaTerrain(inner) {
  const C = ARENA;
  {
    const SIZE = 1300, SEG = 170;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + C.cx, z = pos.getZ(i) + C.cz, r = Math.hypot(x - C.cx, z - C.cz);
      let h;
      if (r < inner) h = arenaFloorH(x, z) - 0.4;
      else { const hills = (fbm(x * 0.006, z * 0.006, 4) - 0.45) * 30 + (fbm(x * 0.02 + 7, z * 0.02 - 3, 3) - 0.5) * 5; h = lerp(C.rimH + 0.2, Math.max(C.rimH - 1, hills + 4), smoothstep(85, 190, r)); }
      pos.setXYZ(i, x, h, z);
      const shade = 0.94 + vnoise(x * 0.05, z * 0.05) * 0.06;
      colors[i * 3] = shade * 0.97; colors[i * 3 + 1] = shade * 0.985; colors[i * 3 + 2] = shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3)); geo.computeVertexNormals();
    const m = snowMat.clone(); m.vertexColors = true;
    const mesh = new THREE.Mesh(geo, m); mesh.receiveShadow = true; scene.add(mesh);
  }
}
function buildArenaLights(dist, pool0) { // pool0: strength of the light spots on the ground
  const C = ARENA;
  // --- light towers + night light pools
  {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a3550, roughness: 0.5, metalness: 0.6 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d0, emissiveIntensity: 0.2 });
    NIGHT_EMISSIVES.push({ mat: headMat, day: 0.2, night: 6.0 });
    const poolMat = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffd9a0, transparent: true, opacity: pool0 || 0.5, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    for (let k = 0; k < 8; k++) {
      const a = (k * 45 + 22.5) * deg, rr = dist;
      const x = C.cx + Math.cos(a) * rr, z = C.cz + Math.sin(a) * rr, y = C.rimH;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 24, 8), poleMat); pole.position.set(x, y + 12, z); pole.castShadow = true; scene.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.6, 0.8), headMat); head.position.set(x, y + 24, z); head.lookAt(C.cx, 0, C.cz); scene.add(head);
      const px = C.cx + Math.cos(a) * 30, pz = C.cz + Math.sin(a) * 30;
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), poolMat); pool.rotation.x = -Math.PI / 2; pool.position.set(px, arenaFloorH(px, pz) + 0.08, pz); pool.renderOrder = 2;
      scene.add(pool); lightPools.push(pool);
    }
  }
}
function buildArenaForest(from) {
  const C = ARENA;
  // --- forest around
  {
    const r = mulberry32(23), spots = [[], []];
    for (let i = 0; i < 1100; i++) {
      const a = r() * Math.PI * 2, rad = from + Math.sqrt(r()) * 380;
      const x = C.cx + Math.cos(a) * rad, z = C.cz + Math.sin(a) * rad;
      const hills = (fbm(x * 0.006, z * 0.006, 4) - 0.45) * 30 + (fbm(x * 0.02 + 7, z * 0.02 - 3, 3) - 0.5) * 5;
      const y = lerp(C.rimH + 0.2, Math.max(C.rimH - 1, hills + 4), smoothstep(85, 190, rad));
      spots[r() < 0.5 ? 0 : 1].push({ x, z, y, s: 0.8 + r() * 1.0, rot: r() * 6.28 });
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), o = new THREE.Object3D();
    [0, 1].forEach(v => {
      const im = new THREE.InstancedMesh(makePineGeometry(v), mat, spots[v].length);
      spots[v].forEach((t, i) => { o.position.set(t.x, t.y - 0.2, t.z); o.rotation.set(0, t.rot, 0); o.scale.setScalar(t.s); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
      im.castShadow = true; im.receiveShadow = true; scene.add(im); treeMesh.push(im);
    });
  }
}
// the zone that shrinks: a wall of snow or fire and a haze on the floor outside the safe circle
function buildStorm() {
  const C = ARENA;
  // --- blizzard wall (shrinking safe zone)
  {
    stormMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, power: { value: 0 }, night: { value: 0 }, colA: { value: new THREE.Color() }, colB: { value: new THREE.Color() } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform float time,power,night; uniform vec3 colA,colB; varying vec2 vUv; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ float a=atan(vW.z-${ARENA.cz.toFixed(1)},vW.x-${ARENA.cx.toFixed(1)});
          vec2 p=vec2(a*18.0+time*1.7, vUv.y*5.0-time*0.9);
          float s=n(p)*0.6+n(p*2.3+time*0.5)*0.4;
          float alpha=(1.0-vUv.y)*(0.35+0.65*s)*power*0.75;
          vec3 col=mix(colA, colB, s)*mix(1.0, 0.72, night);
          gl_FragColor=vec4(col, alpha);
#include <colorspace_fragment>
        }`
    });
    stormWall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 16, 128, 1, true), stormMat);
    stormWall.position.set(C.cx, 6, C.cz); stormWall.renderOrder = 3; scene.add(stormWall);
    // blizzard haze lying on the floor outside the safe circle (conforms to the bowl in the vertex shader)
    stormFloorMat = new THREE.ShaderMaterial({
      uniforms: { time: stormMat.uniforms.time, power: { value: 0 }, radius: { value: 60 }, night: stormMat.uniforms.night, colA: stormMat.uniforms.colA, colB: stormMat.uniforms.colB, bowl: { value: new THREE.Vector4() } }, transparent: true, depthWrite: false, fog: false,
      vertexShader: `uniform vec4 bowl; varying vec2 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.0);
          float rr=length(w.xz-vec2(${C.cx.toFixed(1)},${C.cz.toFixed(1)})); float t=clamp((rr-bowl.x)/(bowl.y-bowl.x),0.0,1.15);
          w.y=bowl.z*t*t+0.45; vW=w.xz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform float time,power,radius,night; uniform vec3 colA,colB; uniform vec4 bowl; varying vec2 vW;
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec2 d=vW-vec2(${C.cx.toFixed(1)},${C.cz.toFixed(1)}); float rr=length(d); vec2 q=abs(d); if((bowl.w>1.5 ? max(q.x,q.y) : bowl.w>0.5 ? max(max(q.x,q.y),(q.x+q.y)*0.70711) : rr)>bowl.y+(bowl.w>0.5?-0.1:0.6)) discard;
          float a=atan(d.y,d.x); vec2 p=vec2(a*9.0+time*0.8, rr*0.25-time*0.6);
          float s=n(p)*0.55+n(p*2.7-time*0.4)*0.45;
          float edge=smoothstep(0.0,1.2,rr-radius)*(1.0-smoothstep(1.2,2.4,rr-radius));
          float body=smoothstep(0.0,5.0,rr-radius);
          float alpha=(body*(0.38+0.34*s)+edge*0.6)*power;
          vec3 col=mix(colA,colB,s)*mix(1.0,0.75,night);
          col=mix(col,vec3(1.0,0.35,0.3),edge*0.6);
          gl_FragColor=vec4(col,alpha);
#include <colorspace_fragment>
        }`
    });
    stormFloor = new THREE.Mesh(new THREE.RingGeometry(1, 3.6, 128, 6), stormFloorMat);
    stormFloor.rotation.x = -Math.PI / 2; stormFloor.position.set(C.cx, 0, C.cz); stormFloor.renderOrder = 3; stormFloor.frustumCulled = false; scene.add(stormFloor);
    setStormVisual(C.outR, 0);
  }
}
function setStormVisual(r, power) {
  if (!stormWall) return;
  stormWall.scale.set(r, 1, r);
  stormWall.visible = power > 0.01; stormMat.uniforms.power.value = power;
  stormFloor.scale.set(r * 0.98, r * 0.98, 1); stormFloor.visible = power > 0.01;
  stormFloorMat.uniforms.power.value = power; stormFloorMat.uniforms.radius.value = r;
}
