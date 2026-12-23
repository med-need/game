// =====================================================================
//  «ЦЕНТР НОВОВОЛИНСЬКА»: how it looks. Everything is merged into a handful of meshes
// =====================================================================
// Houses and trees between the camera and the player's car dissolve in a circle around it
const HOLE = { car: { value: new THREE.Vector3() }, size: { value: 0 } };
function seeThrough(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.holeCar = HOLE.car; sh.uniforms.holeSize = HOLE.size;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHole;').replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 hp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        hp = instanceMatrix * hp;
      #endif
        vHole = (modelMatrix * hp).xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 holeCar; uniform float holeSize; varying vec3 vHole;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (holeSize > 0.02 && vHole.y > 0.5) {
        vec3 ab = holeCar - cameraPosition; float t = dot(vHole - cameraPosition, ab) / dot(ab, ab);
        if (t > 0.0 && t < 0.985) {
          float d = length(vHole - cameraPosition - ab * t) / (t * holeSize * 12.0), k = 1.0 - smoothstep(0.62, 1.0, d);
          vec2 g = mod(floor(gl_FragCoord.xy), 4.0), h = mod(g, 2.0), q = floor(g * 0.5);
          float b = (mod(h.x * 2.0 + h.y * 3.0, 4.0) * 4.0 + mod(q.x * 2.0 + q.y * 3.0, 4.0) + 0.5) / 16.0;
          if (k * 0.97 > b) discard;
        }
      }`);
  };
  return mat;
}
class QuadMesh { // collects coloured quads and triangles into one geometry
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  tri(a, b, c, ua, ub, uc, col) {
    const x1 = b[0] - a[0], y1 = b[1] - a[1], z1 = b[2] - a[2], x2 = c[0] - a[0], y2 = c[1] - a[1], z2 = c[2] - a[2]; let nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.p.push(...a, ...b, ...c); this.u.push(...ua, ...ub, ...uc); for (let i = 0; i < 3; i++) { this.n.push(nx, ny, nz); this.c.push(col.r, col.g, col.b); }
  }
  quad(a, b, c, d, uv, col) { const [u0, v0, u1, v1] = uv || [0, 0, 1, 1]; this.tri(a, b, c, [u0, v0], [u1, v0], [u1, v1], col); this.tri(a, c, d, [u0, v0], [u1, v1], [u0, v1], col); }
  box(x0, x1, y0, y1, z0, z1, col) {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], null, col); this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], null, col);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], null, col); this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], null, col); this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], null, col);
  }
  add(geo, col) { const g = geo.index ? geo.toNonIndexed() : geo, n = g.attributes.position.count; for (const v of g.attributes.position.array) this.p.push(v); for (const v of g.attributes.normal.array) this.n.push(v); for (let i = 0; i < n; i++) { this.u.push(0, 0); this.c.push(col.r, col.g, col.b); } }
  geometry() { const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.Float32BufferAttribute(a, k); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.u, 2)); g.setAttribute('color', f(this.c, 3)); return g; }
}

// ---------- walls: a 4 x 4 sheet of wall bays, white where the paint of the house goes ----------
const BAY = { plain: 0, win: 1, winLit: 2, balc: 3, brick: 4, bwin: 5, bwinLit: 6, shop: 7, door: 8, tall: 9, tallLit: 10, panel: 11, panelLit: 12, garage: 13, market: 14, bbalc: 15 };
function cityWallSheets() {
  const S = 256, draw = (lit) => (ctx, W) => {
    const rnd = mulberry32(3); ctx.fillStyle = lit ? '#000' : '#f2efe9'; ctx.fillRect(0, 0, W, W);
    const cell = (id, fn) => { ctx.save(); ctx.translate(id % 4 * S, Math.floor(id / 4) * S); ctx.beginPath(); ctx.rect(0, 0, S, S); ctx.clip(); fn(); ctx.restore(); };
    const rect = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
    const stucco = () => { if (lit) return; rect('#f2efe9', 0, 0, S, S); for (let i = 0; i < 60; i++) rect(`rgba(${rnd() < 0.5 ? '120,110,95' : '255,255,255'},${rnd() * 0.07})`, rnd() * S, rnd() * S, 20 + rnd() * 70, 8 + rnd() * 50); };
    const brick = () => { if (lit) return; rect('#cfc4b8', 0, 0, S, S); for (let y = 0; y < 24; y++) for (let x = -1; x < 9; x++) { const v = 205 + rnd() * 50; rect(`rgb(${v},${v * 0.97},${v * 0.94})`, x * 32 + (y & 1 ? 16 : 0) + 1.5, y * 10.67 + 1.5, 29, 8); } };
    const glass = (x, y, w, h, on, bars) => { // frame, panes, a hint of sky and curtain
      if (lit) { if (on) { rect(['#ffcf7a', '#ffe0a3', '#ffbe5c'][(rnd() * 3) | 0], x, y, w, h); rect('#000', x + w / 2 - 3, y, 6, h); } return; }
      rect('#ffffff', x - 9, y - 9, w + 18, h + 18); const g = ctx.createLinearGradient(x, y, x + w * 0.6, y + h); g.addColorStop(0, '#6f8ea6'); g.addColorStop(0.45, '#33475a'); g.addColorStop(1, '#22303f'); ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      rect('rgba(240,240,235,0.4)', x, y, w * 0.18, h); rect('#fbfbf9', x + w / 2 - 4, y, 8, h); for (let i = 1; i < (bars || 1); i++) rect('#fbfbf9', x, y + h * i / bars - 3, w, 6); if (!bars) rect('#fbfbf9', x, y + h * 0.3, w, 6);
      rect('rgba(70,60,50,0.35)', x - 13, y + h + 9, w + 26, 7);
    };
    const balcony = () => { if (lit) return; rect('rgba(0,0,0,0.25)', 34, 158, 188, 8); rect('#dcd6cb', 30, 166, 196, 84); for (let x = 38; x < 222; x += 13) rect('#7d766b', x, 172, 5, 70); rect('#fff', 28, 160, 200, 10); };
    cell(BAY.plain, stucco); cell(BAY.win, () => { stucco(); glass(72, 58, 112, 130); }); cell(BAY.winLit, () => { stucco(); glass(72, 58, 112, 130, true); }); cell(BAY.balc, () => { stucco(); glass(78, 40, 100, 170); balcony(); });
    cell(BAY.brick, brick); cell(BAY.bwin, () => { brick(); glass(72, 58, 112, 130); }); cell(BAY.bwinLit, () => { brick(); glass(72, 58, 112, 130, true); }); cell(BAY.bbalc, () => { brick(); glass(78, 40, 100, 170); balcony(); });
    cell(BAY.shop, () => { if (!lit) { rect('#8c4a3a', 0, 0, S, S); rect('#5b2f26', 0, 226, S, 30); } glass(20, 74, 216, 146, true, 1); if (!lit) rect('#fff', 0, 30, S, 5); });
    cell(BAY.door, () => { stucco(); if (lit) return; rect('#8d8579', 66, 60, 124, 196); rect('#5a3a28', 78, 74, 100, 182); rect('#3b2519', 126, 74, 4, 182); rect('#b9b2a6', 50, 44, 156, 18); });
    for (const [id, on] of [[BAY.tall, false], [BAY.tallLit, true]]) cell(id, () => { stucco(); glass(84, 26, 88, 196, on, 5); if (!lit) rect('#fff', 70, 6, 116, 10); });
    for (const [id, on] of [[BAY.panel, false], [BAY.panelLit, true]]) cell(id, () => { if (!lit) { rect('#e8e3da', 0, 0, S, S); rect('#a9a196', 0, 0, S, 5); rect('#a9a196', 0, 0, 5, S); } glass(24, 46, 90, 110, on); glass(146, 40, 96, 100, false); if (!lit) { rect(['#b7886a', '#c9c1b4'][id & 1], 136, 150, 116, 92); rect('#fff', 134, 146, 120, 7); } });
    cell(BAY.garage, () => { stucco(); if (lit) return; rect('#5d7a63', 26, 50, 204, 206); rect('#48604d', 126, 50, 5, 206); for (let y = 80; y < 250; y += 34) rect('rgba(0,0,0,0.12)', 26, y, 204, 4); });
    cell(BAY.market, () => { if (!lit) { rect('#f4c21f', 0, 0, S, 62); rect('#3f9b46', 0, 56, S, 12); rect('#d9d4cc', 0, 68, S, S); } glass(14, 88, 106, 160, true, 1); glass(138, 88, 104, 160, true, 1); });
  };
  const tex = (lit) => { const t = canvasTex(1024, 1024, draw(lit)); return t; };
  return [tex(false), tex(true)];
}
const bayUV = (id) => { const x = id % 4 / 4, y = 1 - Math.floor(id / 4) / 4, e = 0.004; return [x + e, y - 0.25 + e, x + 0.25 - e, y - e]; };
// outward wall from (x0,z0) to (x1,z1), left to right as seen from outside. bay(i, n, floor) -> cell
function cityWall(Q, x0, z0, x1, z1, y0, h, floors, bay, col, hidden) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 3.4)), fh = h / floors;
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n, ax = lerp(x0, x1, a), az = lerp(z0, z1, a), bx = lerp(x0, x1, b), bz = lerp(z0, z1, b);
    if (hidden && hidden((ax + bx) / 2, (az + bz) / 2)) continue;
    for (let f = 0; f < floors; f++) Q.quad([ax, y0 + f * fh, az], [bx, y0 + f * fh, bz], [bx, y0 + (f + 1) * fh, bz], [ax, y0 + (f + 1) * fh, az], bayUV(bay(i, n, f)), col);
  }
}
function hipRoof(R, T, x0, x1, z0, z1, y, tint, ridge) {
  const o = 0.7; x0 -= o; x1 += o; z0 -= o; z1 += o; const w = x1 - x0, d = z1 - z0, m = Math.min(w, d) / 2, rise = m * 0.52, along = w >= d, a = along ? [x0 + m, y + rise, (z0 + z1) / 2] : [(x0 + x1) / 2, y + rise, z0 + m], b = along ? [x1 - m, y + rise, (z0 + z1) / 2] : [(x0 + x1) / 2, y + rise, z1 - m];
  const uv = (p, s) => (s ? [p[0] / 3, p[2] / 3] : [p[2] / 3, p[0] / 3]), nw = [x0, y, z0], ne = [x1, y, z0], sw = [x0, y, z1], se = [x1, y, z1], c = new THREE.Color(tint);
  const face = (s, ...p) => { R.tri(p[0], p[1], p[2], uv(p[0], s), uv(p[1], s), uv(p[2], s), c); if (p[3]) R.tri(p[0], p[2], p[3], uv(p[0], s), uv(p[2], s), uv(p[3], s), c); };
  if (along) { face(1, sw, se, b, a); face(1, ne, nw, a, b); face(0, se, ne, b); face(0, nw, sw, a); } else { face(1, sw, se, b); face(1, ne, nw, a); face(0, se, ne, a, b); face(0, nw, sw, b, a); }
  // light metal along the ridges, as on the photo
  const rc = new THREE.Color(ridge || 0xd4d8da), strip = (p, q) => { const l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, sx = -(q[2] - p[2]) / l * 0.22, sz = (q[0] - p[0]) / l * 0.22, u = 0.12; T.quad([p[0] + sx, p[1] + u, p[2] + sz], [q[0] + sx, q[1] + u, q[2] + sz], [q[0] - sx, q[1] + u, q[2] - sz], [p[0] - sx, p[1] + u, p[2] - sz], null, rc); };
  strip(a, b); if (along) { strip(nw, a); strip(sw, a); strip(ne, b); strip(se, b); } else { strip(nw, a); strip(ne, a); strip(sw, b); strip(se, b); }
}
function cityHouse(Q, R, T, b, rnd, plain) { // plain: far away, no small parts
  const col = new THREE.Color(b.tint), brick = b.kind === 'brick', white = new THREE.Color(0xf3efe6), hidden = (x, z) => CITY.blocks.some(o => o !== b && o.fl && o.h > b.h - 1 && x > o.x0 - 0.05 && x < o.x1 + 0.05 && z > o.z0 - 0.05 && z < o.z1 + 0.05);
  const bay = (side) => (i, n, f) => {
    if (b.kind === 'garage') return side === 'x1' ? BAY.garage : BAY.plain; if (b.kind === 'market') return BAY.market; if (b.kind === 'panel') return side[0] === 'z' ? (rnd() < 0.3 ? BAY.panelLit : BAY.panel) : BAY.plain;
    if (b.kind === 'palace') return f === 0 ? BAY.win : f === 3 ? BAY.plain : rnd() < 0.4 ? BAY.winLit : BAY.win;
    if (f === 0 && b.shop === side) return i % 7 === 3 ? BAY.door : BAY.shop; if (f === 0 && !brick && i % 6 === 2 && side[0] === 'z') return BAY.door;
    if (n > 3 && (i + 1) % 5 === 0 && f > 0) return brick ? BAY.bbalc : BAY.balc;
    const w = rnd(); return brick ? (w < 0.1 ? BAY.brick : w < 0.4 ? BAY.bwinLit : BAY.bwin) : w < 0.08 ? BAY.plain : w < 0.4 ? BAY.winLit : BAY.win;
  };
  const { x0, x1, z0, z1, h, fl } = b;
  cityWall(Q, x0, z1, x1, z1, 0, h, fl, bay('z1'), col, hidden); cityWall(Q, x1, z0, x0, z0, 0, h, fl, bay('z0'), col, hidden); cityWall(Q, x1, z1, x1, z0, 0, h, fl, bay('x1'), col, hidden); cityWall(Q, x0, z0, x0, z1, 0, h, fl, bay('x0'), col, hidden);
  if (b.roof === 'flat') { const c = new THREE.Color(0x6d6f72); T.box(x0 - 0.2, x1 + 0.2, h, h + 0.5, z0 - 0.2, z1 + 0.2, c); if (b.kind === 'panel') for (let i = 0; i < 3; i++) { const x = lerp(x0, x1, (i + 0.5) / 3); T.box(x - 2.5, x + 2.5, h, h + 2.6, (z0 + z1) / 2 - 2, (z0 + z1) / 2 + 2, new THREE.Color(0xb9b2a6)); T.box(x - 3.2, x - 1.8, 0, h + 1.4, z1, z1 + 0.5, new THREE.Color(0xa79f93)); } return; }
  const C = ARENAS.city, r = b.roofBox ? [C.cx + b.roofBox[0], C.cx + b.roofBox[1], C.cz + b.roofBox[2], C.cz + b.roofBox[3]] : [x0, x1, z0, z1];
  hipRoof(R, T, ...r, h, b.roofTint);
  if (plain) return;
  const strip = (y, t, o, c) => { T.box(x0 - o, x1 + o, y, y + t, z1 - 0.01, z1 + o, c); T.box(x0 - o, x1 + o, y, y + t, z0 - o, z0 + 0.01, c); T.box(x1 - 0.01, x1 + o, y, y + t, z0, z1, c); T.box(x0 - o, x0 + 0.01, y, y + t, z0, z1, c); };
  strip(h - 0.35, 0.35, 0.4, white); strip(0, 0.7, 0.12, new THREE.Color(0x7d756c)); if (!brick && b.kind !== 'garage') strip(h / fl, 0.18, 0.12, white);
  const m = Math.min(r[1] - r[0], r[3] - r[2]) / 2, along = r[1] - r[0] >= r[3] - r[2], n = b.kind === 'palace' ? 0 : Math.round((along ? r[1] - r[0] : r[3] - r[2]) / 9), cc = new THREE.Color(0xa65f42);
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, s = rnd() < 0.5 ? -1 : 1, x = along ? lerp(r[0], r[1], t) : (r[0] + r[1]) / 2 + s * m * 0.4, z = along ? (r[2] + r[3]) / 2 + s * m * 0.4 : lerp(r[2], r[3], t); T.box(x - 0.45, x + 0.45, h, h + m * 0.52 + 0.7, z - 0.35, z + 0.35, cc); }
  // balconies that stand out from the wall, on the south side where the camera sees them
  if (fl === 3) { const k = Math.max(1, Math.round((x1 - x0) / 3.4)); for (let i = 4; i < k; i += 5) for (let f = 1; f < 3; f++) { const x = lerp(x0, x1, (i + 0.5) / k), y = f * h / fl; if (hidden(x, z1)) continue; T.box(x - 1.4, x + 1.4, y + 0.1, y + 0.25, z1, z1 + 1.1, white); T.box(x - 1.4, x + 1.4, y + 0.25, y + 1.15, z1 + 1.0, z1 + 1.1, new THREE.Color(f + i & 1 ? 0xe9e4da : 0x9fb6c4)); } }
}
function cityTreeGeometry(far) { // a chestnut: a short trunk under a heavy round crown; far: a few big blobs
  const parts = [], r = mulberry32(8), paint = (g, hex) => { g = g.index ? g.toNonIndexed() : g; const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g); };
  const t = new THREE.CylinderGeometry(0.24, 0.36, 3.2, 7); t.translate(0, 1.6, 0); paint(t, 0x5a4636);
  for (let i = 0; i < (far ? 4 : 8); i++) { const a = i * 2.4, d = i ? 1.35 + r() * 0.5 : 0, s = (i ? 1.35 + r() * 0.45 : 2.1) * (far ? 1.2 : 1), g = new THREE.IcosahedronGeometry(s, far ? 0 : 1); g.scale(1, 0.92, 1); g.translate(Math.cos(a) * d, 4.6 + (i % 3) * 0.85 - (i ? 0.4 : -0.7), Math.sin(a) * d); paint(g, [0x4f8a2f, 0x5f9c38, 0x41762a][i % 3]); }
  return mergeGeoms(parts);
}

function buildCity() {
  const C = ARENAS.city, grp = new THREE.Group(); scene.add(grp);
  const std = (o) => new THREE.MeshStandardMaterial(o), known = new Set(), rnd = mulberry32(77), col = (h) => new THREE.Color(h);
  const mesh = (g, m, cast = true) => { const q = new THREE.Mesh(g, m); q.castShadow = cast; q.receiveShadow = true; grp.add(q); return q; };
  const glow = (m, day, night) => { NIGHT_EMISSIVES.push({ mat: m, day, night }); known.add(m); };
  // --- ground: tiled asphalt under everything, then lawns, paving and gravel as flat sheets
  {
    const paint = { [ASPHALT]: [SURF_PAINT[1], 7], [GRAVEL]: [SURF_PAINT[3], 6], [LAWN]: [(u, v) => { const n = tileFbm(u, v, 6, 21), g = tileNoise(u, v, 120, 9), t = 0.72 + n * 0.42 + (g - 0.5) * 0.4, dry = smoothstep(0.55, 0.75, tileFbm(u, v, 3, 5)); return [lerp(82, 128, dry) * t, lerp(124, 130, dry) * t, lerp(48, 66, dry) * t, g]; }, 11],
      [PAVING]: [(u, v) => { const x = u * 8, y = v * 16, row = Math.floor(y), fx = (x + (row & 1) * 0.5) % 1, fy = y % 1, id = Math.floor(x + (row & 1) * 0.5) * 37 + row * 91, e = Math.min(fx * 2, 2 - fx * 2, fy, 1 - fy), k = smoothstep(0.02, 0.09, e), t = 150 + (id * 53 % 34) + tileFbm(u, v, 5, 8) * 30 - (1 - k) * 46; return [t, t * 0.955, t * 0.91, k]; }, 5.5] };
    const mats = {}; for (const k in paint) { const t = tilePaint(512, paint[k][0], 1.5); mats[k] = std({ map: t.map, normalMap: t.normal, roughness: 0.92, polygonOffset: +k !== ASPHALT }); }
    const base = new THREE.PlaneGeometry(CITY.half * 2 + 24, CITY.half * 2 + 24); base.rotateX(-Math.PI / 2); base.translate(C.cx, 0, C.cz);
    const plan = (g, s) => { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / s, p.getZ(i) / s); return g; };
    mesh(plan(base, 7), mats[ASPHALT], false);
    const curb = new QuadMesh(), cc = col(0xc9c6bf);
    CITY.areas.forEach((a, i) => {
      const w = a.x1 - a.x0, d = a.z1 - a.z0, x = C.cx + (a.x0 + a.x1) / 2, z = C.cz + (a.z0 + a.z1) / 2, y = 0.006 + i * 0.0012, g = a.e ? new THREE.CircleGeometry(0.5, 56) : new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); g.scale(w, 1, d); g.translate(x, y, z);
      const m = mats[a.surf].clone(); m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = -1 - i * 0.25; const q = mesh(plan(g, paint[a.surf][1]), m, false); q.renderOrder = -3;
      if (a.surf === LAWN && !a.e && w < 70) { const e = 0.16, X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2; for (const [p, r, s, t] of [[X0, X1, Z0 - e, Z0 + e], [X0, X1, Z1 - e, Z1 + e], [X0 - e, X0 + e, Z0, Z1], [X1 - e, X1 + e, Z0, Z1]]) curb.box(p, r, 0, 0.09, s, t, cc); }
    });
    mesh(curb.geometry(), std({ vertexColors: true, roughness: 0.9 }), false);
    // --- paint: lanes, red and white crossings, the frames on the square, the chequered bed, the running track, the pitch
    const L = new QuadMesh(), Y = 0.085, white = col(0xe9ebea), red = col(0xc23a34), sheet = (x0, x1, z0, z1, c) => L.quad([C.cx + x0, Y, C.cz + z1], [C.cx + x1, Y, C.cz + z1], [C.cx + x1, Y, C.cz + z0], [C.cx + x0, Y, C.cz + z0], null, c);
    for (let x = -118; x < 118; x += 6) if (Math.abs(Math.abs(x + 1.5) - 14.5) > 6) sheet(x, x + 3, 45.9, 46.1, white);
    for (const x of [-14.5, 14.5, -76, 76]) for (let k = 0; k < 14; k++) sheet(x - 2, x + 2, 38.6 + k, 39.6 + k, k & 1 ? white : red);
    const frame = (x0, x1, z0, z1, w, c) => { sheet(x0, x1, z0, z0 + w, c); sheet(x0, x1, z1 - w, z1, c); sheet(x0, x0 + w, z0, z1, c); sheet(x1 - w, x1, z0, z1, c); }, pale = col(0xcfc9bf);
    frame(-20, 20, -14, 27, 0.5, pale); frame(-12, 12, -9, 14, 0.5, pale); sheet(-0.25, 0.25, 14, 27, pale);
    for (let i = 0; i < 10; i++) for (let j = 0; j < 3; j++) sheet(-5 + i, -4 + i, 4.4 + j, 5.4 + j, i + j & 1 ? col(0x23262b) : white);
    for (let k = 0; k < 48; k++) { const f = (a, rx, rz) => [C.cx - 92 + Math.cos(a) * rx, Y, C.cz - 74 + Math.sin(a) * rz], a = k / 48 * 6.2832, b = (k + 1) / 48 * 6.2832; for (const [rx, rz] of [[20.6, 30.6], [23, 33], [25.4, 35.4]]) L.quad(f(b, rx, rz), f(a, rx, rz), f(a, rx + 0.18, rz + 0.18), f(b, rx + 0.18, rz + 0.18), null, white); }
    frame(-105, -79, -96, -52, 0.18, white); sheet(-105, -79, -74.1, -73.9, white);
    const lines = mesh(L.geometry(), std({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -14, polygonOffsetUnits: -14 }), false); lines.renderOrder = -2;
  }
  // --- houses
  const Q = new QuadMesh(), R = new QuadMesh(), T = new QuadMesh(), stone = col(0xbdb7ad), dark = col(0x2a2c30);
  for (const b of CITY.blocks) if (b.fl) cityHouse(Q, R, T, b, rnd);
  { // palace: a colonnade under a gable on the square, a round hall towards the park
    const b = CITY.blocks.find(o => o.kind === 'portico'), w = col(0xf4f0e6), roof = 0xb9cbd6;
    T.box(b.x0, b.x1 + 0.3, 0, 0.8, b.z0 - 0.6, b.z1 + 0.6, stone); T.box(b.x0, b.x1 + 0.3, 10.4, b.h, b.z0 - 0.4, b.z1 + 0.4, w);
    for (let i = 0; i < 10; i++) { const g = new THREE.CylinderGeometry(0.5, 0.6, 9.6, 12); g.translate(b.x1 - 0.7, 5.6, lerp(b.z0 + 0.8, b.z1 - 0.8, i / 9)); T.add(g, w); }
    const m = (b.z0 + b.z1) / 2, x = b.x1 + 0.3, top = b.h + 3.6; T.tri([x, b.h, b.z1 + 0.4], [x, b.h, b.z0 - 0.4], [x, top, m], [0, 0], [1, 0], [0.5, 1], w);
    const rc = col(roof), y = b.h, back = b.x0 - 6; R.quad([back, y, b.z1 + 0.9], [x + 0.4, y, b.z1 + 0.9], [x + 0.4, top + 0.2, m], [back, top + 0.2, m], [0, 0, 4, 6], rc); R.quad([x + 0.4, y, b.z0 - 0.9], [back, y, b.z0 - 0.9], [back, top + 0.2, m], [x + 0.4, top + 0.2, m], [0, 0, 4, 6], rc);
    const a = CITY.posts.find(p => p.kind === 'apse'), n = 14, at = (i, r) => { const t = Math.PI / 2 + i / n * Math.PI; return [a.x + Math.cos(t) * r, a.z + Math.sin(t) * r]; };
    for (let i = 0; i < n; i++) { const [px, pz] = at(i, a.r), [qx, qz] = at(i + 1, a.r); cityWall(Q, qx, qz, px, pz, 0, a.h, 2, () => BAY.tall, col(0xf0ece2)); const [ox, oz] = at(i, a.r + 0.7), [sx, sz] = at(i + 1, a.r + 0.7); R.tri([sx, a.h, sz], [ox, a.h, oz], [a.x, a.h + 3.4, a.z], [0, 0], [2, 0], [1, 5], rc); }
  }
  for (const b of CITY.blocks) { // everything else that is solid
    const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
    if (b.kind === 'bust') { T.box(b.x0, b.x1, 0, 0.6, b.z0, b.z1, stone); T.box(x - 1, x + 1, 0.6, 3.8, z - 1, z + 1, col(0x8f8a84)); T.box(x - 1.2, x + 1.2, 3.8, 4.1, z - 1.2, z + 1.2, stone); const g = new THREE.SphereGeometry(0.62, 12, 10); g.scale(0.9, 1.1, 1); g.translate(x, 5.85, z); T.add(g, dark); T.box(x - 0.95, x + 0.95, 4.1, 5.1, z - 0.5, z + 0.5, dark); T.box(x - 0.35, x + 0.35, 5.0, 5.5, z - 0.3, z + 0.3, dark); }
    else if (b.kind === 'pylon') { T.box(b.x0, b.x1, 0, 0.9, b.z0, b.z1, stone); for (const s of [-1, 1]) { T.box(x + s * 1.9 - 0.7, x + s * 1.9 + 0.7, 0.9, 11.4, z - 0.7, z + 0.7, dark); T.box(x + s * 3.0 - 0.5, x + s * 3.0 + 0.5, 6.4, 8.6, z - 0.5, z + 0.5, dark); } T.box(x - 2.6, x + 2.6, 8.8, 10, z - 0.55, z + 0.55, dark); T.box(x - 0.6, x + 0.6, 9.8, 13, z - 0.55, z + 0.55, dark); T.box(x - 0.9, x + 0.9, 0.9, 3.4, z - 0.6, z + 0.9, col(0x44474d)); }
    else if (b.kind === 'gate') { T.box(b.x0, b.x1, 0, b.h, b.z0, b.z1, col(0x1f6fb5)); }
    else if (b.kind === 'kiosk') { T.box(b.x0, b.x1, 0, 0.5, b.z0, b.z1, stone); T.box(b.x0 + 0.1, b.x1 - 0.1, 0.5, 2.5, b.z0 + 0.1, b.z1 - 0.1, col(0x2f86c9)); T.box(b.x0 - 0.5, b.x1 + 0.5, 2.5, 3, b.z0 - 0.5, b.z1 + 0.5, white0); }
    else if (b.kind === 'stop') { T.box(b.x0, b.x1, 0, 2.4, b.z1 - 0.2, b.z1, col(0x7fa8bf)); T.box(b.x0, b.x0 + 0.2, 0, 2.4, b.z0, b.z1, col(0x7fa8bf)); T.box(b.x1 - 0.2, b.x1, 0, 2.4, b.z0, b.z1, col(0x7fa8bf)); T.box(b.x0 - 0.3, b.x1 + 0.3, 2.4, 2.7, b.z0 - 0.5, b.z1 + 0.2, col(0xd8413a)); }
    else if (b.kind === 'stand') for (let s = 0; s < 5; s++) T.box(b.x0 + s, b.x0 + s + 1, 0, 0.7 + s * 0.55, b.z0, b.z1, s & 1 ? col(0x3f74b8) : col(0xc7ccd2));
  }
  T.box(C.cx - 104, C.cx - 78, 5, 6.2, C.cz + 36.6, C.cz + 37.4, col(0x1f6fb5));
  for (const p of CITY.parked) { // parked cars
    const c = col(p.tint), g = col(0x1d2530), w = p.up ? 0.92 : 2.1, d = p.up ? 2.1 : 0.92, f = (sx, sz, y0, y1, cc) => T.box(p.x - w * sx, p.x + w * sx, y0, y1, p.z - d * sz, p.z + d * sz, cc), k = p.up ? [1, 0.56] : [0.56, 1];
    f(1, 1, 0.32, 0.86, c); f(k[0] * (p.up ? 0.9 : 1), k[1] * (p.up ? 1 : 0.9), 0.86, 1.36, g); f(k[0] * (p.up ? 0.82 : 0.86), k[1] * (p.up ? 0.86 : 0.82), 1.36, 1.44, c);
    for (const s of [-1, 1]) for (const e of [-1, 1]) { const a = p.up ? [s * 0.8, e * 1.35] : [e * 1.35, s * 0.8]; T.box(p.x + a[0] - (p.up ? 0.14 : 0.32), p.x + a[0] + (p.up ? 0.14 : 0.32), 0, 0.62, p.z + a[1] - (p.up ? 0.32 : 0.14), p.z + a[1] + (p.up ? 0.32 : 0.14), g); }
  }
  // --- the town goes on behind the fence: plain houses, trees, a green plain
  const far = [];
  for (let k = 0; k < 900 && far.length < 74; k++) {
    const x = (rnd() - 0.5) * 660, z = (rnd() - 0.5) * 620 - 40, m = Math.max(Math.abs(x), Math.abs(z)); if (m < 146) continue; const up = rnd() < 0.4, w = up ? 12 : 30 + rnd() * 26, d = up ? 30 + rnd() * 20 : 12; if (Math.abs(z - 46) < 16 + d / 2 || Math.abs(x) < 26 + w / 2 && z > 0) continue;
    if (Math.abs(x) - w / 2 < 130 && Math.abs(z) - d / 2 < 130 || far.some(o => Math.abs(o[0] - x) < (o[2] + w) / 2 + 12 && Math.abs(o[1] - z) < (o[3] + d) / 2 + 12)) continue;
    far.push([x, z, w, d]); const kind = rnd() < 0.45 ? 'brick' : 'stucco', fl = rnd() < 0.8 ? 3 : 5;
    cityHouse(Q, R, T, { x0: C.cx + x - w / 2, x1: C.cx + x + w / 2, z0: C.cz + z - d / 2, z1: C.cz + z + d / 2, h: fl * 3.3 + 0.7, fl, kind, tint: kind === 'brick' ? [0xb9633f, 0xc87650, 0xa85a3c][(rnd() * 3) | 0] : [0xefeae0, 0xf0c9b0, 0xeba9a0, 0xcfe0c0, 0xf3dca0, 0xbfe0de][(rnd() * 6) | 0], roof: fl === 5 ? 'flat' : 'hip', roofTint: 0x8b8984 }, rnd, true);
  }
  {
    const [sheet, lit] = cityWallSheets(), wall = seeThrough(std({ map: sheet, vertexColors: true, roughness: 0.88, emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: 0 })); glow(wall, 0, 1.5);
    const slate = tilePaint(256, (u, v) => { const w = Math.sin(u * Math.PI * 2 * 8) * 0.5 + 0.5, row = Math.abs((v * 2) % 1 - 0.5) > 0.47 ? 0.75 : 1, n = tileFbm(u, v, 5, 14), t = (150 + n * 90 + w * 18) * row; return [t, t, t, w]; }, 2.2);
    const roof = seeThrough(std({ map: slate.map, normalMap: slate.normal, vertexColors: true, roughness: 0.85 })), trim = seeThrough(std({ vertexColors: true, roughness: 0.75 }));
    for (const [q, m] of [[Q, wall], [R, roof], [T, trim]]) mesh(q.geometry(), m);
  }
  { // plain and streets beyond the fence
    const g = new THREE.RingGeometry(120, 1500, 4, 1, Math.PI / 4); g.rotateX(-Math.PI / 2); g.translate(C.cx, -0.12, C.cz); mesh(g, std({ color: 0x57803f, roughness: 1 }), false);
    const road = std({ color: 0x5a5c60, roughness: 0.95 }), strip = (w, d, x, z) => { const s = new THREE.PlaneGeometry(w, d); s.rotateX(-Math.PI / 2); s.translate(C.cx + x, -0.05, C.cz + z); mesh(s, road, false); }; strip(1000, 16, 0, 46); strip(16, 500, 0, 360);
  }
  // --- signs. Local letters on a board that faces south (or east, towards the square)
  {
    const board = (text, w, h, x, y, z, yaw, bg, fg, size) => { const t = canvasTex(1024, Math.round(1024 * h / w), (ctx, W, H) => { if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H); } ctx.fillStyle = fg; ctx.font = `900 ${size * H}px "Roboto Condensed", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, W / 2, H * 0.54, W * 0.96); });
      const m = std({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.1, roughness: 0.6, transparent: !bg, alphaTest: bg ? 0 : 0.5 }); glow(m, bg ? 0.1 : 0.25, 0.9); const q = mesh(new THREE.PlaneGeometry(w, h), bg ? seeThrough(m) : m, !bg); q.position.set(C.cx + x, y, C.cz + z); q.rotation.y = yaw; return q; };
    board('ПАЛАЦ КУЛЬТУРИ', 17, 1.5, -49, 11.2, 24.1, 0, '#f0ece2', '#6b4a2c', 0.82); board('ПАЛАЦ КУЛЬТУРИ', 20, 1.1, -33, 11, 1, Math.PI / 2, '#f4f0e6', '#6b4a2c', 0.86);
    for (let i = 0; i < 4; i++) board('НОВОВОЛИНСЬК', 19, 2.7, 0, 1.4, -22.1 - i * 0.14, 0, null, i ? '#b9c3cf' : '#ffffff', 1.02);
    board('МІСЬКИЙ ПАРК', 20, 1.1, -91, 5.6, 37.45, 0, '#1f6fb5', '#ffe14d', 0.84); board('ПРОДУКТИ', 12, 1, -22, 4.2, -98.9, 0, '#d8413a', '#ffffff', 0.84); board('РИНОК', 9, 1, 22, 4.2, -98.9, 0, '#2f7d3a', '#ffffff', 0.84);
    [['КАВ\'ЯРНЯ', -52, -43.9, '#4a2e1f'], ['АПТЕКА', -32, -43.9, '#1c7d4b'], ['ПЕРУКАРНЯ', 34, -43.9, '#7a2f5d'], ['ПІЦА', 52, -43.9, '#b3281f']].forEach(([t, x, z, c]) => board(t, 8, 0.95, x, 3.75, z, 0, c, '#ffffff', 0.84));
  }
  // --- trees and bushes
  {
    const leaf = seeThrough(std({ vertexColors: true, roughness: 0.9 })), o = new THREE.Object3D(), bush = new THREE.IcosahedronGeometry(1.15, 2); bush.scale(1, 0.85, 1); bush.translate(0, 0.8, 0);
    { const n = bush.attributes.position.count, c = col(0x3e7a2c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } bush.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
    const list = CITY.trees.slice(); for (let i = 0; i < 1500; i++) { const x = (rnd() - 0.5) * 700, z = (rnd() - 0.5) * 680 - 30; if (Math.max(Math.abs(x), Math.abs(z)) < 126 || Math.abs(z - 46) < 11 || Math.abs(x) < 11 && z > 0 || far.some(q => Math.abs(q[0] - x) < q[2] / 2 + 3.5 && Math.abs(q[1] - z) < q[3] / 2 + 3.5)) continue; list.push({ x: C.cx + x, z: C.cz + z, k: rnd() < 0.88 ? 3 : 1, s: 0.8 + rnd() * 0.6 }); }
    [cityTreeGeometry(), makePineGeometry(1, true, true), bush, cityTreeGeometry(true)].forEach((g, k) => { const own = list.filter(t => t.k === k), im = new THREE.InstancedMesh(g, leaf, own.length), c = new THREE.Color(); own.forEach((t, i) => { o.position.set(t.x, 0, t.z); o.rotation.set(0, rnd() * 6.28, 0); o.scale.setScalar(t.s); o.updateMatrix(); im.setMatrixAt(i, o.matrix); const v = 0.82 + rnd() * 0.36; im.setColorAt(i, c.setRGB(v * (0.92 + rnd() * 0.16), v, v * 0.95)); }); im.castShadow = k < 3; im.receiveShadow = true; im.frustumCulled = false; grp.add(im); if (k < 2) treeMesh.push(im); });
    { // flower beds
      const spots = []; for (const [x0, x1, z0, z1, n] of [[-11, 11, -25, -20, 260], [-5, 5, -3, 4, 90], [-31, -25, -26, -9, 60], [25, 31, -26, -9, 60]]) for (let i = 0; i < n; i++) { const x = lerp(x0, x1, rnd()), z = lerp(z0, z1, rnd()); if (Math.abs(z + 22.5) < 0.9 && Math.abs(x) < 10 || Math.abs(x) < 2 && Math.abs(z - 2) < 2) continue; spots.push([x, z]); }
      const g = new THREE.IcosahedronGeometry(0.2, 0); g.translate(0, 0.2, 0); const im = new THREE.InstancedMesh(g, std({ roughness: 0.8 }), spots.length), pal = [0xf2cf2f, 0xe5484d, 0xf5f5f5, 0xe58ac0].map(col); spots.forEach(([x, z], i) => { o.position.set(C.cx + x, 0, C.cz + z); o.scale.setScalar(0.8 + rnd() * 0.7); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, pal[(rnd() * 4) | 0]); }); grp.add(im);
    }
  }
  // --- street lamps, with pools of light at night
  {
    const pole = new QuadMesh(), c = col(0x2f3a44); for (const l of CITY.lamps) { const g = new THREE.CylinderGeometry(0.08, 0.13, 6.6, 6); g.translate(l.x, 3.3, l.z); pole.add(g, c); pole.box(l.x - 0.9, l.x + 0.9, 6.5, 6.62, l.z - 0.06, l.z + 0.06, c); } mesh(pole.geometry(), std({ vertexColors: true, roughness: 0.5, metalness: 0.4 }));
    const hm = std({ color: 0xffffff, emissive: 0xffdf9e, emissiveIntensity: 0.1 }); glow(hm, 0.1, 5); const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.16, 0.32), hm, CITY.lamps.length * 2), o = new THREE.Object3D(); CITY.lamps.forEach((l, i) => [-0.85, 0.85].forEach((d, k) => { o.position.set(l.x + d, 6.45, l.z); o.updateMatrix(); heads.setMatrixAt(i * 2 + k, o.matrix); })); grp.add(heads);
    const pm = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffcf8a, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false }), pg = new THREE.PlaneGeometry(22, 22); pg.rotateX(-Math.PI / 2); const pools = new THREE.InstancedMesh(pg, pm, CITY.lamps.length); CITY.lamps.forEach((l, i) => { o.position.set(l.x, 0.12, l.z); o.updateMatrix(); pools.setMatrixAt(i, o.matrix); }); pools.renderOrder = 2; pools.frustumCulled = false; pools.visible = false; grp.add(pools); lightPools.push(pools);
  }
  // --- fence of concrete blocks round the arena
  {
    const n = 80, len = CITY.half * 2 / n, s = new THREE.Shape(); s.moveTo(-0.42, 0); s.lineTo(0.42, 0); s.lineTo(0.2, 0.45); s.lineTo(0.16, 1.15); s.lineTo(-0.16, 1.15); s.lineTo(-0.2, 0.45); const g = new THREE.ExtrudeGeometry(s, { depth: len * 0.96, bevelEnabled: false }); g.translate(0, 0, -len * 0.48);
    const im = new THREE.InstancedMesh(g, std({ roughness: 0.8 }), n * 4), o = new THREE.Object3D(); for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) { const t = (i + 0.5) * len - CITY.half, e = (k & 1 ? 1 : -1) * (CITY.half + 0.42); o.position.set(C.cx + (k < 2 ? e : t), 0, C.cz + (k < 2 ? t : e)); o.rotation.set(0, k < 2 ? 0 : Math.PI / 2, 0); o.updateMatrix(); im.setMatrixAt(k * n + i, o.matrix); im.setColorAt(k * n + i, i >> 1 & 1 ? col(0xe8e6e0) : col(0xc8322d)); } im.castShadow = im.receiveShadow = true; im.frustumCulled = false; grp.add(im);
  }
  // --- things that fly when hit
  {
    const wood = col(0x9a6a3c), iron = col(0x2d3338), bench = new QuadMesh(), pot = new QuadMesh(), sun = new QuadMesh();
    bench.box(-1.1, 1.1, 0.42, 0.52, -0.3, 0.3, wood); bench.box(-1.1, 1.1, 0.6, 1.0, -0.36, -0.28, wood); for (const x of [-0.85, 0.85]) bench.box(x - 0.06, x + 0.06, 0, 0.45, -0.3, 0.3, iron);
    { const g = new THREE.CylinderGeometry(0.62, 0.42, 0.65, 10); g.translate(0, 0.33, 0); pot.add(g, col(0xb8b2a8)); const f = new THREE.IcosahedronGeometry(0.55, 1); f.scale(1, 0.7, 1); f.translate(0, 0.8, 0); pot.add(f, col(0x4d8a34)); for (let i = 0; i < 7; i++) { const b = new THREE.IcosahedronGeometry(0.14, 0); b.translate(Math.cos(i * 0.9) * 0.4, 1.02, Math.sin(i * 0.9) * 0.4); pot.add(b, col(i & 1 ? 0xe5484d : 0xf2cf2f)); } }
    { const p = new THREE.CylinderGeometry(0.05, 0.05, 2.5, 6); p.translate(0, 1.25, 0); sun.add(p, iron); const g = new THREE.ConeGeometry(1.9, 0.75, 8); g.translate(0, 2.55, 0); sun.add(g, col(0xf5f3ee)); const t = new THREE.CylinderGeometry(0.7, 0.7, 0.07, 12); t.translate(0, 0.8, 0); sun.add(t, wood); }
    CITY.propMat = std({ vertexColors: true, roughness: 0.8 }); CITY.propGeo = [bench, pot, sun].map(q => q.geometry());
    CITY.propMesh = CITY.propGeo.map((g, k) => { const own = CITY.props.filter(p => p.k === k); own.forEach((p, i) => { p.slot = i; }); const im = new THREE.InstancedMesh(g, CITY.propMat, own.length); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; grp.add(im); return im; }); CITY.props.forEach(setProp);
  }
  buildRampMeshes(C.ramps, () => 0);
  // at night the walls and the ground keep a little light of their own
  for (const c of [grp, ...scene.children.slice(-C.ramps.length * 2)]) c.traverse(o => { for (const m of [].concat(o.material || [])) if (m.isMeshStandardMaterial && !known.has(m)) { known.add(m); if (m.map) { m.emissive.setHex(0xffffff); m.emissiveMap = m.map; } else m.emissive.setHex(0x8890a0); m.emissiveIntensity = 0; NIGHT_EMISSIVES.push({ mat: m, day: 0, night: m.map ? 0.12 : 0.05 }); } });
}
const white0 = new THREE.Color(0xf4f4f0);

// is a house or a crown between the camera and the car
function cityHidden(p, c) {
  for (let i = 1; i < 26; i++) {
    const t = i / 26 * 0.8, x = lerp(p.x, c.x, t), y = lerp(p.y + 0.5, c.y, t), z = lerp(p.z, c.z, t); if (y > 32) return false;
    for (const o of NEAR.get(nearKey(x, z)) || []) {
      if (o.r) { if (o.kind === 'tree' ? y > 1.5 && y < 8 && Math.hypot(o.x - x, o.z - z) < 3.2 : o.r > 3 && y < o.h + 3 && Math.hypot(o.x - x, o.z - z) < o.r + 1) return true; }
      else if (y < o.h + (o.roof === 'hip' ? 2.5 : 0.5) && x > o.x0 - 1.5 && x < o.x1 + 1.5 && z > o.z0 - 1.5 && z < o.z1 + 1.5 && o.h > 2) return true;
    }
  }
  return false;
}
function updateCity(dt, car) {
  if (!ARENA.city) return;
  const p = car.model.root.position; HOLE.car.value.copy(p); HOLE.car.value.y += 0.4;
  const want = STATE.phase !== 'menu' && cityHidden(p, camera.position) ? 1 : 0; HOLE.size.value = want ? lerp(HOLE.size.value, 1, 1 - Math.exp(-9 * dt)) : Math.max(0, HOLE.size.value - dt * 1.6);
}
