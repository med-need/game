// =====================================================================
//  «ЦЕНТР НОВОВОЛИНСЬКА» — the middle of a real town in summer: the square, the palace of culture, the boulevard, yards and a stadium
//  Local axes: x east, z south (towards the usual camera), origin in the middle of the square. 240 x 240 m.
// =====================================================================
// Two towns come from one plan: the arena, and the race track «Нововолинськ», where two streets are wider so that the road fits (29-town-track.js).
// cars: parked cars, near / small: solid and light things by 8 m squares
const newTown = (track) => ({ half: 120, track: track || null, blocks: [], posts: [], areas: [], trees: [], lamps: [], props: [], cars: [], near: new Map(), small: new Map(), ready: false });
let CITY = newTown(); // the town in use
ARENAS.city = {
  id: 'city', name: 'Центр Нововолинська', full: 'Центр Нововолинська', cx: 72, cz: 2, flatR: 120, wallR: 120, outR: 172, rimH: 0, iceR: 0, stormMin: 46, city: null, rivals: 7, hard: 1, drifts: [],
  zone: { a: 0x4a5a94, b: 0xc3d0f5, label: 'Гроза ', warn: 'Гроза! Назад до площі', toast: 'Гроза! Тримайтеся площі', feed: 'Гроза звужує місто' },
  group: new THREE.Group()
};
// where the track wants the things of the arena: the streets north and south of the square move apart, the shops step back
const townShift = (x, z) => (z < -95 && Math.abs(x) < 46 ? -32 : z < -42 ? -14 : z > 50 ? 6 : 0);
function planTown(CITY) {
  const A = ARENAS.city, onTrack = !!CITY.track;
  // --- houses: [x0, x1, z0, z1], height, floors, look. A solid box each; two boxes sharing a corner make an L with one roof
  const house = (x0, x1, z0, z1, fl, kind, tint, more) => { const b = { x0: A.cx + x0, x1: A.cx + x1, z0: A.cz + z0, z1: A.cz + z1, h: fl * 3.3 + 0.7, fl, kind, tint, roof: 'hip', roofBox: null, roofTint: 0x8b8984, ...more }; CITY.blocks.push(b); return b; };
  const both = (fn) => { fn(1); fn(-1); }, flip = (s, a, b) => (s > 0 ? [a, b] : [-b, -a]);
  house(-62, -36, -22, 24, 4, 'palace', 0xf0ece2, { h: 13, roofTint: 0xb9cbd6 });                                        // palace of culture
  CITY.blocks.push({ x0: A.cx - 36, x1: A.cx - 33.4, z0: A.cz - 17, z1: A.cz + 19, h: 11.6, fl: 0, kind: 'portico' });
  CITY.posts.push({ x: A.cx - 62, z: A.cz + 1, r: 12, kind: 'apse', h: 9 });
  const mint = 0x6fd6cf, moss = 0x9a8a52;                                                                                // the turquoise house with a yard
  house(36, 48, -26, 28, 3, 'stucco', mint, { roofTint: moss });
  house(48, 70, -26, -14, 3, 'stucco', mint, { roofTint: moss, roofBox: [36, 70, -26, -14] }); house(48, 70, 16, 28, 3, 'stucco', mint, { roofTint: moss, roofBox: [36, 70, 16, 28] });
  both(s => { // four L-shaped blocks: two north of the square, two along the boulevard
    let [a, b] = flip(s, 22, 62); house(a, b, -56, -44, 3, 'stucco', s > 0 ? 0xf0b79a : 0xf2d0ae, { shop: 'z1' });
    let [c, d] = flip(s, 22, 34); house(c, d, -84, -56, 3, 'stucco', s > 0 ? 0xeeb3a6 : 0xe6cfae, { roofBox: [c, d, -84, -44] });
    [a, b] = flip(s, 22, 64); house(a, b, 58, 70, 3, s > 0 ? 'stucco' : 'brick', s > 0 ? 0xeba596 : 0xc9764f, { shop: 'z0' });
    [c, d] = flip(s, 22, 34); house(c, d, 70, 98, 3, s > 0 ? 'brick' : 'stucco', s > 0 ? 0xc06a45 : 0xd8dca4, { roofBox: [c, d, 58, 98] });
  });
  house(-44, 44, -113, -99, 1, 'market', 0xffffff, { h: 4.8, roof: 'flat' }); house(-30, 30, -119.5, -108, 9, 'panel', 0xd9d4ca, { h: 29, roof: 'flat' });  // shops with nine floors above
  house(...(onTrack ? [-128, -110] : [-106, -88]), 62, 74, 2, 'stucco', 0xf4f2ec); house(-76, -46, 98, 110, 3, 'brick', 0xb9633f); house(...(onTrack ? [-122, -114] : [-112, -104]), 84, 108, 1, 'garage', 0xc9c4bb, { h: 3, roof: 'flat' });
  house(...(onTrack ? [-138, -124] : [-112, -98]), -14, 0, 2, 'stucco', 0xf3f1ee, { roofTint: 0x3c4356 });                                                 // the house in the park
  house(78, 110, 20, 32, 3, 'stucco', 0xf3d98b, { shop: 'z1' }); house(76, 96, 60, 72, 3, 'stucco', 0xf0c25a); house(74, 108, 84, 96, 3, 'brick', 0xb8623d);
  house(82, 94, onTrack ? -22 : -34, onTrack ? 18 : 6, 3, 'stucco', 0xefeae0); house(48, 84, -72, -60, 3, 'stucco', 0xbcd3a4); house(56, 96, ...(onTrack ? [-134, -122] : [-112, -100]), 3, 'stucco', 0xeba9a0); house(...(onTrack ? [90, 102] : [99, 111]), -84, -44, 3, 'brick', 0xc87650);
  CITY.blocks.push({ x0: A.cx - 65, x1: A.cx - 60, z0: A.cz - (onTrack ? 83 : 96), z1: A.cz - (onTrack ? 53 : 64), h: 3, fl: 0, kind: 'stand' });
  // --- monuments, the name of the town, gate posts of the park
  const box = (x, z, w, d, h, kind) => CITY.blocks.push({ x0: A.cx + x - w / 2, x1: A.cx + x + w / 2, z0: A.cz + z - d / 2, z1: A.cz + z + d / 2, h, fl: 0, kind });
  const bx = onTrack ? 14 : 0; box(bx, 2, 3.4, 3.4, 6.5, 'bust'); box(0, -80, 7, 4.4, 13, 'pylon'); // the monuments stay whole
  // --- what a hard enough hit breaks: see BREAKS
  const weak = (x, z, w, d, h, kind, more) => { const b = { x0: A.cx + x - w / 2, x1: A.cx + x + w / 2, z0: A.cz + z - d / 2, z1: A.cz + z + d / 2, h, fl: 0, kind, weak: kind, down: false, ...more }; CITY.blocks.push(b); return b; };
  const word = 'НОВОВОЛИНСЬК'; for (let i = 0; i < 12; i++) weak((i - 5.5) * 1.62, onTrack ? -59.8 : -22.5, 1.35, 0.8, 2.6, 'letter', { ch: word[i] });
  const gx = onTrack ? [-109.2, -74.6] : [-103, -79]; for (const x of gx) weak(x, 37, 1.6, 1.6, 5, 'gate');
  weak(52, onTrack ? 57 : 34.5, 5, 2.6, 3, 'kiosk'); weak(-72, onTrack ? 52 : 57, 7, 2, 2.8, 'stop');
  // --- ground: later ones lie on top. e = ellipse
  const area = (surf, x0, x1, z0, z1, e) => CITY.areas.push({ surf, x0, x1, z0, z1, e: !!e });
  area(LAWN, -118, -66, -31, 34); area(LAWN, -120, -62, -112, -36); area(LAWN, -98, -37, 74, 96); area(LAWN, 37, 72, 74, 118); area(LAWN, 72, 80, -58, 18); area(LAWN, 96, 118, -40, 16); area(LAWN, 50, 96, -58, -38); area(LAWN, -58, -37, -92, -59); area(LAWN, 37, 54, -98, -75);
  area(ASPHALT, -118, -66, -110, -38, true); area(LAWN, -112, -72, -104, -44, true);                                       // running track and field
  area(PAVING, -33, 35, -42, 37); area(PAVING, -22, 22, -99, -42); area(PAVING, -21, 21, 55, 118); area(PAVING, -92, -88, -31, 34); area(PAVING, -118, -66, 12, 16); // square, alley, boulevard, park paths
  area(GRAVEL, -96, -74, 78, 92, true); area(GRAVEL, 48, 70, 102, 116, true);                                              // worn-out yards
  area(LAWN, bx - 5.5, bx + 5.5, -3.5, 7.5); if (!onTrack) area(LAWN, -12, 12, -25.5, -19.5);
  both(s => { let [a, b] = flip(s, 25, 31); area(LAWN, a, b, -27, -8); area(LAWN, a, b, 12, 32); [a, b] = flip(s, 7.5, 14.5); area(LAWN, a, b, -70, -39); [a, b] = flip(s, 6.5, 18.5); area(LAWN, a, b, 60, 112); });
  // --- trees. k: 0 round crown, 1 spruce, 2 bush (soft)
  const tree = (x, z, k, s) => CITY.trees.push({ x: A.cx + x, z: A.cz + z, k, s }), rnd = mulberry32(1950);
  both(s => {
    for (let z = 63; z <= 110; z += 9.2) { tree(s * 9, z, 0, 1.02 + rnd() * 0.2); tree(s * 16, z + 4, 0, 1.0 + rnd() * 0.22); }
    for (let z = -67; z <= -42; z += 8.2) tree(s * 11, z, 0, 0.9 + rnd() * 0.15);
    for (const z of [-23, 16, 27]) tree(s * 28, z, 1, 1.25 + rnd() * 0.3);
    tree(s * 28, -12, 2, 1.3); tree(s * 28, 21.5, 2, 1.3);
  });
  const free = (x, z, gap) => CITY.blocks.every(b => x < b.x0 - A.cx - gap || x > b.x1 - A.cx + gap || z < b.z0 - A.cz - gap || z > b.z1 - A.cz + gap) && CITY.trees.every(t => Math.hypot(t.x - A.cx - x, t.z - A.cz - z) > 7.5);
  for (const [n, x0, x1, z0, z1] of [[11, -116, -95, -28, 9], [7, -86, -68, -28, 9], [7, -116, -95, 19, 31], [5, -86, -68, 19, 31], [6, -96, -38, 74, 95], [6, 38, 71, 76, 98], [5, 74, 79, -56, 16], [6, 98, 116, -38, 14], [7, 51, 95, -56, -40], [4, -56, -38, -90, -61], [3, 38, 53, -96, -77], [4, 52, 66, -8, 10]])
    for (let i = 0, k = 0; k < n && i < 200; i++) { const x = lerp(x0, x1, rnd()), z = lerp(z0, z1, rnd()); if (free(x, z, 3.4) && !(Math.abs(z - 86) < 6.5 && x < -40)) { tree(x, z, rnd() < 0.8 ? 0 : 1, 0.85 + rnd() * 0.35); k++; } }
    // --- street lamps
  for (const [x, z] of [...[-108, -84, -58, -24, 24, 58, 84, 108].map(x => [x, 37.2]), ...[-96, -70, -40, 40, 70, 96].map(x => [x, 55.2]), [-21, -28], [21, -28], [-21, 10], [21, 10], [-5.8, 78], [5.8, 97], [-6.8, -46], [6.8, -62], [-24, -95], [24, -95], [72, -92], [-58, -60], [66, 36.5]]) { CITY.lamps.push({ x: A.cx + x, z: A.cz + z, yaw: 0 }); }
  // --- parked cars, and small things that fly when hit: 0 bench, 1 flower pot, 2 parasol, 3 flower bed (gets flattened)
  [[-44, 73.5, 1], [-48, 73.5, 1], [-52, 73.5, 1], [-60, 73.5, 1], [40, 74, 1], [44, 74, 1], [52, 74, 1], [-84, 78, 0], [-101, 88, 1], [58, 8, 0], [58, -6, 0], [100, 40.3, 0], [-52, 40.3, 0], [88, 51.7, 0], [-112, 51.7, 0], [-14, -96.6, 0], [14, -96.6, 0], [26, -96.6, 0], [74, 100, 1], [80, 100, 1], [97, -40, 1], [76, -96, 0],
    [-26, 40.3, 0], [30, 40.3, 0], [60, 51.7, 0], [-30, 51.7, 0], [66, -36, 0], [-50, -39.5, 0], [-28, -96.6, 0], [58, 3, 0]].forEach(([x, z, up], i) => parkCar(CITY, A.cx + x, A.cz + z, up ? (i & 1 ? 0 : Math.PI) : (i & 1 ? 1 : -1) * Math.PI / 2, i));
  const prop = (x, z, k, yaw) => CITY.props.push({ x: A.cx + x, z: A.cz + z, k, yaw: yaw || 0, down: false });
  for (let x = -20; x <= 20; x += 4) if (Math.abs(x) > 3) prop(x, 35, 1);
  both(s => { for (const z of [-6, -1, 5, 10]) prop(s * 22, z, 0, -s * Math.PI / 2); for (const z of [68, 77, 86, 104]) prop(s * 5.4, z, 0, -s * Math.PI / 2); for (const z of [-66, -50]) prop(s * 6.6, z, 0, -s * Math.PI / 2); for (const x of [15, 19]) prop(s * x, -92, 1); });
  for (const [x, z] of [[40, -40], [44, -40], [48, -40], [52, -40], [40, -36.4], [44.5, -36.4], [-94, 5], [-86, 5], [-94, 24], [-86, 24]]) prop(x, z, x < 0 ? 0 : 2, x < 0 ? (x < -90 ? Math.PI / 2 : -Math.PI / 2) : 0);
  // beds: round the letters and the bust, on the strips beside the square, along the alley and the boulevard
  for (const z of onTrack ? [] : [-24.4, -20.4]) for (let x = -9.2; x <= 9.3; x += 4.6) prop(x, z, 3);
  for (const x of [-3.6, 3.6]) prop(bx + x, -1.6, 3, Math.PI / 2);
  both(s => { for (const z of [-19, -15.5]) prop(s * 28, z, 3); for (const z of [-38.5, -46, -54.5]) prop(s * 11, z, 3, Math.PI / 2); for (const z of [67.8, 77, 86.2, 95.4]) prop(s * 12.5, z, 3, Math.PI / 2); for (const x of [39, 44.5]) prop(s * x, 35.4, 3); });
  if (onTrack) for (const list of [CITY.blocks, CITY.trees, CITY.lamps, CITY.props, CITY.cars, CITY.areas]) for (const o of list) {
    const area = list === CITY.areas, box = o.x0 !== undefined, x = box ? (o.x0 + o.x1) / 2 : o.x, z = box ? (o.z0 + o.z1) / 2 : o.z, d = o.weak ? 0 : area ? townShift(x, z) : townShift(x - A.cx, z - A.cz);
    if (box) { o.z0 += d; o.z1 += d; } else o.z += d; if (o.roofBox) o.roofBox = [o.roofBox[0], o.roofBox[1], o.roofBox[2] + d, o.roofBox[3] + d];
  }
  if (onTrack) furnishTrack(CITY); // clears the road and lines it with new things
  for (const t of CITY.trees) if (t.k < 2) CITY.posts.push(t.post = { x: t.x, z: t.z, r: t.k ? 0.5 : 0.36, kind: 'tree', weak: 'tree', h: 6, it: t, down: false });
  for (const l of CITY.lamps) CITY.posts.push(l.post = { x: l.x, z: l.z, r: 0.16, kind: 'lamp', weak: 'lamp', h: 7, it: l, down: false });
  if (onTrack) return CITY;
  // --- ramps
  const ramp = (x, z, d, len, wid, h, kind, mega) => { const yaw = d * deg; return { arena: true, x: A.cx + x, z: A.cz + z, y: 0, len, wid, h, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw), trackIdx: 0, lat: 0, kind, mega }; };
  A.ramps = [ramp(-62, 46, 90, 11, 7, 2.6, 'kick', [9, 5.2]), ramp(62, 46, -90, 11, 7, 2.6, 'kick', [9, 5.2]), ramp(0, -54, 0, 11, 7, 2.5, 'kick', [9, 5.0]), ramp(0, 82, 180, 11, 7.2, 2.6, 'kick', [9, 5.2]),
    ramp(-92, -74, 0, 23, 7.4, 2.5, 'table', [-11.5, 4.4]), ramp(80, -86, -90, 11, 7, 2.5, 'kick', [9, 5.0]), ramp(-62, 86, -90, 10, 7, 2.4, 'kick', [8, 4.9])];
  A.ramps.forEach((r, i) => { r.id = i; r.reach = Math.hypot(r.len, r.wid) / 2; });
  // where everybody starts: the player in front of the square, the others all over town. [x, z, heading in degrees]
  A.spawns = [[0, 46, 180], [-100, 46, 90], [100, 46, -90], [0, -34, 0], [-92, -50, 180], [100, -92, -90], [0, 108, 180], [-44, 86, -90], [74, 10, 180], [-50, -78, 180]];
  return CITY;
}
ARENAS.city.city = CITY; // planned at the end of 29-town-break.js

// ---------------------------------------------------------------------
//  ground, solid things, and a map of where a car fits
// ---------------------------------------------------------------------
const NAV = { n: 96, cell: 2.5, gap: null, sight: null, surf: null }; // gap: metres from the middle of a cell to the nearest solid thing; sight: 1 = a house in the way
const navI = (v, c) => clamp(Math.floor((v - c + CITY.half) / NAV.cell), 0, NAV.n - 1), navAt = (x, z) => navI(z, ARENAS.city.cz) * NAV.n + navI(x, ARENAS.city.cx);
const navX = (k) => ARENAS.city.cx - CITY.half + (k % NAV.n + 0.5) * NAV.cell, navZ = (k) => ARENAS.city.cz - CITY.half + (Math.floor(k / NAV.n) + 0.5) * NAV.cell;
const nearKey = (x, z) => (Math.floor(x / 8) + 500) * 1000 + Math.floor(z / 8) + 500; // solid things by 8 m squares
function cityPrepare() {
  CITY = ARENAS.city.city; if (CITY.ready) return; CITY.ready = true;
  const A = ARENAS.city, S = CITY.half * 2;
  // surfaces, a cell per metre
  NAV.surf = new Uint8Array(S * S).fill(ASPHALT);
  for (const a of CITY.areas) for (let z = a.z0; z < a.z1; z++) for (let x = a.x0; x < a.x1; x++) {
    if (a.e && ((x + 0.5 - (a.x0 + a.x1) / 2) / (a.x1 - a.x0)) ** 2 + ((z + 0.5 - (a.z0 + a.z1) / 2) / (a.z1 - a.z0)) ** 2 > 0.25) continue;
    const i = Math.floor(x + CITY.half), j = Math.floor(z + CITY.half); if (i >= 0 && j >= 0 && i < S && j < S) NAV.surf[j * S + i] = a.surf;
  }
  indexTown(CITY);
  NAV.gap = new Float32Array(NAV.n * NAV.n); NAV.sight = new Uint8Array(NAV.n * NAV.n);
  for (let k = 0; k < NAV.gap.length; k++) navCell(k);
}
function navCell(k) { // room and sight at one cell
  { const A = ARENAS.city, x = navX(k), z = navZ(k); NAV.sight[k] = 0; let g = CITY.half - Math.max(Math.abs(x - A.cx), Math.abs(z - A.cz));
    for (const b of CITY.blocks) { if (b.down) continue; const d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1)); if (d < g) g = d; if (d < 0.6 && b.h > 2) NAV.sight[k] = 1; }
    for (const c of CITY.cars) if (!c.moved) { const d = Math.hypot(c.x - x, c.z - z) - 1.7; if (d < g) g = d; }
    for (const p of CITY.posts) { if (p.down) continue; const d = Math.hypot(p.x - x, p.z - z) - p.r; if (d < g) g = d; if (p.r > 3 && d < 0.6) NAV.sight[k] = 1; }
    for (const r of A.ramps) { const [lx, lz] = rampLocal(r, x, z), d = Math.hypot(Math.max(0, Math.abs(lx) - r.wid / 2), Math.max(0, Math.abs(lz) - r.len / 2)); if (d < g) g = d; }
    NAV.gap[k] = g;
  }
}
// something is gone (or back again): there is more (or less) room around it
function navRefresh(x, z) { if (MODE !== 'arena' || CITY.track) return; const c = navAt(x, z), a = c % NAV.n, b = Math.floor(c / NAV.n); for (let j = Math.max(0, b - 4); j <= Math.min(NAV.n - 1, b + 4); j++) for (let i = Math.max(0, a - 4); i <= Math.min(NAV.n - 1, a + 4); i++) navCell(j * NAV.n + i); }
function indexTown(CITY) {
  // corners of houses that stick out (not hidden inside the next block)
  for (const b of CITY.blocks) b.corners = [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]].filter(([x, z]) => !CITY.blocks.some(o => o !== b && !o.weak && x >= o.x0 - 0.01 && x <= o.x1 + 0.01 && z >= o.z0 - 0.01 && z <= o.z1 + 0.01));
  const reg = (NEAR, o, x0, x1, z0, z1) => { for (let i = Math.floor((x0 - 3) / 8); i <= Math.floor((x1 + 3) / 8); i++) for (let j = Math.floor((z0 - 3) / 8); j <= Math.floor((z1 + 3) / 8); j++) { const k = (i + 500) * 1000 + j + 500; if (!NEAR.has(k)) NEAR.set(k, []); NEAR.get(k).push(o); } };
  for (const b of CITY.blocks) reg(CITY.near, b, b.x0, b.x1, b.z0, b.z1); for (const p of CITY.posts) reg(CITY.near, p, p.x - p.r, p.x + p.r, p.z - p.r, p.z + p.r);
  for (const p of CITY.props) reg(CITY.small, p, p.x, p.x, p.z, p.z); for (const t of CITY.trees) if (t.k === 2) reg(CITY.small, t, t.x, t.x, t.z, t.z);
}
const CAR_GAP = 1.7; // a cell nearer than this to something solid is closed to the middle of a car
const cityFree = (x, z, gap) => NAV.gap[navAt(x, z)] >= (gap || CAR_GAP);
function navLine(x0, z0, x1, z1, gap, map) { // is the straight way free
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 1.6);
  for (let i = 1; i <= n; i++) { const k = navAt(lerp(x0, x1, i / n), lerp(z0, z1, i / n)); if (map ? map[k] : NAV.gap[k] < gap) return false; }
  return true;
}
// can one car see another: houses hide it in the town, distance everywhere
const canSee = (a, b, range) => { const d = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z); return d < range && (!ARENA.city || navLine(a.pos.x, a.pos.z, b.pos.x, b.pos.z, 0, NAV.sight)); };
function navFree(x, z, gap) { // the nearest open cell
  const k0 = navAt(x, z); if (NAV.gap[k0] >= gap) return k0;
  const cx = k0 % NAV.n, cz = Math.floor(k0 / NAV.n); let best = -1, bd = 1e9;
  for (let r = 1; r < 14 && best < 0; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const a = cx + i, b = cz + j; if (a < 0 || b < 0 || a >= NAV.n || b >= NAV.n) continue;
    const k = b * NAV.n + a, d = Math.hypot(navX(k) - x, navZ(k) - z); if (NAV.gap[k] >= gap && d < bd) { bd = d; best = k; }
  }
  return best < 0 ? k0 : best;
}
// A*: shortest way round the houses, a little shy of walls, trees and the storm. Points from the first step to the goal
const _navA = { g: new Float32Array(9216), from: new Int32Array(9216), seen: new Uint32Array(9216), done: new Uint32Array(9216), run: 0, hk: new Int32Array(40000), hf: new Float32Array(40000) };
function navPath(x0, z0, x1, z1) {
  const V = _navA, N = NAV.n, s = navFree(x0, z0, CAR_GAP), t = navFree(x1, z1, CAR_GAP), tx = t % N, tz = Math.floor(t / N), run = ++V.run, sr = STATE.stormR || 999; let hn = 0;
  const h = (k) => { const a = Math.abs(k % N - tx), b = Math.abs(Math.floor(k / N) - tz); return (Math.max(a, b) + 0.414 * Math.min(a, b)) * 1.15; };
  const push = (k, f) => { if (hn >= 39999) return; let i = hn++; while (i > 0) { const p = i - 1 >> 1; if (V.hf[p] <= f) break; V.hf[i] = V.hf[p]; V.hk[i] = V.hk[p]; i = p; } V.hf[i] = f; V.hk[i] = k; };
  const pop = () => { const k = V.hk[0], f = V.hf[--hn], q = V.hk[hn]; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= hn) break; if (c + 1 < hn && V.hf[c + 1] < V.hf[c]) c++; if (V.hf[c] >= f) break; V.hf[i] = V.hf[c]; V.hk[i] = V.hk[c]; i = c; } V.hf[i] = f; V.hk[i] = q; return k; };
  V.g[s] = 0; V.from[s] = -1; V.seen[s] = run; push(s, h(s)); let found = false;
  while (hn) {
    const k = pop(); if (V.done[k] === run) continue; V.done[k] = run; if (k === t) { found = true; break; }
    const x = k % N, z = Math.floor(k / N);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if (!i && !j) continue; const a = x + i, b = z + j; if (a < 0 || b < 0 || a >= N || b >= N) continue;
      const q = b * N + a, gap = NAV.gap[q]; if (gap < CAR_GAP && q !== t || V.done[q] === run) continue;
      if (i && j && (NAV.gap[z * N + a] < CAR_GAP || NAV.gap[b * N + x] < CAR_GAP)) continue;
      const g = V.g[k] + (i && j ? 1.414 : 1) * (1 + Math.max(0, 4.5 - gap) * 0.35 + (Math.hypot(navX(q) - ARENAS.city.cx, navZ(q) - ARENAS.city.cz) > sr - 3 ? 4 : 0));
      if (V.seen[q] === run && g >= V.g[q]) continue;
      V.seen[q] = run; V.g[q] = g; V.from[q] = k; push(q, g + h(q));
    }
  }
  if (!found) return [];
  const out = []; for (let k = t; k >= 0; k = V.from[k]) out.push({ x: navX(k), z: navZ(k) }); return out.reverse();
}
// next point to steer at on the way to a goal, and how fast to be there. Null: the goal is in plain view
const _nav = { x: 0, z: 0, vt: 99, turn: 0 };
function navSteer(brain, tx, tz, dt, bold) {
  const car = brain.car, px = car.pos.x, pz = car.pos.z, P = brain.path || (brain.path = { pts: [], t: 0, tx: 1e9, tz: 0 });
  if (navLine(px, pz, tx, tz, 2.1)) { P.t = 0; return null; }
  P.t -= dt;
  if (P.t <= 0 || P.t < 0.7 && Math.hypot(P.tx - tx, P.tz - tz) > 9) { P.t = 1.1 + Math.random() * 0.2; P.tx = tx; P.tz = tz; P.pts = navPath(px, pz, tx, tz); }
  const pts = P.pts; if (!pts.length) return null;
  // drop what is behind, then look as far along the way as the car has a free line
  let i0 = 0, bd = 1e9; for (let i = 0; i < Math.min(pts.length, 16); i++) { const d = Math.hypot(pts[i].x - px, pts[i].z - pz); if (d < bd) { bd = d; i0 = i; } } if (i0) pts.splice(0, i0);
  let i = Math.min(2, pts.length - 1); while (i + 1 < pts.length && i < 26 && navLine(px, pz, pts[i + 1].x, pts[i + 1].z, 2.6)) i++;
  const p = pts[i], q = pts[Math.min(pts.length - 1, i + 5)], d = Math.hypot(p.x - px, p.z - pz);
  _nav.x = p.x; _nav.z = p.z; _nav.vt = 99; _nav.turn = 0;
  if (i + 1 < pts.length) { // a bend there: slow down in time
    const a = Math.abs(wrapAngle(Math.atan2(q.x - p.x, q.z - p.z) - Math.atan2(p.x - px, p.z - pz))), vc = lerp(30, 9.5, Math.min(1, a / 1.5)) * (bold || 1);
    _nav.turn = a; _nav.vt = Math.sqrt(vc * vc + 2 * 8 * Math.max(0, d - 5));
  }
  return _nav;
}
function cityGround(x, z, o) {
  const A = ARENA, S = CITY.half * 2, i = clamp(Math.floor(x - A.cx + CITY.half), 0, S - 1), j = clamp(Math.floor(z - A.cz + CITY.half), 0, S - 1);
  o.h = 0; o.surf = NAV.surf[j * S + i]; o.rampIdx = -1; o.lateral = 0; o.s = 0; o.idx = 0;
  for (let k = 0; k < A.ramps.length; k++) {
    const r = A.ramps[k]; if (Math.abs(x - r.x) > r.reach || Math.abs(z - r.z) > r.reach) continue;
    const [lx, lz] = rampLocal(r, x, z); if (Math.abs(lx) <= r.wid * 0.5 && Math.abs(lz) <= r.len * 0.5) { o.h = rampProfile(r, lz); o.surf = RAMP; o.rampIdx = k; break; }
  }
  return o;
}
const citySolid = (x, z) => (CITY.near.get(nearKey(x, z)) || []).some(o => o.down ? false : o.r ? Math.hypot(x - o.x, z - o.z) < o.r : x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1);
// houses, trunks and posts against the body of a car; adds to the wall contacts
function cityContacts(car, n) {
  const list = CITY.near.get(nearKey(car.pos.x, car.pos.z)); if (!list) return n;
  const F = car._F, S = car._S, x = car.pos.x, z = car.pos.z, reach = Math.hypot(car.halfL, car.halfW) + 0.1, mu = WALL.arenaMu;
  for (const o of list) {
    if (o.down || car.pos.y > o.h + 0.6) continue;
    const n0 = n;
    if (o.r) { if (n < _contacts.length && Math.hypot(o.x - x, o.z - z) < reach + o.r) n = car.postContact(n, o); if (n > n0 && o.weak && breakThrough(car, o, n0, n)) n = n0; continue; }
    if (x < o.x0 - reach || x > o.x1 + reach || z < o.z0 - reach || z > o.z1 + reach) continue;
    for (const [a, b] of WALL_PROBES) {
      const px = x + S.x * a * car.halfW + F.x * b * car.halfL, pz = z + S.z * a * car.halfW + F.z * b * car.halfL;
      if (px <= o.x0 || px >= o.x1 || pz <= o.z0 || pz >= o.z1 || n >= _contacts.length) continue;
      let pen = 1e9, nx = 0, nz = 0; // out through the side the car is on
      if (x > o.x1 && o.x1 - px < pen) { pen = o.x1 - px; nx = 1; nz = 0; } if (x < o.x0 && px - o.x0 < pen) { pen = px - o.x0; nx = -1; nz = 0; }
      if (z > o.z1 && o.z1 - pz < pen) { pen = o.z1 - pz; nx = 0; nz = 1; } if (z < o.z0 && pz - o.z0 < pen) { pen = pz - o.z0; nx = 0; nz = -1; }
      if (pen < 1e8) n = addContact(n, px, pz, nx, nz, pen, mu);
    }
    for (const [cx, cz] of o.corners) { // the corner of a house in the side of the car
      const a = (cx - x) * S.x + (cz - z) * S.z, b = (cx - x) * F.x + (cz - z) * F.z, pa = car.halfW - Math.abs(a), pb = car.halfL - Math.abs(b); if (pa <= 0 || pb <= 0 || n >= _contacts.length) continue;
      const l = Math.hypot(F.x, F.z) || 1; n = pa < pb ? addContact(n, cx, cz, -Math.sign(a) * F.z / l, Math.sign(a) * F.x / l, pa, mu) : addContact(n, cx, cz, -Math.sign(b) * F.x / l, -Math.sign(b) * F.z / l, pb, mu);
    }
    if (n > n0 && o.weak && breakThrough(car, o, n0, n)) n = n0;
  }
  return n;
}
function cityMinimap(c) {
  const A = ARENA, H = CITY.half; mmBounds = { minX: A.cx - H, maxX: A.cx + H, minZ: A.cz - H, maxZ: A.cz + H }; mmScale = 276 / (2 * H); mmOX = mmOZ = 12;
  const rect = (a, dx, dz) => { c.beginPath(); if (a.e) c.ellipse(mmX((a.x0 + a.x1) / 2 + dx), mmY((a.z0 + a.z1) / 2 + dz), (a.x1 - a.x0) / 2 * mmScale, (a.z1 - a.z0) / 2 * mmScale, 0, 0, 6.29); else c.rect(mmX(a.x0 + dx), mmY(a.z0 + dz), (a.x1 - a.x0) * mmScale, (a.z1 - a.z0) * mmScale); c.fill(); };
  c.fillStyle = '#525a66'; c.fillRect(12, 12, 276, 276); c.save(); c.beginPath(); c.rect(12, 12, 276, 276); c.clip();
  for (const a of CITY.areas) { c.fillStyle = a.surf === LAWN ? '#4e7a3c' : a.surf === PAVING ? '#8d8a86' : a.surf === GRAVEL ? '#8b7f6c' : '#525a66'; rect(a, A.cx, A.cz); }
  for (const p of CITY.posts) if (p.kind === 'tree') { c.fillStyle = '#35602b'; c.beginPath(); c.arc(mmX(p.x), mmY(p.z), 2.4, 0, 6.29); c.fill(); }
  c.fillStyle = '#e4ddd0'; for (const b of CITY.blocks) if (!b.weak) rect(b, 0, 0); for (const p of CITY.posts) if (p.r > 3) { c.beginPath(); c.arc(mmX(p.x), mmY(p.z), p.r * mmScale, 0, 6.29); c.fill(); }
  A.ramps.forEach(r => { c.save(); c.translate(mmX(r.x), mmY(r.z)); c.rotate(-r.yaw); c.fillStyle = '#facc15'; c.fillRect(-r.wid * mmScale / 2, -r.len * mmScale / 2, r.wid * mmScale, r.len * mmScale); c.restore(); });
  c.restore(); c.strokeStyle = '#c3cedd'; c.lineWidth = 3; c.strokeRect(12, 12, 276, 276);
}
