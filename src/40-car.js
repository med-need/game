// =====================================================================
//  PROCEDURAL RALLY CAR MODEL (lofted body, detachable parts, dents)
// =====================================================================
const COM_H = 0.55;               // centre of mass height above ground at rest
const WHEEL_R = 0.37;
const WHEEL_DEFS = [
  { key: 'fl', x: 0.86, z: 1.32, front: true, side: 1 },
  { key: 'fr', x: -0.86, z: 1.32, front: true, side: -1 },
  { key: 'rl', x: 0.86, z: -1.30, front: false, side: 1 },
  { key: 'rr', x: -0.86, z: -1.30, front: false, side: -1 }
];
// NB: local +X is the driver's LEFT (car faces +Z). Zones: 'left' = +X side.

function superRing(hw, yb, yt, n, seg) {
  const pts = []; const yc = (yb + yt) / 2, hh = (yt - yb) / 2;
  for (let i = 0; i < seg; i++) {
    const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    pts.push([hw * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), yc + hh * Math.sign(s) * Math.pow(Math.abs(s), 2 / n)]);
  }
  return pts;
}
function loft(stations, ringFn, seg, capEnds) {
  const pos = [], idx = [];
  stations.forEach(st => { ringFn(st).forEach(p => pos.push(p[0], p[1], st.z)); });
  const rings = stations.length;
  for (let r = 0; r < rings - 1; r++) for (let i = 0; i < seg; i++) {
    const a = r * seg + i, b = r * seg + (i + 1) % seg, c = a + seg, d = b + seg;
    idx.push(a, b, c, b, d, c);
  }
  if (capEnds) {
    // centre vertices for caps
    const c0 = pos.length / 3; const s0 = stations[0], r0 = ringFn(s0); let cy = 0; r0.forEach(p => cy += p[1]); pos.push(0, cy / seg, s0.z);
    const c1 = pos.length / 3; const s1 = stations[rings - 1], r1 = ringFn(s1); cy = 0; r1.forEach(p => cy += p[1]); pos.push(0, cy / seg, s1.z);
    for (let i = 0; i < seg; i++) { idx.push(c0, (i + 1) % seg, i); const o = (rings - 1) * seg; idx.push(c1, o + i, o + (i + 1) % seg); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const BODY_STATIONS = [
  { z: -2.16, hw: 0.80, yb: 0.36, yt: 0.84 }, { z: -2.02, hw: 0.90, yb: 0.31, yt: 0.93 }, { z: -1.7, hw: 0.95, yb: 0.29, yt: 0.97 },
  { z: -1.0, hw: 0.965, yb: 0.28, yt: 0.985 }, { z: -0.2, hw: 0.97, yb: 0.28, yt: 0.99 }, { z: 0.6, hw: 0.965, yb: 0.28, yt: 0.96 },
  { z: 1.3, hw: 0.95, yb: 0.29, yt: 0.90 }, { z: 1.85, hw: 0.92, yb: 0.31, yt: 0.82 }, { z: 2.08, hw: 0.84, yb: 0.35, yt: 0.72 }, { z: 2.18, hw: 0.74, yb: 0.40, yt: 0.62 }
];
const GLASS_STATIONS = [
  { z: -1.62, hb: 0.86, ht: 0.60, yb: 0.95, yt: 1.0 }, { z: -1.30, hb: 0.88, ht: 0.66, yb: 0.97, yt: 1.43 },
  { z: 0.05, hb: 0.89, ht: 0.68, yb: 0.985, yt: 1.47 }, { z: 0.35, hb: 0.89, ht: 0.67, yb: 0.98, yt: 1.42 }, { z: 0.92, hb: 0.88, ht: 0.62, yb: 0.955, yt: 1.0 }
];
function glassRing(st) {
  // rounded trapezoid, 12 points
  const r = 0.07, pts = [];
  const corners = [[st.hb, st.yb], [st.ht, st.yt], [-st.ht, st.yt], [-st.hb, st.yb]];
  for (let k = 0; k < 4; k++) { const c = corners[k], n = corners[(k + 1) % 4]; pts.push([c[0], c[1]]); pts.push([lerp(c[0], n[0], 0.15), lerp(c[1], n[1], 0.15)]); pts.push([lerp(c[0], n[0], 0.85), lerp(c[1], n[1], 0.85)]); }
  return pts;
}
const BASE_BODY_GEO = loft(BODY_STATIONS, st => superRing(st.hw, st.yb, st.yt, 3.4, 24), 24, true);
const BASE_GLASS_GEO = loft(GLASS_STATIONS, glassRing, 12, true);
const BASE_ROOF_GEO = loft([{ z: -1.25, w: 0.62 }, { z: -0.6, w: 0.66 }, { z: 0.0, w: 0.665 }, { z: 0.28, w: 0.64 }], st => superRing(st.w, 1.43, 1.505, 4, 16), 16, true);

// pattern painted across a panel w x h: 'stripe' (doors only), 'twin', 'check', 'bolt'
function paintPattern(ctx, w, h, a, id) {
  ctx.fillStyle = a;
  if (id === 'twin') { ctx.fillRect(0, h * 0.2, w, h * 0.2); ctx.fillRect(0, h * 0.6, w, h * 0.2); }
  else if (id === 'check') { const n = 4, q = h / n; for (let x = 0; x * q < w; x++) for (let y = 0; y < n; y++) if ((x + y) % 2) ctx.fillRect(x * q, y * q, q, q); }
  else if (id === 'bolt') { const p = [[0, 0.42], [0.42, 0.22], [0.38, 0.44], [1, 0.2], [0.56, 0.78], [0.6, 0.54], [0, 0.82]]; ctx.beginPath(); p.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * w, y * h)); ctx.fill(); }
  else { ctx.beginPath(); ctx.moveTo(0, h * 0.62); ctx.lineTo(w, h * 0.25); ctx.lineTo(w, h * 0.45); ctx.lineTo(0, h * 0.82); ctx.fill(); }
}
const cssHex = (c) => '#' + new THREE.Color(c).getHexString();
// bonnet and roof panel: the pattern runs along the car
function makeTopTexture(primary, accent, pattern) {
  return canvasTex(128, 256, (ctx, w, h) => { ctx.fillStyle = cssHex(primary); ctx.fillRect(0, 0, w, h); ctx.translate(w, 0); ctx.rotate(Math.PI / 2); paintPattern(ctx, h, w, cssHex(accent), pattern); });
}
function makeLiveryTexture(primary, accent, number, name, pattern) {
  return canvasTex(512, 128, (ctx, w, h) => {
    ctx.fillStyle = cssHex(primary); ctx.fillRect(0, 0, w, h);
    paintPattern(ctx, w, h, cssHex(accent), pattern);
    ctx.fillStyle = 'rgba(11,18,32,0.82)'; ctx.fillRect(0, h - 32, w, 32);
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(w * 0.5, h * 0.48, 40, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0b1220'; ctx.font = '900 52px "Roboto Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(number), w * 0.5, h * 0.5);
    ctx.fillStyle = '#ffffff'; ctx.font = '800 22px "Roboto Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.fillText(name.toUpperCase(), w * 0.5, h - 15, w - 24);
  });
}

const SHARED_MATS = {
  dark: new THREE.MeshStandardMaterial({ color: 0x14181f, roughness: 0.6, metalness: 0.3 }),
  plastic: new THREE.MeshStandardMaterial({ color: 0x1f2530, roughness: 0.7, metalness: 0.05 }),
  tire: new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.92 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xd9dee6, roughness: 0.28, metalness: 0.85 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.15, metalness: 1.0 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x0c1424, roughness: 0.05, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.4 }),
  mud: new THREE.MeshStandardMaterial({ color: 0x0d0f14, roughness: 0.9 })
};
// small parts of one material are joined, so that a field of sixteen cars stays cheap to draw
const placed = (g, x, y, z, rx, ry, rz) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); return g.translate(x, y, z); };
const TRIM_GEO = mergeGeometries([placed(new THREE.BoxGeometry(1.98, 0.12, 2.0), 0, 0.3, 0), ...WHEEL_DEFS.map(w => placed(new THREE.BoxGeometry(0.16, 0.2, 0.95), Math.sign(w.x) * 0.95, 0.78, w.z, 0, 0, -Math.sign(w.x) * 0.35))]);
const FLAP_GEO = mergeGeometries(WHEEL_DEFS.map(w => placed(new THREE.BoxGeometry(0.32, 0.36, 0.03), w.x, 0.36, w.z - 0.52)));
const HEAD_GEO = mergeGeometries([-0.58, 0.58].map(x => placed(new THREE.BoxGeometry(0.42, 0.14, 0.06), x, 0.66, 2.13)));
const TAIL_GEO = mergeGeometries([-0.58, 0.58].map(x => placed(new THREE.BoxGeometry(0.4, 0.13, 0.05), x, 0.76, -2.15)));
const LAMPS_GEO = mergeGeometries([0, 1, 2, 3].map(k => placed(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 12), -0.45 + k * 0.3, 0, 0.08, Math.PI / 2)));
const TIRE_GEO = mergeGeometries([placed(new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.3, 22, 1), 0, 0, 0, 0, 0, Math.PI / 2), ...[0.13, -0.13].map(x => placed(new THREE.TorusGeometry(WHEEL_R - 0.05, 0.06, 6, 22), x, 0, 0, 0, Math.PI / 2))]);
const RIM_GEO = (() => { const g = new THREE.CylinderGeometry(0.235, 0.235, 0.31, 14); g.rotateZ(Math.PI / 2); return g; })();
const [SPOKES_L, SPOKES_R] = [0.16, -0.16].map(x => mergeGeometries([0, 1, 2, 3, 4].map(k => placed(new THREE.BoxGeometry(0.04, 0.42, 0.07), x, 0, 0, k / 5 * Math.PI * 2))));
const fresnelMat = (color) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(color) }, time: { value: 0 }, power: { value: 1.0 } },
  vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `uniform vec3 color; uniform float time,power; varying vec3 vN; varying vec3 vV; void main(){ float f=pow(1.0-abs(dot(vN,vV)),2.2); float band=0.65+0.35*sin(time*6.0+vN.y*10.0); gl_FragColor=vec4(color*(f*1.6*band+0.06)*power, 1.0); }`,
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
});

function createCarModel(profile, number, clsScale) {
  const root = new THREE.Group();            // positioned at centre of mass
  const chassis = new THREE.Group();         // y-offset so ground = 0 in model space
  chassis.position.y = -COM_H; root.add(chassis);
  const s = clsScale || 1; chassis.scale.set(s, s, s);

  const paint = new THREE.MeshPhysicalMaterial({ color: profile.primary, roughness: 0.32, metalness: 0.35, clearcoat: 1.0, clearcoatRoughness: 0.12 });
  const accent = new THREE.MeshPhysicalMaterial({ color: profile.accent, roughness: 0.36, metalness: 0.25, clearcoat: 0.7, clearcoatRoughness: 0.2 });
  const livery = makeLiveryTexture(profile.primary, profile.accent, number, profile.team || profile.name, profile.livery);
  const liveryMat = new THREE.MeshPhysicalMaterial({ map: livery, roughness: 0.32, metalness: 0.3, clearcoat: 1.0, clearcoatRoughness: 0.12 });

  const patterned = profile.livery && profile.livery !== 'stripe';
  const topMat = patterned ? new THREE.MeshPhysicalMaterial({ map: makeTopTexture(profile.primary, profile.accent, profile.livery), roughness: 0.32, metalness: 0.3, clearcoat: 1.0, clearcoatRoughness: 0.12 }) : null;

  const bodyGeo = BASE_BODY_GEO.clone();
  bodyGeo.userData.orig = Float32Array.from(bodyGeo.attributes.position.array);
  const body = new THREE.Mesh(bodyGeo, paint); body.castShadow = true; body.receiveShadow = true; chassis.add(body);
  const glass = new THREE.Mesh(BASE_GLASS_GEO, SHARED_MATS.glass); glass.castShadow = true; chassis.add(glass);
  const roof = new THREE.Mesh(BASE_ROOF_GEO, paint); roof.castShadow = true; chassis.add(roof);
  if (topMat) { const top = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.012, 1.2), topMat); top.position.set(0, 1.508, -0.48); chassis.add(top); }
  // wheel arch flares + sills
  chassis.add(new THREE.Mesh(TRIM_GEO, SHARED_MATS.plastic), new THREE.Mesh(FLAP_GEO, SHARED_MATS.mud));
  // lights
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e0, emissiveIntensity: 0.6 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a1a, emissiveIntensity: 0.6 });
  chassis.add(new THREE.Mesh(HEAD_GEO, headMat), new THREE.Mesh(TAIL_GEO, tailMat));
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.25, 8), SHARED_MATS.chrome); exhaust.rotation.x = Math.PI / 2; exhaust.position.set(-0.55, 0.32, -2.18); chassis.add(exhaust);

  // ---- detachable parts ----
  const parts = {};
  const addPart = (key, mesh, zone) => { mesh.castShadow = true; mesh.userData.zone = zone; chassis.add(mesh); parts[key] = mesh; return mesh; };
  addPart('frontBumper', new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.3, 0.3), SHARED_MATS.plastic), 'front').position.set(0, 0.42, 2.1);
  addPart('rearBumper', new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.28, 0.28), SHARED_MATS.plastic), 'rear').position.set(0, 0.42, -2.1);
  const hood = addPart('hood', new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.05, 1.18), topMat || accent), 'front'); hood.position.set(0, 0.905, 1.42); hood.rotation.x = 0.1;
  const pod = addPart('lightPod', new THREE.Group(), 'front'); pod.position.set(0, 0.95, 1.98);
  const podBar = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.2, 0.14), SHARED_MATS.dark); pod.add(podBar);
  const podLampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d0, emissiveIntensity: 0.4 });
  pod.add(new THREE.Mesh(LAMPS_GEO, podLampMat));
  const doorGeo = new THREE.BoxGeometry(0.04, 0.48, 1.9);
  const dL = addPart('doorL', new THREE.Mesh(doorGeo, [liveryMat, liveryMat, paint, paint, paint, paint]), 'left'); dL.position.set(0.975, 0.62, -0.25);
  const dR = addPart('doorR', new THREE.Mesh(doorGeo, [liveryMat, liveryMat, paint, paint, paint, paint]), 'right'); dR.position.set(-0.975, 0.62, -0.25);
  // flip livery UV for right door so text reads correctly
  addPart('mirrorL', new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.1), accent), 'left').position.set(1.0, 1.02, 0.75);
  addPart('mirrorR', new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.1), accent), 'right').position.set(-1.0, 1.02, 0.75);
  addPart('roofScoop', new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.6), accent), 'top').position.set(0, 1.56, 0.0);
  const spoiler = addPart('spoiler', new THREE.Group(), 'rear'); spoiler.position.set(0, 1.36, -1.98);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.06, 0.46), accent); wing.rotation.x = 0.12; wing.castShadow = true; spoiler.add(wing);
  [-0.85, 0.85].forEach(x => { const ep = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.5), SHARED_MATS.dark); ep.position.set(x, 0.05, 0); spoiler.add(ep); const st = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.12), SHARED_MATS.dark); st.position.set(x * 0.6, -0.17, 0.05); spoiler.add(st); });

  // ---- wheels (positioned by physics each frame) ----
  const wheels = {};
  for (const wd of WHEEL_DEFS) {
    const pivot = new THREE.Group(); pivot.position.set(wd.x * s, WHEEL_R - COM_H, wd.z * s);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(TIRE_GEO, SHARED_MATS.tire), new THREE.Mesh(RIM_GEO, SHARED_MATS.rim), new THREE.Mesh(wd.side > 0 ? SPOKES_L : SPOKES_R, SHARED_MATS.dark));
    spin.children[0].castShadow = true;
    pivot.add(spin); root.add(pivot);
    wheels[wd.key] = { pivot, spin, def: wd, attached: true };
  }

  // ---- effects ----
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  const flameGeo = new THREE.ConeGeometry(0.14, 0.9, 8); flameGeo.rotateX(-Math.PI / 2); flameGeo.translate(0, 0, -0.45);
  const exhaustFlame = new THREE.Mesh(flameGeo, flameMat); exhaustFlame.position.set(-0.55, 0.32, -2.3); exhaustFlame.visible = false; chassis.add(exhaustFlame);
  const armorMat = fresnelMat(0x38bdf8);
  const armorAura = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), armorMat); armorAura.scale.set(1.45, 1.0, 2.7); armorAura.position.y = 0.2; armorAura.visible = false; root.add(armorAura);
  const ramMat = fresnelMat(0xff3b30);
  const ramGlow = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), ramMat); ramGlow.rotation.x = Math.PI / 2; ramGlow.scale.set(1.25, 1.0, 0.7); ramGlow.position.set(0, 0.0, 1.95); ramGlow.visible = false; root.add(ramGlow);

  // ground decals (in scene space)
  const shadowMat = new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 5.4), shadowMat); shadowMesh.rotation.x = -Math.PI / 2; shadowMesh.renderOrder = 1; scene.add(shadowMesh);
  const scorchMat = new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  const scorchMesh = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 9), scorchMat); scorchMesh.rotation.x = -Math.PI / 2; scorchMesh.visible = false; scene.add(scorchMesh);

  return { root, chassis, body, paint, accent, liveryMat, topMat, glass, roof, parts, wheels, headMat, tailMat, podLampMat, exhaustFlame, flameMat, armorAura, armorMat, ramGlow, ramMat, shadowMesh, shadowMat, scorchMesh, scale: s };
}

// Headlight beams for the night: always six lights, whatever the field, since every light slows down every shader
// and a new number of them recompiles all materials. The player and the five nearest cars get them
const BEAMS = [0, 1, 2, 3, 4, 5].map(() => { const l = new THREE.SpotLight(0xfff3dd, 0, 75, 0.55, 0.55, 1.3); scene.add(l, l.target); return l; });
function updateBeams() {
  const night = currentTod.night, lit = night ? allRacers.filter(r => r.alive && !r.gone && (r.isPlayer || QL.carLights)) : [];
  if (lit.length > BEAMS.length) { const c = focusCar().pos; lit.sort((a, b) => b.isPlayer - a.isPlayer || a.pos.distanceToSquared(c) - b.pos.distanceToSquared(c)); }
  BEAMS.forEach((l, i) => {
    const r = lit[i]; l.intensity = r ? (r.isPlayer ? 90 : 45) : 0; if (!r) return;
    const m = r.model.root; l.position.set(0, 0.7 - COM_H, 2).applyQuaternion(m.quaternion).add(m.position); l.target.position.set(0, -COM_H, 14).applyQuaternion(m.quaternion).add(m.position);
  });
}

// Dent the body: local point & inward direction in chassis space
const _dentP = new THREE.Vector3(), _dentN = new THREE.Vector3();
function dentBody(model, localPoint, localDir, radius, depth) {
  const g = model.body.geometry, pos = g.attributes.position, orig = g.userData.orig;
  let changed = false;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const dx = x - localPoint.x, dy = (y - localPoint.y) * 1.3, dz = z - localPoint.z;
    const d2 = dx * dx + dy * dy + dz * dz; if (d2 > radius * radius) continue;
    const f = 1 - Math.sqrt(d2) / radius, k = f * f * depth * (0.8 + Math.random() * 0.4);
    let nx = x + localDir.x * k, ny = y + localDir.y * k * 0.5 - k * 0.15, nz = z + localDir.z * k;
    const ox = orig[i * 3], oy = orig[i * 3 + 1], oz = orig[i * 3 + 2];
    const ddx = nx - ox, ddy = ny - oy, ddz = nz - oz, dl = Math.hypot(ddx, ddy, ddz);
    if (dl > 0.38) { nx = ox + ddx / dl * 0.38; ny = oy + ddy / dl * 0.38; nz = oz + ddz / dl * 0.38; }
    pos.setXYZ(i, nx, ny, nz); changed = true;
  }
  if (changed) { pos.needsUpdate = true; g.computeVertexNormals(); }
}
function resetDents(model) {
  const g = model.body.geometry; g.attributes.position.array.set(g.userData.orig); g.attributes.position.needsUpdate = true; g.computeVertexNormals();
}
