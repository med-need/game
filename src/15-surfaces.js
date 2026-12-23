// =====================================================================
//  ROAD SURFACES: physics table, surface maps of tracks, road shader, signs
// =====================================================================
const SNOW = 0, ICE = 1, BANK = 2, RAMP = 3, ASPHALT = 4, MUD = 5, GRAVEL = 6, WATER = 7, GRASS = 8, STEEL = 9, PAVING = 10, LAWN = 11;
// mu    grip                          peakX / peakY  slip ratio / slip angle (rad) where the tyre grips best
// fall  shape of the grip curve: 1.5 = grip breaks away sharply past the peak, 1.1 = the tyre digs and keeps pulling
// roll, plough  drag, m/s² and m/s² per m/s of speed        bump  roughness, m        drive  share of engine force that gets through
// stop  hardest braking ABS can hold, m/s²
// dirt  mud picked up (+) or shaken off (-) per metre driven    aqua  grip lost at speed when the tyre floats up
// slide, hiss  volume and pitch of tyre noise                   mark  colour of the tyre track (null: leaves none)
const SURF = [
  { name: 'Сніг',    mu: 0.80, peakX: 0.13, peakY: 0.21, fall: 1.40, roll: 0.25, plough: 0,    bump: 0,     drive: 1, stop: 11.2,    dirt: -0.03, aqua: 0,    spray: 0.4, slide: 1,   hiss: 1400, mark: [0.30, 0.38, 0.47], color: '#e2f0ff' },
  { name: 'Лід',     mu: 0.36, peakX: 0.07, peakY: 0.15, fall: 1.50, roll: 0.10, plough: 0,    bump: 0,     drive: 1, stop: 10.5,    dirt: -0.01, aqua: 0,    spray: 0.0, slide: 0.5, hiss: 3200, mark: [0.62, 0.74, 0.84], color: '#4cc3f7' },
  { name: 'Кучугура', mu: 0.62, peakX: 0.20, peakY: 0.26, fall: 1.20, roll: 3.20, plough: 0,   bump: 0.02,  drive: 1, stop: 9,    dirt: -0.03, aqua: 0,    spray: 1.6, slide: 1,   hiss: 700,  mark: [0.30, 0.38, 0.47], color: '#ffffff' },
  { name: 'Трамплін', mu: 0.92, peakX: 0.11, peakY: 0.17, fall: 1.40, roll: 0.25, plough: 0,   bump: 0,     drive: 1, stop: 14,    dirt: -0.01, aqua: 0,    spray: 0.0, slide: 0.8, hiss: 2000, mark: null, color: '#ffc83d' },
  { name: 'Асфальт', mu: 1.10, peakX: 0.10, peakY: 0.14, fall: 1.48, roll: 0.10, plough: 0,    bump: 0,     drive: 1.14, stop: 17, dirt: -0.025, aqua: 0,   spray: 0.0, slide: 1.3, hiss: 2300, mark: [0.012, 0.013, 0.016], color: '#5b6472' },
  { name: 'Болото',  mu: 0.50, peakX: 0.34, peakY: 0.32, fall: 1.12, roll: 2.60, plough: 0.11, bump: 0.06,  drive: 0.86, stop: 6.5, dirt: 0.09,  aqua: 0,    spray: 1.7, slide: 1.1, hiss: 420,  mark: [0.045, 0.026, 0.012], color: '#8a5a2b' },
  { name: 'Гравій',  mu: 0.70, peakX: 0.22, peakY: 0.28, fall: 1.22, roll: 0.75, plough: 0.01, bump: 0.032, drive: 0.96, stop: 9.4, dirt: -0.02, aqua: 0,    spray: 0.9, slide: 1.2, hiss: 950,  mark: [0.10, 0.09, 0.08], color: '#b3a897' },
  { name: 'Калюжа',  mu: 0.82, peakX: 0.12, peakY: 0.17, fall: 1.40, roll: 0.60, plough: 0.09, bump: 0,     drive: 1, stop: 10,    dirt: -0.08, aqua: 0.62, spray: 2.2, slide: 0.7, hiss: 1700, mark: null, color: '#2f6fb0' },
  { name: 'Узбіччя', mu: 0.58, peakX: 0.22, peakY: 0.27, fall: 1.18, roll: 2.60, plough: 0.02, bump: 0.035, drive: 0.95, stop: 8, dirt: 0.03, aqua: 0,    spray: 0.9, slide: 0.9, hiss: 600,  mark: [0.05, 0.035, 0.018], color: '#6f8f3a' },
  { name: 'Сталь',   mu: 0.98, peakX: 0.10, peakY: 0.15, fall: 1.46, roll: 0.10, plough: 0,    bump: 0,     drive: 1.08, stop: 15, dirt: -0.02, aqua: 0,   spray: 0.0, slide: 1.1, hiss: 3000, mark: [0.03, 0.03, 0.035], color: '#9fb0c6' },
  { name: 'Бруківка', mu: 1.00, peakX: 0.11, peakY: 0.15, fall: 1.44, roll: 0.14, plough: 0,   bump: 0.006, drive: 1.08, stop: 15.5, dirt: -0.025, aqua: 0, spray: 0.0, slide: 1.2, hiss: 1900, mark: [0.03, 0.028, 0.026], color: '#a39b90' },
  { name: 'Газон',   mu: 0.68, peakX: 0.20, peakY: 0.25, fall: 1.20, roll: 1.10, plough: 0.012, bump: 0.02, drive: 0.96, stop: 9.5, dirt: 0.01, aqua: 0,    spray: 0.8, slide: 0.9, hiss: 650,  mark: [0.05, 0.036, 0.018], color: '#5f9a43' }
];
const DIRT_GRIP_LOSS = 0.24;  // how much grip muddy tyres lose on a hard road, until they clean up
const BUMP_FREQ = [0, 0, 0.5, 0, 0, 0.42, 0.95, 0, 0.6, 0, 1.1, 0.5];
const isHard = (id) => id === ASPHALT || id === STEEL || id === PAVING; // rubber marks and smoke instead of ruts and clods
// grip at a given speed: water lifts the tyre between 55 and 110 km/h
function surfaceGrip(id, speed) { const s = SURF[id]; return s.aqua ? s.mu * (1 - s.aqua * smoothstep(15, 31, speed)) : s.mu; }
function surfaceBump(id, x, z) { const b = SURF[id].bump, f = BUMP_FREQ[id]; return b ? (vnoise(x * f, z * f) - 0.5) * 2 * b : 0; }

// ---------- surface map of a track: MAP_W cells across the road, MAP_H along the lap ----------
// The same map drives the physics and the picture, so the car always feels what the player sees.
const MAP_W = 64, MAP_H = 2048;
const MASK_SLOT = { [ASPHALT]: 0, [MUD]: 1, [GRAVEL]: 2, [ICE]: 3, [WATER]: 4 }; // snow is what is left
function buildSurfaceMap(t, zones) {
  const ids = new Uint8Array(MAP_W * MAP_H), a = new Uint8Array(MAP_W * MAP_H * 4), b = new Uint8Array(MAP_W * MAP_H * 4), w = new Float32Array(8);
  for (let r = 0; r < MAP_H; r++) {
    const s = r / MAP_H * TRACK_SAMPLES, i = Math.floor(s), f = s - i, p = t.points[i], q = t.points[idxWrap(i + 1)], n = t.rights[i];
    const cx = lerp(p.x, q.x, f), cz = lerp(p.z, q.z, f);
    for (let c = 0; c < MAP_W; c++) {
      const lat = ((c + 0.5) / MAP_W - 0.5) * ROAD_WIDTH, x = cx + n.x * lat, z = cz + n.z * lat;
      const wob = vnoise(x * 0.22, z * 0.22) - 0.5, fine = vnoise(x * 0.9 + 31, z * 0.9) - 0.5;
      w.fill(0); w[SNOW] = 1;
      for (const o of zones) {
        let d; // metres inside the zone
        if (o.at !== undefined) { const ds = idxDelta(o.at, s) * t.sampleLen / o.rs, dl = (lat - o.lat) / o.rl; d = (1 - Math.hypot(ds, dl)) * Math.min(o.rs, o.rl) + wob * 1.6 + fine * 0.5; }
        else {
          const half = idxWrap(o.to - o.from) / 2;
          d = (half - Math.abs(idxDelta(idxWrap(o.from + half), s))) * t.sampleLen + wob * 6 + fine;
          if (o.band) d = Math.min(d, lat - o.band[0] + wob * 2 + fine, o.band[1] - lat + wob * 2 + fine);
        }
        const k = smoothstep(-0.5, 0.5, d); if (k <= 0) continue;
        for (let j = 0; j < 8; j++) w[j] *= 1 - k; w[o.surf] += k;
      }
      // blown snow along both edges, washed-out gravel where spring has come
      const e = smoothstep(-0.5, 0.5, Math.abs(lat) - 11.3 + wob * 1.6 + fine * 0.8);
      const gr = t.season ? smoothstep(0.3, 0.55, t.season(x, z) + wob * 0.2) : 0;
      for (let j = 0; j < 8; j++) w[j] *= 1 - e; w[SNOW] += e * (1 - gr); w[GRAVEL] += e * gr;
      const k = r * MAP_W + c; let best = 0;
      for (let j = 1; j < 8; j++) if (w[j] > w[best]) best = j;
      ids[k] = best;
      for (const j in MASK_SLOT) { const sl = MASK_SLOT[j]; (sl < 4 ? a : b)[k * 4 + sl % 4] = Math.round(w[j] * 255); }
    }
  }
  return { ids, a, b };
}
function maskTexture(data) {
  const t = new THREE.DataTexture(data, MAP_W, MAP_H, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
  return t;
}
// a track through a town: [half width of the carriageway, its surface, what lies beside it], by the kind of place
const TOWN_STREET = 0, TOWN_SQUARE = 1, TOWN_STADIUM = 2, TOWN_PARK = 3;
const TOWN_LANES = [[8.5, ASPHALT, PAVING], [0, PAVING, PAVING], [9, GRAVEL, LAWN], [7.5, PAVING, LAWN]];
// surface of the current track at sample position s and lateral offset
function roadSurface(s, lat) {
  if (TRACK.town) { const l = TOWN_LANES[TRACK.town[idxWrap(Math.floor(s))]]; return Math.abs(lat) < l[0] ? l[1] : l[2]; }
  if (!TRACK.map) return iceAt(s, lat) ? ICE : SNOW;
  const r = Math.floor(s / TRACK_SAMPLES * MAP_H) % MAP_H, c = clamp(Math.floor((lat / ROAD_WIDTH + 0.5) * MAP_W), 0, MAP_W - 1);
  return TRACK.map.ids[r * MAP_W + c];
}

// ---------- tileable detail textures (one array layer per surface) ----------
const SURF_TEX_SIZE = 512, LAYER_TILE = [8, 6, 8, 5, 10]; // metres per repeat: snow, asphalt, mud, gravel, ice
function tileNoise(u, v, f, seed) {
  const x = u * f, y = v * f, xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (i, j) => _perm[_perm[((i % f) + seed) & 255] + (j % f)] / 255;
  const a = xf * xf * (3 - 2 * xf), b = yf * yf * (3 - 2 * yf);
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), a), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), a), b);
}
const tileFbm = (u, v, f, seed) => tileNoise(u, v, f, seed) * 0.53 + tileNoise(u, v, f * 2, seed + 9) * 0.27 + tileNoise(u, v, f * 4, seed + 21) * 0.2;
const _cell = { d1: 0, d2: 0, id: 0 };
function tileCells(u, v, f, seed) { // distances to the two nearest scattered points
  const x = u * f, y = v * f, xi = Math.floor(x), yi = Math.floor(y); let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = (xi + i + f) % f, cy = (yi + j + f) % f, h = _perm[_perm[(cx + seed) & 255] + cy], h2 = _perm[h + 1];
    const d = Math.hypot(xi + i + 0.15 + h / 255 * 0.7 - x, yi + j + 0.15 + h2 / 255 * 0.7 - y);
    if (d < d1) { d2 = d1; d1 = d; id = h; } else if (d < d2) d2 = d;
  }
  _cell.d1 = d1; _cell.d2 = d2; _cell.id = id; return _cell;
}
// each painter returns [r, g, b, height 0..1, roughness 0..1]
const SURF_PAINT = [
  (u, v) => { const n = tileFbm(u, v, 10, 3), g = tileNoise(u, v, 170, 5), t = 198 + n * 40 + g * 16; return [t - 5, t, Math.min(255, t + 8), n * 0.7 + g * 0.3, 0.86]; },
  (u, v) => {
    const g = tileNoise(u, v, 210, 7), n = tileFbm(u, v, 5, 11), c = tileCells(u + (n - 0.5) * 0.06, v + (g - 0.5) * 0.006, 4, 40);
    const crack = c.id > 185 ? smoothstep(0.018, 0.004, c.d2 - c.d1) : 0, t = (60 + n * 26 + (g - 0.5) * 34) * (1 - crack * 0.6);
    return [t, t * 1.01, t * 1.05, 0.55 + g * 0.35 - crack * 0.5, 0.92 - n * 0.14];
  },
  (u, v) => {
    const n = tileFbm(u, v, 7, 60), m = tileFbm(u, v, 26, 71), wet = smoothstep(0.5, 0.36, n), t = 0.6 + m * 0.6 - wet * 0.15;
    return [96 * t, 68 * t, 43 * t, n * 0.6 + m * 0.4, 0.9 - wet * 0.66];
  },
  (u, v) => {
    const c = tileCells(u, v, 34, 90), dome = Math.max(0, 1 - c.d1 * 1.5), tone = 96 + (c.id % 64) * 1.25, warm = (c.id & 7) / 7, s = tileNoise(u, v, 200, 95), t = (tone + s * 20) * (0.5 + dome * 0.62);
    return [t * (1.0 + warm * 0.05), t * 0.97, t * (0.95 - warm * 0.1), dome, 0.93];
  },
  (u, v) => {
    const n = tileFbm(u, v, 4, 120), w = (n - 0.5) * 0.12, c = tileCells(u + w, v - w, 5, 130), a = smoothstep(0.03, 0.0, c.d2 - c.d1);
    const c2 = tileCells(u - w, v + w, 13, 150), b = c2.id > 150 ? smoothstep(0.035, 0, c2.d2 - c2.d1) * 0.5 : 0, k = Math.min(1, a * 0.8 + b), frost = smoothstep(0.55, 0.8, tileFbm(u, v, 9, 170));
    const m = Math.min(1, k + frost * 0.55);
    return [lerp(92 + n * 34, 226, m), lerp(142 + n * 36, 240, m), lerp(176 + n * 34, 250, m), 0.5 - k * 0.4, 0.07 + frost * 0.35 + k * 0.3];
  }
];
const LAYER_RELIEF = [2.2, 1.6, 6.5, 4.2, 1.2];
let _surfTex = null;
function surfaceTextures() {
  if (_surfTex) return _surfTex;
  const S = SURF_TEX_SIZE, L = SURF_PAINT.length, col = new Uint8Array(S * S * 4 * L), nrm = new Uint8Array(S * S * 4 * L), h = new Float32Array(S * S);
  for (let l = 0; l < L; l++) {
    const o = l * S * S * 4;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, c = SURF_PAINT[l](x / S, y / S), k = o + i * 4;
      h[i] = c[3]; col[k] = clamp(c[0], 0, 255); col[k + 1] = clamp(c[1], 0, 255); col[k + 2] = clamp(c[2], 0, 255); col[k + 3] = clamp(c[3], 0, 1) * 255; nrm[k + 2] = c[4] * 255; nrm[k + 3] = 255;
    }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const at = (i, j) => h[((y + j + S) % S) * S + ((x + i + S) % S)], k = o + (y * S + x) * 4;
      const nx = (at(-1, 0) - at(1, 0)) * LAYER_RELIEF[l], ny = (at(0, -1) - at(0, 1)) * LAYER_RELIEF[l], il = 1 / Math.hypot(nx, ny, 1);
      nrm[k] = (nx * il * 0.5 + 0.5) * 255; nrm[k + 1] = (ny * il * 0.5 + 0.5) * 255;
    }
  }
  const make = (data) => {
    const t = new THREE.DataArrayTexture(data, S, S, L); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t;
  };
  return (_surfTex = { col: make(col), nrm: make(nrm) });
}

// ---------- road material: blends the layers by the surface map ----------
function createSurfaceRoadMaterial(track) {
  const tex = surfaceTextures(), mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const u = {
    uCol: { value: tex.col }, uNrm: { value: tex.nrm }, uMaskA: { value: maskTexture(track.map.a) }, uMaskB: { value: maskTexture(track.map.b) }, uLen: { value: track.length },
    // whole repeats along the lap, so the texture closes without a seam
    uTile: { value: LAYER_TILE.map(m => new THREE.Vector2(1 / m, Math.round(track.length / m) / track.length)) }
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 road; varying vec2 vRoad;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = road;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vRoad; uniform highp sampler2DArray uCol, uNrm; uniform sampler2D uMaskA, uMaskB; uniform float uLen; uniform vec2 uTile[5];
      vec3 rdCol; vec3 rdN; float rdRough, rdSum;
      float rut(float x, float c, float w){ float d=(x-c)/w; return exp(-d*d); }
      void layer(int i, float w, vec2 dx, vec2 dy, float dark, float gloss){
        if (w < 0.004) return;
        vec3 uvw = vec3(vRoad*uTile[i], float(i));
        vec4 c = textureGrad(uCol, uvw, dx*uTile[i], dy*uTile[i]), n = textureGrad(uNrm, uvw, dx*uTile[i], dy*uTile[i]);
        float k = w*w*(0.25 + c.a); // taller grains win at the borders
        rdCol += k*pow(c.rgb, vec3(2.2))*dark; rdN += k*vec3(n.xy*2.0-1.0, 1.0); rdRough += k*n.b*gloss; rdSum += k;
      }`)
      .replace('#include <map_fragment>', `
      { vec2 dx = dFdx(vRoad), dy = dFdy(vRoad), muv = vec2(vRoad.x/${ROAD_WIDTH.toFixed(1)}+0.5, vRoad.y/uLen);
        vec4 wa = texture2D(uMaskA, muv); float ww = texture2D(uMaskB, muv).r, ws = max(0.0, 1.0-dot(wa, vec4(1.0))-ww);
        float sway = sin(vRoad.y*6.28318*floor(uLen/47.0)/uLen)*0.7, x = vRoad.x + sway;
        float ruts = min(1.0, rut(x,-6.2,0.9)+rut(x,-2.6,0.8)+rut(x,2.4,0.8)+rut(x,6.0,0.9));
        rdCol = vec3(0.0); rdN = vec3(0.0); rdRough = 0.0; rdSum = 1e-4;
        // slow light-dark drift hides the repeating tiles
        vec2 mv = vRoad*vec2(0.021, floor(uLen*0.016)/uLen), mdx = dx*0.021, mdy = dy*0.021; float macro = textureGrad(uCol, vec3(mv, 2.0), mdx, mdy).a - 0.45;
        layer(0, ws, dx, dy, 1.0-ruts*0.2, 1.0-ruts*0.15);
        layer(1, wa.x, dx, dy, 1.0-ruts*0.16, 1.0);
        layer(2, wa.y, dx, dy, 1.0-ruts*0.45, 1.0-ruts*0.6);
        layer(3, wa.z, dx, dy, 1.0-ruts*0.22, 1.0);
        layer(4, wa.w, dx, dy, 1.0, 1.0);
        float kw = ww*ww; rdCol += kw*vec3(0.018,0.026,0.034); rdN += kw*vec3(0.0,0.0,1.0); rdRough += kw*0.03; rdSum += kw;
        rdCol *= (1.0 + macro*1.1*(1.0-ws*0.7))/rdSum; rdRough /= rdSum;
        // painted lines on asphalt: worn edges and a dashed centre line
        float px = fwidth(vRoad.x), edge = smoothstep(0.1+px, 0.1, abs(abs(vRoad.x)-10.2)), dash = smoothstep(0.1+px, 0.1, abs(vRoad.x))*step(0.45, fract(vRoad.y*floor(uLen/9.0)/uLen));
        float wear = textureGrad(uCol, vec3(vRoad*uTile[2]*1.7, 2.0), dx*uTile[2]*1.7, dy*uTile[2]*1.7).a;
        float paint = max(edge, dash)*smoothstep(0.8, 1.0, wa.x)*smoothstep(0.24, 0.42, wear)*0.85;
        rdCol = mix(rdCol, vec3(0.72), paint); rdRough = mix(rdRough, 0.6, paint);
        diffuseColor.rgb *= rdCol; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rdRough, 0.03, 1.0);')
      .replace('#include <normal_fragment_maps>', `
      { vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vRoad), s1 = dFdy(vRoad);
        vec3 q1p = cross(q1, normal), q0p = cross(normal, q0), T = q1p*s0.x + q0p*s1.x, B = q1p*s0.y + q0p*s1.y;
        float det = max(dot(T,T), dot(B,B)), sc = det == 0.0 ? 0.0 : inversesqrt(det);
        vec3 n = normalize(rdN); normal = normalize(T*(n.x*sc) + B*(n.y*sc) + normal*n.z); }`);
  };
  return mat;
}
function buildSurfaceRoad() {
  const lats = []; for (let c = 0; c <= 6; c++) lats.push(-HALF_ROAD + c * ROAD_WIDTH / 6);
  const g = trackRibbon(0, TRACK_SAMPLES, lats, (p, L, x, z, k) => p.y + liftAt(k, L) + 0.02, (k, c, L) => [L, k * SAMPLE_LEN]);
  g.setAttribute('road', g.attributes.uv); g.deleteAttribute('uv');
  const road = new THREE.Mesh(g, createSurfaceRoadMaterial(TRACK)); road.receiveShadow = true; scene.add(road);
}
// colour of the ground beside the road: snow, or last year's grass turning green where spring has come
function groundTint(x, z, out) {
  const s = TRACK.season(x, z), n = fbm(x * 0.045 + 40, z * 0.045, 3), g = smoothstep(0.62, 0.74, s * 0.62 + n * 0.62), y = smoothstep(0.45, 0.95, s + (vnoise(x * 0.11, z * 0.11) - 0.5) * 0.5);
  out[0] = lerp(1, lerp(0.34, 0.17, y), g); out[1] = lerp(1, lerp(0.27, 0.27, y), g); out[2] = lerp(1, lerp(0.13, 0.06, y), g);
  return g;
}
// snow banks next to mud get splashed
function bankTint(k, L, out) {
  if (TRACK.season) { const p = trackPoints[k], r = trackRights[k]; groundTint(p.x + r.x * L, p.z + r.z * L, out); return; }
  const a = Math.abs(L) - HALF_ROAD; let mud = 0;
  for (let d = -3; d <= 3; d++) { const s = roadSurface(idxWrap(k + d), Math.sign(L) * 9.5); if (s === MUD) mud += 1 / 7; else if (s === GRAVEL) mud += 0.3 / 7; }
  const m = mud * smoothstep(5, 0, a) * 0.85;
  out[0] = lerp(1, 0.2, m); out[1] = lerp(1, 0.12, m); out[2] = lerp(1, 0.065, m);
}

// ---------- road signs: what surface starts here ----------
function buildSurfaceSigns() {
  const pole = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.5, metalness: 0.6 }), poleG = new THREE.CylinderGeometry(0.09, 0.09, 3.6, 8), panelG = new THREE.BoxGeometry(5.2, 1.5, 0.12);
  const faces = {};
  for (const o of TRACK.signs) {
    const name = SURF[o.surf].name.toUpperCase(), i = idxWrap(o.at), p = trackPoints[i], r = trackRights[i], t = trackTangents[i];
    if (!faces[name]) {
      const tex = canvasTex(512, 148, (ctx, w, h) => {
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#0e1a2b'; ctx.fillRect(7, 7, w - 14, h - 14);
        ctx.fillStyle = SURF[o.surf].color; ctx.fillRect(20, 20, 62, h - 40);
        ctx.fillStyle = '#ffffff'; ctx.font = '900 86px "Roboto Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(name, w / 2 + 38, h / 2 + 6, w - 130);
      });
      const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.1 });
      NIGHT_EMISSIVES.push({ mat: m, day: 0.1, night: 0.7 }); faces[name] = [pole, pole, pole, pole, m, m];
    }
    for (const side of [-1, 1]) {
      const L = side * (BARRIER_LAT + 3.4), g = new THREE.Group();
      g.position.set(p.x + r.x * L, p.y + bankProfile(BARRIER_LAT + 3.4 - HALF_ROAD), p.z + r.z * L); g.rotation.y = Math.atan2(-t.x, -t.z);
      for (const px of [-1.8, 1.8]) { const c = new THREE.Mesh(poleG, pole); c.position.set(px, 1.4, -0.12); c.castShadow = true; g.add(c); }
      const panel = new THREE.Mesh(panelG, faces[name]); panel.position.y = 2.9; panel.castShadow = true; g.add(panel); scene.add(g);
    }
  }
}
