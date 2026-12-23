// =====================================================================
//  RENDERER, POST-PROCESSING, SKY, LIGHTS
// =====================================================================
const canvas = $('three-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xd6e4f0, 0.0022);
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 2400);
camera.position.set(0, 40, 40);

const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x8aa0bd, 0.9);
scene.add(hemi);
const SHADOW_RADIUS = 62;
const sunLight = new THREE.DirectionalLight(0xfff1dc, 2.6);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
Object.assign(sunLight.shadow.camera, { near: 5, far: 260, left: -SHADOW_RADIUS, right: SHADOW_RADIUS, top: SHADOW_RADIUS, bottom: -SHADOW_RADIUS });
sunLight.shadow.bias = -0.0003;
sunLight.shadow.normalBias = 0.04;
sunLight.shadow.radius = 2.5;
scene.add(sunLight, sunLight.target);
const sunDir = new THREE.Vector3(0.5, 0.75, 0.35).normalize();

// Pooled point lights for burning wrecks
const fireLightsPool = [];
for (let i = 0; i < 3; i++) {
  const pl = new THREE.PointLight(0xff5a1f, 0, 22, 1.6);
  pl.position.set(0, -50, 0); scene.add(pl); fireLightsPool.push({ light: pl, owner: null });
}
function assignFireLight(car) {
  for (const s of fireLightsPool) if (!s.owner) { s.owner = car; return s; }
  fireLightsPool[0].owner = car; return fireLightsPool[0];
}
function resetFireLights() { for (const s of fireLightsPool) { s.owner = null; s.light.intensity = 0; s.light.position.set(0, -50, 0); } }

// ---------- Sky dome (gradient + sun disc + stars) ----------
const skyUniforms = {
  topColor: { value: new THREE.Color(0x5b8fd6) }, horizonColor: { value: new THREE.Color(0xdfeaf5) }, bottomColor: { value: new THREE.Color(0xe8eff6) },
  sunDir: { value: sunDir.clone() }, sunColor: { value: new THREE.Color(0xfff1dc) }, sunSize: { value: 0.9994 }, stars: { value: 0.0 }
};
const skyMat = new THREE.ShaderMaterial({
  uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`,
  fragmentShader: `uniform vec3 topColor,horizonColor,bottomColor,sunDir,sunColor; uniform float sunSize,stars; varying vec3 vDir;
    float hash(vec3 p){ p=fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    void main(){ vec3 d=normalize(vDir); float h=d.y;
      vec3 col = h>0.0 ? mix(horizonColor, topColor, pow(clamp(h,0.0,1.0),0.55)) : mix(horizonColor, bottomColor, clamp(-h*6.0,0.0,1.0));
      float sd = max(dot(d, normalize(sunDir)),0.0);
      col += sunColor * (pow(sd, 380.0)*1.6 + pow(sd, 12.0)*0.22 + pow(sd,3.0)*0.08);
      col += sunColor * smoothstep(sunSize, sunSize+0.0004, sd) * 6.0;
      if(stars>0.0 && h>0.0){ vec3 c=floor(d*420.0); float s=hash(c); col += vec3(step(0.9975,s))*stars*(0.5+0.5*hash(c+3.1))*smoothstep(0.0,0.25,h); }
      gl_FragColor = vec4(col,1.0);
#include <colorspace_fragment>

    }`
});
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), skyMat);
skyDome.frustumCulled = false; skyDome.renderOrder = -10;
scene.add(skyDome);

const TOD_PRESETS = {
  day: { tint: [1, 1, 1], snowB: 1.0, top: 0x4f86d4, hor: 0xdfeaf5, bot: 0xe8eff6, sun: 0xfff1dc, sunI: 2.7, dir: [0.5, 0.75, 0.35], hs: 0xcfe6ff, hg: 0x8aa0bd, hI: 0.85, fog: 0xd6e4f0, fogD: 0.0021, exp: 0.95, stars: 0, night: false, envI: 0.75, sunSize: 0.9994 },
  sunset: { tint: [0.95, 0.8, 0.78], snowB: 0.9, top: 0x2b3a6b, hor: 0xffad72, bot: 0xd89a86, sun: 0xffa45c, sunI: 2.4, dir: [0.85, 0.2, -0.35], hs: 0xffd2b0, hg: 0x55638f, hI: 0.55, fog: 0xe0ad94, fogD: 0.0024, exp: 1.0, stars: 0.15, night: false, envI: 0.6, sunSize: 0.9992 },
  night: { tint: [0.28, 0.34, 0.48], snowB: 0.45, top: 0x020611, hor: 0x16264a, bot: 0x0b1428, sun: 0x9fb8ff, sunI: 0.42, dir: [-0.35, 0.8, 0.3], hs: 0x3a5684, hg: 0x0b1220, hI: 0.32, fog: 0x0b1528, fogD: 0.0032, exp: 1.15, stars: 1.0, night: true, envI: 0.35, sunSize: 0.9997 }
};
let currentTod = TOD_PRESETS.day;
const pmrem = new THREE.PMREMGenerator(renderer);
let envRT = null;
function applyTimeOfDay(key) {
  const t = currentTod = TOD_PRESETS[key] || TOD_PRESETS.day;
  skyUniforms.topColor.value.setHex(t.top); skyUniforms.horizonColor.value.setHex(t.hor); skyUniforms.bottomColor.value.setHex(t.bot);
  skyUniforms.sunColor.value.setHex(t.sun); skyUniforms.stars.value = t.stars; skyUniforms.sunSize.value = t.sunSize;
  sunDir.set(t.dir[0], t.dir[1], t.dir[2]).normalize(); skyUniforms.sunDir.value.copy(sunDir);
  sunLight.color.setHex(t.sun); sunLight.intensity = t.sunI;
  hemi.color.setHex(t.hs); hemi.groundColor.setHex(t.hg); hemi.intensity = t.hI;
  scene.fog.color.setHex(t.fog); scene.fog.density = t.fogD;
  renderer.toneMappingExposure = t.exp;
  // environment map from the sky only
  const envScene = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat);
  envScene.add(dome);
  const g = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshBasicMaterial({ color: new THREE.Color(t.bot).multiplyScalar(0.8) }));
  g.rotation.x = -Math.PI / 2; g.position.y = -2; envScene.add(g);
  if (envRT) envRT.dispose();
  envRT = pmrem.fromScene(envScene, 0.02);
  scene.environment = envRT.texture;
  scene.environmentIntensity = t.envI;
  dome.geometry.dispose(); g.geometry.dispose(); g.material.dispose();
  if (typeof fxAlpha !== 'undefined') fxAlpha.mat.uniforms.tint.value.setRGB(t.tint[0], t.tint[1], t.tint[2]);
  if (typeof snowMatFall !== 'undefined') snowMatFall.uniforms.bright.value = t.snowB;
  if (typeof setNightProps === 'function') setNightProps(t.night);
}

// ---------- Post-processing ----------
let composer = null, bloomPass = null, vignettePass = null;
const VignetteShader = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0.32 }, hurt: { value: 0.0 }, time: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float amount,hurt,time; varying vec2 vUv;
    float rnd(vec2 c){ return fract(sin(dot(c, vec2(12.9898,78.233))+time)*43758.5453); }
    void main(){ vec4 c=texture2D(tDiffuse,vUv); vec2 d=vUv-0.5; float v=1.0-dot(d,d)*amount*2.2;
      c.rgb*=v; c.rgb=mix(c.rgb, c.rgb*vec3(1.25,0.55,0.5), hurt*smoothstep(0.15,0.75,length(d)));
      c.rgb += (rnd(vUv*vec2(1920.,1080.))-0.5)*0.018; gl_FragColor=c; }`
};
function buildComposer(samples, bloom) {
  if (composer) { composer.dispose(); composer = null; }
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = null;
  if (bloom) {
    bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.4, 0.45, 2.2);
    composer.addPass(bloomPass);
  }
  composer.addPass(new OutputPass());
  vignettePass = new ShaderPass(VignetteShader);
  composer.addPass(vignettePass);
}

const QUALITY_LEVELS = [
  { name: 'ВИСОКА', pr: 2.0, shadow: 2048, samples: 4, bloom: true, post: true, particles: 1.0, snow: 4000, treeShadows: true, carLights: true },
  { name: 'СЕРЕДНЯ', pr: 1.5, shadow: 2048, samples: 2, bloom: true, post: true, particles: 0.8, snow: 2500, treeShadows: false, carLights: true },
  { name: 'ШВИДКА', pr: 1.0, shadow: 1024, samples: 0, bloom: false, post: false, particles: 0.55, snow: 1200, treeShadows: false, carLights: false }
];
let QL = QUALITY_LEVELS[0];
function currentQualityIndex() {
  if (SETTINGS.quality === 'high') return 0;
  if (SETTINGS.quality === 'medium') return 1;
  if (SETTINGS.quality === 'low') return 2;
  return CONFIG.autoLevel;
}
function applyQualitySettings() {
  QL = QUALITY_LEVELS[currentQualityIndex()];
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(Math.max(0.75, Math.min(dpr, QL.pr)));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  CONFIG.particleMult = QL.particles;
  if (sunLight.shadow.mapSize.x !== QL.shadow) {
    sunLight.shadow.mapSize.set(QL.shadow, QL.shadow);
    if (sunLight.shadow.map) { sunLight.shadow.map.dispose(); sunLight.shadow.map = null; }
  }
  if (QL.post) buildComposer(QL.samples, QL.bloom); else if (composer) { composer.dispose(); composer = null; }
  if (typeof setTreeShadows === 'function') setTreeShadows(QL.treeShadows);
  if (typeof setSnowfallCount === 'function') setSnowfallCount(QL.snow);
}

// =====================================================================
//  PROCEDURAL TEXTURES
// =====================================================================
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
// Height field -> normal map texture
function normalMapFromHeight(size, heightFn, strength) {
  const hf = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) hf[y * size + x] = heightFn(x / size, y / size);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const l = hf[y * size + ((x - 1 + size) % size)], r = hf[y * size + ((x + 1) % size)];
    const u = hf[((y - 1 + size) % size) * size + x], d = hf[((y + 1) % size) * size + x];
    let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1; const il = 1 / Math.hypot(nx, ny, nz);
    const i = (y * size + x) * 4;
    data[i] = (nx * il * 0.5 + 0.5) * 255; data[i + 1] = (ny * il * 0.5 + 0.5) * 255; data[i + 2] = (nz * il * 0.5 + 0.5) * 255; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
const RUTS = [{ x: 0.27, w: 0.08, a: 1 }, { x: 0.42, w: 0.05, a: 0.6 }, { x: 0.58, w: 0.05, a: 0.6 }, { x: 0.73, w: 0.08, a: 1 }];
function rutDepth(u) { let d = 0; for (const r of RUTS) d += r.a * Math.exp(-((u - r.x) * (u - r.x)) / (r.w * r.w * 0.5)); return d; }

function createRoadTextures() {
  const map = canvasTex(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#dfe6ee'; ctx.fillRect(0, 0, w, h);
    // compacted ruts
    for (let x = 0; x < w; x++) {
      const d = rutDepth(x / w);
      const v = Math.round(222 - d * 34), b = Math.round(236 - d * 22);
      ctx.fillStyle = `rgb(${v - 6},${v},${b})`; ctx.fillRect(x, 0, 1, h);
    }
    // speckles & tyre prints
    for (let i = 0; i < 26000; i++) {
      const x = Math.random() * w, y = Math.random() * h, d = rutDepth(x / w);
      const v = 200 + Math.random() * 55 - d * 25;
      ctx.fillStyle = `rgba(${v | 0},${(v + 4) | 0},${(v + 10) | 0},${0.25 + Math.random() * 0.3})`;
      const s = 1 + Math.random() * 3; ctx.fillRect(x, y, s, s);
    }
    for (let i = 0; i < 600; i++) {
      const r = RUTS[i % 4], x = (r.x + (Math.random() - 0.5) * r.w) * w, y = Math.random() * h;
      ctx.fillStyle = `rgba(90,110,135,${0.06 + Math.random() * 0.08})`; ctx.fillRect(x - 6, y, 12, 3);
    }
    // loose snow at the edges
    const gl = ctx.createLinearGradient(0, 0, 90, 0); gl.addColorStop(0, 'rgba(250,252,255,1)'); gl.addColorStop(1, 'rgba(250,252,255,0)');
    ctx.fillStyle = gl; ctx.fillRect(0, 0, 90, h);
    const gr = ctx.createLinearGradient(w, 0, w - 90, 0); gr.addColorStop(0, 'rgba(250,252,255,1)'); gr.addColorStop(1, 'rgba(250,252,255,0)');
    ctx.fillStyle = gr; ctx.fillRect(w - 90, 0, 90, h);
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const normal = normalMapFromHeight(512, (u, v) => -rutDepth(u) * 0.6 + fbm(u * 40, v * 40, 3) * 0.5 + (vnoise(u * 160, v * 160) * 0.18), 3.2);
  const rough = canvasTex(256, 256, (ctx, w, h) => {
    for (let x = 0; x < w; x++) { const d = rutDepth(x / w); const v = Math.round(235 - d * 95); ctx.fillStyle = `rgb(${v},${v},${v})`; ctx.fillRect(x, 0, 1, h); }
    for (let i = 0; i < 900; i++) { ctx.fillStyle = 'rgba(40,40,40,0.7)'; ctx.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
  }, false);
  rough.wrapS = rough.wrapT = THREE.RepeatWrapping;
  return { map, normal, rough };
}
function createSnowTextures() {
  const normal = normalMapFromHeight(256, (u, v) => fbm(u * 8, v * 8, 4) + vnoise(u * 64, v * 64) * 0.25, 2.2);
  const rough = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e6e6e6'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) { const v = (Math.random() * 60) | 0; ctx.fillStyle = `rgb(${v},${v},${v})`; ctx.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
  }, false);
  rough.wrapS = rough.wrapT = THREE.RepeatWrapping;
  return { normal, rough };
}
function createRadialTexture(stops) {
  const t = canvasTex(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 63);
    stops.forEach(([o, c]) => g.addColorStop(o, c)); ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  });
  return t;
}
function createIceTexture(seed) {
  const r = mulberry32(seed);
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save(); ctx.translate(w / 2, h / 2);
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, rr = 0.9 + (r() - 0.5) * 0.16; ctx.lineTo(Math.cos(a) * rr * w / 2, Math.sin(a) * rr * h / 2); }
    ctx.closePath();
    const g = ctx.createRadialGradient(0, 0, 10, 0, 0, w / 2);
    g.addColorStop(0, 'rgba(170,215,245,0.95)'); g.addColorStop(0.75, 'rgba(150,200,240,0.85)'); g.addColorStop(1, 'rgba(200,230,250,0.2)');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1;
    for (let i = 0; i < 16; i++) { ctx.beginPath(); let x = (r() - 0.5) * w * 0.7, y = (r() - 0.5) * h * 0.7; ctx.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 50; y += (r() - 0.5) * 50; ctx.lineTo(x, y); } ctx.stroke(); }
    ctx.restore();
  });
}
const contactShadowTex = createRadialTexture([[0, 'rgba(8,14,26,0.85)'], [0.5, 'rgba(8,14,26,0.45)'], [1, 'rgba(8,14,26,0)']]);
const scorchTex = createRadialTexture([[0, 'rgba(8,8,10,0.95)'], [0.55, 'rgba(25,20,18,0.6)'], [1, 'rgba(25,20,18,0)']]);
const glowTex = createRadialTexture([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,255,255,0.5)'], [1, 'rgba(255,255,255,0)']]);

// =====================================================================
//  TRACKS (with elevation). One is current; the variables below always describe it
// =====================================================================
const idxWrap = (i) => ((i % TRACK_SAMPLES) + TRACK_SAMPLES) % TRACK_SAMPLES;
const idxDelta = (from, to) => { let d = to - from; if (d > TRACK_SAMPLES / 2) d -= TRACK_SAMPLES; if (d < -TRACK_SAMPLES / 2) d += TRACK_SAMPLES; return d; };
// front straight in the south heading east; the line is `back` metres before its middle
function ovalPath(cx, cz, half, R, back) {
  const p = [], arc = (x, a0) => { for (let k = 1; k < 9; k++) { const a = a0 - k * Math.PI / 9; p.push([x + Math.cos(a) * R, 0, cz + Math.sin(a) * R]); } };
  const line = (x0, x1, z) => { const n = Math.max(1, Math.round(Math.abs(x1 - x0) / 24)); for (let k = 0; k <= n; k++) p.push([lerp(x0, x1, k / n), 0, z]); };
  line(cx - back, cx + half, cz + R); arc(cx + half, Math.PI / 2);
  line(cx + half, cx - half, cz - R); arc(cx - half, -Math.PI / 2);
  line(cx - half, cx - back, cz + R); p.pop();
  return p;
}
// a line of straight stretches with rounded corners, [x, z, radius of the corner]; starts and ends in the middle of the first stretch
function cornerPath(cx, cz, start, pts) {
  const out = [], n = pts.length, add = (x, z) => out.push([cx + x, 0, cz + z]); let px = start[0], pz = start[1]; add(px, pz);
  const line = (x, z) => { const d = Math.hypot(x - px, z - pz), k = Math.max(1, Math.round(d / 11)); for (let i = 1; i <= k; i++) add(lerp(px, x, i / k), lerp(pz, z, i / k)); px = x; pz = z; };
  for (let i = 0; i < n; i++) {
    const [x, z, r] = pts[i], b = i + 1 < n ? pts[i + 1] : start, l0 = Math.hypot(x - px, z - pz), l1 = Math.hypot(b[0] - x, b[1] - z), ux = (x - px) / l0, uz = (z - pz) / l0, vx = (b[0] - x) / l1, vz = (b[1] - z) / l1;
    const turn = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz), cut = r * Math.tan(Math.abs(turn) / 2), s = Math.sign(turn), ox = x - ux * cut - uz * s * r, oz = z - uz * cut + ux * s * r;
    line(x - ux * cut, z - uz * cut); const a0 = Math.atan2(pz - oz, px - ox), k = Math.max(2, Math.round(Math.abs(turn) * r / 9));
    for (let j = 1; j <= k; j++) { const a = a0 + turn * j / k; add(ox + Math.cos(a) * r, oz + Math.sin(a) * r); } px = x + vx * cut; pz = z + vz * cut;
  }
  line(...start); out.pop(); return out;
}
// lapK: what bots really need for a qualifying lap against the estimate of qualiRun; measure it again when a track or the bots change
const TRACK_DEFS = {
  // winter thaw: every stretch of the road is a different surface
  thaw: {
    name: 'Відлига', lapK: 0.985, tension: 0.5, thaw: true,
    path: [[-60, 0, 40], [-60, 1, -60], [-30, 4, -140], [40, 7, -172], [98, 9, -130], [84, 6, -60], [30, 4, -15], [52, 3, 45], [125, 6, 28], [185, 10, -30], [238, 7, 25], [205, 3, 100], [125, 1, 112], [60, 2, 165], [-20, 1, 172], [-62, 0, 115]],
    // from / to: positions along the lap (0-480); band: metres across the road, minus is the left side; later entries lie on top
    zones: [
      { surf: ASPHALT, from: 446, to: 62 },
      { surf: GRAVEL, from: 106, to: 142 },
      { surf: ASPHALT, from: 142, to: 204 },
      { surf: WATER, at: 163, lat: -5.5, rs: 13, rl: 3.6 }, { surf: WATER, at: 171, lat: 5.5, rs: 10, rl: 3.4 },
      { surf: MUD, from: 204, to: 246 }, { surf: GRAVEL, from: 208, to: 242, band: [5.6, 13] },   // dry way round the outside
      { surf: GRAVEL, from: 254, to: 290 },
      { surf: ICE, from: 300, to: 346, band: [-6.6, 13] },                                         // snow is left on the outside
      { surf: ASPHALT, from: 350, to: 394 },
      { surf: WATER, at: 379, lat: 5, rs: 15, rl: 4 }, { surf: WATER, at: 387, lat: -6, rs: 9, rl: 3 },
      { surf: MUD, from: 394, to: 428 }, { surf: GRAVEL, from: 397, to: 425, band: [-13, -6] },
      { surf: GRAVEL, from: 428, to: 446 }
    ],
    signs: [[ASPHALT, 446], [SNOW, 62], [GRAVEL, 106], [ASPHALT, 142], [MUD, 204], [GRAVEL, 254], [ICE, 300], [ASPHALT, 350], [MUD, 394]],
    ice: [],
    ramps: [{ trackIdx: 32, lat: 0.0, len: 11.5, wid: 7.4, h: 2.4 }, { trackIdx: 148, lat: -2.5, len: 11.0, wid: 7.0, h: 2.2 }, { trackIdx: 362, lat: 2.0, len: 11.5, wid: 7.4, h: 2.4 }]
  },
  // over the pass from winter into spring and back: nearly all asphalt, and a bog road through the forest that the game never mentions
  spring: {
    name: 'Веснянка', lapK: 0.95, tension: 0.5, spring: true,
    path: [[-110, 0, 45], [-110, 1, -50], [-92, 4, -135], [-28, 8, -178], [42, 10, -140], [108, 9, -128], [168, 7, -178], [238, 5, -150], [246, 3, -75], [212, 2, -8], [232, 1.5, 62], [288, 1, 118], [268, 1, 196], [196, 1, 222], [126, 1.5, 190], [60, 2, 172], [-6, 2, 196], [-70, 1, 186], [-108, 0, 130]],
    // 0 = deep winter in the west, 1 = spring in the east
    season: (x, z) => smoothstep(-35, 190, x + (vnoise(x * 0.018 + 9, z * 0.018) - 0.5) * 70),
    zones: [
      { surf: ASPHALT, from: 460, to: 250 }, { surf: ASPHALT, from: 230, to: 20 },
      { surf: SNOW, from: 46, to: 78, band: [-13, -4.5] }, { surf: SNOW, from: 80, to: 100, band: [3.5, 13] },
      { surf: ICE, at: 91, lat: -3.5, rs: 24, rl: 4 }, { surf: SNOW, from: 424, to: 448, band: [4, 13] },
      { surf: WATER, at: 128, lat: 5.5, rs: 13, rl: 3.4 }, { surf: WATER, at: 139, lat: -5, rs: 11, rl: 3.6 }, { surf: WATER, at: 196, lat: 6, rs: 12, rl: 3 },
      { surf: WATER, at: 352, lat: -6, rs: 12, rl: 3.2 }, { surf: WATER, at: 396, lat: 4.5, rs: 14, rl: 3.8 }, { surf: WATER, at: 412, lat: -5.5, rs: 11, rl: 3.4 },
      { surf: GRAVEL, from: 296, to: 318, band: [-13, -5] }
    ],
    signs: [[ICE, 82]],
    ice: [],
    ramps: [{ trackIdx: 30, lat: 0, len: 11.5, wid: 7.4, h: 2.4 }, { trackIdx: 206, lat: -3, len: 11, wid: 7, h: 2.2 }, { trackIdx: 336, lat: 2, len: 11.5, wid: 7.4, h: 2.4 }],
    // half: road; wall: log fence. The path starts and ends on the main road
    cut: { path: [[219, -28], [206, 14], [185, 54], [179, 90], [152, 121], [130, 144], [105, 157], [86, 171], [62, 181]], half: 4.6, wall: 6.4, dip: 1.6,
      pools: [{ at: 0.42, lat: -1.8, rs: 7, rl: 2.6 }, { at: 0.63, lat: 1.6, rs: 6, rl: 2.4 }] }
  },
  // speedway: two straights, two banked turns, anticlockwise. The start line is path[0]
  oval: {
    name: 'Овал', lapK: 0.94, tension: 0.5, grid: 16, tilt: 0.25,
    path: ovalPath(72, 2, 145, 62, 50),
    zones: [{ surf: ASPHALT, from: 470, to: 250 }, { surf: ASPHALT, from: 230, to: 10 }],
    ice: [],
    ramps: [{ trackIdx: 38, lat: 5, len: 11.5, wid: 7.4, h: 2.2 }, { trackIdx: 226, lat: -5, len: 11.5, wid: 7.4, h: 2.2 }, { trackIdx: 252, lat: 5.2, len: 11.5, wid: 7.4, h: 2.4 }]
  },
  // the arena «Центр Нововолинська» with two streets made wider: boulevard, square, shops, stadium, park. x, z from the middle of the square; the start is on the boulevard, heading north
  novo: {
    name: 'Нововолинськ', lapK: 0.935, tension: 0.5,
    path: cornerPath(72, 2, [0, 118], [[0, 44, 70], [-17, 12, 60], [-17, -42, 27], [150, -42, 30], [150, -114.5, 32], [-92, -114.5, 30], [-92, -62, 80], [-101, -20, 70], [-92, 22, 80], [-92, 102, 80], [-106, 134, 60], [-97, 166, 50], [-97, 196, 28], [0, 196, 30]]),
    town: (x, z) => { x -= 72; z -= 2; return x < -60 && z > -112 && z < -50 ? TOWN_STADIUM : x < -60 && z >= -50 && z < 36 ? TOWN_PARK : x > -40 && x < 4 && z > -30 && z < 38 ? TOWN_SQUARE : TOWN_STREET; },
    ice: [],
    ramps: [{ near: [62, -42], lat: -3, len: 11.5, wid: 7.4, h: 2.3 }, { near: [8, -114.5], lat: 3, len: 11.5, wid: 7.4, h: 2.4 }, { near: [-92, -76], lat: 0, len: 11.5, wid: 7.4, h: 2.4 }, { near: [-92, 78], lat: -2.5, len: 11, wid: 7, h: 2.2 }]
  },
  ring: {
    name: 'Крижане Кільце', lapK: 0.968, tension: 0.48,
    path: [[0, 0.0, 0], [0, 0.6, -82], [26, 2.6, -142], [88, 5.0, -152], [142, 6.0, -110], [146, 4.2, -30], [110, 2.2, 22], [144, 1.2, 88], [114, 2.6, 148], [44, 2.0, 156], [0, 0.4, 106]],
    // ice patches: index centre, lateral centre, radii
    ice: [{ ic: 92, lc: -3.5, ri: 14, rl: 6.5 }, { ic: 228, lc: 4.0, ri: 12, rl: 6.0 }, { ic: 300, lc: -5.0, ri: 13, rl: 5.0 }, { ic: 432, lc: 3.0, ri: 12, rl: 6.5 }],
    ramps: [{ trackIdx: 36, lat: 0.0, len: 11.5, wid: 7.4, h: 2.5 }, { trackIdx: 183, lat: 2.5, len: 11.5, wid: 7.4, h: 2.5 }, { trackIdx: 369, lat: -4.2, len: 11.0, wid: 7.0, h: 2.4 }]
  }
};
function makeTrack(id) {
  const def = TRACK_DEFS[id], curve = new THREE.CatmullRomCurve3(def.path.map(p => new THREE.Vector3(p[0], p[1], p[2])), true, 'catmullrom', def.tension);
  const t = { id, name: def.name, thaw: !!def.thaw, season: def.season || null, cut: null, town: null, city: null, grid: def.grid || 0, tilt: null, length: curve.getLength(), points: [], tangents: [], rights: [], ice: def.ice, signs: (def.signs || []).map(([surf, at]) => ({ surf, at })), group: new THREE.Group(), built: false, line: null, map: null };
  t.sampleLen = t.length / TRACK_SAMPLES;
  for (let i = 0; i < TRACK_SAMPLES; i++) {
    const p = curve.getPointAt(i / TRACK_SAMPLES), g = curve.getTangentAt(i / TRACK_SAMPLES), h = new THREE.Vector3(g.x, 0, g.z).normalize();
    // the grid on the start straight is level
    const d = Math.min(i, TRACK_SAMPLES - i); if (d < 24) p.y *= smoothstep(6, 24, d);
    t.points.push(p); t.tangents.push(h); t.rights.push(new THREE.Vector3(-h.z, 0, h.x));
  }
  if (def.zones) t.map = buildSurfaceMap(t, def.zones);
  if (def.tilt) { // the outside of a turn is higher; the slope follows the curvature and grows over some 50 m
    const turn = t.tangents.map((g, i) => { const q = t.tangents[idxWrap(i + 1)]; return Math.asin(clamp(g.z * q.x - g.x * q.z, -1, 1)); }), W = 12;
    const mean = turn.map((_, i) => { let s = 0; for (let d = -W; d <= W; d++) s += turn[idxWrap(i + d)] * (1 + Math.cos(d / (W + 1) * Math.PI)); return s; }), top = Math.max(...mean);
    t.tilt = Float32Array.from(mean, (v) => def.tilt * clamp(v / top, 0, 1));
  }
  if (def.town) t.town = t.points.map(p => def.town(p.x, p.z));
  t.ramps = def.ramps.map(sp => {
    if (sp.near) { let b = 0, bd = 1e9; t.points.forEach((p, i) => { const d = Math.hypot(p.x - 72 - sp.near[0], p.z - 2 - sp.near[1]); if (d < bd) { bd = d; b = i; } }); sp = { ...sp, trackIdx: b }; }
    const p = t.points[sp.trackIdx], g = t.tangents[sp.trackIdx], r = t.rights[sp.trackIdx], yaw = Math.atan2(g.x, g.z);
    return { ...sp, x: p.x + r.x * sp.lat, z: p.z + r.z * sp.lat, y: p.y, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw) };
  });
  if (def.cut) t.cut = makeCut(t, def.cut);
  return t;
}
// how much a banked turn raises the road (and the edge beyond it) at sample i
const liftOf = (tilt, lat) => tilt * (clamp(lat, -HALF_ROAD, BARRIER_LAT + 1) + HALF_ROAD);
const liftAt = (i, lat) => (TRACK.tilt ? liftOf(TRACK.tilt[idxWrap(i)], lat) : 0);
const TRACKS = {};
let TRACK, TRACK_LENGTH, SAMPLE_LEN, trackPoints, trackTangents, trackRights, ICE_PATCHES, RAMPS;
function useTrack(id) {
  if (!TRACK_DEFS[id]) id = 'thaw';
  const t = TRACK = TRACKS[id] || (TRACKS[id] = makeTrack(id));
  TRACK_LENGTH = t.length; SAMPLE_LEN = t.sampleLen; trackPoints = t.points; trackTangents = t.tangents; trackRights = t.rights; ICE_PATCHES = t.ice; RAMPS = t.ramps;
}
useTrack(SETTINGS.track);

// cut: true on the side road; lateral, direction and px / pz then belong to the side road, idx and s are carried over to the lap
const _tq = { idx: 0, t: 0, s: 0, lateral: 0, dist: 0, y: 0, px: 0, pz: 0, rx: 0, rz: 0, tx: 0, tz: 0, cut: false, u: 0 };
const _cq = { ..._tq, deep: false };
function queryTrack(x, z, hintIdx, out) {
  const res = out || _tq, C = TRACK.cut;
  if (C && inCutBox(C, x, z)) {
    const c = queryCut(C, x, z, _cq);
    if (c.dist < C.wall + (c.deep ? 3 : 0) && (c.deep || queryMain(x, z, hintIdx, res).dist > HALF_ROAD)) { for (const k in _tq) res[k] = c[k]; return res; }
    if (!c.deep && c.dist < C.wall) return res; // already asked: on the main road, at the mouth
  }
  return queryMain(x, z, hintIdx, res);
}
function queryMain(x, z, hintIdx, res) {
  res.cut = false;
  let best = 0, bestD2 = Infinity;
  if (hintIdx >= 0) {
    for (let off = -22; off <= 22; off++) {
      const i = idxWrap(hintIdx + off), p = trackPoints[i];
      const dx = x - p.x, dz = z - p.z, d2 = dx * dx + dz * dz;
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    }
  }
  if (hintIdx < 0 || bestD2 > 900) {
    for (let i = 0; i < TRACK_SAMPLES; i += 2) {
      const p = trackPoints[i]; const dx = x - p.x, dz = z - p.z, d2 = dx * dx + dz * dz;
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    }
    for (let off = -2; off <= 2; off++) { const i = idxWrap(best + off), p = trackPoints[i]; const dx = x - p.x, dz = z - p.z, d2 = dx * dx + dz * dz; if (d2 < bestD2) { bestD2 = d2; best = i; } }
  }
  // refine on segment
  let i0 = best, i1 = idxWrap(best + 1);
  let a = trackPoints[i0], b = trackPoints[i1];
  let sx = b.x - a.x, sz = b.z - a.z, sl2 = sx * sx + sz * sz;
  let t = ((x - a.x) * sx + (z - a.z) * sz) / sl2;
  if (t < 0) { i1 = i0; i0 = idxWrap(best - 1); a = trackPoints[i0]; b = trackPoints[i1]; sx = b.x - a.x; sz = b.z - a.z; sl2 = sx * sx + sz * sz; t = ((x - a.x) * sx + (z - a.z) * sz) / sl2; }
  t = clamp(t, 0, 1);
  const ta = trackTangents[i0], tb = trackTangents[i1];
  let tx = ta.x + (tb.x - ta.x) * t, tz = ta.z + (tb.z - ta.z) * t; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
  const px = a.x + sx * t, pz = a.z + sz * t;
  res.idx = best; res.t = t; res.s = i0 + t;
  res.px = px; res.pz = pz; res.y = a.y + (b.y - a.y) * t;
  res.tx = tx; res.tz = tz; res.rx = -tz; res.rz = tx;
  res.lateral = (x - px) * res.rx + (z - pz) * res.rz;
  res.dist = Math.abs(res.lateral);
  if (TRACK.tilt) res.y += liftOf(lerp(TRACK.tilt[i0], TRACK.tilt[i1], t), res.lateral);
  return res;
}

// ---------- Side road (cut): its own centre line inside the loop of the track ----------
function makeCut(t, def) {
  const curve = new THREE.CatmullRomCurve3(def.path.map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.5), len = curve.getLength(), n = Math.round(len / 2); // a point every 2 m
  const C = { ...def, len, n, step: len / n, points: [], tangents: [], rights: [], s: [], clear: [], x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
  const main = (x, z) => { // plain search: the track is not current yet
    let b = 0, d = 1e9; for (let i = 0; i < TRACK_SAMPLES; i++) { const p = t.points[i], e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < d) { d = e; b = i; } }
    const p = t.points[b], r = t.rights[b]; return { idx: b, lat: (x - p.x) * r.x + (z - p.z) * r.z };
  };
  for (let i = 0; i <= n; i++) {
    const p = curve.getPointAt(i / n), g = curve.getTangentAt(i / n), h = new THREE.Vector3(g.x, 0, g.z).normalize(), m = main(p.x, p.z);
    C.points.push(p); C.tangents.push(h); C.rights.push(new THREE.Vector3(-h.z, 0, h.x)); C.s.push(m.idx); C.clear.push(Math.abs(m.lat)); p.y = t.points[m.idx].y;
    C.x0 = Math.min(C.x0, p.x - 24); C.x1 = Math.max(C.x1, p.x + 24); C.z0 = Math.min(C.z0, p.z - 24); C.z1 = Math.max(C.z1, p.z + 24);
  }
  // a..b: the part that is well away from the main road; there the lap position and the height run evenly from one mouth to the other
  let a = 0, b = n; while (C.clear[a] < BARRIER_LAT + C.wall + 6) a++; while (C.clear[b] < BARRIER_LAT + C.wall + 6) b--;
  C.a = a; C.b = b; const ya = C.points[a].y, yb = C.points[b].y;
  C.in = 0; while (C.clear[C.in] < HALF_ROAD) C.in++; C.out = n; while (C.clear[C.out] < HALF_ROAD) C.out--; // the mouths
  for (let i = a; i <= b; i++) { const f = (i - a) / (b - a); C.s[i] = lerp(C.s[a], C.s[b], f); C.points[i].y = lerp(ya, yb, f) - Math.sin(f * Math.PI) * def.dip; }
  C.i0 = Math.round(C.s[0]); C.i1 = Math.round(C.s[n]); C.side = Math.sign(main(C.points[C.in].x, C.points[C.in].z).lat);
  C.lat0 = main(C.points[0].x, C.points[0].z).lat; C.lat1 = main(C.points[n].x, C.points[n].z).lat;
  C.pools = def.pools.map(p => ({ ...p, u: p.at * len }));
  // the four corners where the log fence meets the barrier of the main road
  C.posts = [];
  for (const side of [-1, 1]) for (const [i0, i1, d] of [[0, n >> 1, 1], [n, n >> 1, -1]]) for (let i = i0; i !== i1; i += d) {
    const p = C.points[i], r = C.rights[i], x = p.x + r.x * side * (C.wall + 0.5), z = p.z + r.z * side * (C.wall + 0.5);
    if (Math.abs(main(x, z).lat) > BARRIER_LAT + 0.5) { C.posts.push({ x, z, r: 0.75 }); break; }
  }
  return C;
}
const inCutBox = (C, x, z) => x > C.x0 && x < C.x1 && z > C.z0 && z < C.z1;
function queryCut(C, x, z, res) {
  const P = C.points, n = C.n; let best = 0, bd = Infinity;
  for (let i = 0; i <= n; i += 6) { const dx = x - P[i].x, dz = z - P[i].z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
  for (let i = Math.max(0, best - 5), e = Math.min(n, best + 5); i <= e; i++) { const dx = x - P[i].x, dz = z - P[i].z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
  let i = Math.min(best, n - 1), t = 0;
  for (let k = 0; k < 2; k++) {
    const a = P[i], b = P[i + 1], sx = b.x - a.x, sz = b.z - a.z; t = ((x - a.x) * sx + (z - a.z) * sz) / (sx * sx + sz * sz);
    if (t < 0 && i > 0 && k === 0) i--; else break;
  }
  t = clamp(t, 0, 1);
  const a = P[i], b = P[i + 1], ta = C.tangents[i], tb = C.tangents[i + 1]; let tx = lerp(ta.x, tb.x, t), tz = lerp(ta.z, tb.z, t); const l = Math.hypot(tx, tz); tx /= l; tz /= l;
  res.px = lerp(a.x, b.x, t); res.pz = lerp(a.z, b.z, t); res.y = lerp(a.y, b.y, t); res.tx = tx; res.tz = tz; res.rx = -tz; res.rz = tx;
  res.lateral = (x - res.px) * res.rx + (z - res.pz) * res.rz; res.dist = Math.max(Math.abs(res.lateral), Math.hypot(x - res.px, z - res.pz)); // past the ends the distance keeps growing
  res.u = (i + t) * C.step; res.s = lerp(C.s[i], C.s[i + 1], t); res.idx = idxWrap(Math.round(res.s)); res.t = res.s - Math.floor(res.s);
  res.cut = true; res.deep = i >= C.a && i < C.b;
  return res;
}
// ground of the side road and its mouths. m: the same point asked on the main road. Returns null where the side road changes nothing
const _cg = { h: 0, surf: 0, edge: 0 }, _cqG = { ..._cq }, _tqM = { ..._tq };
const cutBank = (a) => bankProfile(a * 1.7);
function cutGround(x, z, hint) {
  const C = TRACK.cut; if (!C || !inCutBox(C, x, z)) return null;
  const c = queryCut(C, x, z, _cqG), ac = c.dist - C.half; if (ac > 9) return null;
  let am = 99, y = c.y, main = 9;
  if (!c.deep) { const m = queryMain(x, z, hint, _tqM); am = m.dist - HALF_ROAD; if (am <= 0) return null; main = bankProfile(am); y = lerp(m.y, c.y, smoothstep(0, 12, am) * smoothstep(9, 4, ac)); }
  const bank = Math.min(main, cutBank(Math.max(0, ac)));
  _cg.h = y + bank; _cg.edge = clamp(Math.min(am / 3.4, ac / 2), 0, 1); _cg.surf = ac <= 0 ? cutSurface(C, c.u, c.lateral, x, z) : BANK;
  return _cg;
}
function cutSurface(C, u, lat, x, z) {
  for (const p of C.pools) if (Math.hypot((u - p.u) / p.rs, (lat - p.lat) / p.rl) < 1 + (vnoise(x * 0.5, z * 0.5) - 0.5) * 0.5) return WATER;
  return MUD;
}
function gridSlot(id) {
  if (TRACK.grid) { const row = id >> 1, col = id & 1; return { idx: idxWrap(-5 - row * 4 - col * 2), lat: col ? 4.4 : -4.4 }; } // two by two, pole on the inside
  const row = Math.floor(id / 3), col = id % 3; return { idx: idxWrap(-6 - row * 6 - (col === 1 ? 2 : 0)), lat: (col - 1) * 5.6 };
}
function bankProfile(a) { // a = metres beyond road edge
  if (a <= 0 || TRACK.town) return 0; // in the town the pavement is level with the road
  if (a <= 3.4) return 0.6 * smoothstep(0, 3.4, a);
  return 0.6 + 1.0 * smoothstep(3.4, 9, a);
}

// ---------- Ice patches of «Крижане Кільце» ----------
function iceAt(s, lat) {
  for (const p of ICE_PATCHES) {
    const di = idxDelta(p.ic, s) / p.ri, dl = (lat - p.lc) / p.rl;
    if (di * di + dl * dl < 0.82) return true;
  }
  return false;
}

// ---------- Ramps (wedges with solid walls) ----------
function rampLocal(r, x, z) { // returns [lx (side), lz (forward)]
  const dx = x - r.x, dz = z - r.z;
  return [dx * r.cos - dz * r.sin, dx * r.sin + dz * r.cos];
}
function rampProfile(r, lz) {
  const t = clamp((lz + r.len * 0.5) / r.len, 0, 1);
  if (r.kind === 'kick') return Math.pow(t, 1.4) * r.h;              // curved: the lip is steeper than the foot
  if (r.kind === 'table') return Math.min(1, t / 0.36, (1 - t) / 0.36) * r.h; // up, flat, down: open from both ends
  return t * r.h;
}

// ---------- Ground query used by physics ----------
const _g = { h: 0, surf: 0, rampIdx: -1, lateral: 0, s: 0, idx: 0 };
const _tqG = { ...(_tq) };
// y: height of whoever asks, needed where one floor lies above another
function groundAt(x, z, hint, out, y) {
  const o = out || _g;
  o.edge = 0.46; // how deep into the bank: 0 at the road, 1 at the barrier
  if (MODE === 'arena') return arenaGround(x, z, o, y);
  const q = queryTrack(x, z, hint, _tqG);
  let h = q.y; const a = q.dist - HALF_ROAD;
  o.surf = 0; o.rampIdx = -1; o.lateral = q.lateral; o.s = q.s; o.idx = q.idx;
  const cg = TRACK.cut && (q.cut || a > 0) ? cutGround(x, z, hint) : null;
  if (cg) { h = cg.h; o.surf = cg.surf; o.edge = cg.edge; }
  else if (a > 0 && !TRACK.town) { h += bankProfile(a); o.surf = BANK; o.edge = clamp(a / 3.4, 0, 1); }
  else o.surf = roadSurface(q.s, q.lateral);
  if (o.surf === BANK && TRACK.season && TRACK.season(x, z) > 0.5) o.surf = GRASS;
  for (let i = 0; i < RAMPS.length; i++) {
    const r = RAMPS[i];
    if (Math.abs(x - r.x) > 9 || Math.abs(z - r.z) > 9) continue;
    const [lx, lz] = rampLocal(r, x, z);
    if (Math.abs(lx) <= r.wid * 0.5 && Math.abs(lz) <= r.len * 0.5) { h = q.y + rampProfile(r, lz); o.surf = 3; o.rampIdx = i; break; }
  }
  o.h = h;
  return o;
}

// analytic terrain (outside the road corridor)
function terrainInfo(x, z) {
  const q = queryMain(x, z, -1, _tqT);
  let a = q.dist - HALF_ROAD;
  const hills = (fbm(x * 0.006, z * 0.006, 4) - 0.45) * 26 + (fbm(x * 0.02 + 7, z * 0.02 - 3, 3) - 0.5) * 5;
  const near = q.y + bankProfile(Math.max(a, 0)) - (a < 10.5 ? (TRACK.tilt ? 1.2 : 0.6) : 0);
  const w = !TRACK.grid ? smoothstep(9, 70, a) : q.lateral < 0 ? 0 : smoothstep(40, 130, a); // a speedway stands on flat ground
  let h = lerp(near, Math.max(near - 1, hills + q.y * 0.6), w);
  const C = TRACK.cut;
  if (C && a > 0 && inCutBox(C, x, z)) { // the forest floor comes down to the side road
    const c = queryCut(C, x, z, _cqG), ac = c.dist - C.half;
    if (ac < 26) { h = lerp(c.y + cutBank(Math.max(ac, 0)) - (ac < 9 ? 0.7 : 0), h, smoothstep(8, 26, ac) * smoothstep(0, 8, a) + (1 - smoothstep(0, 8, a))); a = Math.min(a, ac + 5.5); }
  }
  return { h, a };
}
const _tqT = { ...(_tq) };

// =====================================================================
//  WORLD BUILDING
// =====================================================================
const ROAD_TEX = createRoadTextures();
const SNOW_TEX = createSnowTextures();
const snowMat = new THREE.MeshStandardMaterial({ color: 0xf2f6fb, roughness: 0.82, metalness: 0, normalMap: SNOW_TEX.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughnessMap: SNOW_TEX.rough });
SNOW_TEX.normal.repeat.set(60, 60); SNOW_TEX.rough.repeat.set(60, 60);

const _tint = [1, 1, 1];
function buildTerrain() {
  const SIZE = 1500, SEG = 200;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position; const cx = 72, cz = 2;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    const ti = terrainInfo(x, z);
    pos.setXYZ(i, x, ti.h, z);
    const shade = 0.94 + vnoise(x * 0.05, z * 0.05) * 0.06;
    // thaw: last year's grass shows through the snow
    const g = TRACK.thaw ? smoothstep(0.5, 0.64, fbm(x * 0.03 + 40, z * 0.03, 3)) * 0.8 * smoothstep(420, 200, Math.hypot(x - cx, z - cz)) : 0;
    if (TRACK.season) { groundTint(x, z, _tint); colors[i * 3] = _tint[0] * shade; colors[i * 3 + 1] = _tint[1] * shade; colors[i * 3 + 2] = _tint[2] * shade; continue; }
    colors[i * 3] = lerp(shade * 0.97, 0.36, g); colors[i * 3 + 1] = lerp(shade * 0.985, 0.31, g); colors[i * 3 + 2] = lerp(shade, 0.17, g);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const m = snowMat.clone(); m.vertexColors = true;
  const mesh = new THREE.Mesh(geo, m); mesh.receiveShadow = true;
  scene.add(mesh);
}

// generic ribbon following the track: lat offsets array & height fn
function trackRibbon(i0, i1, lats, heightFn, uvFn, step = 1, colorFn) {
  const pos = [], uv = [], idx = [], col = [], tint = [1, 1, 1]; const cols = lats.length;
  let rows = 0;
  for (let k = i0; k <= i1; k += step) {
    const i = idxWrap(k), p = trackPoints[i], r = trackRights[i];
    for (let c = 0; c < cols; c++) {
      const L = lats[c], x = p.x + r.x * L, z = p.z + r.z * L;
      pos.push(x, heightFn(p, L, x, z, k), z);
      const u = uvFn(k, c, L); uv.push(u[0], u[1]);
      if (colorFn) { colorFn(i, L, tint); col.push(tint[0], tint[1], tint[2]); }
    }
    rows++;
  }
  for (let rr = 0; rr < rows - 1; rr++) for (let c = 0; c < cols - 1; c++) {
    const a = rr * cols + c, b = a + 1, d = a + cols, e = d + 1;
    idx.push(a, b, d, b, e, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (colorFn) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function buildSnowRoad() {
  // road surface
  const roadLats = []; for (let c = 0; c <= 6; c++) roadLats.push(-HALF_ROAD + c * ROAD_WIDTH / 6);
  const roadGeo = trackRibbon(0, TRACK_SAMPLES, roadLats, (p) => p.y + 0.02, (k, c) => [c / 6, k * SAMPLE_LEN / 22]);
  const roadMat = new THREE.MeshStandardMaterial({ map: ROAD_TEX.map, normalMap: ROAD_TEX.normal, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: ROAD_TEX.rough, roughness: 0.95, metalness: 0.0 });
  const road = new THREE.Mesh(roadGeo, roadMat); road.receiveShadow = true; scene.add(road);
}

function buildTrack() {
  if (TRACK.town) buildTownRoad(); else if (TRACK.map) buildSurfaceRoad(); else buildSnowRoad();

  // snow banks on both sides (physics bank + visual berm, meeting the terrain)
  const bankA = [0, 0.6, 1.4, 2.3, 3.4, 4.6, 6.2, 8.0, 10.5];
  const latsL = bankA.map(a => -(HALF_ROAD + a)).reverse(), latsR = bankA.map(a => HALF_ROAD + a);
  const hfn = (p, L, x, z, k) => {
    const a = Math.abs(L) - HALF_ROAD;
    const cg = a > 0 ? cutGround(x, z, idxWrap(k)) : null; if (cg) return cg.h - 0.03;
    let h = p.y + liftAt(k, L) + bankProfile(a);
    if (a > 3.6) h += (fbm(x * 0.15, z * 0.15, 2) - 0.5) * 0.9 * smoothstep(3.6, 6, a);
    if (a >= 10.4) h = Math.max(h, terrainInfo(x, z).h + 0.05);
    return h + 0.01;
  };
  const uvb = (k, c, L) => [L * 0.25, k * SAMPLE_LEN * 0.25];
  const bankMat = TRACK.map ? snowMat.clone() : snowMat; if (TRACK.map) bankMat.vertexColors = true;
  if (!TRACK.town) for (const lats of [latsL, latsR]) {
    const g = trackRibbon(0, TRACK_SAMPLES, lats, hfn, uvb, 1, TRACK.map ? bankTint : null);
    const m = new THREE.Mesh(g, bankMat); m.receiveShadow = true; scene.add(m);
  }

  // ice patches
  ICE_PATCHES.forEach((p, n) => {
    const lats = []; for (let c = 0; c <= 6; c++) lats.push(p.lc - p.rl + c * p.rl * 2 / 6);
    const g = trackRibbon(p.ic - p.ri, p.ic + p.ri, lats, (pt) => pt.y + 0.045, (k, c) => [c / 6, (k - (p.ic - p.ri)) / (p.ri * 2)]);
    const m = new THREE.MeshPhysicalMaterial({ map: createIceTexture(100 + n), transparent: true, roughness: 0.06, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.renderOrder = 1; scene.add(mesh);
  });

  // start grid (checkered line + slots)
  const checker = canvasTex(512, 64, (ctx, w, h) => {
    for (let x = 0; x < 32; x++) for (let y = 0; y < 4; y++) { ctx.fillStyle = (x + y) % 2 ? '#111827' : '#f8fafc'; ctx.fillRect(x * 16, y * 16, 16, 16); }
  });
  const lineG = trackRibbon(0, 1, [-HALF_ROAD + 0.5, HALF_ROAD - 0.5], (pt) => pt.y + 0.05, (k, c) => [c, k]);
  const line = new THREE.Mesh(lineG, new THREE.MeshStandardMaterial({ map: checker, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3 }));
  line.receiveShadow = true; scene.add(line);
  const slotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, polygonOffset: true, polygonOffsetFactor: -3, depthWrite: false });
  const slotGeo = new THREE.PlaneGeometry(2.8, 0.35); slotGeo.rotateX(-Math.PI / 2);
  for (let id = 0; id < (TRACK.grid || 6); id++) {
    const g = gridSlot(id), p = trackPoints[g.idx], r = trackRights[g.idx], t = trackTangents[g.idx];
    const m = new THREE.Mesh(slotGeo, slotMat);
    m.position.set(p.x + r.x * g.lat + t.x * 3.0, p.y + 0.05, p.z + r.z * g.lat + t.z * 3.0);
    m.rotation.y = Math.atan2(t.x, t.z); scene.add(m);
  }

  // start/finish arch
  const p0 = trackPoints[0], t0 = trackTangents[0];
  const arch = new THREE.Group(); arch.position.set(p0.x, p0.y, p0.z); arch.rotation.y = Math.atan2(t0.x, t0.z);
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1b2438, roughness: 0.45, metalness: 0.6 });
  [-HALF_ROAD - 2.2, HALF_ROAD + 2.2].forEach(px => {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(1.1, 9.6, 1.1), darkMetal); pil.position.set(px, 4.8, 0); pil.castShadow = true; arch.add(pil);
  });
  const bannerTex = canvasTex(1024, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#0b1220'); g.addColorStop(0.5, '#16213a'); g.addColorStop(1, '#0b1220');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ff6b2c'; ctx.fillRect(0, 0, w, 10); ctx.fillRect(0, h - 10, w, 10);
    ctx.fillStyle = '#ffffff'; ctx.font = '900 54px "Roboto Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(TRACK.name.toUpperCase(), w / 2, h / 2 + 3);
    ctx.fillStyle = '#7dd3fc'; ctx.font = '800 22px "Roboto Condensed", sans-serif'; ctx.fillText('★ ЗИМОВЕ РАЛІ 3D ★', 150, h / 2); ctx.fillText('★ ФІНІШ ★', w - 130, h / 2);
  });
  const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.5, emissive: 0xffffff, emissiveMap: bannerTex, emissiveIntensity: 0.15 });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 5.6, 2.6, 0.6), [darkMetal, darkMetal, darkMetal, darkMetal, bannerMat, bannerMat]);
  banner.position.set(0, 8.6, 0); banner.castShadow = true; arch.add(banner);
  // gantry lights
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d6, emissiveIntensity: 2.0 });
  for (let k = -3; k <= 3; k++) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.3, 0.4), lampMat); l.position.set(k * 3.6, 7.15, 0.2); arch.add(l); }
  scene.add(arch);
  NIGHT_EMISSIVES.push({ mat: lampMat, day: 0.6, night: 4.0 });
  NIGHT_EMISSIVES.push({ mat: bannerMat, day: 0.15, night: 0.6 });
}
const NIGHT_EMISSIVES = [];

// is a point within the fence of the side road (plus a margin)
function inCut(x, z, margin) { const C = TRACK.cut; return !!C && inCutBox(C, x, z) && queryCut(C, x, z, _cqG).dist < C.wall + margin; }
function buildBarriersAndPoles() {
  // plastic barrier blocks (instanced, red/white)
  const blocks = [], slots = new Int16Array(TRACK_SAMPLES).fill(-1); // slots: side and sample pair -> block
  for (const side of [-1, 1]) {
    for (let i = 0; i < TRACK_SAMPLES; i += 2) {
      const p = trackPoints[i], r = trackRights[i], t = trackTangents[i];
      const L = side * (BARRIER_LAT + 0.35);
      const x = p.x + r.x * L, z = p.z + r.z * L; if (inCut(x, z, 1.1)) continue; // the way into the forest is open
      slots[(side > 0 ? 240 : 0) + i / 2] = blocks.length;
      blocks.push({ x, z, nx: r.x * side, nz: r.z * side, push: 0, y: p.y + liftAt(i, L) + bankProfile(BARRIER_LAT + 0.35 - HALF_ROAD), yaw: Math.atan2(t.x, t.z), c: blocks.length % 2 });
    }
  }
  const bGeo = new THREE.BoxGeometry(0.7, 0.95, SAMPLE_LEN * 2 * 0.94);
  const bMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.0 });
  const im = new THREE.InstancedMesh(bGeo, bMat, blocks.length);
  const o = new THREE.Object3D(), cRed = new THREE.Color(TRACK.grid || TRACK.town ? 0x1f5fbf : TRACK.thaw || TRACK.season ? 0xf2a516 : 0xd9262b), cWhite = new THREE.Color(TRACK.town ? 0xffd43b : 0xf4f6f8);
  blocks.forEach((b, i) => { o.position.set(b.x, b.y + 0.42, b.z); o.rotation.set(0, b.yaw, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, b.c ? cRed : cWhite); });
  im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; scene.add(im);
  TRACK.barrier = { im, blocks, slots, moving: new Set() };

  if (TRACK.town) return;
  // snow poles with reflective tips behind barrier
  const poles = [];
  for (let i = 0; i < TRACK_SAMPLES; i += 8) for (const side of [-1, 1]) {
    const p = trackPoints[i], r = trackRights[i], L = side * (BARRIER_LAT + 1.6);
    if (inCut(p.x + r.x * L, p.z + r.z * L, 1.5)) continue;
    poles.push({ x: p.x + r.x * L, z: p.z + r.z * L, y: p.y + liftAt(i, L) + bankProfile(BARRIER_LAT + 1.6 - HALF_ROAD) });
  }
  const pGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6);
  const pMat = new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.5, emissive: 0xff5a00, emissiveIntensity: 0.0 });
  const pim = new THREE.InstancedMesh(pGeo, pMat, poles.length);
  poles.forEach((p, i) => { o.position.set(p.x, p.y + 1.05, p.z); o.rotation.set(0, 0, 0); o.updateMatrix(); pim.setMatrixAt(i, o.matrix); });
  scene.add(pim);
  NIGHT_EMISSIVES.push({ mat: pMat, day: 0, night: 1.2 });
}

// Light towers (emissive heads + fake light pools on the road at night)
const lightPools = [];
function buildLightTowers() {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a3550, roughness: 0.5, metalness: 0.6 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d0, emissiveIntensity: 0.2 });
  NIGHT_EMISSIVES.push({ mat: headMat, day: 0.2, night: 6.0 });
  const poolMat = lightPoolMat || new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffd9a0, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  for (let i = 10; i < TRACK_SAMPLES; i += 34) {
    let side = (Math.floor(i / 34) % 2) ? 1 : -1;
    if (inCut(trackPoints[i].x + trackRights[i].x * side * 19, trackPoints[i].z + trackRights[i].z * side * 19, 4)) side = -side;
    const p = trackPoints[i], r = trackRights[i];
    const L = side * (BARRIER_LAT + 3.2), x = p.x + r.x * L, z = p.z + r.z * L, y = p.y + liftAt(i, L) + bankProfile(BARRIER_LAT + 3.2 - HALF_ROAD);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 12, 8), poleMat); pole.position.set(x, y + 6, z); pole.castShadow = true; scene.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 1.0), headMat); head.position.set(x - r.x * side * 1.0, y + 12, z - r.z * side * 1.0);
    head.lookAt(p.x, p.y, p.z); scene.add(head);
    const g = trackRibbon(i - 9, i + 9, [L * 0.0 - 13, -6, 0, 6, 13].map(v => v + side * 3), (pt, lat, x, z, k) => pt.y + liftAt(k, lat) + 0.06, (k, c) => [c / 4, (k - (i - 9)) / 18]);
    const pool = new THREE.Mesh(g, poolMat); pool.renderOrder = 2; scene.add(pool); lightPools.push(pool);
  }
  return poolMat;
}
let lightPoolMat = null;

let mountains = null;
function buildMountains() {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const mats = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  const r = mulberry32(5);
  const group = new THREE.Group();
  for (let i = 0; i < 34; i++) {
    const a = i / 34 * Math.PI * 2 + r() * 0.1, dist = 760 + r() * 260;
    const g = geo.clone(); const pos = g.attributes.position; const col = new Float32Array(pos.count * 3);
    const H = 120 + r() * 220, W = 160 + r() * 140;
    for (let k = 0; k < pos.count; k++) {
      let x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
      const n = 0.75 + fbm(x * 2 + i, z * 2 - i, 3) * 0.6;
      y = Math.max(y, -0.2); x *= W * n; z *= W * n; y *= H * n;
      pos.setXYZ(k, x, y, z);
      const snow = smoothstep(H * 0.25, H * 0.55, y + (r() - 0.5) * 25);
      const rock = [0.36, 0.42, 0.52]; const s = [0.93, 0.95, 0.99];
      col[k * 3] = lerp(rock[0], s[0], snow); col[k * 3 + 1] = lerp(rock[1], s[1], snow); col[k * 3 + 2] = lerp(rock[2], s[2], snow);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mats); m.position.set(72 + Math.cos(a) * dist, -30, Math.sin(a) * dist);
    m.rotation.y = r() * 6; group.add(m);
  }
  scene.add(mountains = group);
}

// Pine trees: one merged geometry with vertex colours, instanced
const treeMesh = [];
function makePineGeometry(variant, bare, noSnow) {
  const parts = [];
  const add = (g, color) => { const c = new THREE.Color(color); const n = g.attributes.position.count; const arr = new Float32Array(n * 3); for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); parts.push(g.toNonIndexed ? g.toNonIndexed() : g); };
  const trunk = new THREE.CylinderGeometry(0.18, 0.32, 2.2, 6); trunk.translate(0, 1.1, 0); add(trunk, 0x4a3525);
  const layers = variant ? 4 : 3;
  for (let i = 0; i < layers; i++) {
    const rr = (2.6 - i * 0.55) * (variant ? 0.85 : 1), hh = 2.6 - i * 0.2, y = 1.6 + i * 1.55;
    const cone = new THREE.ConeGeometry(rr, hh, 8); cone.translate(0, y + hh / 2, 0); add(cone, i % 2 ? 0x1f4a33 : 0x1a3f2c);
    if (noSnow || bare && i < layers - 1) continue; // in the thaw snow stays only on the tops
    const cap = new THREE.ConeGeometry(rr * 0.82, hh * 0.55, 8); cap.translate(0, y + hh * 0.72, 0); add(cap, 0xf1f6fb);
  }
  const merged = mergeGeoms(parts);
  return merged;
}
function mergeGeoms(list) {
  let total = 0; list.forEach(g => total += g.attributes.position.count);
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let off = 0;
  list.forEach(g => { g.computeVertexNormals(); pos.set(g.attributes.position.array, off * 3); nor.set(g.attributes.normal.array, off * 3); col.set(g.attributes.color.array, off * 3); off += g.attributes.position.count; });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}
function buildTrees() {
  const r = mulberry32(11), S = TRACK.season;
  const spots = S ? [[], [], [], [], [], []] : [[], []]; // spring adds: pine without snow, two fresh birches, blossom
  let tries = 0, count = 0;
  while (count < 1500 && tries < 20000) {
    tries++;
    const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * 480;
    const x = 72 + Math.cos(a) * rad, z = 2 + Math.sin(a) * rad;
    const ti = terrainInfo(x, z);
    if (ti.a < 13 || TRACK.grid && (_tqT.lateral < 0 || ti.a < 44)) continue; // the infield and the stands of a speedway stay clear
    if (ti.a > 60 && r() < 0.5) continue; // denser near the track
    let v = r() < 0.5 ? 0 : 1;
    if (S && S(x, z) + (r() - 0.5) * 0.35 > 0.42) { const k = r(); v = k < 0.42 ? 2 : k < 0.68 ? 3 : k < 0.92 ? 4 : 5; }
    spots[v].push({ x, z, y: ti.h, s: 0.8 + r() * 0.9, rot: r() * 6.28 }); count++;
  }
  // thick forest hides the side road
  if (TRACK.cut) { const C = TRACK.cut; for (let k = 0; k < 520; k++) {
    const i = (r() * C.n) | 0, L = (r() < 0.5 ? -1 : 1) * (C.wall + 1.8 + r() * r() * 17), x = C.points[i].x + C.rights[i].x * L, z = C.points[i].z + C.rights[i].z * L;
    if (inCut(x, z, 1.7) || queryMain(x, z, -1, _tqM).dist < BARRIER_LAT + 4) continue;
    spots[r() < 0.72 ? (S(x, z) > 0.42 ? 2 : 1) : 3 + ((r() * 2) | 0)].push({ x, z, y: terrainInfo(x, z).h, s: 0.95 + r() * 0.85, rot: r() * 6.28 });
  } }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const o = new THREE.Object3D();
  spots.forEach((_, v) => {
    const im = new THREE.InstancedMesh(v < 2 ? makePineGeometry(v, TRACK.thaw) : v === 2 ? makePineGeometry(1, true, true) : makeLeafTreeGeometry(v - 3), mat, spots[v].length);
    spots[v].forEach((t, i) => { o.position.set(t.x, t.y - 0.2, t.z); o.rotation.set(0, t.rot, 0); o.scale.setScalar(t.s); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.castShadow = QL.treeShadows; im.receiveShadow = true; scene.add(im); treeMesh.push(im);
  });
  // rocks
  const rocks = [];
  for (let i = 0; i < 160; i++) { const a = r() * 6.28, rad = 30 + r() * 420; const x = 72 + Math.cos(a) * rad, z = Math.sin(a) * rad; const ti = terrainInfo(x, z); if (ti.a > 12 && !(TRACK.grid && (_tqT.lateral < 0 || ti.a < 44))) rocks.push({ x, z, y: ti.h, s: 0.8 + r() * 2.2, rot: r() * 6 }); }
  const rim = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x6b7a8f, roughness: 0.9, flatShading: true }), rocks.length);
  rocks.forEach((k, i) => { o.position.set(k.x, k.y + k.s * 0.2, k.z); o.rotation.set(k.rot, k.rot * 0.7, 0); o.scale.set(k.s * 1.2, k.s * 0.6, k.s); o.updateMatrix(); rim.setMatrixAt(i, o.matrix); });
  rim.castShadow = true; rim.receiveShadow = true; scene.add(rim);
}
// young leaves on a white trunk; kind 2 is a blossoming cherry
function makeLeafTreeGeometry(kind) {
  const parts = [], paint = (g, hex) => { g = g.index ? g.toNonIndexed() : g; const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g); };
  const tall = kind === 0 ? 5.2 : kind === 1 ? 4.2 : 2.4, trunk = new THREE.CylinderGeometry(0.1, 0.2, tall, 6); trunk.translate(0, tall / 2, 0); paint(trunk, kind === 2 ? 0x4a3328 : 0xd9d6cc);
  const greens = kind === 2 ? [0xf3c9d6, 0xf9e4ea, 0xeab3c6] : [0x86b63c, 0x9cc84a, 0x74a434], r = mulberry32(50 + kind);
  for (let i = 0; i < 5; i++) { const s = 1.0 + r() * 0.7, a = i * 2.4, d = i ? 0.9 : 0, g = new THREE.IcosahedronGeometry(s, 1); g.scale(1, kind === 2 ? 0.8 : 1.15, 1); g.translate(Math.cos(a) * d, tall + (r() - 0.25) * 1.9, Math.sin(a) * d); paint(g, greens[i % 3]); }
  return mergeGeoms(parts);
}
function setTreeShadows(on) { treeMesh.forEach(t => t.castShadow = on); }

// advertising boards behind the barriers, turned a little towards the oncoming cars
let sponsorMats = null; // shared by all tracks
function getSponsorMats() {
  return sponsorMats || (sponsorMats = SPONSORS.map(([name, line], i) => {
    const tex = canvasTex(768, 256, (ctx, w, h) => {
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = i % 2 ? '#1d4e89' : '#0e1a2b'; ctx.fillRect(10, 10, w - 20, h - 20);
      drawSponsor(ctx, i, 26, 22, 212);
      ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff'; ctx.font = '900 84px "Roboto Condensed", sans-serif'; ctx.fillText(name, 258, 104, w - 288);
      ctx.fillStyle = '#ffc83d'; ctx.font = '700 48px "Roboto Condensed", sans-serif'; ctx.fillText(line, 258, 182, w - 288);
    });
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.1 });
    NIGHT_EMISSIVES.push({ mat: m, day: 0.1, night: 0.6 });
    return m;
  }));
}
function buildSponsorBoards() {
  const mats = getSponsorMats(), pole = new THREE.MeshStandardMaterial({ color: 0x2a3550, roughness: 0.5, metalness: 0.6 });
  const poleG = new THREE.CylinderGeometry(0.12, 0.12, 4, 6), panelG = new THREE.BoxGeometry(7.2, 2.4, 0.16);
  const busy = (i) => TRACK.signs.some(s => Math.abs(idxWrap(s.at - i + 240) - 240) < 7) || Math.abs((i - 10) % 34) < 4 || Math.abs((i - 10) % 34) > 30 || i < 30 || i > 470, taken = (i, L) => TRACK.town && townBusy(trackPoints[i].x + trackRights[i].x * L, trackPoints[i].z + trackRights[i].z * L, 5);
  for (let n = 0; n < 9; n++) {
    const out = BARRIER_LAT + (TRACK.town ? 3.4 : 5.8); let i = 34 + n * 49, side = n % 2 && !TRACK.grid ? 1 : -1; while (i < TRACK_SAMPLES - 1 && (busy(i) || taken(i, side * out))) i++; if (busy(i) || taken(i, side * out)) continue;
    const p = trackPoints[i], r = trackRights[i], t = trackTangents[i];
    if (inCut(p.x + r.x * side * out, p.z + r.z * side * out, 7)) side = -side;
    const L = side * out, g = new THREE.Group();
    g.position.set(p.x + r.x * L, p.y + liftAt(i, L) + bankProfile(out - HALF_ROAD), p.z + r.z * L);
    g.scale.setScalar(1.25);
    g.rotation.y = Math.atan2(-t.x - r.x * side * 0.4, -t.z - r.z * side * 0.4);
    for (const px of [-2.6, 2.6]) { const c = new THREE.Mesh(poleG, pole); c.position.set(px, 1.4, -0.16); g.add(c); }
    const m = mats[(n + (TRACK.thaw ? 4 : TRACK.season ? 2 : 0)) % 9], panel = new THREE.Mesh(panelG, [pole, pole, pole, pole, m, m]); panel.position.y = 3.3; panel.castShadow = true; g.add(panel);
    scene.add(g);
  }
}

function buildGrandstand(i) {
  const p = trackPoints[i], r = trackRights[i], t = trackTangents[i];
  const side = 1, L = side * (BARRIER_LAT + 9);
  const g = new THREE.Group(); g.position.set(p.x + r.x * L, p.y + bankProfile(BARRIER_LAT + 9 - HALF_ROAD) - 0.3, p.z + r.z * L);
  g.rotation.y = Math.atan2(-side * r.x, -side * r.z);
  const conc = new THREE.MeshStandardMaterial({ color: 0x8b95a8, roughness: 0.8 });
  const roofM = new THREE.MeshStandardMaterial({ color: 0xff6b2c, roughness: 0.5 });
  const crowdPos = [];
  for (let s = 0; s < 6; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(30, 0.8, 1.6), conc); step.position.set(0, 0.4 + s * 0.8, -s * 1.6); step.castShadow = true; step.receiveShadow = true; g.add(step);
    for (let k = 0; k < 26; k++) if (Math.random() < 0.8) crowdPos.push([-14 + k * 1.1 + (Math.random() - 0.5) * 0.3, 1.25 + s * 0.8, -s * 1.6]);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(31, 0.3, 11), roofM); roof.position.set(0, 7.0, -4.2); roof.rotation.x = -0.08; roof.castShadow = true; g.add(roof);
  [-15, 15].forEach(x => { const c = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, 0.4), conc); c.position.set(x, 3.5, -9); g.add(c); });
  const cim = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.28, 0.5, 2, 6), new THREE.MeshStandardMaterial({ roughness: 0.8 }), crowdPos.length);
  const o = new THREE.Object3D(), pal = [0xef4444, 0x3b82f6, 0xfacc15, 0x22c55e, 0xf97316, 0xffffff, 0x111827, 0xa855f7];
  crowdPos.forEach((c, k) => { o.position.set(c[0], c[1], c[2]); o.updateMatrix(); cim.setMatrixAt(k, o.matrix); cim.setColorAt(k, new THREE.Color(pal[k % pal.length])); });
  g.add(cim); crowds.push({ mesh: cim, base: crowdPos, at: g.position });
  scene.add(g);
}
const _crowdO = new THREE.Object3D();
function animateCrowd(t) {
  if (STATE.frame % 3) return;
  for (const cr of crowds) {
    let ob = cr.mesh, shown = true; while (ob) { if (!ob.visible) { shown = false; break; } ob = ob.parent; }
    if (!shown || TRACK.grid && cr.at && cr.at.distanceToSquared(camera.position) > 130 * 130) continue; // a speedway has a dozen stands
    const o = _crowdO, base = cr.base;
    for (let k = 0; k < base.length; k++) {
      const c = base[k]; const j = Math.max(0, Math.sin(t * 7 + k * 1.7)) * 0.22 * (STATE.phase === 'racing' ? 1 : 0.3);
      o.position.set(c[0], c[1] + j, c[2]); o.updateMatrix(); cr.mesh.setMatrixAt(k, o.matrix);
    }
    cr.mesh.instanceMatrix.needsUpdate = true;
  }
}

function buildRampMeshes(list, baseFn, wayMat) { // wayMat: sides of the drives to an upper floor, which also get orange markings
  const deckTexture = (mark) => canvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#3a4459'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) { ctx.fillStyle = y % 64 ? '#424d63' : '#363f53'; ctx.fillRect(0, y, w, 30); }
    ctx.strokeStyle = mark; ctx.lineWidth = 14; ctx.lineCap = 'round';
    for (let k = 0; k < 3; k++) { const y = 120 + k * 120; ctx.beginPath(); ctx.moveTo(50, y + 50); ctx.lineTo(w / 2, y); ctx.lineTo(w - 50, y + 50); ctx.stroke(); }
    ctx.fillStyle = mark; ctx.fillRect(0, 0, 14, h); ctx.fillRect(w - 14, 0, 14, h);
  });
  const hazard = canvasTex(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#111827'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#facc15';
    for (let x = -64; x < w + 64; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 16, 0); ctx.lineTo(x + 16 + h, h); ctx.lineTo(x + h, h); ctx.fill(); }
  });
  hazard.wrapS = THREE.RepeatWrapping;
  const deckMaterial = (mark) => new THREE.MeshStandardMaterial({ map: deckTexture(mark), roughness: 0.55, metalness: 0.45, side: THREE.DoubleSide }), deckMat = deckMaterial('#facc15'), wayDeck = wayMat && deckMaterial('#ff6b2c');
  const sideMat = new THREE.MeshStandardMaterial({ map: hazard, roughness: 0.5, metalness: 0.2, side: THREE.DoubleSide });
  list.forEach(r => {
    const NZ = r.kind ? 25 : 10, top = rampProfile(r, r.len / 2), hw = r.wid / 2;
    const toWorld = (lx, lz) => [r.x + lx * r.cos + lz * r.sin, r.z - lx * r.sin + lz * r.cos];
    const baseY = baseFn || ((x, z) => queryTrack(x, z, r.trackIdx, _tqT).y);
    // deck
    const dp = [], du = [], di = [];
    for (let k = 0; k <= NZ; k++) {
      const lz = -r.len / 2 + r.len * k / NZ;
      for (const sx of [-1, 1]) { const [x, z] = toWorld(sx * hw, lz); dp.push(x, baseY(x, z) + rampProfile(r, lz) + 0.03, z); du.push(sx < 0 ? 0 : 1, k / NZ); }
      if (k < NZ) { const a = k * 2; di.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dg.setAttribute('uv', new THREE.Float32BufferAttribute(du, 2)); dg.setIndex(di); dg.computeVertexNormals();
    const deck = new THREE.Mesh(dg, wayDeck && r.way ? wayDeck : deckMat); deck.castShadow = true; deck.receiveShadow = true; scene.add(deck);
    // side walls + back wall
    const sp = [], su = [], si = []; let v = 0;
    const quad = (a, b, c, d, u0, u1, vh) => { sp.push(...a, ...b, ...c, ...d); su.push(u0, 0, u1, 0, u1, vh, u0, vh); si.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4; };
    for (const sx of [-1, 1]) for (let k = 0; k < NZ; k++) {
      const lz0 = -r.len / 2 + r.len * k / NZ, lz1 = lz0 + r.len / NZ;
      const [x0, z0] = toWorld(sx * hw, lz0), [x1, z1] = toWorld(sx * hw, lz1);
      const b0 = baseY(x0, z0) - 0.2, b1 = baseY(x1, z1) - 0.2;
      const a = [x0, b0, z0], b = [x1, b1, z1], c = [x1, b1 + 0.2 + rampProfile(r, lz1) + 0.03, z1], d = [x0, b0 + 0.2 + rampProfile(r, lz0) + 0.03, z0];
      if (sx < 0) quad(b, a, d, c, (k + 1) / NZ * 4, k / NZ * 4, 1); else quad(a, b, c, d, k / NZ * 4, (k + 1) / NZ * 4, 1);
    }
    { const [xl, zl] = toWorld(-hw, r.len / 2), [xr, zr] = toWorld(hw, r.len / 2); const bl = baseY(xl, zl) - 0.2, br = baseY(xr, zr) - 0.2;
      if (top > 0) quad([xr, br, zr], [xl, bl, zl], [xl, bl + 0.2 + top + 0.03, zl], [xr, br + 0.2 + top + 0.03, zr], 0, 3, 1); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2)); sg.setIndex(si); sg.computeVertexNormals();
    const sides = new THREE.Mesh(sg, wayMat && r.way ? wayMat : sideMat); sides.castShadow = true; sides.receiveShadow = true; scene.add(sides);
  });
}

// ---------- the side road: mud, log fence, reeds over both mouths ----------
function cutRibbon(C, i0, i1, lats, heightFn, colorFn) {
  const pos = [], road = [], col = [], idx = [], tint = [1, 1, 1], cols = lats.length;
  for (let i = i0; i <= i1; i++) for (const L of lats) {
    const p = C.points[i], r = C.rights[i], x = p.x + r.x * L, z = p.z + r.z * L;
    pos.push(x, heightFn(x, z, L, i), z); road.push(L, i * C.step); if (colorFn) { colorFn(x, z, L, tint); col.push(...tint); }
  }
  for (let r = 0; r < i1 - i0; r++) for (let c = 0; c < cols - 1; c++) { const a = r * cols + c, d = a + cols; idx.push(a, a + 1, d, a + 1, d + 1, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('road', new THREE.Float32BufferAttribute(road, 2));
  if (colorFn) { g.setAttribute('uv', new THREE.Float32BufferAttribute(road.map(v => v * 0.25), 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); }
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
function buildCut() {
  const C = TRACK.cut, a = new Uint8Array(MAP_W * MAP_H * 4), b = new Uint8Array(MAP_W * MAP_H * 4);
  for (let r = 0; r < MAP_H; r++) {
    const f = r / MAP_H * C.n, i = Math.floor(f), p = C.points[i], q = C.points[Math.min(C.n, i + 1)], n = C.rights[i], x0 = lerp(p.x, q.x, f - i), z0 = lerp(p.z, q.z, f - i);
    for (let c = 0; c < MAP_W; c++) { const lat = ((c + 0.5) / MAP_W - 0.5) * ROAD_WIDTH, k = (r * MAP_W + c) * 4; if (cutSurface(C, r / MAP_H * C.len, lat, x0 + n.x * lat, z0 + n.z * lat) === WATER) b[k] = 255; else a[k + 1] = 255; }
  }
  const ground = (x, z, up) => { const g = cutGround(x, z, -1); return g ? g.h + up : queryMain(x, z, -1, _tqM).y - 0.6; }; // tucked under the main road at the mouths
  const h = C.half + 0.35, first = Math.max(0, C.in - 6), last = Math.min(C.n, C.out + 6);
  const road = new THREE.Mesh(cutRibbon(C, first, last, [-h, -h * 0.66, -h * 0.33, 0, h * 0.33, h * 0.66, h], (x, z) => ground(x, z, 0.05)), createSurfaceRoadMaterial({ map: { a, b }, length: C.len }));
  road.receiveShadow = true; scene.add(road);
  const mat = snowMat.clone(); mat.vertexColors = true;
  const outer = [0, 0.7, 1.5, 2.6, 4, 6, 8.8], tint = (x, z, L, out) => { groundTint(x, z, out); const m = smoothstep(2.6, 0, Math.abs(L) - C.half) * 0.85; out[0] = lerp(out[0], 0.1, m); out[1] = lerp(out[1], 0.062, m); out[2] = lerp(out[2], 0.032, m); };
  for (const s of [-1, 1]) { const m = new THREE.Mesh(cutRibbon(C, first, last, outer.map(o => s * (C.half + o)).sort((p, q) => p - q), (x, z) => ground(x, z, 0), tint), mat); m.receiveShadow = true; scene.add(m); }

  // log fence
  const logs = [], posts = [], rnd = mulberry32(21);
  for (const s of [-1, 1]) for (let i = 2; i < C.n - 2; i += 2) {
    const L = s * (C.wall + 0.22), at = (j) => { const p = C.points[j], r = C.rights[j]; return [p.x + r.x * L, p.z + r.z * L]; }, [x0, z0] = at(i), [x1, z1] = at(i + 2);
    if (Math.min(queryMain(x0, z0, -1, _tqM).dist, queryMain(x1, z1, -1, _tqM).dist) < BARRIER_LAT + 0.4) continue;
    const y0 = ground(x0, z0, 0), y1 = ground(x1, z1, 0); posts.push([x0, y0, z0]);
    for (const up of [0.42, 0.86]) logs.push([x0, y0 + up + (rnd() - 0.5) * 0.12, z0, x1, y1 + up + (rnd() - 0.5) * 0.12, z1]);
  }
  const wood = new THREE.MeshStandardMaterial({ color: 0x6a5138, roughness: 0.95 }), o = new THREE.Object3D(), d = new THREE.Vector3();
  const logG = new THREE.CylinderGeometry(0.13, 0.15, 1, 7); logG.rotateX(Math.PI / 2);
  const lm = new THREE.InstancedMesh(logG, wood, logs.length), pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.17, 1.7, 7), wood, posts.length);
  logs.forEach((l, i) => { o.position.set((l[0] + l[3]) / 2, (l[1] + l[4]) / 2, (l[2] + l[5]) / 2); d.set(l[3], l[4], l[5]); o.lookAt(d); o.scale.set(1, 1, Math.hypot(l[3] - l[0], l[4] - l[1], l[5] - l[2]) + 0.3); o.updateMatrix(); lm.setMatrixAt(i, o.matrix); });
  o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); posts.forEach((p, i) => { o.position.set(p[0], p[1] + 0.45, p[2]); o.updateMatrix(); pm.setMatrixAt(i, o.matrix); });
  // a stump at every corner of the mouths
  const sm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.62, 0.8, 1.5, 10), wood, C.posts.length); C.posts.forEach((p, i) => { o.position.set(p.x, ground(p.x, p.z, 0.55), p.z); o.updateMatrix(); sm.setMatrixAt(i, o.matrix); });
  for (const m of [lm, pm, sm]) { m.castShadow = m.receiveShadow = true; scene.add(m); }

  // reeds: a curtain over both mouths and tufts along the way
  const reeds = [];
  const put = (x, z, s) => reeds.push({ x, z, y: ground(x, z, 0), s, rot: rnd() * 6.28, lean: (rnd() - 0.5) * 0.25, down: 0, dir: 0 });
  for (const mouth of [C.in, C.out]) for (let k = 0; k < 420; k++) {
    const i = clamp(mouth + Math.round((rnd() - 0.5) * 26), 0, C.n), L = (rnd() - 0.5) * 2 * (C.wall - 0.2), p = C.points[i], r = C.rights[i], x = p.x + r.x * L, z = p.z + r.z * L, m = queryMain(x, z, -1, _tqM).dist - HALF_ROAD;
    if (m > 1.6 && m < 8.5) put(x, z, 0.8 + rnd() * 0.5);
  }
  for (let i = C.a; i < C.b; i++) for (const s of [-1, 1]) if (rnd() < 0.7) { const L = s * (C.half + 0.9 + rnd() * 5), p = C.points[i], r = C.rights[i]; put(p.x + r.x * L, p.z + r.z * L, 0.55 + rnd() * 0.5); }
  const blades = []; for (let k = 0; k < 6; k++) { const g = new THREE.ConeGeometry(0.075, 2.1 + rnd() * 0.7, 3).toNonIndexed(); g.translate(0, 1.15, 0); g.rotateX((rnd() - 0.5) * 0.35); g.rotateZ((rnd() - 0.5) * 0.35); g.translate((rnd() - 0.5) * 0.8, 0, (rnd() - 0.5) * 0.8);
    const c = new THREE.Color(k % 3 ? 0xa8904f : 0x7d9440), n = g.attributes.position.count, arr = new Float32Array(n * 3); for (let j = 0; j < n; j++) c.toArray(arr, j * 3); g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); blades.push(g); }
  const rm = new THREE.InstancedMesh(mergeGeoms(blades), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), reeds.length); rm.castShadow = true; rm.receiveShadow = true; rm.frustumCulled = false; scene.add(rm);
  C.reeds = { im: rm, list: reeds }; resetReeds();
}
const _reedO = new THREE.Object3D(); _reedO.rotation.order = 'YXZ';
function setReed(R, i) { const r = R.list[i], o = _reedO; o.position.set(r.x, r.y, r.z); o.rotation.set(r.lean + r.down * 1.4, r.down > 0.02 ? r.dir : r.rot, 0); o.scale.setScalar(r.s); o.updateMatrix(); R.im.setMatrixAt(i, o.matrix); }
function resetReeds() { const R = TRACK.cut && TRACK.cut.reeds; if (!R) return; R.list.forEach((r, i) => { r.down = 0; setReed(R, i); }); R.im.instanceMatrix.needsUpdate = true; }
// cars flatten the reeds, which then stand up again slowly: a fresh gap gives the road away
function updateReeds(dt) {
  const R = TRACK.cut && TRACK.cut.reeds; if (!R || MODE !== 'race') return; let dirty = false;
  for (const c of allRacers) {
    if (c.gone || !inCutBox(TRACK.cut, c.pos.x, c.pos.z)) continue;
    for (let i = 0; i < R.list.length; i++) { const r = R.list[i], dx = r.x - c.pos.x, dz = r.z - c.pos.z; if (dx * dx + dz * dz < 4.4 && r.down < 0.95) { r.down = 1; r.dir = Math.atan2(c.vel.x, c.vel.z); setReed(R, i); dirty = true; } }
  }
  for (let i = STATE.frame % 6; i < R.list.length; i += 6) { const r = R.list[i]; if (r.down > 0) { r.down = Math.max(0, r.down - dt * 6 * 0.035); setReed(R, i); dirty = true; } }
  if (dirty) R.im.instanceMatrix.needsUpdate = true;
}

// snowdrops and coltsfoot beside the road where the snow is gone
function buildSpringPlants() {
  const r = mulberry32(64), spots = [], o = new THREE.Object3D(), t = [1, 1, 1];
  for (let k = 0; k < 9000 && spots.length < 1400; k++) {
    const i = (r() * TRACK_SAMPLES) | 0, side = r() < 0.5 ? -1 : 1, a = 4.6 + r() * 9, L = side * (HALF_ROAD + a), x = trackPoints[i].x + trackRights[i].x * L, z = trackPoints[i].z + trackRights[i].z * L;
    if (vnoise(x * 0.2, z * 0.2) < 0.5 || groundTint(x, z, t) < 0.8 || inCut(x, z, 2)) continue;
    const ti = terrainInfo(x, z); if (ti.a < 4) continue;
    spots.push([x, a < 10 ? trackPoints[i].y + bankProfile(a) : ti.h, z]);
  }
  const g = new THREE.IcosahedronGeometry(0.17, 0); g.scale(1, 0.6, 1); g.translate(0, 0.32, 0);
  const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.7 }), spots.length), pal = [0xffd93b, 0xffffff, 0xffc21f, 0xb79cf0].map(c => new THREE.Color(c));
  spots.forEach((s, i) => { o.position.set(...s); o.scale.setScalar(0.8 + r() * 0.8); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, pal[(vnoise(s[0] * 0.08, s[2] * 0.08) * 7 + r()) & 3]); });
  im.receiveShadow = true; scene.add(im);
}

// ---------- speedway: stands along both straights and a scoring tower in the infield ----------
function buildSpeedway() {
  for (let i = -30; i <= 72; i += 17) buildGrandstand(idxWrap(i));
  for (let i = 214; i <= 316; i += 17) buildGrandstand(i);
  const i = 14, L = -(HALF_ROAD + 27), p = trackPoints[i], r = trackRights[i], g = new THREE.Group(); g.position.set(p.x + r.x * L, 0.4, p.z + r.z * L);
  const steel = new THREE.MeshStandardMaterial({ color: 0x1b2438, roughness: 0.45, metalness: 0.6 });
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 1024; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35 }); NIGHT_EMISSIVES.push({ mat: face, day: 0.35, night: 0.9 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(5, 20, 5), [face, face, steel, steel, face, face]); board.position.y = 14; board.castShadow = true; g.add(board);
  for (const x of [-1.9, 1.9]) for (const z of [-1.9, 1.9]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5, 0.5), steel); c.position.set(x, 2, z); g.add(c); }
  // campers and vans of the fans fill the infield
  const rnd = mulberry32(31), spots = [], o = new THREE.Object3D(), pal = [0xf4f6f8, 0xe8d9b5, 0x9cc7e8, 0xd9534f, 0x3f7d5b, 0xf2a516].map(c => new THREE.Color(c));
  for (let row = 0; row < 4; row++) for (let k = 0; k < 26; k++) { const x = -46 + k * 9.4 + rnd() * 1.5, z = [-26, -17, 14, 23][row] + rnd() * 1.2; if (rnd() < 0.74 && Math.hypot(x - g.position.x, z - g.position.z) > 14) spots.push([x, z, (row % 2 ? Math.PI : 0) + (rnd() - 0.5) * 0.16, rnd() < 0.5 ? 1 : 0.72]); }
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 2.7, 6), new THREE.MeshStandardMaterial({ roughness: 0.6 }), spots.length), cab = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 1.7, 1.8), new THREE.MeshStandardMaterial({ color: 0x1b2438, roughness: 0.4 }), spots.length), snow = new THREE.InstancedMesh(new THREE.BoxGeometry(2.7, 0.3, 6.1), snowMat, spots.length);
  spots.forEach(([x, z, yaw, s], n) => {
    const y = terrainInfo(x, z).h, put = (m, up, fwd) => { o.position.set(x + Math.sin(yaw) * fwd * s, y + up * s, z + Math.cos(yaw) * fwd * s); o.rotation.set(0, yaw, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(n, o.matrix); };
    put(body, 1.7, 0); put(cab, 1.1, 3.7); put(snow, 3.15, 0); body.setColorAt(n, pal[(rnd() * 6) | 0]);
  });
  for (const m of [body, cab, snow]) { m.castShadow = m.receiveShadow = true; scene.add(m); }
  scene.add(g); TRACK.tower = { cv, tex, shown: '' };
}
// the tower lists the cars in race order, so everybody sees who is about to be dropped
function updateTower() {
  const T = TRACK.tower; if (!T || MODE !== 'race' || STATE.frame % 20) return;
  const order = raceOrder().filter(r => !r.gone), risk = koRisk(order), rows = order.map((r, i) => `${r.profile.num || 1} ${r.isPlayer ? 'ВИ' : r.profile.name}`), key = rows.join() + risk + player.lap;
  if (T.shown === key) return; T.shown = key;
  const c = T.cv.getContext('2d'), h = 56; c.fillStyle = '#0b1220'; c.fillRect(0, 0, 256, 1024);
  c.textBaseline = 'middle'; c.fillStyle = '#ffc83d'; c.font = '900 52px "Roboto Condensed", sans-serif'; c.textAlign = 'center'; c.fillText(STATE.phase === 'menu' ? 'ОВАЛ' : `КОЛО ${Math.max(1, ...order.map(r => r.lap))}`, 128, 48);
  c.textAlign = 'left'; c.font = '800 40px "Roboto Condensed", sans-serif';
  order.forEach((r, i) => {
    const y = 92 + i * h; if (i >= order.length - risk || r === player) { c.fillStyle = i >= order.length - risk ? '#b91c1c' : '#ff5c1f'; c.fillRect(0, y, 256, h - 3); }
    c.fillStyle = r.profile.hex; c.fillRect(0, y, 12, h - 3); c.fillStyle = '#ffffff'; c.fillText(String(i + 1), 22, y + h / 2); c.fillText(rows[i].replace(/^\S+ /, ''), 74, y + h / 2, 176);
  });
  T.tex.needsUpdate = true;
}

// ---------- barrier blocks give way when a car hits them ----------
const _blockO = new THREE.Object3D();
function setBlock(B, i) { const b = B.blocks[i], o = _blockO; o.rotation.order = 'YXZ'; o.position.set(b.x + b.nx * b.push, b.y + 0.42 + Math.min(0.12, b.push * 0.15), b.z + b.nz * b.push); o.rotation.set(0, b.yaw, -Math.sign(b.nx * Math.cos(b.yaw) - b.nz * Math.sin(b.yaw)) * Math.min(0.5, b.push * 0.6)); o.updateMatrix(); B.im.setMatrixAt(i, o.matrix); }
function pushBarrier(idx, side, depth) {
  const B = TRACK.barrier; if (!B) return;
  for (let d = -2; d <= 2; d++) {
    const i = B.slots[(side > 0 ? 240 : 0) + (idxWrap(idx + d * 2) >> 1)]; if (i < 0) continue;
    const want = depth * (d === 0 ? 1 : Math.abs(d) === 1 ? 0.7 : 0.25), b = B.blocks[i]; if (want > b.push) { b.push = want; b.rest = Math.max(b.rest || 0, want * 0.45); B.moving.add(i); }
  }
}
function updateBarrier(dt) { // springs back part of the way and stays bent until the next race
  const B = TRACK.barrier; if (!B || !B.moving.size) return;
  for (const i of B.moving) { const b = B.blocks[i]; setBlock(B, i); if (b.push - b.rest < 0.01) B.moving.delete(i); else b.push = lerp(b.push, b.rest, 1 - Math.exp(-5 * dt)); }
  B.im.instanceMatrix.needsUpdate = true;
}
function resetBarrier() { const B = TRACK.barrier; if (!B) return; B.moving.clear(); B.blocks.forEach((b, i) => { if (b.push) { b.push = b.rest = 0; setBlock(B, i); } }); B.im.instanceMatrix.needsUpdate = true; }

function setNightProps(night) {
  for (const e of NIGHT_EMISSIVES) e.mat.emissiveIntensity = night ? e.night : e.day;
  if (lightPoolMat) lightPoolMat.opacity = night ? 0.55 : 0.0;
  for (const p of lightPools) p.visible = night;
  if (typeof allRacers !== 'undefined') for (const r of allRacers) r.setLights(night);
}

// scenery of the current track, built the first time the track is chosen
function buildTrackWorld() {
  if (TRACK.built) return;
  TRACK.built = true;
  if (TRACK.town) {
    CITY = TRACK.city = planTown(newTown(TRACK)); indexTown(CITY);
    captureInto(TRACK.group, () => { buildCity(); buildTrack(); buildBarriersAndPoles(); buildGrandstand(idxWrap(-12)); buildRampMeshes(RAMPS); buildSponsorBoards(); });
    raceGroup.add(TRACK.group); return;
  }
  captureInto(TRACK.group, () => {
    buildTerrain();
    buildTrack();
    buildBarriersAndPoles();
    lightPoolMat = buildLightTowers();
    if (TRACK.cut) buildCut();
    buildTrees();
    if (TRACK.season) buildSpringPlants();
    if (TRACK.grid) buildSpeedway(); else buildGrandstand(14);
    buildRampMeshes(RAMPS);
    if (TRACK.map) buildSurfaceSigns();
    buildSponsorBoards();
  });
  raceGroup.add(TRACK.group);
}
function buildWorld() {
  buildMountains(); // shared backdrop
  scene.add(raceGroup);
  buildTrackWorld();
  scene.add(arenaGroup); useArena(SETTINGS.arena);
  applyWorldVisibility();
}
const inTown = () => !!(MODE === 'arena' ? ARENA.city : TRACK.town);
function applyWorldVisibility() { CITY = (MODE === 'race' ? TRACK.city : ARENA.city) || CITY; raceGroup.visible = MODE === 'race'; for (const id in TRACKS) TRACKS[id].group.visible = TRACKS[id] === TRACK; arenaGroup.visible = MODE === 'arena'; mountains.visible = !inTown(); for (const id in ARENAS) ARENAS[id].group.visible = ARENAS[id] === ARENA; }
