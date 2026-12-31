// What a gun throws off besides the bullet: the tracer streak, the spent case from its own ejection port, and the smoke
// that hangs at the muzzle after a long burst. Everything is pooled in fixed typed arrays made once (nothing allocated per
// shot or per frame, nothing ever grows) and drawn in four draw calls however much is flying: one mesh of ribbon quads for
// every tracer, one instanced mesh for brass / nickel / steel cases, one for shotgun hulls, one mesh of soft quads for
// smoke. How much is shown scales with the settings key fxDensity (0 = none .. 1 = default .. 2 = the pools' full size).
// Looks only: nothing here is replicated or decides a hit.
import * as THREE from '../sdk/three.module.min.js';

// ---- where each gun's ejection port is and how it throws: [x, y, z] from the middle of the pistol grip in gun space
// (x right, y up, -z down the barrel, metres), the throw's direction (same axes) and speed (m/s). Real behaviour: an
// AR drops its brass to the right rear, an AK and the roller-locked HK guns fling it forward, bullpups eject behind the
// grip, the P90 straight down, a belt-fed out of the bottom right, a pistol up and to the right.
const CLS = { pistol: [0.012, 0.068, -0.05, 0.75, 0.85, 0.2, 2.3], smg: [0.022, 0.07, -0.07, 1, 0.4, 0.15, 2.6], heavy: [0.024, 0.06, -0.1, 1, 0.35, 0.1, 2.4], rifle: [0.024, 0.078, -0.085, 1, 0.45, 0.3, 3.0], sniper: [0.024, 0.075, -0.07, 1, 0.5, 0.35, 2.8] };
const GUN = { ak47: [0.024, 0.075, -0.07, 1, 0.5, -0.5, 3.7], galil: [0.024, 0.075, -0.07, 1, 0.5, -0.45, 3.5], sg553: [0.024, 0.07, -0.09, 1, 0.4, -0.3, 3.2], bizon: [0.022, 0.07, -0.06, 1, 0.5, -0.3, 3.0],
  mp5: [0.022, 0.07, -0.09, 1, 0.3, -0.55, 3.8], g3sg1: [0.026, 0.075, -0.1, 1, 0.3, -0.65, 4.4], ump: [0.022, 0.07, -0.08, 1, 0.45, 0.1, 2.6], famas: [0.026, 0.07, 0.17, 1, 0.3, -0.1, 2.8], aug: [0.026, 0.06, 0.19, 1, 0.3, -0.1, 2.8],
  p90: [0, -0.02, 0.08, 0.06, -1, 0, 1.5], m249: [0.03, 0.04, -0.1, 0.9, -0.35, 0.05, 2.6], negev: [0.03, 0.04, -0.1, 0.9, -0.35, 0.05, 2.6], mac10: [0.008, 0.09, -0.03, 0.45, 1, 0.05, 2.4], tec9: [0.014, 0.078, -0.1, 0.8, 0.7, 0.1, 2.3],
  deagle: [0.012, 0.085, -0.04, 0.55, 1, 0.35, 2.7], awp: [0.024, 0.075, -0.06, 1, 0.35, 0.2, 2.2], ssg08: [0.024, 0.075, -0.06, 1, 0.35, 0.2, 2.2], mag7: [0.022, 0.055, -0.06, 1, 0.3, 0.1, 2.2] };
const PORTS = new Map();
export function portOf(w) {
  if (!w) return CLS.rifle;
  let p = PORTS.get(w.id);
  if (!p) { const a = GUN[w.id] || CLS[w.cat] || CLS.rifle, L = Math.hypot(a[3], a[4], a[5]) || 1; p = Float32Array.of(a[0], a[1], a[2], a[3] / L, a[4] / L, a[5] / L, a[6]); PORTS.set(w.id, p); }
  return p;
}

const METAL = { brass: 0xc89a48, nickel: 0xcfcfca, steel: 0x57553f };
const TR_MAX = 48, SH_MAX = 64, SM_MAX = 96, SH_LIFE = 8;
// one case, 1 across and 1 long along z (scaled per calibre): rim, extractor groove, body, a short shoulder and neck
function caseGeo(seg, hull) {
  const pts = hull ? [[0, 0], [0.53, 0], [0.53, 0.05], [0.5, 0.06], [0.5, 0.27], [0.5, 0.29], [0.5, 1], [0, 1]] : [[0, 0], [0.52, 0], [0.52, 0.05], [0.45, 0.07], [0.5, 0.11], [0.48, 0.8], [0.4, 0.88], [0.39, 1], [0, 1]];
  const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y - 0.5)), seg); g.rotateX(Math.PI / 2);
  if (hull) { const P = g.attributes.position, c = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { const b = P.getZ(i) < -0.22; c[i * 3] = b ? 0.78 : 0.55; c[i * 3 + 1] = b ? 0.58 : 0.05; c[i * 3 + 2] = b ? 0.25 : 0.04; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }   // a red hull on a brass head
  return g;
}
function quads(n, names) {   // n quads; names: per-vertex attributes [name, itemSize] besides the corner
  const g = new THREE.BufferGeometry(), ix = new Uint16Array(n * 6), c = new Float32Array(n * 8);
  for (let i = 0; i < n; i++) { ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6); c.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8); }
  g.setIndex(new THREE.BufferAttribute(ix, 1)); g.setAttribute('aC', new THREE.BufferAttribute(c, 2));
  for (const [nm, k] of names) { const a = new THREE.BufferAttribute(new Float32Array(n * 4 * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(nm, a); }
  g.setDrawRange(0, 0); return g;
}

// scene: where the effects are drawn; ground(x, z, y) -> floor height under a point; top(x, z) -> wall height there;
// onBounce(x, y, z, hull, wall): a case touched something for the first time (the sound hook); density(): fxDensity
export function createGunFx({ scene, ground = () => 0, top = null, onBounce = null, density = () => 1, hq = true, casings = null }) {   // casings(): how many spent cases may lie at once (graphics.js profile `casings`, already scaled by the effects density); none given: 28 (10 plain)
  const root = new THREE.Group(); root.name = 'gunfx'; scene.add(root);
  const dens = () => { const d = +density(); return Number.isFinite(d) ? Math.max(0, Math.min(2, d)) : 1; };

  // ---- tracers: each one a streak from tail to head, drawn as a ribbon turned to the eye --------------------------------
  const trGeo = quads(TR_MAX, [['position', 3], ['aB', 3]]), trP = trGeo.attributes.position.array, trB = trGeo.attributes.aB.array;
  const trMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uW: { value: 0.011 }, uCol: { value: new THREE.Color(1.0, 0.82, 0.5) } },
    vertexShader: 'attribute vec3 aB; attribute vec2 aC; uniform float uW; varying vec2 vC;\nvoid main() { vec4 a = modelViewMatrix * vec4(position, 1.0), b = modelViewMatrix * vec4(aB, 1.0); vec4 p = mix(a, b, aC.x); vec3 n = cross(b.xyz - a.xyz, p.xyz); float l = length(n); n = l > 1e-6 ? n / l : vec3(0.0, 1.0, 0.0);\n  p.xyz += n * aC.y * uW * (1.0 + max(0.0, -p.z) * 0.06); vC = aC; gl_Position = projectionMatrix * p; }',   // (wider with distance, so a far streak is still a pixel across)
    fragmentShader: 'uniform vec3 uCol; varying vec2 vC;\nvoid main() { float e = 1.0 - abs(vC.y); gl_FragColor = vec4(uCol * (0.55 + 0.9 * e * e), e * e * (0.15 + 0.85 * vC.x * vC.x)); }' });   // a hot core, soft edges, the tail fading out
  const trMesh = new THREE.Mesh(trGeo, trMat); trMesh.frustumCulled = false; trMesh.renderOrder = 6; root.add(trMesh);
  const T = new Float32Array(TR_MAX * 11); let trN = 0;   // per tracer: a xyz, b xyz, L, S (streak length), v, s (head so far), t (life left)
  function tracer(ax, ay, az, bx, by, bz, v = 700) {
    const cap = Math.round(24 * dens()); if (cap <= 0) return;
    let i = trN; if (trN >= Math.min(TR_MAX, cap)) { i = 0; for (let k = 1; k < trN; k++) if (T[k * 11 + 10] < T[i * 11 + 10]) i = k; } else trN++;   // full: the one nearest its end makes way
    const o = i * 11, L = Math.hypot(bx - ax, by - ay, bz - az) || 1e-3;
    T[o] = ax; T[o + 1] = ay; T[o + 2] = az; T[o + 3] = bx; T[o + 4] = by; T[o + 5] = bz; T[o + 6] = L; T[o + 7] = Math.min(L, Math.max(0.8, v * 0.004)); T[o + 8] = v; T[o + 9] = 0; T[o + 10] = L / v + 0.02;
  }
  function tickTracers(dt) {
    for (let i = trN - 1; i >= 0; i--) { const o = i * 11; T[o + 10] -= dt; if (T[o + 10] <= 0) { trN--; if (i !== trN) T.copyWithin(o, trN * 11, trN * 11 + 11); } }
    for (let i = 0; i < trN; i++) { const o = i * 11, L = T[o + 6]; const s = T[o + 9] = Math.min(L, T[o + 9] + T[o + 8] * dt), k1 = s / L, k0 = Math.max(0, s - T[o + 7]) / L;
      const x0 = T[o] + (T[o + 3] - T[o]) * k0, y0 = T[o + 1] + (T[o + 4] - T[o + 1]) * k0, z0 = T[o + 2] + (T[o + 5] - T[o + 2]) * k0, x1 = T[o] + (T[o + 3] - T[o]) * k1, y1 = T[o + 1] + (T[o + 4] - T[o + 1]) * k1, z1 = T[o + 2] + (T[o + 5] - T[o + 2]) * k1;
      for (let c = 0; c < 4; c++) { const q = (i * 4 + c) * 3; trP[q] = x0; trP[q + 1] = y0; trP[q + 2] = z0; trB[q] = x1; trB[q + 1] = y1; trB[q + 2] = z1; } }
    trGeo.setDrawRange(0, trN * 6); if (trN) { trGeo.attributes.position.needsUpdate = true; trGeo.attributes.aB.needsUpdate = true; }
  }

  // ---- spent cases -------------------------------------------------------------------------------------------------------
  const mkCases = (hull) => { const m = new THREE.InstancedMesh(caseGeo(hq ? 10 : 6, hull), hq ? new THREE.MeshStandardMaterial(hull ? { vertexColors: true, roughness: 0.42, metalness: 0.1 } : { color: 0xffffff, metalness: 1, roughness: 0.3 }) : new THREE.MeshLambertMaterial(hull ? { vertexColors: true } : { color: 0xffffff }), SH_MAX);
    m.count = 0; m.frustumCulled = false; m.castShadow = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (!hull) { m.setColorAt(0, _col.set(0xffffff)); m.instanceColor.setUsage(THREE.DynamicDrawUsage); } root.add(m); return m; };
  const _col = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  // two pools (cases, hulls), each a ring: per case px py pz, vx vy vz, rx ry rz, spin, t, bounced, dia, len, colour
  const pools = [false, true].map((hull) => ({ hull, mesh: mkCases(hull), S: new Float32Array(SH_MAX * 15), n: 0, head: 0, dirty: false }));
  function eject(px, py, pz, dx, dy, dz, speed, cal, ivx = 0, ivz = 0) {
    if (!cal || cal.noEject) return;
    const d = dens(), cn = casings ? +casings() : NaN, cap = Math.min(SH_MAX, Math.round(Number.isFinite(cn) ? cn : (hq ? 28 : 10) * d)); if (cap <= 0) return;
    const P = pools[cal.metal === 'shell' ? 1 : 0], S = P.S; let i;
    if (P.n < cap) i = P.n++; else { i = P.head % P.n; P.head = (P.head + 1) % P.n; }   // full: the oldest one on the ground is picked up
    const o = i * 15, k = speed * (0.8 + Math.random() * 0.4), j = 0.35;
    S[o] = px; S[o + 1] = py; S[o + 2] = pz; S[o + 3] = dx * k + (Math.random() - 0.5) * j + ivx; S[o + 4] = dy * k + Math.random() * 0.5; S[o + 5] = dz * k + (Math.random() - 0.5) * j + ivz;
    S[o + 6] = Math.random() * 6; S[o + 7] = Math.random() * 6; S[o + 8] = 0; S[o + 9] = (18 + Math.random() * 10) * (P.hull ? 0.6 : 1); S[o + 10] = 0; S[o + 11] = 0; S[o + 12] = cal.dia; S[o + 13] = cal.len; S[o + 14] = METAL[cal.metal] || METAL.brass;
    if (!P.hull) { P.mesh.setColorAt(i, _col.set(S[o + 14])); P.mesh.instanceColor.needsUpdate = true; }
    put(P, i); P.mesh.count = P.n;
  }
  function put(P, i) { const o = i * 15, S = P.S; _m.compose(_p.set(S[o], S[o + 1], S[o + 2]), _q.setFromEuler(_e.set(S[o + 6], S[o + 7], S[o + 8])), _s.set(S[o + 12], S[o + 12], S[o + 13])); P.mesh.setMatrixAt(i, _m); P.dirty = true; }
  function tickCases(dt) {
    for (const P of pools) { const S = P.S; let live = 0;
      for (let i = 0; i < P.n; i++) { const o = i * 15; S[o + 10] += dt; if (S[o + 10] <= SH_LIFE) live++;
        if (S[o + 10] > SH_LIFE) { if (S[o + 12] > 0) { S[o + 12] = 0; S[o + 13] = 0; S[o + 11] = 9; put(P, i); } continue; }   // swept up: shrunk to nothing until the slot is used again
        if (S[o + 11] > 2) continue;   // lying still
        const x0 = S[o], z0 = S[o + 2];
        S[o + 4] -= 9.8 * dt; S[o] += S[o + 3] * dt; S[o + 1] += S[o + 4] * dt; S[o + 2] += S[o + 5] * dt; S[o + 6] += S[o + 9] * dt; S[o + 8] += S[o + 9] * 0.7 * dt;
        if (top && top(S[o], S[o + 2]) > S[o + 1] + 0.02) { S[o] = x0; S[o + 2] = z0; S[o + 3] *= -0.3; S[o + 5] *= -0.3; if (S[o + 11] < 1 && onBounce) onBounce(x0, S[o + 1], z0, P.hull, true); }   // a wall: it drops off it
        const g = ground(S[o], S[o + 2], S[o + 1] + 0.3), r = S[o + 12] * 0.5 + 0.001;
        if (S[o + 1] < g + r) { S[o + 1] = g + r;
          if (S[o + 4] < -0.6) { S[o + 4] *= -0.35; S[o + 3] *= 0.35; S[o + 5] *= 0.35; S[o + 9] *= 0.5; S[o + 11]++; if (S[o + 11] === 1 && onBounce) onBounce(S[o], S[o + 1], S[o + 2], P.hull, false); }
          else { S[o + 11] = 3; S[o + 6] = Math.PI / 2; S[o + 7] = Math.random() * 6; S[o + 8] = 0; } }   // at rest, lying on its side
        put(P, i); }
      if (!live && P.n) { P.n = 0; P.head = 0; P.mesh.count = 0; }   // all swept up: nothing to draw
      if (P.dirty) { P.mesh.instanceMatrix.needsUpdate = true; P.dirty = false; } }
  }
  // a blast near loose brass sends it flying again
  function blast(x, z, radius = 4) { for (const P of pools) { const S = P.S; for (let i = 0; i < P.n; i++) { const o = i * 15; if (S[o + 12] <= 0) continue; const dx = S[o] - x, dz = S[o + 2] - z, d = Math.hypot(dx, dz); if (d < radius) { const k = 7 * (1 - d / radius) / Math.max(0.3, d); S[o + 3] = dx * k; S[o + 4] = 2.5 + 3 * (1 - d / radius); S[o + 5] = dz * k; S[o + 11] = 0; S[o + 9] = 20; } } } }

  // ---- smoke at the muzzle after sustained fire ---------------------------------------------------------------------------
  // each shooter has a little heat: a shot adds to it, it cools in a few seconds. A hot barrel smokes: thin wisps rise from
  // the muzzle while the burst goes on and for a couple of seconds after it stops, more the hotter it got.
  const smGeo = quads(SM_MAX, [['position', 3], ['aK', 2]]), smP = smGeo.attributes.position.array, smK = smGeo.attributes.aK.array;
  const smMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uCol: { value: new THREE.Color(0.78, 0.77, 0.74) } },
    vertexShader: 'attribute vec2 aC; attribute vec2 aK; varying vec2 vC; varying float vA;\nvoid main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vec2 c = vec2(aC.x * 2.0 - 1.0, aC.y); p.xy += c * aK.x; vC = c; vA = aK.y; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform vec3 uCol; varying vec2 vC; varying float vA;\nvoid main() { float d = dot(vC, vC); if (d > 1.0) discard; gl_FragColor = vec4(uCol, vA * exp(-d * 3.0) * (1.0 - d)); }' });
  const smMesh = new THREE.Mesh(smGeo, smMat); smMesh.frustumCulled = false; smMesh.renderOrder = 5; root.add(smMesh);
  const M = new Float32Array(SM_MAX * 11); let smN = 0;   // per puff: p xyz, v xyz, size, grow, life left, life, strength
  const HEAT_MAX = 12, heatId = new Array(HEAT_MAX).fill(null), HT = new Float32Array(HEAT_MAX * 7);   // per shooter: heat, muzzle xyz, emit debt, quiet for, suppressed
  function puff(x, y, z, size, life, a) {
    if (smN >= Math.min(SM_MAX, Math.round((hq ? 48 : 16) * dens()))) return; const o = smN++ * 11;
    M[o] = x; M[o + 1] = y; M[o + 2] = z; M[o + 3] = (Math.random() - 0.5) * 0.12; M[o + 4] = 0.22 + Math.random() * 0.2; M[o + 5] = (Math.random() - 0.5) * 0.12; M[o + 6] = size; M[o + 7] = 0.03 + Math.random() * 0.045; M[o + 8] = life; M[o + 9] = life; M[o + 10] = a || 1;
  }
  // a shot was fired from (x, y, z) by `id`: k how much it heats (a rifle round 1, a pistol less), sup: suppressed (less, cooler smoke)
  function shot(id, x, y, z, k = 1, sup = false) {
    let h = heatId.indexOf(id); if (h < 0) { h = heatId.indexOf(null); if (h < 0) { h = 0; for (let j = 1; j < HEAT_MAX; j++) if (HT[j * 7] < HT[h * 7]) h = j; } heatId[h] = id; HT.fill(0, h * 7, h * 7 + 7); }
    const o = h * 7; HT[o] = Math.min(1.6, HT[o] + 0.085 * k); HT[o + 1] = x; HT[o + 2] = y; HT[o + 3] = z; HT[o + 5] = 0; HT[o + 6] = sup ? 1 : 0;
    if (HT[o] > 0.3 && Math.random() < 0.35 * dens()) puff(x, y, z, 0.035, 0.7, 0.5);   // during the burst: the odd puff blown forward off the muzzle
  }
  // where `id`'s muzzle is now (the local player's gun moves with the view; others smoke where they last fired)
  function muzzleAt(id, x, y, z) { const h = heatId.indexOf(id); if (h >= 0) { HT[h * 7 + 1] = x; HT[h * 7 + 2] = y; HT[h * 7 + 3] = z; } }
  function tickSmoke(dt) {
    const d = dens();
    for (let h = 0; h < HEAT_MAX; h++) { if (heatId[h] === null) continue; const o = h * 7; HT[o + 5] += dt; HT[o] = Math.max(0, HT[o] - dt * 0.28);
      if (HT[o] <= 0.01) { heatId[h] = null; continue; }
      if (HT[o] > 0.3 && HT[o + 5] > 0.12 && d > 0) {   // the burst has stopped: wisps curl up off the hot barrel, thinning as it cools
        HT[o + 4] += dt * (4 + 16 * Math.min(1, HT[o] - 0.3)) * d * (HT[o + 6] ? 0.5 : 1);
        while (HT[o + 4] >= 1) { HT[o + 4] -= 1; puff(HT[o + 1] + (Math.random() - 0.5) * 0.01, HT[o + 2], HT[o + 3] + (Math.random() - 0.5) * 0.01, 0.014 + Math.random() * 0.01, 0.9 + Math.random() * 0.7, 0.55 * Math.min(1, HT[o])); } } }
    for (let i = smN - 1; i >= 0; i--) { const o = i * 11; M[o + 8] -= dt; if (M[o + 8] <= 0) { smN--; if (i !== smN) M.copyWithin(o, smN * 11, smN * 11 + 11); continue; }
      M[o] += M[o + 3] * dt; M[o + 1] += M[o + 4] * dt; M[o + 2] += M[o + 5] * dt; M[o + 3] *= 1 - dt * 1.2; M[o + 5] *= 1 - dt * 1.2; M[o + 4] *= 1 - dt * 0.5; M[o + 6] += M[o + 7] * dt; }   // it spreads as it rises
    for (let i = 0; i < smN; i++) { const o = i * 11, age = 1 - M[o + 8] / Math.max(1e-3, M[o + 9]), a = 0.75 * Math.min(1, age * 8) * (1 - age) * M[o + 10];
      for (let c = 0; c < 4; c++) { const q = i * 4 + c; smP[q * 3] = M[o]; smP[q * 3 + 1] = M[o + 1]; smP[q * 3 + 2] = M[o + 2]; smK[q * 2] = M[o + 6]; smK[q * 2 + 1] = a; } }
    smGeo.setDrawRange(0, smN * 6); if (smN) { smGeo.attributes.position.needsUpdate = true; smGeo.attributes.aK.needsUpdate = true; }
  }

  return {
    root, tracer, eject, blast, shot, muzzleAt,
    tick(dt) { tickTracers(dt); tickCases(dt); tickSmoke(dt); },
    heatOf(id) { const h = heatId.indexOf(id); return h < 0 ? 0 : HT[h * 7]; },
    // what is alive and how big the pools are (tests and the performance read-out): none of the second numbers ever changes
    stats() { return { tracers: trN, tracerCap: TR_MAX, cases: pools[0].n, hulls: pools[1].n, caseCap: SH_MAX, smoke: smN, smokeCap: SM_MAX, heat: heatId.filter((x) => x !== null).length, heatCap: HEAT_MAX, draws: (trN ? 1 : 0) + (pools[0].n ? 1 : 0) + (pools[1].n ? 1 : 0) + (smN ? 1 : 0), floats: T.length + pools[0].S.length + pools[1].S.length + M.length + HT.length }; },
    clear() { trN = 0; smN = 0; for (const P of pools) { P.n = 0; P.head = 0; P.mesh.count = 0; } heatId.fill(null); trGeo.setDrawRange(0, 0); smGeo.setDrawRange(0, 0); },
    dispose() { scene.remove(root); trGeo.dispose(); trMat.dispose(); smGeo.dispose(); smMat.dispose(); for (const P of pools) { P.mesh.geometry.dispose(); P.mesh.material.dispose(); P.mesh.dispose(); } },
  };
}
