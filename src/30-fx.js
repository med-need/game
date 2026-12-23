// =====================================================================
//  PARTICLES (soft sprites, 2 pools: additive fire/sparks + alpha smoke/snow)
// =====================================================================
class ParticlePool {
  constructor(count, additive) {
    this.n = count; this.cursor = 0;
    this.pos = new Float32Array(count * 3); this.col = new Float32Array(count * 3);
    this.size = new Float32Array(count); this.alpha = new Float32Array(count);
    this.vel = new Float32Array(count * 3); this.life = new Float32Array(count); this.maxLife = new Float32Array(count);
    this.grav = new Float32Array(count); this.grow = new Float32Array(count); this.drag = new Float32Array(count); this.a0 = new Float32Array(count);
    for (let i = 0; i < count; i++) this.pos[i * 3 + 1] = -500;
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: window.innerHeight * 0.9 }, fogColor: { value: scene.fog.color }, fogDensity: { value: 0.002 }, tint: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vColor; varying float vAlpha; varying float vFog; uniform float scale; uniform float fogDensity;
        void main(){ vColor=color; vAlpha=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv;
          gl_PointSize = min(size*scale/max(1.0,-mv.z), 400.0); float d=-mv.z; vFog = 1.0-exp(-fogDensity*fogDensity*d*d); }`,
      fragmentShader: additive
        ? `varying vec3 vColor; varying float vAlpha; varying float vFog; void main(){ vec2 c=gl_PointCoord-0.5; float r=dot(c,c)*4.0; if(r>1.0) discard; float a=(1.0-r); a*=a; gl_FragColor=vec4(vColor*a*vAlpha*(1.0-vFog), 1.0); }`
        : `uniform vec3 fogColor; uniform vec3 tint; varying vec3 vColor; varying float vAlpha; varying float vFog; void main(){ vec2 c=gl_PointCoord-0.5; float r=dot(c,c)*4.0; if(r>1.0) discard; float a=smoothstep(1.0,0.2,r); gl_FragColor=vec4(mix(vColor*tint,fogColor,vFog), a*vAlpha);
#include <colorspace_fragment>
 }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = additive ? 5 : 4;
    scene.add(this.points);
    this.active = 0;
  }
  spawn(x, y, z, vx, vy, vz, r, g, b, life, grav, size, grow, alpha, drag) {
    if (CONFIG.particleMult < 1 && Math.random() > CONFIG.particleMult) return;
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.n; const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.col[i3] = r; this.col[i3 + 1] = g; this.col[i3 + 2] = b;
    this.life[i] = 0.0001; this.maxLife[i] = life; this.grav[i] = grav; this.size[i] = size; this.grow[i] = grow || 0;
    this.a0[i] = alpha === undefined ? 1 : alpha; this.alpha[i] = this.a0[i]; this.drag[i] = drag || 0;
  }
  update(dt) {
    this.mat.uniforms.fogDensity.value = scene.fog.density;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      const i3 = i * 3; this.life[i] += dt;
      const t = this.life[i] / this.maxLife[i];
      if (t >= 1) { this.life[i] = 0; this.pos[i3 + 1] = -500; this.alpha[i] = 0; continue; }
      const dr = 1 - this.drag[i] * dt;
      this.vel[i3] *= dr; this.vel[i3 + 2] *= dr; this.vel[i3 + 1] = this.vel[i3 + 1] * dr - this.grav[i] * dt;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      this.alpha[i] = this.a0[i] * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85);
    }
    const g = this.geo.attributes;
    g.position.needsUpdate = true; g.color.needsUpdate = true; g.size.needsUpdate = true; g.alpha.needsUpdate = true;
  }
  clear() { this.life.fill(0); for (let i = 0; i < this.n; i++) { this.pos[i * 3 + 1] = -500; this.alpha[i] = 0; } }
}
const fxAdd = new ParticlePool(1600, true);
const fxAlpha = new ParticlePool(2200, false);

function emitSnowSpray(x, y, z, vx, vz, count, strength) {
  const s = strength || 1;
  for (let k = 0; k < count; k++) fxAlpha.spawn(x + (Math.random() - 0.5) * 0.6, y + 0.15, z + (Math.random() - 0.5) * 0.6,
    vx * 0.25 + (Math.random() - 0.5) * 3 * s, (1.2 + Math.random() * 2.2) * s, vz * 0.25 + (Math.random() - 0.5) * 3 * s,
    0.96, 0.98, 1.0, 0.5 + Math.random() * 0.5, 5.5, 0.35 + Math.random() * 0.35, 1.8, 0.55, 1.6);
}
// what the tyres throw up depends on the ground
function emitSurfaceSpray(surf, x, y, z, vx, vz, strength, slide) {
  const s = strength, j = () => (Math.random() - 0.5) * 3 * s, px = x + (Math.random() - 0.5) * 0.6, pz = z + (Math.random() - 0.5) * 0.6;
  if (surf === MUD) { const t = 0.7 + Math.random() * 0.6; fxAlpha.spawn(px, y + 0.15, pz, vx * 0.35 + j(), (2.2 + Math.random() * 3) * s, vz * 0.35 + j(), 0.105 * t, 0.062 * t, 0.032 * t, 0.5 + Math.random() * 0.4, 13, 0.16 + Math.random() * 0.26, 0.25, 0.95, 0.6); }
  else if (surf === WATER) { for (let k = 0; k < 2; k++) fxAlpha.spawn(px, y + 0.1, pz, vx * 0.3 + j() * 1.6, (2.4 + Math.random() * 3) * s, vz * 0.3 + j() * 1.6, 0.62, 0.72, 0.8, 0.4 + Math.random() * 0.35, 12, 0.22 + Math.random() * 0.3, 1.0, 0.5, 0.8); }
  else if (surf === GRASS || surf === LAWN) { const t = 0.7 + Math.random() * 0.6, g = Math.random() < 0.4 ? 1.5 : 1; fxAlpha.spawn(px, y + 0.15, pz, vx * 0.3 + j(), (1.6 + Math.random() * 2.4) * s, vz * 0.3 + j(), 0.12 * t, 0.085 * t * g, 0.035 * t, 0.45 + Math.random() * 0.4, 13, 0.12 + Math.random() * 0.18, 0.2, 0.95, 0.3); }
  else if (surf === GRAVEL) {
    fxAlpha.spawn(px, y + 0.2, pz, vx * 0.2 + j() * 0.6, 0.8 + Math.random() * 1.2, vz * 0.2 + j() * 0.6, 0.42, 0.37, 0.31, 0.7 + Math.random() * 0.6, 0.4, 0.5 + Math.random() * 0.4, 2.4, 0.3, 1.4);
    if (Math.random() < 0.5) fxAlpha.spawn(px, y + 0.1, pz, vx * 0.4 + j(), 2 + Math.random() * 3, vz * 0.4 + j(), 0.2, 0.18, 0.16, 0.5, 16, 0.1 + Math.random() * 0.08, 0, 1, 0.2);
  } else if (surf === ASPHALT || surf === PAVING) { if (slide > 0.55) fxAlpha.spawn(px, y + 0.2, pz, vx * 0.12 + j() * 0.3, 0.6 + Math.random() * 0.8, vz * 0.12 + j() * 0.3, 0.72, 0.74, 0.77, 0.8 + Math.random() * 0.6, -0.4, 0.6 + Math.random() * 0.4, 2.6, 0.26 * slide, 1.2); }
  else if (surf === STEEL) { if (slide > 0.55 && Math.random() < 0.6) fxAdd.spawn(px, y + 0.1, pz, vx * 0.3 + j() * 1.4, 1 + Math.random() * 2.5, vz * 0.3 + j() * 1.4, 3, 1.8, 0.6, 0.2 + Math.random() * 0.2, 14, 0.11, -0.2, 1, 0.5); }
  else emitSnowSpray(x, y, z, vx, vz, 1, s);
}
function emitSparks(x, y, z, count, speed) {
  const sp0 = speed || 10;
  for (let k = 0; k < count; k++) { const a = Math.random() * 6.283, sp = 3 + Math.random() * sp0;
    fxAdd.spawn(x, y, z, Math.cos(a) * sp, 2 + Math.random() * 5, Math.sin(a) * sp, 3.0, 1.9, 0.6, 0.25 + Math.random() * 0.3, 16, 0.14, -0.2, 1, 0.5); }
}
function emitFire(x, y, z, scale) {
  const s = scale || 1, br = Math.random();
  fxAdd.spawn(x + (Math.random() - 0.5) * 0.9 * s, y + 0.3, z + (Math.random() - 0.5) * 1.0 * s, (Math.random() - 0.5) * 1.2, 2.6 + Math.random() * 2.2, (Math.random() - 0.5) * 1.2,
    2.6, 0.7 + br * 0.9, 0.15, 0.35 + Math.random() * 0.3, -2.0, (0.7 + Math.random() * 0.6) * s, -0.8, 1, 0.8);
}
function emitSmoke(x, y, z, shade, scale) {
  const g = shade === undefined ? 0.1 + Math.random() * 0.08 : shade, s = scale || 1;
  fxAlpha.spawn(x + (Math.random() - 0.5) * 0.8, y + 0.8, z + (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 1.4 + 0.8, 2.6 + Math.random() * 1.6, (Math.random() - 0.5) * 1.4,
    g, g, g * 1.05, 1.6 + Math.random() * 1.2, -0.9, 0.9 * s, 2.2 * s, shade > 0.5 ? 0.45 : 0.7, 0.6);
}
function emitTurboFlame(x, y, z, fx, fz, hot) {
  if (hot) fxAdd.spawn(x, y, z, -fx * 13 + (Math.random() - 0.5) * 2, Math.random() * 0.8, -fz * 13 + (Math.random() - 0.5) * 2, 2.2, 0.6, 3.2, 0.2 + Math.random() * 0.12, 0, 0.7, -1.8, 1, 0); // supernitro: a second, violet plume
  fxAdd.spawn(x, y, z, -fx * 5 + (Math.random() - 0.5) * 1.6, Math.random(), -fz * 5 + (Math.random() - 0.5) * 1.6, 3.0, 1.2, 0.25, 0.22 + Math.random() * 0.16, 0, 0.6, -1.2, 1, 0); // the orange tail round the blue core
  fxAdd.spawn(x, y, z, -fx * 8 + (Math.random() - 0.5), (Math.random() - 0.5) * 0.6, -fz * 8 + (Math.random() - 0.5), 0.6, 1.4, 3.0, 0.12 + Math.random() * 0.06, 0, 0.45, -1.5, 1, 0);
}
function emitSnowRing(x, y, z, k, dust) { // dust: hard ground gives a thin grey puff instead of snow
  const n = Math.round(18 * (k || 1)), c = dust ? 0.55 : 0.96;
  for (let i = 0; i < n; i++) { const a = i / n * 6.283; fxAlpha.spawn(x + Math.cos(a) * 1.4, y + 0.2, z + Math.sin(a) * 1.4, Math.cos(a) * 7, 1.6 + Math.random(), Math.sin(a) * 7, c, c + 0.02, c + 0.04, 0.6, 5, 0.7, 2.4, dust ? 0.35 : 0.9, 2.5); }
}
function emitExplosion(x, y, z) {
  for (let k = 0; k < 60; k++) { const a = Math.random() * 6.283, sp = 3 + Math.random() * 15;
    fxAdd.spawn(x, y + 0.8, z, Math.cos(a) * sp, 3 + Math.random() * 10, Math.sin(a) * sp, 3.0, 1.0 + Math.random() * 0.8, 0.2, 0.5 + Math.random() * 0.5, 7, 0.9 + Math.random() * 0.8, 1.5, 1, 1.5); }
  for (let k = 0; k < 26; k++) emitSmoke(x + (Math.random() - 0.5) * 3, y + Math.random(), z + (Math.random() - 0.5) * 3, 0.08, 1.6);
  emitSparks(x, y + 1, z, 30, 18);
  spawnShockwave(x, y + 0.2, z, 0xff8a3d, 16);
}

// ---------- shockwave rings ----------
const shockwaves = [];
const swGeo = new THREE.RingGeometry(0.8, 1.35, 32); swGeo.rotateX(-Math.PI / 2);
function spawnShockwave(x, y, z, color, maxScale) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const mesh = new THREE.Mesh(swGeo, mat); mesh.position.set(x, y, z); scene.add(mesh);
  shockwaves.push({ mesh, mat, life: 0, maxLife: 0.5, maxScale });
}
function updateShockwaves(dt) {
  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const sw = shockwaves[i]; sw.life += dt; const t = sw.life / sw.maxLife;
    if (t >= 1) { scene.remove(sw.mesh); sw.mat.dispose(); shockwaves.splice(i, 1); continue; }
    const s = 1 + (1 - (1 - t) * (1 - t)) * sw.maxScale; sw.mesh.scale.set(s, 1, s); sw.mat.opacity = (1 - t) * 0.8;
  }
}

// =====================================================================
//  TYRE TRACKS (ribbon ring buffer; faint always, dark when sliding)
// =====================================================================
const SKID_MAX = 9000;
const skidPos = new Float32Array(SKID_MAX * 4 * 3);
const skidAlpha = new Float32Array(SKID_MAX * 4), skidCol = new Float32Array(SKID_MAX * 4 * 3);
const skidGeo = new THREE.BufferGeometry();
{
  const idx = new Uint32Array(SKID_MAX * 6);
  for (let i = 0; i < SKID_MAX; i++) { const v = i * 4, o = i * 6; idx[o] = v; idx[o + 1] = v + 2; idx[o + 2] = v + 1; idx[o + 3] = v + 1; idx[o + 4] = v + 2; idx[o + 5] = v + 3; }
  for (let i = 0; i < SKID_MAX * 4; i++) skidPos[i * 3 + 1] = -500;
  skidGeo.setAttribute('position', new THREE.BufferAttribute(skidPos, 3).setUsage(THREE.DynamicDrawUsage));
  skidGeo.setAttribute('alpha', new THREE.BufferAttribute(skidAlpha, 1).setUsage(THREE.DynamicDrawUsage));
  skidGeo.setAttribute('tint', new THREE.BufferAttribute(skidCol, 3).setUsage(THREE.DynamicDrawUsage));
  skidGeo.setIndex(new THREE.BufferAttribute(idx, 1));
  skidGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
}
const skidMat = new THREE.ShaderMaterial({
  vertexShader: `attribute float alpha; attribute vec3 tint; varying float vA; varying vec3 vC; void main(){ vA=alpha; vC=tint; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `varying float vA; varying vec3 vC; void main(){ gl_FragColor=vec4(vC, vA);
#include <colorspace_fragment>
 }`,
  side: THREE.DoubleSide, // the ribbon quads wind downwards, so single-sided they were culled and never seen
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
});
const skidMesh = new THREE.Mesh(skidGeo, skidMat); skidMesh.frustumCulled = false; skidMesh.renderOrder = 1; scene.add(skidMesh);
let skidCursor = 0, skidDirtyFrom = -1, skidDirtyTo = -1;
function addSkidSegment(x0, y0, z0, x1, y1, z1, width, a, c) {
  const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (l < 0.05 || l > 4) return;
  const nx = -dz / l * width * 0.5, nz = dx / l * width * 0.5;
  const i = skidCursor, p = i * 12;
  skidPos[p] = x0 - nx; skidPos[p + 1] = y0; skidPos[p + 2] = z0 - nz;
  skidPos[p + 3] = x0 + nx; skidPos[p + 4] = y0; skidPos[p + 5] = z0 + nz;
  skidPos[p + 6] = x1 - nx; skidPos[p + 7] = y1; skidPos[p + 8] = z1 - nz;
  skidPos[p + 9] = x1 + nx; skidPos[p + 10] = y1; skidPos[p + 11] = z1 + nz;
  skidAlpha.fill(a, i * 4, i * 4 + 4);
  for (let k = 0; k < 4; k++) { skidCol[p + k * 3] = c[0]; skidCol[p + k * 3 + 1] = c[1]; skidCol[p + k * 3 + 2] = c[2]; }
  if (skidDirtyFrom < 0) skidDirtyFrom = i; skidDirtyTo = i;
  skidCursor = (skidCursor + 1) % SKID_MAX;
  if (skidCursor === 0) { flushSkids(); }
}
function flushSkids() {
  if (skidDirtyFrom < 0) return;
  const pa = skidGeo.attributes.position, aa = skidGeo.attributes.alpha, ca = skidGeo.attributes.tint;
  ca.clearUpdateRanges(); ca.addUpdateRange(skidDirtyFrom * 12, (skidDirtyTo - skidDirtyFrom + 1) * 12); ca.needsUpdate = true;
  pa.clearUpdateRanges(); aa.clearUpdateRanges();
  pa.addUpdateRange(skidDirtyFrom * 12, (skidDirtyTo - skidDirtyFrom + 1) * 12);
  aa.addUpdateRange(skidDirtyFrom * 4, (skidDirtyTo - skidDirtyFrom + 1) * 4);
  pa.needsUpdate = true; aa.needsUpdate = true;
  skidDirtyFrom = -1; skidDirtyTo = -1;
}
function clearSkids() { for (let i = 0; i < SKID_MAX * 4; i++) skidPos[i * 3 + 1] = -500; skidAlpha.fill(0); skidGeo.attributes.position.clearUpdateRanges(); skidGeo.attributes.alpha.clearUpdateRanges(); skidGeo.attributes.position.needsUpdate = true; skidGeo.attributes.alpha.needsUpdate = true; skidCursor = 0; }

// =====================================================================
//  FALLING SNOW (GPU animated, wraps around the camera)
// =====================================================================
const SNOW_MAX = 4000;
const snowGeo = new THREE.BufferGeometry();
{
  const p = new Float32Array(SNOW_MAX * 3), s = new Float32Array(SNOW_MAX);
  for (let i = 0; i < SNOW_MAX; i++) { p[i * 3] = Math.random() * 120; p[i * 3 + 1] = Math.random() * 60; p[i * 3 + 2] = Math.random() * 120; s[i] = Math.random(); }
  snowGeo.setAttribute('position', new THREE.BufferAttribute(p, 3)); snowGeo.setAttribute('seed', new THREE.BufferAttribute(s, 1));
  snowGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
}
const snowMatFall = new THREE.ShaderMaterial({
  uniforms: { time: { value: 0 }, center: { value: new THREE.Vector3() }, scale: { value: window.innerHeight }, wind: { value: new THREE.Vector2(2.5, 0.8) }, bright: { value: 1.0 }, amount: { value: 1 } },
  vertexShader: `attribute float seed; uniform float time,scale; uniform vec3 center; uniform vec2 wind; varying float vA;
    void main(){ vec3 p=position; float fall = 2.2+seed*2.0;
      p.y = mod(p.y - time*fall, 50.0);
      p.x = mod(p.x + time*wind.x + sin(time*0.7+seed*30.0)*1.5 - center.x + 60.0, 120.0) + center.x - 60.0;
      p.z = mod(p.z + time*wind.y + cos(time*0.6+seed*20.0)*1.5 - center.z + 60.0, 120.0) + center.z - 60.0;
      p.y += center.y - 4.0;
      vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv;
      float d = -mv.z;
      gl_PointSize = (0.05+seed*0.07)*scale/max(1.0,d); vA = smoothstep(160.0, 40.0, d)*smoothstep(3.0, 9.0, d)*0.85; }`,
  fragmentShader: `uniform float bright, amount; varying float vA; void main(){ vec2 c=gl_PointCoord-0.5; float r=dot(c,c)*4.0; if(r>1.0) discard; gl_FragColor=vec4(vec3(bright), (1.0-r)*vA*amount); }`,
  transparent: true, depthWrite: false
});
const snowfall = new THREE.Points(snowGeo, snowMatFall); snowfall.frustumCulled = false; snowfall.renderOrder = 6; scene.add(snowfall);
function setSnowfallCount(n) { snowGeo.setDrawRange(0, Math.min(SNOW_MAX, n)); }

// =====================================================================
//  FLYING DEBRIS
// =====================================================================
const MAX_DEBRIS = 40;
const debrisList = [];
const _gD = { h: 0, surf: 0, rampIdx: -1, lateral: 0, s: 0, idx: 0 };
function spawnDebris(mesh, x, y, z, vx, vy, vz) {
  if (debrisList.length >= MAX_DEBRIS) { const d = debrisList.shift(); scene.remove(d.mesh); }
  const clone = mesh.clone(); clone.visible = true; clone.position.set(x, y, z); clone.castShadow = true;
  mesh.getWorldQuaternion(clone.quaternion);
  scene.add(clone);
  debrisList.push({ mesh: clone, x, y, z, px: x, py: y, pz: z, vx, vy, vz, wx: (Math.random() - 0.5) * 12, wy: (Math.random() - 0.5) * 12, wz: (Math.random() - 0.5) * 12, life: 0, hint: -1, rest: false });
}
const _debQ = new THREE.Quaternion(), _de = new THREE.Euler();
function stepDebris(dt) {
  for (let i = debrisList.length - 1; i >= 0; i--) {
    const d = debrisList[i]; d.px = d.x; d.py = d.y; d.pz = d.z; d.life += dt;
    if (d.life > 25) { scene.remove(d.mesh); debrisList.splice(i, 1); continue; }
    if (d.rest) continue;
    d.vy -= GRAVITY * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
    const g = groundAt(d.x, d.z, d.hint, _gD, d.y + 0.5); d.hint = g.idx;
    if (d.y < g.h + 0.15) {
      d.y = g.h + 0.15; d.vy *= -0.35; d.vx *= 0.7; d.vz *= 0.7; d.wx *= 0.6; d.wy *= 0.6; d.wz *= 0.6;
      if (Math.abs(d.vy) < 0.6 && Math.hypot(d.vx, d.vz) < 0.4) d.rest = true;
    }
  }
}
function renderDebris(alpha, dt) {
  for (const d of debrisList) {
    d.mesh.position.set(d.px + (d.x - d.px) * alpha, d.py + (d.y - d.py) * alpha, d.pz + (d.z - d.pz) * alpha);
    if (!d.rest) { _de.set(d.wx * dt, d.wy * dt, d.wz * dt); _debQ.setFromEuler(_de); d.mesh.quaternion.premultiply(_debQ); }
  }
}
function clearDebris() { while (debrisList.length) scene.remove(debrisList.pop().mesh); }
