// Models built at runtime from smooth primitives and extruded profiles (no model files): players (every agent look,
// with knees, elbows and hands that reach for the gun), first-person guns with real silhouettes and CS-style arms,
// knives (including the joke ones), grenades, the bomb and map props. Each body part / gun material is merged into a
// single mesh with vertex colours, so a whole player is ~12 draw calls and a gun 3-5: cheap on weak machines.
import * as THREE from '../sdk/three.module.min.js';
import { W_BY_ID } from './data.js';
import { paintSkin, KNIFE_BY_ID, ITEM_BY_ID } from './skins.js';
import { sprayCanvas } from './sprays.js';
import { litPatch, loadTx } from './world.js';
import { surface } from './textures.js';
import { model, loadGLB, modelManifest, modelFile, canonGun, gunParts, texTierKey } from './glb.js';

const matCache = new Map();
export const lam = (color) => { const k = 'l' + color; if (!matCache.has(k)) matCache.set(k, new THREE.MeshLambertMaterial({ color })); return matCache.get(k); };
export const basic = (color) => { const k = 'b' + color; if (!matCache.has(k)) matCache.set(k, new THREE.MeshBasicMaterial({ color })); return matCache.get(k); };
const boxGeo = new Map();
const box = (w, h, d) => { const k = `${w}|${h}|${d}`; if (!boxGeo.has(k)) boxGeo.set(k, new THREE.BoxGeometry(w, h, d)); return boxGeo.get(k); };
export const part = (parent, w, h, d, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(box(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m; };

let HQ = true;   // Phong (shiny metal) on Medium and up; plain Lambert on Low/Potato
let GUN_FAR = 0;   // a gun in someone else's hands takes its far level (one draw, a tenth of the triangles) beyond this many metres on a 1080-line, 74-degree view (graphics.js profile gunFar); 0: never
export function setModelQuality(q, far = 0) { HQ = q >= 1; GUN_FAR = +far || 0; }
// phones (game.js): your own first-person gun is built from the light file while the full one is not in yet (the M4's full file is 7.1 MB,
// its light one 1.5 MB, with the same parts under the same names), then the full file is fetched; game.js builds the full gun off screen and
// swaps it in at an idle moment (vmUpgrade). Elsewhere, or once a gun's full file is in, the full file is used from the start as before.
let FP_LIGHT = false; const hiIn = new Set(), FP_FULL_ONLY = new Set(['g_mac10', 'g_r8']);   // light files that are not the full one's shape (MAC-10: 13 cm of muzzle missing; R8: 1.6 cm lower on top): your gun from the full file from the start, and their light files keep sights measured on themselves
export function setFpLightFirst(on) { FP_LIGHT = !!on; }
export const realHiIn = (mid) => hiIn.has(mid);
export const fpFileTier = (mid) => (HQ && FP_LIGHT && !hiIn.has(mid) && !FP_FULL_ONLY.has(mid) ? 'lo' : 'hi');   // which file your own first-person gun is built from now (tools/phone/firstload.mjs asks the same)

// ---- geometry helpers ---------------------------------------------------------------------------------------------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _UP = new THREE.Vector3(0, 1, 0);
const CAP = (r, len, seg = 8) => new THREE.CapsuleGeometry(r, len, 3, seg);
const CYL = (rt, rb, h, seg = 10, open = false) => new THREE.CylinderGeometry(rt, rb, h, HQ ? Math.max(16, seg * 2) : seg, 1, open);
// smooth shading across rounded edges and bevels, hard where faces meet at a real corner (> deg): light rolls over a
// bevelled edge the way it does on machined metal, instead of every part looking like a flat-shaded box
function crease(g0, deg = 38) {
  const g = g0.index ? g0.toNonIndexed() : g0, P = g.attributes.position.array, n = P.length / 9, cos = Math.cos(deg * Math.PI / 180);
  const fn = new Float32Array(n * 3), map = new Map(), key = (i) => `${Math.round(P[i] * 2e4)},${Math.round(P[i + 1] * 2e4)},${Math.round(P[i + 2] * 2e4)}`;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < n; t++) {
    a.fromArray(P, t * 9); b.fromArray(P, t * 9 + 3); c.fromArray(P, t * 9 + 6);
    b.sub(a); c.sub(a); b.cross(c);   // area-weighted face normal
    fn[t * 3] = b.x; fn[t * 3 + 1] = b.y; fn[t * 3 + 2] = b.z;
    for (let v = 0; v < 3; v++) { const k = key(t * 9 + v * 3); let l = map.get(k); if (!l) map.set(k, (l = [])); l.push(t); }
  }
  const N = new Float32Array(P.length), u = new THREE.Vector3(), w = new THREE.Vector3();
  for (let t = 0; t < n; t++) {
    u.set(fn[t * 3], fn[t * 3 + 1], fn[t * 3 + 2]).normalize();
    for (let v = 0; v < 3; v++) {
      const i = t * 9 + v * 3; w.set(0, 0, 0);
      for (const s2 of map.get(key(i))) { const L = Math.hypot(fn[s2 * 3], fn[s2 * 3 + 1], fn[s2 * 3 + 2]) || 1; if ((fn[s2 * 3] * u.x + fn[s2 * 3 + 1] * u.y + fn[s2 * 3 + 2] * u.z) / L >= cos) w.add(c.set(fn[s2 * 3], fn[s2 * 3 + 1], fn[s2 * 3 + 2])); }
      if (w.lengthSq() < 1e-20) w.copy(u); w.normalize(); N[i] = w.x; N[i + 1] = w.y; N[i + 2] = w.z;
    }
  }
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  return g;
}
const SPH = (r, ws = 12, hs = 9, p0 = 0, pl = Math.PI * 2, t0 = 0, tl = Math.PI) => new THREE.SphereGeometry(r, ws, hs, p0, pl, t0, tl);
const BOX = (w, h, d) => new THREE.BoxGeometry(w, h, d);
// place a geometry: position, rotation (euler xyz), scale
function place(g, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  _m.compose(_p.set(p[0], p[1], p[2]), _q.setFromEuler(_e.set(r[0], r[1], r[2])), _s.set(s[0], s[1], s[2]));
  return g.applyMatrix4(_m);
}
// aim a +y-axis geometry (cylinder/capsule) from point a to point b
function span(g, a, b) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length();
  _q.setFromUnitVectors(_UP, d.normalize());
  _m.compose(_p.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, _s.set(1, 1, 1));
  void L; return g.applyMatrix4(_m);
}
// merge [geometry, colour] pairs into one geometry with vertex colours (and uvs)
function merge(list) {
  let n = 0;
  const gs = list.map(([g0, c]) => { const g = g0.index ? g0.toNonIndexed() : g0; if (g !== g0) g0.dispose(); n += g.attributes.position.count; return [g, c == null ? null : new THREE.Color(c)]; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  for (const [g, c] of gs) {
    const k = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    if (!g.attributes.normal) g.computeVertexNormals();
    nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    const cc = c || { r: 1, g: 1, b: 1 };
    for (let i = 0; i < k; i++) { col[(o + i) * 3] = cc.r; col[(o + i) * 3 + 1] = cc.g; col[(o + i) * 3 + 2] = cc.b; }
    o += k; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}
const shade = (hex, k) => { const c = new THREE.Color(hex); c.multiplyScalar(k); return '#' + c.getHexString(); };

// ---- players ------------------------------------------------------------------------------------------------------
let rigMatC = null;
const rigMat = (glow) => {
  if (glow) { const k = 'rig|' + glow.glow + glow.t; if (!glowMasks.has(k)) glowMasks.set(k, glowify(litPatch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'dyn'), glowMask(glow, 3), 0.9)); return glowMasks.get(k); }   // Mythic outfits glow on every quality
  return rigMatC || (rigMatC = litPatch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'dyn'));
};
const UA = 0.29, FA = 0.27;  // upper arm, forearm (to the middle of the hand)
// a rig: group at the feet. hip -> thighs -> shins; torso -> shoulders -> elbows; neck -> head; aim -> the gun
export function makePlayer(look, team) {
  const L = look || {}, g = new THREE.Group(), M = rigMat(L.glow ? { glow: L.glow, t: L.glowT || 'circuit' } : null), ct = team === 'CT';
  const skin = L.head || '#b88768', naked = !!L.speedo, wooden = L.model === 'log', jacket = L.body || '#343b43', pants = L.legs || '#252a30';
  const glove = naked ? skin : '#29292b', boot = naked ? skin : '#2e2822', gear = ct ? shade(jacket, 0.7) : '#4b4936', strap = ct ? '#1d2027' : '#3a3528';
  const bone = (parent, x, y, z) => { const b = new THREE.Group(); b.position.set(x, y, z); parent.add(b); return b; };
  const mesh = (b, parts) => { const m = new THREE.Mesh(merge(parts), M); b.add(m); return m; };
  // legs
  const hip = bone(g, 0, 0.95, 0);
  const pel = [[place(CYL(0.165, 0.15, 0.2, 12), [0, -0.03, 0], [0, 0, 0], [1, 1, 0.72]), naked ? L.speedo : pants]];
  if (!naked) pel.push([place(CYL(0.172, 0.172, 0.045, 12), [0, 0.06, 0], [0, 0, 0], [1, 1, 0.74]), strap]);
  if (!naked && !L.mustard) pel.push([place(BOX(0.07, 0.11, 0.05), [0.17, -0.04, -0.02]), gear]);   // holster / dump pouch
  mesh(hip, pel);
  const legs = [];
  for (const sd of [-1, 1]) {
    const thigh = bone(hip, sd * 0.095, -0.02, 0);
    const tp = [[place(wooden ? CYL(0.078, 0.07, 0.38, 10) : CAP(0.083, 0.3), [0, -0.21, 0]), wooden ? '#8b572f' : naked ? skin : pants]];
    if (!naked) tp.push([place(BOX(0.06, 0.1, 0.12), [sd * 0.075, -0.2, 0.01]), shade(pants, 0.85)]);   // cargo pocket
    mesh(thigh, tp);
    const shin = bone(thigh, 0, -0.44, 0);
    const sp = [[place(wooden ? CYL(0.064, 0.058, 0.34, 10) : CAP(0.066, 0.3), [0, -0.2, 0]), wooden ? '#9a6337' : naked ? skin : pants], [place(BOX(0.12, 0.09, 0.26), [0, -0.44, -0.04]), wooden ? '#5b3a24' : boot], [place(CYL(0.07, 0.072, 0.1, 10), [0, -0.37, 0]), wooden ? '#a16b3c' : boot]];
    if (ct && !naked) sp.push([place(SPH(0.062, 10, 6), [0, -0.01, -0.05], [0, 0, 0], [1, 1.15, 0.7]), '#202226']);   // knee pad
    mesh(shin, sp);
    legs.push(thigh, shin);
  }
  // torso
  const torso = bone(g, 0, 0.95, 0);
  const tp = wooden
    ? [[place(CYL(0.19, 0.17, 0.68, 18), [0, 0.29, 0], [0, 0, 0], [1, 1, 0.78]), '#8f572f'], [place(CYL(0.195, 0.19, 0.045, 18), [0, 0.61, 0], [0, 0, 0], [1, 1, 0.78]), '#c28a4f'],
      ...Array.from({ length: 9 }, (_, k) => [place(BOX(0.009 + (k % 3) * 0.003, 0.26 + (k % 4) * 0.065, 0.009), [-0.115 + k * 0.028, 0.25 + (k % 2) * 0.03, -0.147], [0, 0, (k % 3 - 1) * 0.035]), k % 2 ? '#754629' : '#a36a3d']),
      [place(CYL(0.17, 0.17, 0.025, 18), [0, -0.055, 0], [0, 0, 0], [1, 1, 0.78]), '#b47c45'],
      [place(BOX(0.22, 0.035, 0.018), [0, 0.49, -0.145]), '#bd8548']]
    : [[place(CYL(0.18, 0.165, 0.26, 12), [0, 0.12, 0], [0, 0, 0], [1, 1, 0.66]), jacket], [place(CYL(0.215, 0.18, 0.3, 12), [0, 0.37, 0], [0, 0, 0], [1, 1, 0.62]), jacket],
    [place(SPH(0.1, 10, 7), [-0.2, 0.47, 0]), jacket], [place(SPH(0.1, 10, 7), [0.2, 0.47, 0]), jacket], [place(CYL(0.08, 0.11, 0.07, 10), [0, 0.53, 0]), jacket]];
  if (L.belly) tp.push([place(SPH(0.19, 12, 9), [0, 0.2, -0.06], [0, 0, 0], [1, 0.9, 0.85]), skin]);
  if (L.mustard) for (let k = 0; k < 5; k++) tp.push([place(BOX(0.05, 0.1, 0.02), [k % 2 ? 0.03 : -0.03, 0.12 + k * 0.08, -0.145], [0, 0, k % 2 ? 0.6 : -0.6]), '#f2d33c']);
  if (L.stripes) for (let k = 0; k < 4; k++) tp.push([place(CYL(0.214, 0.21, 0.035, 12), [0, 0.16 + k * 0.1, 0], [0, 0, 0], [1, 1, 0.66]), '#151515']);
  if (!naked && !L.mustard && !L.stripes && !L.eyes) {
    if (ct) {   // plate carrier: front and back plates, mag pouches, radio
      tp.push([place(BOX(0.36, 0.34, 0.05), [0, 0.33, -0.135]), gear], [place(BOX(0.36, 0.36, 0.05), [0, 0.33, 0.13]), gear], [place(BOX(0.06, 0.3, 0.26), [-0.2, 0.3, 0]), gear], [place(BOX(0.06, 0.3, 0.26), [0.2, 0.3, 0]), gear]);
      for (let k = 0; k < 3; k++) tp.push([place(BOX(0.085, 0.12, 0.05), [-0.1 + k * 0.1, 0.22, -0.175]), shade(gear, 0.8)]);
      tp.push([place(BOX(0.05, 0.13, 0.04), [-0.14, 0.43, -0.17]), '#1a1a1a'], [place(CYL(0.006, 0.006, 0.12, 4), [-0.14, 0.55, -0.17]), '#111']);
    } else {    // chest rig: straps and an AK mag pouch row
      tp.push([place(BOX(0.05, 0.42, 0.02), [-0.1, 0.36, -0.14], [0, 0, 0.35]), strap], [place(BOX(0.05, 0.42, 0.02), [0.1, 0.36, -0.14], [0, 0, -0.35]), strap]);
      for (let k = 0; k < 3; k++) tp.push([place(BOX(0.095, 0.14, 0.055), [-0.105 + k * 0.105, 0.2, -0.155]), gear]);
      tp.push([place(BOX(0.3, 0.32, 0.12), [0, 0.32, 0.17]), shade(jacket, 0.75)]);   // backpack
    }
  }
  mesh(torso, tp);
  // arms
  const arms = [];
  for (const sd of [-1, 1]) {
    const sh = bone(torso, sd * 0.235, 0.46, 0);
    mesh(sh, [[place(wooden ? CYL(0.06, 0.055, 0.25, 10) : CAP(0.064, 0.18), [0, -0.14, 0]), wooden ? '#8b572f' : naked ? skin : jacket]]);
    const el = bone(sh, 0, -UA, 0);
    const fp = [[place(wooden ? CYL(0.052, 0.046, 0.22, 10) : CAP(0.054, 0.17), [0, -0.12, 0]), wooden ? '#9a6337' : naked ? skin : jacket], [place(SPH(0.056, 10, 7), [0, -FA, -0.005], [0, 0, 0], [0.8, 1.15, 0.95]), wooden ? '#8b572f' : glove]];
    // One continuous glove silhouette avoids the detached finger/wrist artifact in the menu mannequin.
    mesh(el, fp);
    arms.push(sh, el);
  }
  // head
  const neck = bone(torso, 0, 0.55, 0);
  mesh(neck, headParts(L, ct));
  const aim = bone(torso, 0.05, 0.42, 0);
  const tpGun = bone(aim, 0, 0, 0);
  return { g, hip, legL: legs[0], shinL: legs[1], legR: legs[2], shinR: legs[3], torso, armL: arms[0], foreL: arms[1], armR: arms[2], foreR: arms[3], neck, aim, tpGun, tpKey: '' };
}
function headParts(L, ct) {
  L = L || {};
  const skin = L.head || '#b88768', hc = L.hatColor || '#333', P = [];
  const HS = [0.93, 1.1, 1.0], HY = 0.165;
  const head = (c, sc = HS) => P.push([place(SPH(0.112, 14, 10), [0, HY, 0], [0, 0, 0], sc), c]);
  const band = (c, t0, tl, r = 0.1135) => P.push([place(SPH(r, 12, 3, Math.PI * 1.5 - 0.75, 1.5, t0, tl), [0, HY, 0], [0, 0, 0], HS), c]);   // a strip across the face
  const eyes = (c = '#1a1410') => { P.push([place(SPH(0.014, 6, 4), [-0.038, HY + 0.02, -0.103]), c], [place(SPH(0.014, 6, 4), [0.038, HY + 0.02, -0.103]), c]); };
  const face = () => { eyes(); P.push([place(SPH(0.02, 6, 5), [0, HY - 0.01, -0.112], [0, 0, 0], [0.8, 1, 1]), shade(skin, 0.92)], [place(SPH(0.026, 6, 5), [-0.104, HY, 0]), skin], [place(SPH(0.026, 6, 5), [0.104, HY, 0]), skin]); };
  const hair = (c = '#2a2018') => P.push([place(SPH(0.117, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.42), [0, HY + 0.008, 0.008], [0, 0, 0], HS), c]);
  P.push([place(CYL(0.052, 0.058, 0.1, 10), [0, 0.04, 0]), skin]);
  if (L.model === 'log') {
    // Tung Tung Tung Sahur: recognizable upright wooden log body, bark grain, carved face and expressive eyes.
    P.push([place(CYL(0.094, 0.105, 0.34, 14), [0, HY + 0.005, 0], [0, 0, 0], [1, 1, 0.86]), '#a9703d'],
      [place(CYL(0.098, 0.094, 0.025, 14), [0, HY + 0.18, 0], [0, 0, 0], [1, 1, 0.86]), '#d4a064'],
      [place(BOX(0.012, 0.22, 0.012), [-0.048, HY, -0.082], [0, 0, -0.08]), '#684023'],
      [place(BOX(0.01, 0.17, 0.012), [0.058, HY - 0.025, -0.083], [0, 0, 0.06]), '#704326'],
      [place(SPH(0.032, 12, 9), [-0.038, HY + 0.018, -0.084], [0, 0, 0], [1, 1.18, 0.72]), '#fff0d8'],
      [place(SPH(0.032, 12, 9), [0.038, HY + 0.018, -0.084], [0, 0, 0], [1, 1.18, 0.72]), '#fff0d8'],
      [place(SPH(0.014, 8, 6), [-0.034, HY + 0.018, -0.106]), '#17110d'],
      [place(SPH(0.014, 8, 6), [0.042, HY + 0.018, -0.106]), '#17110d'],
      [place(CYL(0.023, 0.023, 0.014, 10), [0, HY - 0.045, -0.095], [Math.PI / 2, 0, 0]), '#3b2116'],
      [place(BOX(0.026, 0.012, 0.008), [-0.038, HY + 0.065, -0.095], [0, 0, -0.2]), '#3a2416'],
      [place(BOX(0.026, 0.012, 0.008), [0.038, HY + 0.065, -0.095], [0, 0, 0.2]), '#3a2416']);
  } else switch (L.hat) {
    case 'balaclava': head(hc); band(skin, 1.28, 0.26); eyes(); break;
    case 'shemagh': head(hc, [0.97, 1.13, 1.04]); band(skin, 1.28, 0.24, 0.1175); eyes(); P.push([place(CYL(0.075, 0.1, 0.09, 10), [0, 0.03, 0]), hc], [place(BOX(0.12, 0.16, 0.02), [0, 0.0, 0.1], [0.3, 0, 0]), hc]); break;
    case 'helmet':
      head(skin); face();
      if (L.visor) { band('#151515', 1.62, 0.6, 0.1145); P.push([place(BOX(0.15, 0.05, 0.03), [0, HY + 0.035, -0.112]), '#0e141c']); }
      else P.push([place(BOX(0.14, 0.045, 0.03), [0, HY + 0.06, -0.108]), '#202a34'], [place(CYL(0.122, 0.122, 0.028, 14, true), [0, HY + 0.06, 0], [0, 0, 0], [0.95, 1, 1.02]), '#1b1b1b']);
      P.push([place(SPH(0.135, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.52), [0, HY + 0.01, 0.005], [0, 0, 0], [1, 0.95, 1.08]), hc], [place(BOX(0.03, 0.05, 0.05), [0.125, HY + 0.05, 0]), '#222']);
      break;
    case 'cap': head(skin); face(); hair(); P.push([place(SPH(0.119, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.45), [0, HY + 0.012, 0.005], [0, 0, 0], HS), hc], [place(CYL(0.09, 0.09, 0.012, 14), [0, HY + 0.055, -0.1], [0, 0, 0], [1.05, 1, 1.1]), hc]); break;
    case 'bun': head(skin, [0.9, 1.35, 0.95]); eyes(); P.push([place(CAP(0.07, 0.2), [-0.12, HY, 0], [0, 0, 0.1], [1, 1, 0.8]), hc], [place(CAP(0.07, 0.2), [0.12, HY, 0], [0, 0, -0.1], [1, 1, 0.8]), hc]); break;
    case 'swirl': head(skin); for (let k = 0; k < 3; k++) P.push([place(new THREE.TorusGeometry(0.1 - k * 0.025, 0.045 - k * 0.008, 6, 14), [0, HY + 0.08 + k * 0.065, 0], [Math.PI / 2, 0, 0]), hc]); P.push([place(new THREE.ConeGeometry(0.035, 0.08, 8), [0.01, HY + 0.29, 0]), hc]); break;
    case 'curlers': head(skin); face(); hair('#b8b0a8'); for (let k = 0; k < 5; k++) P.push([place(CYL(0.024, 0.024, 0.09, 8), [-0.08 + k * 0.04, HY + 0.11, 0.01 - (k % 2) * 0.03], [Math.PI / 2, 0, 0]), hc]); break;
    case 'beak': head(skin); P.push([place(new THREE.ConeGeometry(0.035, 0.12, 8), [0, HY - 0.005, -0.15], [-Math.PI / 2, 0, 0]), hc]); break;
    case 'stem': head(skin, [0.9, 1.35, 0.9]); P.push([place(CYL(0.014, 0.02, 0.1, 6), [0.01, HY + 0.17, 0], [0, 0, -0.2]), hc]); break;
    case 'beret': head(skin); face(); P.push([place(SPH(0.12, 14, 8), [0.02, HY + 0.085, 0], [0, 0, 0.18], [1.12, 0.32, 1.1]), hc]); break;
    default: head(skin); face(); hair(); break;
  }
  if (L.eyes) for (const sd of [-1, 1]) P.push([place(SPH(0.036, 10, 7), [sd * 0.045, HY + 0.035, -0.092]), '#ffffff'], [place(SPH(0.017, 8, 5), [sd * 0.045, HY + 0.035, -0.125]), '#111111']);
  return P;
}
// the gun in a player's hands: the real model (same as first person, without arms), or simple boxes on Low
const TP_GRIP = { pistol: [-0.05, -0.02, -0.4], smg: [0.0, -0.06, -0.24], heavy: [0.0, -0.06, -0.24], rifle: [0.0, -0.06, -0.24], sniper: [0.0, -0.06, -0.24], knife: [0.03, -0.18, -0.28], zeus: [-0.05, -0.02, -0.4], c4: [-0.02, -0.12, -0.3], grenade: [0.03, -0.05, -0.3] };
export function setTpGun(r, wid, att = null, tex = null, tkey = '') {   // tex: the gun's skin (the same real model, painted)
  const key = wid + '|' + (att ? (att.optic || '') + (att.muzzle || '') : '') + '|' + (tex ? tkey : '');
  if (r.tpKey === key) return; r.tpKey = key;
  for (const c of [...r.tpGun.children]) r.tpGun.remove(c);
  const w = W_BY_ID[wid], cat = w ? w.cat : wid === 'c4' ? 'c4' : wid === 'knife' || !wid ? 'knife' : 'grenade';
  if (wid === 'fists') { r.tpGun.userData = { grip: new THREE.Vector3(...TP_GRIP.knife), fore: null, cat: 'knife' }; return; }   // bare hands: nothing to hold
  const m = wid === 'knife:dildo' ? makeKnife('k_dildo', null, undefined, undefined, false) : cat === 'c4' ? makeBomb() : cat === 'knife' ? makeKnife(null, null, undefined, undefined, false) : cat === 'grenade' ? makeGrenade(wid, undefined, undefined, false) : makeGun(wid, tex, undefined, undefined, false, att);
  if (cat === 'c4') m.scale.setScalar(0.8);
  if (cat === 'knife' || cat === 'grenade') m.scale.multiplyScalar(1.15);   // a hair over life size so a hand item still reads at fighting distance
  const grip = m.userData.grip || new THREE.Vector3(), t = TP_GRIP[cat] || TP_GRIP.rifle;
  m.position.set(t[0] - grip.x * m.scale.x, t[1] - grip.y * m.scale.y, t[2] - grip.z * m.scale.z);
  if (m.userData.flash) m.userData.flash.visible = false;
  r.tpGun.add(m); r.tpGun.userData = { grip: new THREE.Vector3(...t), fore: m.userData.fore ? m.userData.fore.clone().multiply(m.scale).add(m.position) : null, cat };
}
// two-bone arm IK: shoulder group + elbow group reach for a point given in torso space
const _d = new THREE.Vector3(), _u = new THREE.Vector3(), _pole = new THREE.Vector3(), _xa = new THREE.Vector3(), _ya = new THREE.Vector3(), _za = new THREE.Vector3(), _f = new THREE.Vector3(), _mx = new THREE.Matrix4(), _qi = new THREE.Quaternion(), _DOWN = new THREE.Vector3(0, -1, 0);
function reach(sh, el, target, side) {
  _d.copy(target).sub(sh.position); let L = _d.length();
  L = Math.min(Math.max(L, Math.abs(UA - FA) + 0.02), UA + FA - 0.004); _d.normalize();
  const alpha = Math.acos(Math.min(1, Math.max(-1, (UA * UA + L * L - FA * FA) / (2 * UA * L))));
  _pole.set(side * 0.7, -1, 0.25); _pole.addScaledVector(_d, -_pole.dot(_d)).normalize();
  _u.copy(_d).multiplyScalar(Math.cos(alpha)).addScaledVector(_pole, Math.sin(alpha));
  _ya.copy(_u).negate(); _xa.crossVectors(_d, _pole).normalize(); _za.crossVectors(_xa, _ya).normalize(); _xa.crossVectors(_ya, _za);
  _mx.makeBasis(_xa, _ya, _za); sh.quaternion.setFromRotationMatrix(_mx);
  _f.copy(target).sub(sh.position).addScaledVector(_u, -UA).normalize();
  _qi.copy(sh.quaternion).invert(); _f.applyQuaternion(_qi);
  el.quaternion.setFromUnitVectors(_DOWN, _f);
}
const _gT = new THREE.Vector3();
// animate the rig: walk cycle with knees, crouch (real knee bend), aim pitch, arms holding the gun
export function posePlayer(r, { speed = 0, t = 0, crouch = 0, pitch = 0, dead = 0, emote = null }) {
  const mv = Math.min(1, speed / 4), ph = t * 9, sw = Math.sin(ph) * 0.55 * mv, c = crouch;
  const drop = 0.36 * c, phi = Math.acos(Math.max(-1, 1 - drop / 0.88));
  r.hip.position.y = 0.95 - drop; r.torso.position.y = 0.95 - drop + Math.abs(Math.cos(ph)) * 0.02 * mv;
  r.legL.rotation.set(phi + sw, 0, 0); r.legR.rotation.set(phi - sw, 0, 0);
  r.shinL.rotation.set(-2 * phi - Math.max(0, Math.cos(ph)) * 0.9 * mv, 0, 0); r.shinR.rotation.set(-2 * phi - Math.max(0, -Math.cos(ph)) * 0.9 * mv, 0, 0);
  r.torso.rotation.set(-0.22 * c - 0.06 * mv, -sw * 0.18, 0);
  r.neck.rotation.set(pitch * 0.5 + 0.22 * c, 0, 0);
  r.aim.rotation.set(pitch * 0.85 + 0.22 * c + 0.06 * mv, 0, 0);
  r.tpGun.visible = !emote;
  r.g.rotation.z = 0; r.g.rotation.x = dead ? -Math.PI / 2 * Math.min(1, dead) : 0;
  if (emote && !dead) { poseEmote(r, emote.anim, emote.t); return; }
  r.aim.updateMatrix();
  const ud = r.tpGun.userData || {};
  if (ud.grip) { _gT.copy(ud.grip).applyMatrix4(r.aim.matrix); reach(r.armR, r.foreR, _gT, 1); } else { r.armR.rotation.set(0.3, 0, 0.1); r.foreR.rotation.set(0.5, 0, 0); }
  if (ud.fore) { _gT.copy(ud.fore).applyMatrix4(r.aim.matrix); reach(r.armL, r.foreL, _gT, -1); }
  else if (ud.cat === 'pistol' || ud.cat === 'zeus') { _gT.set(ud.grip.x + 0.03, ud.grip.y - 0.03, ud.grip.z + 0.02).applyMatrix4(r.aim.matrix); reach(r.armL, r.foreL, _gT, -1); }
  else { r.armL.rotation.set(0.25 + sw * 0.6, 0, -0.12); r.foreL.rotation.set(0.45, 0, 0); }
}
// emote animations (procedural: a few sines per limb)
function poseEmote(r, anim, t) {
  const s = Math.sin, aL = r.armL.rotation, aR = r.armR.rotation, T = r.torso.rotation, N = r.neck.rotation;
  aL.set(0, 0, -0.2); aR.set(0, 0, 0.2); r.foreL.rotation.set(0, 0, 0); r.foreR.rotation.set(0, 0, 0);
  switch (anim) {
    case 'wave': aR.set(0, 0, 2.6); r.foreR.rotation.set(0, 0, 0.6 + s(t * 10) * 0.45); break;
    case 'salute': aR.set(0.4, 0, 1.6); r.foreR.rotation.set(0, 0, 2.2); N.x = 0.05; break;
    case 'dance': T.z = s(t * 6) * 0.25; aL.set(1.6 + s(t * 6) * 1.2, 0, -0.4); aR.set(1.6 - s(t * 6) * 1.2, 0, 0.4); r.foreL.rotation.x = r.foreR.rotation.x = 0.8; r.legL.rotation.x = Math.max(0, s(t * 6)) * 0.6; r.legR.rotation.x = Math.max(0, -s(t * 6)) * 0.6; break;
    case 'dab': aL.set(0.4, 0, -2.3); aR.set(1.2, 0, 0.9); r.foreR.rotation.set(1.6, 0, 0); N.set(-0.6, 0, 0.3); break;
    case 'tpose': aL.set(0, 0, -Math.PI / 2); aR.set(0, 0, Math.PI / 2); break;
    case 'floss': { const k = s(t * 9); aL.set(-0.3 * k, 0, -0.3 + k * 0.4); aR.set(0.3 * k, 0, 0.3 + k * 0.4); T.z = -k * 0.15; r.hip.rotation.z = k * 0.15; break; }
    case 'chicken': aL.set(0, 0, -0.4 - Math.abs(s(t * 12)) * 0.9); aR.set(0, 0, 0.4 + Math.abs(s(t * 12)) * 0.9); r.foreL.rotation.z = 1.8; r.foreR.rotation.z = -1.8; r.hip.position.y -= 0.15; r.torso.position.y -= 0.15; N.x = s(t * 12) * 0.3; break;
    case 'fart': T.x = -0.5; N.x = 0.3; aL.set(-0.6, 0, -0.3); aR.set(-0.6, 0, 0.3); r.hip.position.y -= Math.abs(s(t * 3)) * 0.05; break;
    case 'worm': T.x = -1.2 - s(t * 7) * 0.25; r.torso.position.y -= 0.5; aL.set(2.8, 0, -0.2); aR.set(2.8, 0, 0.2); r.legL.rotation.x = r.legR.rotation.x = 1.4 - s(t * 7 + 1) * 0.3; break;
    case 'flex': aL.set(0, 0, -1.5); aR.set(0, 0, 1.5); r.foreL.rotation.set(0, 0, 1.9 + s(t * 6) * 0.15); r.foreR.rotation.set(0, 0, -1.9 - s(t * 6) * 0.15); T.y = s(t * 2) * 0.3; break;
    case 'cry': aL.set(1.2, 0, 0.3); aR.set(1.2, 0, -0.3); r.foreL.rotation.set(1.9, 0, 0); r.foreR.rotation.set(1.9, 0, 0); N.x = -0.4 + s(t * 14) * 0.08; T.x = -0.2; break;
    case 'twerk': T.x = -0.9; r.hip.rotation.x = 0.3 + s(t * 18) * 0.12; r.hip.position.y += s(t * 18) * 0.05; r.torso.position.y += s(t * 18) * 0.03; aL.set(-0.4, 0, -0.3); aR.set(-0.4, 0, 0.3); r.legL.rotation.x = r.legR.rotation.x = 0.5; r.shinL.rotation.x = r.shinR.rotation.x = -0.9; break;
    default: break;
  }
}

// ---- weapon materials ---------------------------------------------------------------------------------------------
// ---- weapon surfaces (Medium and up): a real finish on every part, tiled in the gun's own space so a 5 cm patch of
// steel looks the same on a pistol pin as on a rifle receiver: bead-blasted steel, stippled polymer, checkered grips,
// walnut, Cerakote paint. Edges that get handled wear through to bright metal (found from how fast the surface curves).
const SURF = { gsteel: null, gpoly: null, ggrip: null, gwood: null, gpaint: null, grubber: null, gcloth: null };
const SURF_FILE = { gcloth: ['cloth_cordura.jpg', 'cloth_cordura.jpg'] };   // the sleeves: a photographed nylon weave (its height stands in for the normal set's)
const neutral = (() => { let c = null, n = null; return () => { if (!c) { c = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); n = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); c.needsUpdate = n.needsUpdate = true; } return [c, n]; }; })();
function surfTex(set) {
  if (!SURF[set]) {
    const [c, n] = neutral(), u = { c: { value: c }, n: { value: n } };
    SURF[set] = u;
    const [fc, fn] = SURF_FILE[set] || [`tx_${set}_512.jpg`, `tx_${set}_512n.jpg`];
    loadTx(fc, false, 4).then((t) => { if (t) u.c.value = t; });
    loadTx(fn, false, 4).then((t) => { if (t) u.n.value = t; });
  }
  return SURF[set];
}
export function gunSurface(m, set, o = {}) {
  const T = surfTex(set), tile = o.tile || 20, nk = o.normal ?? 1, ak = o.albedo ?? 1, rk = o.rough ?? 0.5, wear = o.wear ?? 0;
  const wc = new THREE.Color(o.wearColor || '#b9bcc2');
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { gC: T.c, gN: T.n, gTile: { value: tile }, gNk: { value: nk }, gAk: { value: ak }, gRk: { value: rk }, gWear: { value: wear }, gWearC: { value: wc } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON; varying vec3 vAX; varying vec3 vAY; varying vec3 vAZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vON = normal; vAX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0)); vAY = normalize(normalMatrix * vec3(0.0, 1.0, 0.0)); vAZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));');
    let f = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D gC; uniform sampler2D gN; uniform float gTile; uniform float gNk; uniform float gAk; uniform float gRk; uniform float gWear; uniform vec3 gWearC;
varying vec3 vOP; varying vec3 vON; varying vec3 vAX; varying vec3 vAY; varying vec3 vAZ;
float gW; vec3 gTri; vec4 gNs;`);
    // triplanar weights and samples, once
    f = f.replace('#include <map_fragment>', `#include <map_fragment>
  vec3 gw3 = pow(abs(normalize(vON)), vec3(4.0)); gw3 /= max(gw3.x + gw3.y + gw3.z, 1e-4);
  vec3 gp = vOP * gTile;
  float gcx = texture2D(gC, gp.zy).r, gcy = texture2D(gC, gp.xz + 0.31).r, gcz = texture2D(gC, gp.xy + 0.67).r;
  vec4 gnx = texture2D(gN, gp.zy), gny = texture2D(gN, gp.xz + 0.31), gnz = texture2D(gN, gp.xy + 0.67);
  float gcol = gcx * gw3.x + gcy * gw3.y + gcz * gw3.z;
  gNs = gnx * gw3.x + gny * gw3.y + gnz * gw3.z;
  gTri = vec3(gnx.r - 0.5, gny.r - 0.5, gnz.r - 0.5) * 2.0;
  diffuseColor.rgb *= mix(1.0, gcol * 2.0, gAk);
  // handling wear: the tighter a rounded edge curves, the more its finish is rubbed back to metal
  vec3 gdn = fwidth(normalize(vON)); float gdp = length(fwidth(vOP)) + 1e-5;
  float gcurv = length(gdn) / gdp;
  float gpatch = texture2D(gC, vOP.zy * 1.3 + vOP.xy * 0.7).r;   // wear comes in patches (where hands and holsters rub), not as an outline
  gW = gWear * smoothstep(80.0, 320.0, gcurv) * smoothstep(0.5, 0.56, gpatch) * smoothstep(0.42, 0.6, gcol + (gNs.b - 0.5) * 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, gWearC, gW);`);
    // brushed metal: the finish is drawn in long streaks along the barrel, so a highlight smears into a line instead of a dot
    f = f.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  if (metalnessFactor > 0.45) { float bl = texture2D(gC, vec2(vOP.y * 61.0 + vOP.x * 37.0, vOP.z * 0.6)).r; roughnessFactor = clamp(roughnessFactor * (0.72 + bl * 0.62), 0.04, 1.0); }`);
    f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor + (gNs.b - 0.5) * gRk * 2.0, 0.04, 1.0); roughnessFactor = mix(roughnessFactor, 0.3, gW);
  {   // micro-scratches: hairline marks in a few directions, polished brighter and smoother than the finish around them,
      // so they flash when the gun turns against the light; and oily, fingerprinted smudges that sit darker and glossier
    vec3 sp = vOP * 260.0; float scr = 0.0;
    for (int k = 0; k < 3; k++) { float a = float(k) * 2.1 + 0.4; vec3 dir = normalize(vec3(cos(a), sin(a * 1.7), sin(a)));
      float line = abs(fract(dot(sp, dir) + texture2D(gC, vOP.xy * (3.0 + float(k))).r * 2.0) - 0.5);
      float keep = smoothstep(0.62, 0.7, texture2D(gC, vOP.zx * (1.7 + float(k) * 0.9) + float(k) * 0.37).r);   // scratches come in patches
      scr = max(scr, (1.0 - smoothstep(0.0, 0.035, line)) * keep); }
    scr *= gWear > 0.0 ? 1.0 : 0.35;
    roughnessFactor = mix(roughnessFactor, max(0.08, roughnessFactor * 0.35), scr);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + 0.04, scr * 0.5);
    float oil = smoothstep(0.58, 0.72, texture2D(gC, vOP.yz * 0.9 + 0.5).r) * 0.6;
    roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.55, oil); diffuseColor.rgb *= 1.0 - oil * 0.12;
  }`);
    f = f.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  metalnessFactor = mix(metalnessFactor, 1.0, gW);`);
    f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {   // the finish's normal detail, per projection plane, turned into view space through the gun's own axes
    vec3 gw3b = pow(abs(normalize(vON)), vec3(4.0)); gw3b /= max(gw3b.x + gw3b.y + gw3b.z, 1e-4);
    vec3 gp2 = vOP * gTile;
    vec2 dx = texture2D(gN, gp2.zy).rg - 0.5, dy = texture2D(gN, gp2.xz + 0.31).rg - 0.5, dz = texture2D(gN, gp2.xy + 0.67).rg - 0.5;
    vec3 dObj = vec3(0.0, dx.y, dx.x) * gw3b.x + vec3(dy.x, 0.0, dy.y) * gw3b.y + vec3(dz.x, dz.y, 0.0) * gw3b.z;
    normal = normalize(normal + (dObj.x * vAX + dObj.y * vAY + dObj.z * vAZ) * 2.0 * gNk * (1.0 - gW * 0.6));
  }`);
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'gun-' + set;
  m.extensions = { derivatives: true };
  return m;
}

// MatCap spheres, painted once: 'metal' (a hard studio key, a dark horizon band, a bright rim: polished steel),
// 'gloss' (painted or lacquered: a soft key and a crisp highlight) and 'satin' (polymer and cloth: soft, broad light)
const MATCAPS = {};
export function matcapTex(kind) {
  if (MATCAPS[kind]) return MATCAPS[kind];
  const n = 128, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d');
  const disc = (fill) => { x.fillStyle = fill; x.beginPath(); x.arc(n / 2, n / 2, n / 2, 0, Math.PI * 2); x.fill(); };
  const rg = (cx, cy, r0, r1, stops) => { const g = x.createRadialGradient(cx * n, cy * n, r0 * n, cx * n, cy * n, r1 * n); for (const [t, col] of stops) g.addColorStop(t, col); return g; };
  if (kind === 'metal') {
    disc(rg(0.5, 0.42, 0.05, 0.55, [[0, '#f2f4f8'], [0.45, '#aab0b8'], [0.7, '#5a5e66'], [1, '#22252a']]));
    x.globalCompositeOperation = 'source-atop';
    x.fillStyle = 'rgba(10,12,16,0.55)'; x.fillRect(0, n * 0.56, n, n * 0.1);   // the horizon a polished part reflects
    x.fillStyle = rg(0.36, 0.3, 0, 0.18, [[0, 'rgba(255,255,255,0.95)'], [1, 'rgba(255,255,255,0)']]); x.fillRect(0, 0, n, n);
    x.strokeStyle = 'rgba(200,215,235,0.55)'; x.lineWidth = n * 0.04; x.beginPath(); x.arc(n / 2, n / 2, n / 2 - n * 0.02, Math.PI * 0.9, Math.PI * 1.6); x.stroke();
  } else if (kind === 'gloss') {
    disc(rg(0.45, 0.4, 0.05, 0.6, [[0, '#f0f0f0'], [0.5, '#a8a8a8'], [1, '#2a2a2a']]));
    x.globalCompositeOperation = 'source-atop';
    x.fillStyle = rg(0.38, 0.32, 0, 0.1, [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]); x.fillRect(0, 0, n, n);
  } else {
    disc(rg(0.42, 0.36, 0.0, 0.7, [[0, '#e6e6e6'], [0.55, '#9a9a9a'], [1, '#3c3c3c']]));
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; MATCAPS[kind] = t; return t;
}

const gmat = new Map();
function gm(key) {
  const k = key + (HQ ? 'H' : 'L');
  if (gmat.has(k)) return gmat.get(k);
  const D = { metal: ['#2f3135', 70, '#6a6e76'], dark: ['#1c1d20', 18, '#2a2a2a'], steel: ['#9aa0aa', 90, '#d8dce4'], blade: ['#c8ccd2', 110, '#ffffff'], wood: ['#a8703e', 20, '#3a2a1a'],
    green: ['#4c5a3a', 20, '#333'], putty: ['#c9b68e', 6, '#222'], tape: ['#161616', 10, '#222'], rag: ['#cfc3a6', 4, '#111'], wireR: ['#b52020', 30, '#444'], wireB: ['#2040b0', 30, '#444'], wireY: ['#c8b020', 30, '#444'], tan: ['#a8946a', 15, '#333'], olive: ['#5a6040', 18, '#333'], yellow: ['#e2c840', 30, '#444'], grip: ['#26221f', 6, '#111'], lens: ['#1a3040', 120, '#9ad0ff'], brass: ['#b89040', 80, '#ffe0a0'] }[key] || ['#888', 20, '#333'];
  if (key === 'lcd') { const r = new THREE.MeshBasicMaterial({ color: '#5a8a3a' }); gmat.set(k, r); return r; }
  if (key === 'bottle') { const r = HQ ? new THREE.MeshStandardMaterial({ color: '#4a7a3e', metalness: 0, roughness: 0.06, transparent: true, opacity: 0.55, envMapIntensity: 1.6, depthWrite: false }) : new THREE.MeshLambertMaterial({ color: '#4a7a3e', transparent: true, opacity: 0.7 }); gmat.set(k, r); return r; }
  if (key === 'fuel') { const r = HQ ? new THREE.MeshStandardMaterial({ color: '#b08a30', metalness: 0, roughness: 0.1, transparent: true, opacity: 0.8 }) : lam('#b08a30'); gmat.set(k, r); return r; }
  if (key === 'dot') { const r = new THREE.MeshBasicMaterial({ color: '#e8f0dc' }); gmat.set(k, r); return r; }
  if (key === 'reticle') { const r = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.1, 0.07), side: THREE.DoubleSide, toneMapped: false, fog: false }); gmat.set(k, r); return r; }   // illuminated: bright enough to bloom
  if (key === 'glass') {   // coated optic glass: barely tinted head-on, a blue-violet coating sheen toward the edges and at angles
    const g = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vN; varying vec3 vP; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vP = mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `varying vec3 vN; varying vec3 vP; void main() { float f = pow(1.0 - abs(dot(normalize(-vP), normalize(vN))), 2.0);
        vec3 c = mix(vec3(0.55, 0.72, 0.95), vec3(0.62, 0.42, 0.95), f); gl_FragColor = vec4(c, 0.07 + 0.4 * f); }` });
    gmat.set(k, g); return g;
  }
  const o = { color: D[0], vertexColors: false };
  if (key === 'optic') { o.color = '#1d1f23'; o.side = THREE.DoubleSide; }
  if (key === 'wood' && HQ) o.color = '#4a2a1a';   // red-brown laminate, grain from the walnut finish below
  else if (key === 'wood') { const t = new THREE.CanvasTexture(surface('darkwood', 128, false).map); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; o.map = t; o.color = '#e0b080'; }
  // Medium and up: physically based (metal reflects the map's sky, painted and plastic parts stay matte)
  const PBR = { metal: [0.85, 0.36], dark: [0.25, 0.62], steel: [0.95, 0.22], blade: [1, 0.14], wood: [0, 0.62], green: [0, 0.72], tan: [0, 0.75],
    olive: [0, 0.72], yellow: [0.1, 0.5], grip: [0, 0.86], lens: [0.4, 0.06], brass: [1, 0.3], optic: [0.55, 0.42], putty: [0, 0.85], tape: [0, 0.5], rag: [0, 0.95], wireR: [0, 0.35], wireB: [0, 0.35], wireY: [0, 0.35] }[key] || [0.2, 0.6];
  // Low and Potato: no lighting maths at all, but not flat either: a MatCap (studio lighting baked into a tiny sphere
  // picture, looked up by the surface's angle to the camera) makes steel read as polished steel for almost no cost
  const m = HQ ? new THREE.MeshStandardMaterial({ ...o, metalness: PBR[0], roughness: PBR[1], envMapIntensity: 1.1 })
    : new THREE.MeshMatcapMaterial({ color: new THREE.Color(o.color).lerp(new THREE.Color('#ffffff'), PBR[0] > 0.5 ? 0.26 : 0.1), map: o.map || null, side: o.side || THREE.FrontSide, matcap: matcapTex(PBR[0] > 0.5 ? 'metal' : PBR[1] < 0.45 ? 'gloss' : 'satin') });
  if (HQ) {
    const S = { metal: ['gsteel', { wear: 0.75 }], steel: ['gsteel', { wear: 0.5, wearColor: '#e2e6ec' }], blade: ['gsteel', { normal: 0.4, rough: 0.3 }], brass: ['gsteel', { normal: 0.5, wear: 0.6, wearColor: '#f0d890' }],
      dark: ['gpoly', { wear: 0.35, wearColor: '#6a6e74' }], grip: ['ggrip', { tile: 26 }], wood: ['gwood', { tile: 7, albedo: 1.1, wear: 0.4, wearColor: '#a8683a' }], green: ['gpaint', { wear: 0.7, wearColor: '#7a7d80' }],
      tan: ['gpaint', { wear: 0.7, wearColor: '#7a7d80' }], olive: ['gpoly', { wear: 0.4 }], yellow: ['gpaint', { wear: 0.6 }], putty: ['gpoly', { normal: 1.6 }], tape: ['grubber', {}], rag: ['gwood', { tile: 30, albedo: 0.6 }], optic: ['gpaint', { wear: 0.5, wearColor: '#8a8d92' }] }[key];
    if (S) gunSurface(m, S[0], S[1]);
  }
  gmat.set(k, m); return m;
}
const skinTexCache = new Map();
export function skinTexture(item, info) {
  // keyed by what the picture is made from, not just the item's id: preview lists (case contents, the pass, the opening
  // reel) reuse ids like 'c0', 'p1', so every list after the first one viewed used to show the first list's finishes
  const k = item ? [item.uid, item.def, item.float, item.seed].join('|') + (item.stk && item.stk.length ? JSON.stringify(item.stk) : '') : 'none';
  if (skinTexCache.has(k)) return skinTexCache.get(k);
  let t = null;
  if (item && info && info.paint) {
    const sc = HQ ? 8 : 4, big = document.createElement('canvas'); big.width = 64 * sc; big.height = 32 * sc;   // painted at full resolution: crisp edges, fine scratches
    paintSkin(big, info.paint, item.seed, item.float, sc);
    const g = big.getContext('2d'), im = g.getImageData(0, 0, big.width, big.height);   // a fine grain on top so the paint reads as a coating
    let s = (item.seed | 0) * 7919 + 1; for (let i = 0; i < im.data.length; i += 4) { s = (s * 1103515245 + 12345) & 0x7fffffff; const n = ((s >> 16) & 15) - 7; im.data[i] += n; im.data[i + 1] += n; im.data[i + 2] += n; }
    g.putImageData(im, 0, 0);
    (item.stk || []).slice(0, 4).forEach((st, i) => {   // stickers along the receiver; wear eats holes in them (seeded, so everyone sees the same)
      const sd = ITEM_BY_ID[st.d]; if (!sd) return;
      const sz = big.width * 0.13, x = big.width * (0.3 + i * 0.12), y = big.height * 0.45, c = document.createElement('canvas'); c.width = c.height = 128;
      const cg = c.getContext('2d'); cg.drawImage(sprayCanvas(sd.weapon), 0, 0, 128, 128);
      if (sd.holo) { const gr = cg.createLinearGradient(0, 0, 128, 128); ['#ff4a4a', '#ffd23a', '#4aff8a', '#4ab0ff', '#d24aff'].forEach((col, j) => gr.addColorStop(j / 4, col)); cg.globalCompositeOperation = 'source-atop'; cg.globalAlpha = 0.45; cg.fillStyle = gr; cg.fillRect(0, 0, 128, 128); cg.globalAlpha = 1; }
      cg.globalCompositeOperation = 'destination-out'; let r = (item.seed | 0) * 131 + i * 977 + 1; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
      for (let n = 0; n < Math.round((st.w || 0) * 60); n++) { cg.beginPath(); cg.arc(rnd() * 128, rnd() * 128, 4 + rnd() * 10, 0, 7); cg.fill(); }
      g.save(); g.globalAlpha = 1 - (st.w || 0) * 0.35; g.drawImage(c, x - sz / 2, y - sz / 2, sz, sz); g.restore();
    });
    t = new THREE.CanvasTexture(big); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData.float = +item.float || 0;
    if (info.paint.glow) t.userData.glow = glowMask(info.paint);
  }
  skinTexCache.set(k, t);
  return t;
}
// ---- Mythic glow: a bright-on-black copy of the vein pattern, used as the light the finish gives off. It scrolls
// (mirrored, so there is no seam) and pulses, so the veins look alive. One mask per pattern + colour, shared.
const glowMasks = new Map(), GLOW_MATS = new Set();
export function glowMask(paint, repeat = 1) {
  const key = `${paint.g || paint.t}|${paint.glow}|${repeat}`;
  if (glowMasks.has(key)) return glowMasks.get(key);
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const t0 = paint.g || paint.t, band = t0 === 'fade' || t0 === 'wave';
  paintSkin(c, { t: t0, c: band ? ['#000000', paint.glow, '#000000'] : ['#000000', paint.glow, paint.glow], s: paint.s, mask: true }, 7, 0, 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.repeat.set(repeat, repeat);
  glowMasks.set(key, t); return t;
}
export function glowify(m, mask, strength = 1) {   // turn a material into a glowing, animated one
  m.emissive = new THREE.Color(1, 1, 1); m.emissiveMap = mask; m.emissiveIntensity = strength; m.userData.glowK = strength; m.userData.glowMask = mask;
  GLOW_MATS.add(m); return m;
}
let glowBoost = 0;
export const flareGlow = (s = 1) => { glowBoost = Math.max(glowBoost, s); };   // a Mythic inspect: the veins flare up
export function animateGlow(t, dt) {   // call once a frame
  glowBoost = Math.max(0, glowBoost - dt * 0.6);
  const pulse = 0.72 + 0.28 * Math.sin(t * 2.6) + glowBoost * 1.6, seen = new Set();
  for (const m of GLOW_MATS) {
    m.emissiveIntensity = (m.userData.glowK || 1) * pulse;
    const mk = m.userData.glowMask; if (mk && !seen.has(mk)) { seen.add(mk); mk.offset.x = (t * 0.07) % 2; mk.offset.y = Math.sin(t * 0.4) * 0.15; }
  }
}
const paintMats = new Map();
const paintMat = (tex) => {
  if (paintMats.has(tex)) return paintMats.get(tex);
  const m = HQ ? new THREE.MeshStandardMaterial({ map: tex, metalness: tex.userData.glow ? 0.5 : 0.3, roughness: tex.userData.glow ? 0.25 : 0.42, envMapIntensity: 1.1 }) : new THREE.MeshMatcapMaterial({ map: tex, matcap: matcapTex('gloss') });   // skins on Low: the finish under baked studio light
  if (HQ && !tex.userData.glow) gunSurface(m, 'gpaint', { wear: 0.85, albedo: 0.6 });   // skins are paint: it chips at the edges
  if (tex.userData.glow) glowify(m, tex.userData.glow, 1);
  paintMats.set(tex, m); return m;
};

// ---- gun geometry: side profiles (u = forward, v = up, metres) extruded to thickness, plus barrels and parts ---------
function ext(pts, depth, bevel = 0.0035, holes = null) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) { const p = pts[i]; if (p[0] === 'q') sh.quadraticCurveTo(p[1], p[2], p[3], p[4]); else sh.lineTo(p[0], p[1]); }
  sh.closePath();
  if (holes) for (const hp of holes) { const h = new THREE.Path(); h.moveTo(hp[0][0], hp[0][1]); for (let i = 1; i < hp.length; i++) h.lineTo(hp[i][0], hp[i][1]); h.closePath(); sh.holes.push(h); }
  const d = Math.max(0.002, depth - bevel * 2);
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: HQ && bevel > 0 ? 3 : 1, curveSegments: HQ ? 12 : 6 });
  g.translate(0, 0, -d / 2); g.rotateY(Math.PI / 2);
  return HQ ? crease(g) : g;
}
// furniture (stocks, grips, handguards, magazines): a deep rounded bevel, so the cross-section is a soft oval, not a slab
const soft = (pts, depth, k = 0.3, holes = null) => ext(pts, depth, HQ ? Math.min(0.016, depth * k) : 0.0035, holes);
const tube = (r, u0, u1, v, x = 0, seg = 10, r1 = r) => { const g = CYL(r1, r, u1 - u0, seg); g.rotateX(-Math.PI / 2); g.translate(x, v, -(u0 + u1) / 2); return g; };
// a block (u along the gun, v up, w across): on Medium+ with softly bevelled edges like a machined or moulded part
const blk = (u0, u1, v0, v1, w, x = 0) => {
  const m = Math.min(u1 - u0, v1 - v0, w), bv = Math.min(0.0016, m * 0.18);
  if (!HQ || bv < 0.0004) { const g = BOX(w, v1 - v0, u1 - u0); g.translate(x, (v0 + v1) / 2, -(u0 + u1) / 2); return g; }
  const e = bv * 0.8;
  return ext([[u0 + e, v0 + e], [u1 - e, v0 + e], [u1 - e, v1 - e], [u0 + e, v1 - e]], w, bv).translate(x, 0, 0);
};
const guard = (u0, u1, v0, v1, w = 0.012) => ext([[u0, v1], [u1, v1], [u1, v0 + 0.012], ['q', u1, v0, u1 - 0.015, v0], [u0 + 0.01, v0], [u0, v0 + 0.012]], w, 0.002, [[[u0 + 0.008, v1 - 0.001], [u1 - 0.008, v1 - 0.001], [u1 - 0.008, v0 + 0.008], [u0 + 0.008, v0 + 0.008]]]);

const xpin = (u, v, len, r = 0.0032) => place(CYL(r, r, len, 8), [0, v, -u], [0, 0, Math.PI / 2]);   // a pin/rivet/button across the gun
// per-weapon recipes. Parts go into material buckets: body (takes the skin), metal, dark, wood, ...
const RECIPE = {};
const R = (ids, fn) => { for (const id of ids.split(' ')) RECIPE[id] = fn; };
function rifle(G, o) {
  const [r0, r1, rb, rt] = o.recv, w = o.w || 0.05, F = 'f~' + (o.furn || 'dark'), B = 'body';   // f~: furniture (stock, grip, handguard): a skin covers it too
  // receiver (dust cover rounded on the AK family, flat-top rail on the western rifles)
  if (o.top === 'ak') G(B, ext([[r0, rb], [r1, rb], [r1, rt - 0.012], ['q', (r0 + r1) / 2, rt + 0.01, r0, rt - 0.004]], w));
  else G(B, ext([[r0, rb], [r1, rb], [r1, rt - 0.01], [r1 - 0.015, rt], [r0 + 0.01, rt], [r0, rt - 0.012]], w));
  G('dark', blk(r1 - 0.13, r1 - 0.05, rt - 0.036, rt - 0.014, w + 0.004));   // ejection port
  G('metal', blk(r1 - 0.045, r1 - 0.025, rt - 0.03, rt - 0.016, w + 0.03, w / 2 + 0.012));   // charging handle
  // grip + trigger guard + trigger
  G(o.gripMat ? 'f~' + o.gripMat : F, soft([[-0.04, rb + 0.004], [0.018, rb + 0.004], [-0.004, rb - 0.115], [-0.056, rb - 0.12], ['q', -0.064, rb - 0.06, -0.04, rb + 0.004]], w * 0.82, 0.32));
  G('metal', guard(0.012, 0.09, rb - 0.048, rb + 0.002)); G('metal', blk(0.04, 0.048, rb - 0.03, rb, 0.006));
  // magazine
  const m0 = o.mag0 ?? 0.11;
  if (o.mag === 'curve') G('mag|' + (o.magMat || 'metal'), soft([[m0, rb + 0.005], [m0 + 0.075, rb + 0.005], ['q', m0 + 0.09, rb - 0.12, m0 + 0.15, rb - 0.205], [m0 + 0.085, rb - 0.235], ['q', m0 + 0.025, rb - 0.13, m0, rb + 0.005]], w * 0.72, 0.18));
  else if (o.mag === 'straight') G('mag|' + (o.magMat || 'dark'), soft([[m0, rb + 0.005], [m0 + 0.068, rb + 0.005], [m0 + 0.085, rb - 0.165], [m0 + 0.017, rb - 0.172]], w * 0.68, 0.15));
  else if (o.mag === 'box') G('mag|' + (o.magMat || 'dark'), ext([[m0, rb + 0.005], [m0 + 0.085, rb + 0.005], [m0 + 0.085, rb - 0.07], [m0, rb - 0.07]], w * 0.75));
  else if (o.mag === 'mg') { G('mag|dark', blk(m0, m0 + 0.13, rb - 0.13, rb + 0.005, w * 1.6, -0.02)); G('mag|olive', blk(m0 + 0.01, m0 + 0.12, rb - 0.125, rb - 0.04, w * 1.62, -0.02)); }
  // handguard
  const [h0, h1] = o.hg, hv = (rb + rt) / 2;
  if (o.hgType === 'ak') {
    const L = h1 - h0;   // lower handguard: a swell under the palm, finger grooves along the bottom edge
    G(F, soft([[h0, rb + 0.004], [h0 + L * 0.2, rb - 0.004], ['q', h0 + L * 0.5, rb - 0.01, h0 + L * 0.8, rb - 0.002], [h1, rb + 0.008], [h1, hv + 0.004], [h0 + L * 0.5, hv + 0.006], [h0, hv + 0.008]], w * 1.12, 0.34));
    G(F, soft([[h0 + 0.02, hv + 0.012], [h1 - 0.05, hv + 0.012], [h1 - 0.05, rt - 0.008], ['q', (h0 + h1) / 2, rt - 0.002, h0 + 0.02, rt - 0.006]], w * 0.9, 0.3));   // upper (gas tube cover)
    G('metal', blk(h0 - 0.008, h0 + 0.004, rb, rt - 0.01, w * 1.16));   // rear retainer
    G('metal', blk(h1 - 0.006, h1 + 0.004, rb + 0.006, hv + 0.01, w * 1.18));   // front ferrule
    G('metal', tube(0.011, h1 - 0.05, h1 + 0.02, rt - 0.012));
    for (let k = 0; k < 3; k++) G('dark', blk(h1 - 0.045 + k * 0.012, h1 - 0.039 + k * 0.012, rt - 0.016, rt - 0.008, 0.0235));   // gas vents
  }
  else if (o.hgType === 'quad') {
    G(F, tube(0.028, h0, h1, hv, 0, 8));
    for (let k = 0; k < 4; k++) {   // four picatinny rails: a spine and a row of slotted teeth on each side
      const M = new THREE.Matrix4().makeTranslation(0, hv, 0).multiply(new THREE.Matrix4().makeRotationZ(k * Math.PI / 2)).multiply(new THREE.Matrix4().makeTranslation(0, 0.028, 0));
      G('dark', blk(h0, h1, -0.003, 0.004, 0.016).applyMatrix4(M));
      for (let u = h0 + 0.006; u < h1 - 0.012; u += 0.01) G('dark', blk(u, u + 0.0055, 0.004, 0.0085, 0.021).applyMatrix4(M));
    }
    G('metal', tube(0.036, h0 - 0.012, h0, hv, 0, 14)); G('metal', tube(0.032, h0 - 0.02, h0 - 0.012, hv, 0, 14));   // delta ring + its spring
  }
  else if (o.hgType === 'round') G(F, tube(o.hgR || 0.026, h0, h1, hv - 0.004, 0, 12));
  else if (o.hgType === 'slab') G(F, soft([[h0, rb - 0.01], [h1, rb - 0.004], [h1, rt - 0.004], [h0, rt]], w * 1.15));
  // barrel, front sight, muzzle
  const bv = o.bv ?? (hv + 0.006), bEnd = h1 + (o.blen || 0.12);
  G('metal', tube(o.br || 0.0105, h1 - 0.02, bEnd, bv));
  if (o.fsight !== false && o.top === 'ak') {   // AK front sight: a block on the barrel, a post between two protective ears
    G('metal', blk(h1 + 0.03, h1 + 0.06, bv - 0.014, bv + 0.016, 0.024)); G('metal', blk(h1 + 0.038, h1 + 0.052, bv + 0.016, bv + 0.05, 0.004));
    for (const x of [-0.011, 0.011]) G('metal', ext([[h1 + 0.034, bv + 0.012], [h1 + 0.056, bv + 0.012], [h1 + 0.052, bv + 0.055], [h1 + 0.04, bv + 0.055]], 0.004, 0).translate(x, 0, 0));
  } else if (o.fsight !== false) {
    G('dark', ext([[h1 + 0.012, bv - 0.014], [h1 + 0.058, bv - 0.014], [h1 + 0.05, bv + 0.03], [h1 + 0.032, bv + 0.046], [h1 + 0.026, bv + 0.046], [h1 + 0.02, bv + 0.03]], 0.016, 0.002));   // A2 base
    for (const x of [-0.009, 0.009]) G('dark', blk(h1 + 0.026, h1 + 0.034, bv + 0.04, bv + 0.058, 0.003, x));   // protective ears
    G('dark', blk(h1 + 0.028, h1 + 0.032, bv + 0.042, bv + 0.056, 0.0025));   // post
    G('dark', blk(h1 + 0.03, h1 + 0.05, bv - 0.03, bv - 0.014, 0.01));   // bayonet lug
    G('metal', place(new THREE.TorusGeometry(0.008, 0.002, 6, 12), [0, bv - 0.024, -(h1 + 0.016)], [0, Math.PI / 2, 0]));   // sling swivel
  }
  if (o.hgType !== 'none') G('metal', blk(h1 - 0.004, h1 + 0.022, bv - 0.013, Math.max(bv + 0.014, rt - 0.006), 0.024));   // gas block
  if (o.bead) { G('steel', place(SPH(0.0028, 10, 8), [0, bv + (o.br || 0.0105) + 0.002, -(bEnd - 0.012)])); G('dark', blk(h1, bEnd - 0.02, bv + (o.br || 0.0105) - 0.001, bv + (o.br || 0.0105) + 0.002, 0.008)); }   // bead + vent rib
  muzzle(G, (G.att && G.att.muzzle && G.att.muzzle !== 'standard' && !o.noMuzzleAtt) ? G.att.muzzle : o.muzzle, bEnd, bv);
  // stock
  const so = o.stock;
  if (so === 'ak') G(F, soft([[r0, rt - 0.008], [r0, rb + 0.004], [r0 - 0.27, rb - 0.075], [r0 - 0.3, rb - 0.078], [r0 - 0.305, rt - 0.03], ['q', r0 - 0.15, rt - 0.018, r0, rt - 0.008]], w * 0.9));
  else if (so === 'm4') { G('dark', tube(0.017, r0 - 0.2, r0, rt - 0.028)); G(F, soft([[r0 - 0.11, rt - 0.004], [r0 - 0.245, rt - 0.004], [r0 - 0.262, rb - 0.075], [r0 - 0.205, rb - 0.075], ['q', r0 - 0.16, rb - 0.02, r0 - 0.11, rt - 0.05]], w * 0.86)); }
  else if (so === 'skel') { G(F, blk(r0 - 0.24, r0, rt - 0.03, rt - 0.012, 0.022)); G(F, ext([[r0, rb + 0.01], [r0 - 0.012, rb - 0.01], [r0 - 0.24, rb - 0.055], [r0 - 0.24, rb - 0.035]], 0.022)); G(F, blk(r0 - 0.26, r0 - 0.235, rb - 0.06, rt - 0.01, w)); }
  else if (so === 'thumb') G(B, soft([[r0, rt], [r0, rb - 0.01], [r0 - 0.05, rb - 0.035], [r0 - 0.32, rb - 0.08], [r0 - 0.34, rb - 0.08], [r0 - 0.345, rt + 0.005], [r0 - 0.2, rt + 0.012]], w * 1.05, 0.22, [[[r0 - 0.07, rb - 0.015], [r0 - 0.16, rb - 0.035], [r0 - 0.15, rt - 0.03], [r0 - 0.08, rt - 0.025]]]));
  else if (so === 'fold') G('dark', blk(r0 - 0.03, r0, rb + 0.01, rt - 0.01, w * 0.6));
  // top: rail / carry handle / scope / iron sights
  if (o.rail) for (let k = 0; k * 0.024 < (o.railLen || (r1 - r0 - 0.02)); k++) G('dark', blk(r0 + 0.01 + k * 0.024, r0 + 0.026 + k * 0.024, rt, rt + 0.011, w * 0.72));
  if (o.scope) {
    const sv = rt + (o.scopeH || 0.055), s0 = o.scope[0], s1 = o.scope[1];
    G('dark', tube(0.019, s0, s1, sv, 0, 14)); G('dark', tube(0.019, s1, s1 + 0.07, sv, 0, 14, 0.028)); G('dark', tube(0.026, s0 - 0.07, s0, sv, 0, 14, 0.019));
    G('dark', blk(s0 + 0.03, s0 + 0.05, rt, sv - 0.012, 0.025)); G('dark', blk(s1 - 0.05, s1 - 0.03, rt, sv - 0.012, 0.025)); G('dark', tube(0.012, s0 + 0.1, s0 + 0.13, sv + 0.022, 0, 8));
    G('lens', tube(0.024, s1 + 0.066, s1 + 0.071, sv, 0, 14));
    G('lens', tube(0.023, s0 - 0.068, s0 - 0.064, sv, 0, 14));
    for (const u of [s0 + 0.04, s1 - 0.04]) G('metal', tube(0.022, u - 0.008, u + 0.008, sv, 0, 16));   // scope rings
    const tu = (s0 + s1) / 2;   // elevation (top) and windage (right) turrets with ridged caps
    G('dark', place(CYL(0.012, 0.012, 0.022, 16), [0, sv + 0.026, -tu])); G('metal', place(CYL(0.0125, 0.0125, 0.006, 24), [0, sv + 0.036, -tu]));
    for (let k = 0; k < 12; k++) G('dark', place(BOX(0.0015, 0.008, 0.0015), [Math.cos(k * 0.5236) * 0.0127, sv + 0.033, -tu + Math.sin(k * 0.5236) * 0.0127]));
    G('dark', place(CYL(0.012, 0.012, 0.022, 16), [0.026, sv, -tu], [0, 0, Math.PI / 2])); G('metal', place(CYL(0.0125, 0.0125, 0.006, 24), [0.036, sv, -tu], [0, 0, Math.PI / 2]));
    G('grip', tube(0.027, s0 - 0.075, s0 - 0.055, sv, 0, 16));   // rubber eyecup
  } else if (o.rear !== false && o.top !== 'ak') G('metal', blk(r0 + 0.03, r0 + 0.05, rt, rt + 0.03, 0.03));
  const mount = o.scope ? null : o.handle ? [(r0 + r1) / 2 - 0.02, rt + 0.06] : [r0 + (r1 - r0) * 0.42, rt + (o.rail ? 0.011 : 0)];
  if (o.handle) { G(F, ext([[r0 + 0.02, rt], [r0 + 0.04, rt + 0.06], [r1 + 0.12, rt + 0.06], [r1 + 0.14, rt], [r1 + 0.1, rt], [r1 + 0.09, rt + 0.04], [r0 + 0.07, rt + 0.04], [r0 + 0.06, rt]], 0.028)); }
  if (o.bipod) { G('dark', tube(0.006, h1 - 0.02, h1 + 0.15, bv - 0.03, 0.02, 6)); G('dark', tube(0.006, h1 - 0.02, h1 + 0.15, bv - 0.03, -0.02, 6)); }
  // the small parts that make it read as a real gun: pins and rivets, controls, mag floor plates and ribs, buttpads
  for (const u of [r0 + 0.025, (r0 + r1) / 2 - 0.02, r1 - 0.025]) G('dark', xpin(u, rb + 0.011, w + 0.004));
  G('dark', xpin(0.044, rb - 0.006, w + 0.004, 0.0025));   // trigger pin
  if (o.top === 'ak') {
    G('metal', ext([[r1 - 0.17, rt - 0.031], [r1 - 0.03, rt - 0.025], [r1 - 0.025, rt - 0.017], [r1 - 0.17, rt - 0.023]], 0.003, 0).translate(w / 2 + 0.0025, 0, 0));   // selector lever
    G('metal', blk(r1 - 0.17, r1 - 0.15, rt - 0.034, rt - 0.024, 0.006, w / 2 + 0.003));
    if (o.rear !== false) { G('metal', blk(r1 + 0.002, r1 + 0.05, rt - 0.012, rt + 0.012, w * 0.62)); G('dark', ext([[r1 + 0.008, rt + 0.012], [r1 + 0.06, rt + 0.016], [r1 + 0.06, rt + 0.02], [r1 + 0.008, rt + 0.018]], w * 0.5, 0)); }   // rear sight block + leaf
    for (const u of [r0 + 0.05, r0 + 0.09, r1 - 0.06]) G('metal', xpin(u, rt - 0.02, w + 0.003, 0.0026));   // rivets
    for (let k = 0; k < 6; k++) G(B, blk(r0 + 0.03 + k * 0.022, r0 + 0.036 + k * 0.022, rt - 0.004, rt + 0.0035, w * 0.7));   // dust cover ribs
    G('dark', ext([[m0 + 0.012, rb + 0.016], [m0 + 0.062, rb + 0.016], [m0 + 0.058, rb + 0.006], [m0 + 0.016, rb + 0.006]], w + 0.002, 0.001));   // magazine-guide dimple
    G('metal', ext([[m0 - 0.004, rb + 0.002], [m0 + 0.002, rb + 0.002], [m0 - 0.004, rb - 0.034], [m0 - 0.014, rb - 0.036]], 0.016, 0.001));   // mag release paddle
    G('metal', place(CYL(0.006, 0.006, 0.016, 10), [w / 2 + 0.016, rt - 0.024, -(r1 - 0.035)], [0, 0, Math.PI / 2]));   // bolt-carrier handle knob
    if (o.fsight !== false) {
      G('metal', blk(h1 + 0.028, h1 + 0.04, bv - 0.032, bv - 0.012, 0.01));                         // bayonet lug
      G('metal', tube(0.0032, h1 - 0.03, (h1 + (o.blen || 0.12)) - 0.012, bv - 0.022, 0, 8));           // cleaning rod
      G('metal', place(new THREE.TorusGeometry(0.007, 0.0018, 6, 12), [0, bv - 0.022, -(h1 + 0.008)], [0, Math.PI / 2, 0]));   // front sling loop
    }
  } else if (o.rail || o.stock === 'm4') {
    G('dark', tube(0.0075, r1 - 0.075, r1 - 0.035, rt - 0.02, w / 2 + 0.006, 8));            // forward assist
    G('dark', blk(r1 - 0.13, r1 - 0.12, rt - 0.026, rt - 0.006, 0.014, w / 2 + 0.004));      // brass deflector
    G('dark', xpin(m0 - 0.014, rb - 0.012, w + 0.01, 0.0048));                               // mag release
    G('metal', blk(r1 - 0.13, r1 - 0.05, rt - 0.034, rt - 0.012, 0.0025, w / 2 + 0.0012));    // ejection port dust cover
    G('dark', ext([[m0 - 0.006, rb + 0.004], [m0 + 0.09, rb + 0.004], [m0 + 0.092, rb - 0.026], ['q', m0 + 0.045, rb - 0.034, m0 - 0.008, rb - 0.024]], w + 0.006, 0.002));   // flared magwell
    G('dark', ext([[r0 + 0.004, rt + 0.004], [r0 + 0.03, rt + 0.004], [r0 + 0.03, rt + 0.012], [r0 - 0.012, rt + 0.012], [r0 - 0.012, rt + 0.006]], 0.024, 0.0015));   // charging handle
    G('metal', place(CYL(0.006, 0.006, 0.006, 12), [-(w / 2 + 0.003), rb - 0.004, -(r0 + 0.045)], [0, 0, Math.PI / 2]));   // safety selector hub
    G('metal', ext([[r0 + 0.035, rb - 0.003], [r0 + 0.06, rb - 0.0], [r0 + 0.06, rb - 0.008], [r0 + 0.035, rb - 0.006]], 0.003, 0).translate(-(w / 2 + 0.006), 0, 0));   // and its lever
    G('dark', blk(m0 + 0.078, m0 + 0.094, rb - 0.006, rb + 0.012, 0.004, -w / 2 - 0.0025));    // bolt catch
  }
  if (o.mag === 'curve') { const k = 'mag|' + (o.magMat || 'metal'); G(k, ext([[m0 + 0.146, rb - 0.2], [m0 + 0.162, rb - 0.212], [m0 + 0.094, rb - 0.244], [m0 + 0.08, rb - 0.232]], w * 0.8, 0.002)); for (let i = 0; i < 4; i++) G(k, ext([[m0 + 0.012 + i * 0.012, rb - 0.03 - i * 0.04], [m0 + 0.07 + i * 0.016, rb - 0.03 - i * 0.04], [m0 + 0.07 + i * 0.016, rb - 0.034 - i * 0.04], [m0 + 0.012 + i * 0.012, rb - 0.034 - i * 0.04]], w * 0.72 + 0.003, 0)); }
  if (o.mag === 'straight') { const k = 'mag|' + (o.magMat || 'dark'); G(k, ext([[m0 + 0.014, rb - 0.172], [m0 + 0.088, rb - 0.165], [m0 + 0.09, rb - 0.176], [m0 + 0.014, rb - 0.183]], w * 0.74, 0.002)); for (let i = 0; i < 3; i++) G(k, blk(m0 + 0.03 + i * 0.003, m0 + 0.06 + i * 0.003, rb - 0.04 - i * 0.04, rb - 0.036 - i * 0.04, w * 0.68 + 0.003)); }
  if (o.stock === 'm4') {
    G('dark', ext([[r0 - 0.245, rt - 0.002], [r0 - 0.262, rt - 0.002], [r0 - 0.279, rb - 0.077], [r0 - 0.262, rb - 0.077]], w * 0.9, 0.002));   // rubber buttpad
    G('metal', tube(0.02, r0 - 0.012, r0 - 0.004, rt - 0.028, 0, 12));   // castle nut
    for (let k = 0; k < 4; k++) G('metal', blk(r0 - 0.012, r0 - 0.004, rt - 0.028 + 0.019, rt - 0.028 + 0.023, 0.005).applyMatrix4(new THREE.Matrix4().makeTranslation(0, rt - 0.028, 0).multiply(new THREE.Matrix4().makeRotationZ(k * Math.PI / 2 + 0.4)).multiply(new THREE.Matrix4().makeTranslation(0, -(rt - 0.028), 0))));
    G('dark', blk(r0 - 0.004, r0, rb + 0.004, rt - 0.004, w + 0.004));   // receiver end plate
    G('dark', blk(r0 - 0.2, r0 - 0.15, rb - 0.03, rb - 0.016, 0.012));   // stock adjustment lever
    for (let k = 0; k < 3; k++) G('dark', blk(r0 - 0.235 + k * 0.035, r0 - 0.215 + k * 0.035, rt - 0.03, rt - 0.012, w * 0.86 + 0.004));   // stock side ribs
  }
  if (o.stock === 'ak') G('metal', ext([[r0 - 0.3, rb - 0.08], [r0 - 0.312, rb - 0.08], [r0 - 0.316, rt - 0.03], [r0 - 0.305, rt - 0.03]], w * 0.92, 0.0015));   // steel buttplate
  if (o.stock && o.stock !== 'none' && o.stock !== 'fold') G('metal', place(new THREE.TorusGeometry(0.009, 0.0022, 6, 12), [0, rb - 0.03, -(r0 - 0.1)], [0, Math.PI / 2, 0]));   // sling swivel
  return { iron: o.fsight !== false && !o.scope ? [h1 + 0.045, bv + 0.05] : null, grip: [-0.03, rb - 0.055], fore: [(h0 + h1) / 2 - 0.02, rb - 0.006], mount, charge: [r1 - 0.035, rt - 0.023, w / 2 + 0.02] };
}
// ---- shotguns: built like the real ones, not as rifles. The barrel sits on top of a tubular magazine that runs most of
// its length (capped at the end, clamped to the barrel), the receiver is a tall slab with the loading port underneath,
// the trigger group hangs below it, and the furniture is the gun's own: the Nova's one-piece polymer stock with its
// ribbed pump, the M4 (XM1014)'s pistol grip, telescoping stock, rail with ghost-ring sights and the twin gas pistons by
// the forend, the sawed-off's cut-down wooden grip and short wooden pump, the MAG-7's box magazine in the pistol grip,
// slab pump and stock folded over the top.
function shotgun(G, o) {
  const [r0, r1, rb, rt] = o.recv, w = o.w || 0.048, F = 'f~' + (o.furn || 'dark'), B = 'body', PF = o.pump ? 'pump|' + F : F;
  // receiver: flat sides, the top rounding down at the back into the stock
  G(B, ext([[r0, rb], [r1, rb], [r1, rt - 0.006], ['q', r1, rt, r1 - 0.012, rt], [r0 + 0.035, rt], ['q', r0 + 0.004, rt - 0.002, r0, rt - 0.03]], w, 0.004));
  G('dark', blk(r0 + 0.075, r1 - 0.035, rt - 0.034, rt - 0.012, w + 0.002));                                       // ejection port
  G('metal', blk(r0 + 0.1, r0 + 0.13, rt - 0.03, rt - 0.016, 0.006, w / 2 + 0.003));                                // bolt
  if (!o.boxMag) G('dark', blk(r0 + 0.07, r1 - 0.015, rb - 0.003, rb + 0.004, w * 0.62));                        // loading port
  for (const u of [r0 + 0.05, r1 - 0.03]) G('dark', xpin(u, rb + 0.012, w + 0.004, 0.0034));                        // trigger-group pins
  // barrel over the magazine tube
  const br = o.br || 0.0115, bv = rt - 0.016, bEnd = r1 + o.blen, mr = o.mr || 0.0125, mv = bv - br - mr - 0.003;
  G('metal', tube(br, r1 - 0.01, bEnd, bv, 0, 16));
  G('dark', tube(br * 0.62, bEnd - 0.004, bEnd + 0.0005, bv, 0, 14));                                               // the bore, dark at the muzzle
  if (o.rib) { G('dark', blk(r1, bEnd - 0.012, bv + br - 0.001, bv + br + 0.004, 0.008)); for (let u = r1 + 0.02; u < bEnd - 0.03; u += 0.04) G('dark', blk(u, u + 0.012, bv + br - 0.002, bv + br + 0.004, 0.004)); }   // vent rib
  G('steel', place(SPH(0.0032, 10, 8), [0, bv + br + (o.rib ? 0.006 : 0.002), -(bEnd - 0.012)]));                    // brass bead
  const mEnd = r1 + (o.mlen ?? o.blen - 0.02);
  if (!o.boxMag) {
    G('dark', tube(mr, r1 - 0.01, mEnd, mv, 0, 14));
    G('metal', tube(mr + 0.0018, mEnd, mEnd + 0.024, mv, 0, 14)); G('metal', tube(mr * 0.6, mEnd + 0.024, mEnd + 0.03, mv, 0, 10));   // magazine cap
    if (o.clamp !== false) G('dark', ext([[mEnd - 0.03, mv - mr - 0.003], [mEnd - 0.006, mv - mr - 0.003], [mEnd - 0.006, bv + br + 0.003], [mEnd - 0.03, bv + br + 0.003]], 0.03, 0.003));   // barrel clamp
  }
  // forend: a pump that slides (ribbed), or the M4's fixed forend with the gas pistons ahead of it
  const [f0, f1] = o.fore, fb = o.boxMag ? rb - 0.012 : mv - mr - 0.009, ft = o.boxMag ? bv - br + 0.002 : mv + mr + 0.004;
  if (o.foreType === 'ribbed') {
    G(PF, soft([[f0, fb + 0.006], ['q', f0 + 0.004, fb, f0 + 0.02, fb], [f1 - 0.02, fb], ['q', f1 - 0.004, fb, f1, fb + 0.006], [f1, ft], [f0, ft]], w * 1.02, 0.4));
    for (let u = f0 + 0.022; u < f1 - 0.018; u += 0.016) G(o.pump ? 'pump|dark' : 'dark', blk(u, u + 0.006, fb - 0.0015, ft - 0.012, w * 1.03));   // grip grooves
  } else if (o.foreType === 'wood') {
    G(PF, soft([[f0, fb + 0.004], ['q', (f0 + f1) / 2, fb - 0.006, f1, fb + 0.004], [f1, ft], [f0, ft]], w * 1.04, 0.42));
    for (let u = f0 + 0.015; u < f1 - 0.012; u += 0.011) G(o.pump ? 'pump|dark' : 'dark', blk(u, u + 0.003, fb + 0.002, fb + 0.02, w * 1.05));
  } else if (o.foreType === 'slab') {   // MAG-7: a long rectangular pump under the barrel with finger ridges
    G(PF, soft([[f0, fb], [f1, fb], [f1, ft], [f0, ft]], w * 1.05, 0.25));
    for (let u = f0 + 0.015; u < f1 - 0.01; u += 0.014) G(o.pump ? 'pump|dark' : 'dark', blk(u, u + 0.005, fb - 0.0015, fb + 0.012, w * 1.06));
  } else if (o.foreType === 'm4') {
    G(F, soft([[f0, fb], [f1, fb + 0.004], [f1, bv + br + 0.004], [f0, bv + br + 0.008]], w * 1.04, 0.3));
    for (let u = f0 + 0.03; u < f1 - 0.03; u += 0.028) G('dark', blk(u, u + 0.016, bv - 0.008, bv + 0.002, w * 1.05));   // vent slots
    for (const x of [-0.016, 0.016]) G('metal', tube(0.0065, f1, f1 + 0.07, mv + mr * 0.4, x, 10));                     // twin gas pistons
  }
  if (o.pump) G('pump|metal', blk(f0 - 0.02, f0 + 0.004, mv + mr - 0.002, mv + mr + 0.005, 0.006, w / 2 - 0.002));   // action bar into the receiver
  // trigger guard, trigger, safety
  G(o.guardMat || 'metal', guard(0.0, 0.085, rb - 0.05, rb + 0.002, 0.013)); G('metal', blk(0.03, 0.038, rb - 0.032, rb, 0.006));
  G('dark', xpin(0.09, rb - 0.006, w + 0.012, 0.0042));                                                               // cross-bolt safety
  // stock and grip
  const st = o.stock; let grip = [-0.035, rb - 0.055];
  if (st === 'nova') {   // one piece with the receiver: a comb, a swept wrist the hand wraps, a thick recoil pad
    G(B, soft([[r0 + 0.012, rt - 0.012], ['q', r0 - 0.12, rt - 0.012, r0 - 0.3, rt - 0.03], [r0 - 0.312, rt - 0.032], [r0 - 0.322, rb - 0.108], ['q', r0 - 0.2, rb - 0.07, r0 - 0.1, rb - 0.028],
      ['q', r0 - 0.066, rb - 0.024, r0 - 0.062, rb - 0.108], [r0 - 0.012, rb - 0.118], ['q', r0 + 0.006, rb - 0.06, r0 + 0.05, rb + 0.002], [r0 + 0.05, rt - 0.03]], w * 0.95, 0.38));   // comb, butt, belly, then the moulded pistol grip
    G('dark', soft([[r0 - 0.312, rt - 0.032], [r0 - 0.338, rt - 0.034], [r0 - 0.348, rb - 0.112], [r0 - 0.322, rb - 0.108]], w * 0.97, 0.3));   // recoil pad
    for (let k = 0; k < 5; k++) G('dark', blk(r0 - 0.05 + k * 0.009, r0 - 0.046 + k * 0.009, rb - 0.1 + k * 0.004, rb - 0.06 + k * 0.004, w * 0.97));   // grip texture
    grip = [r0 - 0.03, rb - 0.055];
  } else if (st === 'm4') {   // pistol grip, telescoping tube, a flat-topped skeleton stock with a cheek rest
    G(F, soft([[-0.042, rb + 0.004], [0.004, rb + 0.004], [-0.014, rb - 0.112], [-0.066, rb - 0.118], ['q', -0.072, rb - 0.06, -0.042, rb + 0.004]], w * 0.86, 0.34));
    G('dark', tube(0.015, r0 - 0.26, r0, rt - 0.03, 0, 12));
    G(F, ext([[r0 - 0.15, rt - 0.004], [r0 - 0.3, rt - 0.004], [r0 - 0.31, rb - 0.085], [r0 - 0.27, rb - 0.085], ['q', r0 - 0.2, rb - 0.04, r0 - 0.15, rt - 0.045]], w * 0.82, 0.004, [[[r0 - 0.2, rt - 0.03], [r0 - 0.27, rt - 0.03], [r0 - 0.275, rb - 0.06], [r0 - 0.235, rb - 0.035]]]));
    G('dark', blk(r0 - 0.322, r0 - 0.305, rb - 0.088, rt - 0.002, w * 0.9));                                          // butt pad
    G('dark', blk(r0 - 0.05, r0, rb + 0.01, rt - 0.012, w * 0.9));                                                    // stock adapter
    grip = [-0.04, rb - 0.06];
  } else if (st === 'birdshead') {   // sawn-off: the wooden stock cut down to a rounded bird's-head pistol grip
    G('f~wood', soft([[r0 + 0.03, rt - 0.006], [r0 - 0.04, rt - 0.016], ['q', r0 - 0.11, rt - 0.03, r0 - 0.12, rb - 0.06], ['q', r0 - 0.122, rb - 0.115, r0 - 0.08, rb - 0.12], [r0 - 0.05, rb - 0.112],
      ['q', r0 - 0.03, rb - 0.06, r0 + 0.04, rb + 0.002]], w * 0.95, 0.42));
    G('metal', blk(r0 - 0.126, r0 - 0.105, rb - 0.122, rb - 0.1, w * 0.8));                                           // grip cap
    grip = [r0 - 0.05, rb - 0.05];
  } else if (st === 'mag7') {   // the magazine goes in through the pistol grip; the stock folds over the top of the receiver
    G(F, soft([[-0.05, rb + 0.004], [0.012, rb + 0.004], [0.0, rb - 0.1], [-0.064, rb - 0.104], ['q', -0.07, rb - 0.05, -0.05, rb + 0.004]], w * 1.02, 0.25));
    G('mag|dark', blk(-0.058, 0.0, rb - 0.15, rb - 0.098, w * 0.8)); G('mag|metal', blk(-0.062, 0.004, rb - 0.156, rb - 0.146, w * 0.86));   // mag base under the grip
    for (const x of [-(w / 2 + 0.004), w / 2 + 0.004]) G('dark', blk(r0 - 0.01, r1 - 0.03, rt - 0.012, rt - 0.002, 0.006, x));   // folded stock arms along the top
    G('dark', blk(r1 - 0.045, r1 - 0.025, rt - 0.012, rt + 0.03, w + 0.016)); G('grip', blk(r1 - 0.048, r1 - 0.022, rt + 0.026, rt + 0.034, w + 0.02));   // butt plate up front
    G('dark', blk(r0 - 0.02, r0, rb + 0.006, rt - 0.006, w * 0.8));                                                   // stock hinge
    grip = [-0.035, rb - 0.05];
  }
  if (o.rail) {   // M4: a full-length rail with a ghost-ring rear sight and a protected front post
    for (let k = 0; k * 0.022 < r1 - r0 - 0.03; k++) G('dark', blk(r0 + 0.02 + k * 0.022, r0 + 0.034 + k * 0.022, rt, rt + 0.01, w * 0.68));
    G('dark', blk(r0 + 0.02, r0 + 0.045, rt + 0.01, rt + 0.035, 0.03)); G('dark', place(new THREE.TorusGeometry(0.009, 0.0025, 8, 16), [0, rt + 0.044, -(r0 + 0.032)]));
  }
  const iron = o.rail ? [bEnd - 0.04, bv + br + 0.03] : null;
  if (iron) { G('dark', blk(bEnd - 0.055, bEnd - 0.025, bv + br - 0.002, bv + br + 0.012, 0.02)); for (const x of [-0.01, 0.01]) G('dark', blk(bEnd - 0.05, bEnd - 0.03, bv + br + 0.01, iron[1] + 0.004, 0.004, x)); G('dark', blk(iron[0] - 0.003, iron[0] + 0.003, bv + br + 0.01, iron[1], 0.003)); }
  G('metal', place(new THREE.TorusGeometry(0.008, 0.002, 6, 12), [0, mv - mr - 0.006, -(mEnd - 0.04)], [0, Math.PI / 2, 0]));   // sling loop
  return { iron, ownSights: !!iron, grip, fore: [(f0 + f1) / 2, fb + 0.004], mount: o.rail ? [r0 + (r1 - r0) * 0.45, rt + 0.01] : [r0 + (r1 - r0) * 0.45, rt], charge: [(f0 + f1) / 2, fb, 0] };
}
// ---- belt-fed light machine guns, built like the real ones: a tall box receiver with a hinged feed-tray cover on top
// (railed), the belt of linked brass running up from an ammo box hung on the LEFT side into the feed tray, a heavy barrel
// with the gas tube under it, a carry handle over the barrel, a bipod folded back under the handguard. M249: the
// polymer 200-round box, a heat shield over the barrel, the fixed ribbed stock. Negev: a soft ammo pouch, a long
// slotted handguard, a folding skeleton stock.
function lmg(G, o) {
  const [r0, r1, rb, rt] = o.recv, w = o.w || 0.062, F = 'f~' + (o.furn || 'dark'), B = 'body', neg = o.kind === 'negev';
  // receiver: a tall box, the front edge chamfered
  G(B, ext([[r0, rb], [r1, rb], [r1, rt - 0.016], [r1 - 0.014, rt], [r0, rt]], w, 0.004));
  for (let k = 0; k < 4; k++) G('dark', blk(r0 + 0.03 + k * 0.05, r0 + 0.034 + k * 0.05, rb + 0.008, rt - 0.008, w + 0.003));   // stamped ribs
  // feed-tray cover (hinged at the back), its latch and a rail along the top
  const ct = rt + 0.022;
  G(B, ext([[r0 + 0.015, rt - 0.002], [r1 - 0.03, rt - 0.002], [r1 - 0.045, ct], [r0 + 0.03, ct], [r0 + 0.015, ct - 0.008]], w + 0.006, 0.003));
  G('metal', tube(0.006, r0 + 0.006, r0 + 0.03, rt + 0.006, 0, 10).rotateY(0));   // cover hinge pin
  G('metal', blk(r1 - 0.06, r1 - 0.045, ct - 0.004, ct + 0.006, w * 0.5));   // cover latch
  for (let k = 0; k * 0.022 < (r1 - r0) - 0.11; k++) G('dark', blk(r0 + 0.04 + k * 0.022, r0 + 0.054 + k * 0.022, ct, ct + 0.011, w * 0.66));
  const rv = ct + 0.011;   // rail top
  G('dark', blk(r0 + 0.03, r0 + 0.05, rv, rv + 0.018, 0.026)); G('dark', blk(r0 + 0.036, r0 + 0.044, rv + 0.018, rv + 0.024, 0.01));   // rear sight (aperture)
  // feed tray opening on the left, charging handle on the right, ejection port underneath
  G('dark', blk(r1 - 0.13, r1 - 0.05, rt - 0.024, rt + 0.004, 0.012, -(w / 2 + 0.002)));
  G('metal', blk(r1 - 0.05, r1 - 0.02, rt - 0.03, rt - 0.016, 0.03, w / 2 + 0.013)); G('metal', place(CYL(0.006, 0.006, 0.014, 10), [w / 2 + 0.03, rt - 0.023, -(r1 - 0.035)], [0, 0, Math.PI / 2]));
  G('dark', blk(r0 + 0.1, r0 + 0.2, rb - 0.003, rb + 0.004, w * 0.6));
  // ammo: the box (M249) or pouch (Negev) on the left, the belt rising out of it into the tray
  const m0 = o.mag0 ?? r1 - 0.15, bx = -(w / 2 + 0.03), bt = rb - 0.004, bb = rb - (neg ? 0.12 : 0.135);
  if (neg) { G('mag|olive', soft([[m0, bt], [m0 + 0.13, bt], [m0 + 0.135, bb + 0.02], ['q', m0 + 0.13, bb, m0 + 0.11, bb], [m0 + 0.02, bb], ['q', m0, bb, m0 - 0.004, bb + 0.02]], 0.066, 0.4).translate(bx, 0, 0)); G('mag|dark', blk(m0 + 0.02, m0 + 0.11, bt - 0.02, bt - 0.012, 0.068, bx)); }
  else {
    G('mag|olive', blk(m0, m0 + 0.135, bb, bt, 0.07, bx));
    G('mag|dark', blk(m0 - 0.002, m0 + 0.137, bt - 0.012, bt, 0.072, bx));   // lid
    G('mag|dark', blk(m0 + 0.05, m0 + 0.085, bb + 0.03, bb + 0.06, 0.004, bx - 0.036));   // latch window
    for (let k = 0; k < 3; k++) G('mag|dark', blk(m0 + 0.01, m0 + 0.125, bb + 0.012 + k * 0.03, bb + 0.016 + k * 0.03, 0.072, bx));   // moulded ribs
  }
  for (let k = 0; k < 7; k++) {   // linked rounds: up out of the box, over to the tray on the left side
    const t = k / 6, u = m0 + 0.09 + (r1 - 0.11 - (m0 + 0.09)) * t, v = bt + (rt - 0.012 - bt) * Math.sin(t * Math.PI / 2), x = bx + (-(w / 2 + 0.004) - bx) * t;
    G('mag|brass', place(CYL(0.0045, 0.0045, 0.034, 8), [x, v, -u], [0, 0, Math.PI / 2])); G('mag|dark', place(CYL(0.0052, 0.0052, 0.008, 8), [x, v, -u], [0, 0, Math.PI / 2]));
  }
  // grip, guard, trigger
  G(o.gripMat ? 'f~' + o.gripMat : F, soft([[-0.04, rb + 0.004], [0.018, rb + 0.004], [neg ? -0.012 : -0.004, rb - 0.115], [neg ? -0.066 : -0.056, rb - 0.12], ['q', -0.066, rb - 0.06, -0.04, rb + 0.004]], w * 0.66, 0.32));
  G('metal', guard(0.012, 0.1, rb - 0.05, rb + 0.002, 0.016)); G('metal', blk(0.04, 0.048, rb - 0.032, rb, 0.006));
  // barrel, gas tube, handguard, gas block, front sight, muzzle
  const bv = rt - 0.024, br = o.br || 0.0135, h0 = r1, h1 = r1 + (neg ? 0.2 : 0.14), gb = r1 + 0.2, bEnd = r1 + o.blen, gv = bv - br - 0.011;
  G('metal', tube(br, r1 - 0.02, bEnd, bv, 0, 14));
  for (let u = gb + 0.03; u < bEnd - 0.05; u += 0.03) G('metal', tube(br + 0.0015, u, u + 0.008, bv, 0, 14));   // heavy-barrel cooling rings
  G('metal', tube(0.0085, r1 - 0.01, gb + 0.01, gv, 0, 10));
  G('metal', blk(gb - 0.008, gb + 0.03, gv - 0.012, bv + br + 0.004, 0.03)); G('dark', place(CYL(0.009, 0.009, 0.034, 10), [0, gv, -(gb + 0.01)], [0, 0, Math.PI / 2]));   // gas block + regulator
  const hb = gv - 0.022;
  if (neg) {
    G(F, soft([[h0, hb], [h1, hb + 0.004], [h1, bv + br + 0.004], [h0, bv + br + 0.01]], w * 0.96, 0.3));
    for (let u = h0 + 0.02; u < h1 - 0.02; u += 0.022) G('dark', blk(u, u + 0.01, hb + 0.012, bv + br - 0.006, w * 0.97));   // cooling slots
  } else {
    G(F, soft([[h0, hb], [h1, hb + 0.006], [h1, gv + 0.01], [h0, gv + 0.014]], w * 0.9, 0.34));
    for (let u = h0 + 0.012; u < h1 - 0.01; u += 0.014) G('dark', blk(u, u + 0.005, hb - 0.0015, hb + 0.01, w * 0.91));   // finger ridges
    G('dark', ext([[r1 - 0.01, bv + br + 0.002], [r1 + 0.16, bv + br + 0.002], [r1 + 0.16, bv + br + 0.01], [r1 + 0.005, bv + br + 0.014]], 0.032, 0.002));   // heat shield
    for (let u = r1 + 0.02; u < r1 + 0.15; u += 0.026) G('metal', blk(u, u + 0.012, bv + br + 0.009, bv + br + 0.012, 0.022));
  }
  const fs = bEnd - 0.05, fsTop = rv + 0.022;   // front sight: a tall post on its own base, level with the rear aperture
  G('dark', ext([[fs - 0.02, bv - br], [fs + 0.012, bv - br], [fs + 0.008, fsTop - 0.012], [fs - 0.014, fsTop - 0.012]], 0.016, 0.002));
  for (const x of [-0.009, 0.009]) G('dark', blk(fs - 0.008, fs + 0.004, fsTop - 0.014, fsTop + 0.002, 0.003, x));
  G('dark', blk(fs - 0.004, fs, fsTop - 0.014, fsTop, 0.0025));
  muzzle(G, (G.att && G.att.muzzle && G.att.muzzle !== 'standard') ? G.att.muzzle : (o.muzzle || 'flashhider'), bEnd, bv);
  // carry handle over the barrel, just ahead of the receiver
  const ch = bv + br + (neg ? 0.05 : 0.055);
  G('dark', blk(r1 + 0.01, r1 + 0.03, bv + br, ch, 0.016)); G(F, soft([[r1 - 0.03, ch - 0.006], [r1 + 0.1, ch - 0.006], [r1 + 0.1, ch + 0.012], [r1 - 0.03, ch + 0.012]], 0.02, 0.4));
  // bipod: two legs folded back under the handguard, feet forward
  for (const x of [-0.018, 0.018]) { G('dark', tube(0.0055, h0 + 0.03, gb, hb - 0.012, x, 8)); G('dark', blk(h0 + 0.02, h0 + 0.04, hb - 0.022, hb - 0.004, 0.012, x)); }
  G('metal', blk(gb - 0.012, gb + 0.012, hb - 0.018, gv - 0.008, 0.05));   // bipod yoke
  // stock
  if (neg) {   // folding skeleton: a frame with a big hole, a rubber pad
    G(F, ext([[r0, rt - 0.006], [r0 - 0.27, rt - 0.012], [r0 - 0.28, rb - 0.07], [r0 - 0.24, rb - 0.07], [r0, rb + 0.006]], w * 0.5, 0.004, [[[r0 - 0.03, rt - 0.022], [r0 - 0.245, rt - 0.026], [r0 - 0.25, rb - 0.05], [r0 - 0.215, rb - 0.05], [r0 - 0.03, rb + 0.016]]]));
    G('dark', blk(r0 - 0.296, r0 - 0.276, rb - 0.074, rt - 0.008, w * 0.6)); G('metal', place(CYL(0.008, 0.008, w * 0.7, 10), [0, rb + 0.01, -(r0 - 0.004)], [0, 0, Math.PI / 2]));   // pad, folding hinge
  } else {   // fixed: a deep ribbed polymer stock with the buffer inside, a steel butt plate with a shoulder strap
    G(F, soft([[r0, rt - 0.004], [r0 - 0.28, rt - 0.01], [r0 - 0.29, rb - 0.085], [r0 - 0.21, rb - 0.072], ['q', r0 - 0.08, rb - 0.03, r0, rb + 0.002]], w * 0.82, 0.3));
    for (let k = 0; k < 4; k++) G('dark', blk(r0 - 0.24 + k * 0.05, r0 - 0.215 + k * 0.05, rb - 0.035 + k * 0.006, rt - 0.022, w * 0.83));
    G('metal', blk(r0 - 0.302, r0 - 0.288, rb - 0.088, rt - 0.008, w * 0.86)); G('dark', blk(r0 - 0.3, r0 - 0.24, rt - 0.008, rt + 0.002, 0.03));   // butt plate, shoulder rest
  }
  for (const u of [r0 + 0.02, (r0 + r1) / 2, r1 - 0.02]) G('dark', xpin(u, rb + 0.012, w + 0.004));
  G('dark', xpin(0.044, rb - 0.006, w + 0.004, 0.0025));
  G('metal', place(new THREE.TorusGeometry(0.009, 0.0022, 6, 12), [0, rb - 0.03, -(r0 - 0.1)], [0, Math.PI / 2, 0]));   // sling swivel
  return { iron: [fs - 0.002, fsTop - 0.004], ownSights: true, grip: [-0.03, rb - 0.055], fore: [(h0 + h1) / 2, hb], mount: [r0 + (r1 - r0) * 0.45, rv], charge: [r1 - 0.035, rt - 0.023, w / 2 + 0.03] };
}
// muzzle devices (looks only; the suppressor only makes the gun quieter)
function muzzle(G, kind, bEnd, bv) {
  switch (kind) {
    case 'ak': {   // slant brake: a stepped nut and a cut-away lip on the right
      G('metal', tube(0.0125, bEnd - 0.008, bEnd + 0.012, bv)); G('metal', tube(0.015, bEnd + 0.012, bEnd + 0.045, bv));
      G('dark', blk(bEnd + 0.03, bEnd + 0.046, bv - 0.004, bv + 0.016, 0.022, 0.006)); break;
    }
    case 'bird': {   // A2 birdcage: closed bottom, slots around the top
      G('dark', tube(0.012, bEnd - 0.005, bEnd + 0.012, bv)); G('dark', tube(0.0145, bEnd + 0.012, bEnd + 0.06, bv, 0, 12));
      for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k - 2) * 0.6; G('metal', blk(bEnd + 0.022, bEnd + 0.054, -0.002, 0.002, 0.004).applyMatrix4(new THREE.Matrix4().makeTranslation(0, bv, 0).multiply(new THREE.Matrix4().makeRotationZ(a)).multiply(new THREE.Matrix4().makeTranslation(0, 0.0145, 0)))); }
      break;
    }
    case 'brake': G('metal', tube(0.02, bEnd, bEnd + 0.08, bv, 0, 8)); G('dark', blk(bEnd + 0.015, bEnd + 0.06, bv - 0.006, bv + 0.006, 0.05)); break;
    case 'sil': case 'suppressor': G('dark', tube(0.024, bEnd, bEnd + 0.2, bv, 0, 14)); G('metal', tube(0.025, bEnd + 0.19, bEnd + 0.2, bv, 0, 14)); break;
    case 'comp': G('dark', tube(0.017, bEnd, bEnd + 0.055, bv, 0, 8)); for (let k = 0; k < 3; k++) G('metal', blk(bEnd + 0.01 + k * 0.014, bEnd + 0.018 + k * 0.014, bv + 0.012, bv + 0.019, 0.012)); break;
    case 'flashhider': G('dark', tube(0.014, bEnd, bEnd + 0.07, bv, 0, 5)); break;
    case 'shroud': G('dark', tube(0.021, bEnd - 0.1, bEnd + 0.07, bv, 0, 10)); break;
    default: break;
  }
}
// optics on the top rail: mount = [u, v] of the rail top. Returns the sight line point [u, v] (for aiming down sights)
function optic(G, kind, mount) {
  const [u, v] = mount;
  G('dark', blk(u - 0.035, u + 0.035, v, v + 0.012, 0.032));
  if (kind === 'reddot') { G('reticle', new THREE.CircleGeometry(0.0013, 18).translate(0, v + 0.036, -(u + 0.0165))); G('optic', CYL(0.019, 0.019, 0.044, 14, true).rotateX(-Math.PI / 2).translate(0, v + 0.036, -u)); G('dark', blk(u - 0.02, u + 0.02, v + 0.012, v + 0.02, 0.026)); G('glass', CYL(0.017, 0.017, 0.002, 14).rotateX(-Math.PI / 2).translate(0, v + 0.036, -(u + 0.018))); return [u, v + 0.036]; }
  if (kind === 'holo') {
    G('optic', blk(u - 0.035, u + 0.035, v + 0.012, v + 0.062, 0.006, 0.026)); G('optic', blk(u - 0.035, u + 0.035, v + 0.012, v + 0.062, 0.006, -0.026));
    G('optic', blk(u - 0.035, u + 0.035, v + 0.056, v + 0.064, 0.058)); G('glass', blk(u + 0.02, u + 0.022, v + 0.014, v + 0.056, 0.046));
    const z = -(u + 0.0195), y = v + 0.036;   // the holographic reticle: a 65 MOA ring, a 1 MOA dot and four ticks
    G('reticle', new THREE.RingGeometry(0.0076, 0.0084, 40).translate(0, y, z)); G('reticle', new THREE.CircleGeometry(0.0006, 12).translate(0, y, z));
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) G('reticle', new THREE.PlaneGeometry(dx ? 0.0022 : 0.0007, dy ? 0.0022 : 0.0007).translate(dx * 0.0069, y + dy * 0.0069, z));
    return [u, y];
  }
  if (kind === 'acog') {
    G('optic', CYL(0.021, 0.021, 0.09, 14, true).rotateX(-Math.PI / 2).translate(0, v + 0.042, -u)); G('optic', CYL(0.026, 0.021, 0.03, 14, true).rotateX(-Math.PI / 2).translate(0, v + 0.042, -(u + 0.06)));
    G('dark', blk(u - 0.015, u + 0.015, v + 0.012, v + 0.03, 0.03)); G('dark', blk(u - 0.01, u + 0.02, v + 0.06, v + 0.072, 0.012)); G('glass', CYL(0.024, 0.024, 0.002, 14).rotateX(-Math.PI / 2).translate(0, v + 0.042, -(u + 0.074))); return [u, v + 0.042];
  }
  return null;
}
const SLIDE_K = new Set();   // (pistol() marks its slide parts explicitly)
function pistol(G0, o) {
  // the slide and what rides on it (sights, serrations, extractor, dots) go in the 'slide|' buckets: makeGun moves them
  // back on every shot and locks them open on an empty magazine
  const G = (k, g) => G0(SLIDE_K.has(k) ? 'slide|' + k : k, g); G.att = G0.att; const SG = (k, g) => G0('slide|' + k, g);
  const [s0, s1] = o.slide, sb = 0, st = o.sh || 0.034, w = o.w || 0.03, F = o.frame || 'dark';
  SG('body', ext([[s0, sb], [s1, sb], [s1, st - 0.006], [s1 - 0.008, st], [s0 + 0.006, st], [s0, st - 0.01]], w));
  for (let k = 0; k < 5; k++) SG('dark', blk(s0 + 0.012 + k * 0.009, s0 + 0.016 + k * 0.009, sb + 0.008, st - 0.008, w + 0.002));   // serrations
  G(F, ext([[s0 + 0.01, sb + 0.002], [s1 - 0.01, sb + 0.002], [s1 - 0.012, sb - 0.016], [s0 + 0.08, sb - 0.018], [s0 + 0.05, sb - 0.11], [s0 - 0.005, sb - 0.112], ['q', -0.008 + s0, sb - 0.05, s0 + 0.012, sb - 0.012]], w * 0.95));
  G('metal', guard(s0 + 0.045, s0 + 0.095, sb - 0.05, sb - 0.012, 0.01)); G('metal', blk(s0 + 0.064, s0 + 0.07, sb - 0.04, sb - 0.016, 0.005));
  G('metal', tube(0.0075, s1 - 0.01, s1 + (o.bl || 0.006), st / 2 - 0.002));
  SG('dark', blk(s1 - 0.012, s1 - 0.004, st, st + 0.008, 0.006)); SG('dark', blk(s0 + 0.004, s0 + 0.014, st, st + 0.008, 0.016));
  if (o.sil) G('dark', tube(0.017, s1 + 0.005, s1 + 0.16, st / 2 - 0.002, 0, 12));
  else if (G.att && G.att.muzzle && G.att.muzzle !== 'standard') muzzle(G, G.att.muzzle, s1 + (o.bl || 0.006), st / 2 - 0.002);
  G('mag|dark', blk(s0 + 0.008, s0 + 0.046, sb - 0.1, sb - 0.03, w * 0.7));   // the magazine inside the grip (drops out on reload)
  G('mag|metal', blk(s0 - 0.002, s0 + 0.05, sb - 0.119, sb - 0.11, w * 0.86));   // its floor plate
  G('grip', ext([[s0 + 0.012, sb - 0.022], [s0 + 0.052, sb - 0.024], [s0 + 0.044, sb - 0.1], [s0 + 0.004, sb - 0.102]], w * 0.95 + 0.004, 0.0015));   // textured grip panels
  G('metal', ext([[s0 - 0.008, st - 0.016], [s0 + 0.004, st - 0.014], [s0 + 0.004, st - 0.002], [s0 - 0.01, st + 0.002]], 0.008, 0.001));   // hammer
  G('dark', blk(s0 + 0.045, s0 + 0.08, sb - 0.004, sb + 0.005, 0.003, w / 2 + 0.0015));      // slide stop
  G('dark', blk(s1 - 0.075, s1 - 0.035, st - 0.0015, st + 0.0007, w * 0.6));                 // ejection port
  G('dark', xpin(s0 + 0.06, sb - 0.012, w + 0.004, 0.0028)); G('dark', xpin(s0 + 0.03, sb - 0.022, w + 0.006, 0.0042));   // takedown pin, mag release
  for (let k = 0; k < 4; k++) SG('dark', blk(s1 - 0.04 + k * 0.007, s1 - 0.037 + k * 0.007, sb + 0.01, st - 0.01, w + 0.002));   // front serrations
  for (const x of [-0.0045, 0.0045]) SG('dark', blk(s0 + 0.004, s0 + 0.012, st, st + 0.009, 0.005, x));   // rear sight: two ears (a notch between)
  SG('dot', place(CYL(0.0011, 0.0011, 0.001, 8), [0.0045, st + 0.0065, -(s0 + 0.0125)], [Math.PI / 2, 0, 0])); SG('dot', place(CYL(0.0011, 0.0011, 0.001, 8), [-0.0045, st + 0.0065, -(s0 + 0.0125)], [Math.PI / 2, 0, 0]));
  SG('dot', place(CYL(0.0012, 0.0012, 0.001, 8), [0, st + 0.006, -(s1 - 0.0125)], [Math.PI / 2, 0, 0]));   // three white dots
  for (let k = 0; k < 3; k++) G(F, blk(s1 - 0.045 + k * 0.011, s1 - 0.039 + k * 0.011, sb - 0.019, sb - 0.012, w * 0.7));   // accessory rail
  G('metal', tube(0.0035, s1 - 0.004, s1 + 0.002, sb + 0.006));   // recoil spring guide rod
  SG('metal', blk(s1 - 0.07, s1 - 0.05, st - 0.012, st - 0.007, 0.002, w / 2 + 0.0008));   // extractor
  G('dark', blk(s0 + 0.066, s0 + 0.068, sb - 0.036, sb - 0.02, 0.002));   // trigger safety blade
  G(F, ext([[s0 - 0.002, sb - 0.012], [s0 - 0.016, sb - 0.008], [s0 - 0.014, sb - 0.016], [s0 + 0.004, sb - 0.026]], w * 0.9, 0.002));   // beavertail
  if (o.mag) G('mag|dark', ext([[s0 + 0.075, sb - 0.016], [s0 + 0.095, sb - 0.016], [s0 + 0.105, sb - (o.mag + 0.02)], [s0 + 0.08, sb - (o.mag + 0.02)]], w * 0.8));
  return { iron: [s1 - 0.008, st + 0.008], grip: [s0 + 0.03, sb - 0.06], fore: null, mount: [s0 + 0.045, st], charge: [s0 + 0.02, st, 0] };
}
R('ak47', (G) => rifle(G, { recv: [-0.12, 0.25, -0.03, 0.03], w: 0.05, top: 'ak', furn: 'wood', hgType: 'ak', hg: [0.25, 0.43], blen: 0.17, muzzle: 'ak', mag: 'curve', stock: 'ak', gripMat: 'wood' }));
R('galil', (G) => rifle(G, { recv: [-0.12, 0.25, -0.03, 0.03], w: 0.05, top: 'ak', hgType: 'ak', hg: [0.25, 0.42], blen: 0.16, muzzle: 'bird', mag: 'curve', stock: 'skel' }));
R('m4a4', (G) => rifle(G, { recv: [-0.11, 0.23, -0.028, 0.032], rail: true, hgType: 'quad', hg: [0.23, 0.45], blen: 0.13, muzzle: 'bird', mag: 'straight', stock: 'm4', railLen: 0.32 }));
R('m4a1s', (G) => rifle(G, { recv: [-0.11, 0.23, -0.028, 0.032], rail: true, hgType: 'round', hgR: 0.027, hg: [0.23, 0.42], blen: 0.05, muzzle: 'sil', mag: 'straight', stock: 'm4', railLen: 0.3 }));
R('famas', (G) => rifle(G, { recv: [-0.36, 0.2, -0.03, 0.035], handle: true, hgType: 'slab', hg: [0.2, 0.32], blen: 0.12, muzzle: 'bird', mag: 'straight', mag0: -0.2, stock: 'none', rear: false, fsight: false }));
R('aug', (G) => rifle(G, { recv: [-0.36, 0.22, -0.035, 0.03], furn: 'olive', hgType: 'round', hgR: 0.022, hg: [0.22, 0.3], blen: 0.16, muzzle: 'bird', mag: 'straight', mag0: -0.22, magMat: 'dark', stock: 'none', scope: [0.0, 0.16], scopeH: 0.05, rear: false, fsight: false }));
// ---- the 553: a short gas-piston carbine of the Swiss 550 family, built from the real rifle's forms (no model file
// for it yet): a pressed-steel upper with long stiffening ribs, a slotted polymer handguard you can see the barrel and
// gas tube through, a hooded front post on the gas block and a drum diopter at the back, a side-folding skeleton stock
// on a steel hinge, a ribbed polymer magazine with its coupling studs. The detail goes into the same material buckets
// as the plain parts (no extra draw calls); Low and Potato build the big forms only.
function sg55x(G) {
  const rb = -0.03, rt = 0.032, r0 = -0.11, r1 = 0.24, w = 0.046, h0 = 0.24, h1 = 0.4, hv = (rb + rt) / 2, bv = hv + 0.006, F = 'f~olive', m0 = 0.11;
  const H = rifle(G, { recv: [r0, r1, rb, rt], w, furn: 'olive', hgType: 'none', hg: [h0, h1], blen: 0.1, muzzle: 'bird', mag: 'curve', magMat: 'dark', stock: 'none', scope: [-0.04, 0.14], rear: false, fsight: false });
  // handguard: a lower shell with a row of cooling slots, an upper shell over the gas tube with a second, finer row
  const slots = (u0, u1, v0, v1, n) => (HQ ? Array.from({ length: n }, (_, k) => { const a = u0 + (u1 - u0) * (k + 0.18) / n, b = u0 + (u1 - u0) * (k + 0.82) / n; return [[a, v0], [b, v0], [b, v1], [a, v1]]; }) : null);
  G(F, soft([[h0, rb + 0.002], [h0 + 0.03, rb - 0.006], ['q', (h0 + h1) / 2, rb - 0.01, h1 - 0.01, rb + 0.004], [h1, rb + 0.012], [h1, hv + 0.013], [h0, hv + 0.013]], w * 1.14, 0.22, slots(h0 + 0.022, h1 - 0.012, rb + 0.014, rb + 0.027, 5)));
  G(F, soft([[h0 + 0.004, hv + 0.015], [h1 - 0.004, hv + 0.015], [h1 - 0.008, rt - 0.003], ['q', (h0 + h1) / 2, rt + 0.003, h0 + 0.004, rt - 0.001]], w * 0.92, 0.26, slots(h0 + 0.03, h1 - 0.02, hv + 0.021, hv + 0.028, 7)));
  G('metal', tube(0.0098, r1 - 0.012, h1, bv, 0, 8));                                   // the barrel inside (seen through the slots)
  G('metal', tube(0.0068, r1 - 0.006, h1 + 0.014, bv + 0.021, 0, 8));                   // gas tube
  G('metal', blk(h1 - 0.002, h1 + 0.026, bv - 0.013, bv + 0.031, 0.023));               // gas block
  G('metal', tube(0.0085, h1 + 0.026, h1 + 0.036, bv + 0.021, 0, 10, 0.0072));          // gas regulator
  G('dark', blk(h1 + 0.004, h1 + 0.022, bv + 0.031, bv + 0.038, 0.016));                // front sight base
  G('dark', blk(h1 + 0.011, h1 + 0.0145, bv + 0.036, bv + 0.056, 0.0026));              // the post
  if (HQ) G('dark', new THREE.TorusGeometry(0.0125, 0.0022, 6, 18).translate(0, bv + 0.05, -(h1 + 0.0128)));   // and its hood
  else for (const x of [-0.011, 0.011]) G('dark', blk(h1 + 0.008, h1 + 0.018, bv + 0.036, bv + 0.06, 0.003, x));
  // the drum diopter at the back of the receiver, on its block
  G('dark', blk(r0 + 0.022, r0 + 0.062, rt, rt + 0.008, w * 0.6));
  G('dark', place(CYL(0.0115, 0.0115, 0.03, 10), [0, rt + 0.014, -(r0 + 0.042)], [0, 0, Math.PI / 2]));
  // side-folding skeleton stock: steel hinge, polymer frame with the open middle, rubber pad
  G('metal', blk(r0 - 0.018, r0, rb + 0.006, rt - 0.006, w * 0.92));
  G(F, soft([[r0 - 0.018, rt - 0.008], [r0 - 0.23, rt - 0.013], ['q', r0 - 0.252, rt - 0.016, r0 - 0.254, rt - 0.03], [r0 - 0.258, rb - 0.068], [r0 - 0.236, rb - 0.074], [r0 - 0.018, rb + 0.012]], 0.027, 0.3,
    [[[r0 - 0.052, rt - 0.026], [r0 - 0.214, rt - 0.031], [r0 - 0.226, rb - 0.048], [r0 - 0.064, rb + 0.018]]]));
  G('grip', ext([[r0 - 0.256, rt - 0.02], [r0 - 0.268, rt - 0.022], [r0 - 0.272, rb - 0.07], [r0 - 0.259, rb - 0.073]], 0.032, 0.002));
  G('grip', place(CYL(0.0075, 0.0075, 0.02, 10), [w / 2 + 0.03, rt - 0.023, -(r1 - 0.035)], [0, 0, Math.PI / 2]));   // the charging handle's rubber knob
  G('metal', blk(m0 - 0.011, m0 - 0.003, rb - 0.03, rb + 0.002, 0.014));                // magazine catch
  if (HQ) {
    G('body', blk(r0 + 0.03, r1 - 0.14, rt - 0.017, rt - 0.0115, w + 0.003));           // the upper's long pressed ribs
    G('body', blk(r0 + 0.03, r1 - 0.02, rb + 0.017, rb + 0.0215, w + 0.003));
    G('metal', blk(r1 - 0.122, r1 - 0.076, rt - 0.032, rt - 0.019, 0.004, w / 2 + 0.0012));   // the bolt carrier in the port
    for (let k = 0; k < 13; k++) G('dark', blk(r0 + 0.07 + k * 0.012, r0 + 0.077 + k * 0.012, rt, rt + 0.0055, w * 0.62));   // sight rail under the scope
    G('dark', place(CYL(0.0062, 0.0062, 0.005, 12), [-(w / 2 + 0.003), rb + 0.006, -0.004], [0, 0, Math.PI / 2]));   // selector hub and lever (left side)
    G('dark', blk(-0.006, 0.022, rb + 0.004, rb + 0.0085, 0.003, -(w / 2 + 0.0055)));
    for (const [u, v] of [[m0 + 0.05, rb - 0.045], [m0 + 0.082, rb - 0.125]]) G('mag|dark', xpin(u, v, w * 0.72 + 0.011, 0.0042));   // the magazine's coupling studs
    for (const u of [h0 + 0.012, h1 - 0.016]) G('metal', xpin(u, hv + 0.004, w * 1.14 + 0.003, 0.0028));   // handguard pins
    G('metal', xpin(r0 - 0.009, rt - 0.016, w * 0.92 + 0.004, 0.0038)); G('metal', xpin(r0 - 0.009, rb + 0.016, w * 0.92 + 0.004, 0.0038));   // hinge pin ends
    G('metal', place(new THREE.TorusGeometry(0.008, 0.002, 6, 12), [-0.014, bv + 0.004, -(h1 + 0.012)], [0, 0, 0]));   // front sling loop on the gas block
    G('metal', place(new THREE.TorusGeometry(0.008, 0.002, 6, 12), [0, rb - 0.062, -(r0 - 0.24)], [0, Math.PI / 2, 0]));   // rear one on the stock
  }
  return H;
}
R('sg553', sg55x);
R('awp', (G) => rifle(G, { recv: [-0.08, 0.26, -0.035, 0.03], w: 0.055, furn: 'green', hgType: 'slab', hg: [0.26, 0.5], blen: 0.34, br: 0.012, muzzle: 'brake', mag: 'box', stock: 'thumb', scope: [-0.06, 0.2], scopeH: 0.06, rear: false, fsight: false, bv: 0.004 }));
R('ssg08', (G) => rifle(G, { recv: [-0.08, 0.22, -0.03, 0.028], w: 0.045, hgType: 'slab', hg: [0.22, 0.42], blen: 0.3, br: 0.009, muzzle: 'none', mag: 'box', stock: 'thumb', scope: [-0.05, 0.17], rear: false, fsight: false }));
R('g3sg1', (G) => rifle(G, { recv: [-0.12, 0.26, -0.032, 0.032], hgType: 'slab', hg: [0.26, 0.46], blen: 0.24, muzzle: 'bird', mag: 'straight', stock: 'ak', scope: [-0.06, 0.18], rear: false }));
R('scar20', (G) => rifle(G, { recv: [-0.12, 0.26, -0.032, 0.032], rail: true, hgType: 'quad', hg: [0.26, 0.46], blen: 0.24, muzzle: 'brake', mag: 'straight', stock: 'm4', scope: [-0.06, 0.18], rear: false }));
R('m249', (G) => lmg(G, { kind: 'm249', recv: [-0.13, 0.22, -0.035, 0.045], blen: 0.42, muzzle: 'flashhider' }));   // FN M249 SAW
R('negev', (G) => lmg(G, { kind: 'negev', recv: [-0.12, 0.2, -0.033, 0.042], w: 0.058, blen: 0.44, muzzle: 'bird' }));   // IWI Negev
R('nova', (G) => shotgun(G, { recv: [-0.06, 0.19, -0.034, 0.03], w: 0.046, blen: 0.46, rib: true, fore: [0.24, 0.42], foreType: 'ribbed', pump: true, stock: 'nova', guardMat: 'f~dark' }));   // Benelli Nova
R('xm1014', (G) => shotgun(G, { recv: [-0.09, 0.19, -0.034, 0.03], w: 0.046, blen: 0.4, mlen: 0.3, fore: [0.19, 0.4], foreType: 'm4', stock: 'm4', rail: true }));   // Benelli M4 Super 90
R('sawedoff', (G) => shotgun(G, { recv: [-0.06, 0.16, -0.032, 0.03], w: 0.046, furn: 'wood', blen: 0.17, mlen: 0.15, br: 0.0125, fore: [0.18, 0.31], foreType: 'wood', pump: true, stock: 'birdshead', clamp: false }));   // sawn-off pump
R('mag7', (G) => shotgun(G, { recv: [-0.1, 0.16, -0.04, 0.032], w: 0.056, blen: 0.2, br: 0.013, boxMag: true, fore: [0.17, 0.33], foreType: 'slab', pump: true, stock: 'mag7' }));   // Techno Arms MAG-7
// MAC-10: a stamped steel box with the magazine in the grip, a stubby threaded barrel, the cocking knob on top and a
// wire stock collapsed along its sides
R('mac10', (G) => {
  const w = 0.046;
  G('body', ext([[-0.085, -0.03], [0.115, -0.03], [0.115, 0.044], [0.105, 0.052], [-0.075, 0.052], [-0.085, 0.042]], w, 0.003));
  G('dark', blk(-0.075, 0.1, 0.047, 0.054, w * 0.5));                                                         // top channel the cocking knob runs in
  G('metal', place(CYL(0.009, 0.009, 0.012, 14), [0, 0.06, -0.07])); G('dark', blk(0.065, 0.075, 0.064, 0.067, 0.003));   // cocking knob (slotted)
  G('f~dark', soft([[-0.022, -0.028], [0.03, -0.028], [0.028, -0.16], [-0.024, -0.16]], w * 0.86, 0.22));     // grip = magazine well
  G('mag|dark', blk(-0.02, 0.026, -0.19, -0.155, w * 0.7)); G('mag|metal', blk(-0.024, 0.03, -0.198, -0.188, w * 0.78));   // magazine base sticking out
  for (let k = 0; k < 5; k++) G('dark', blk(-0.024, 0.032, -0.05 - k * 0.022, -0.044 - k * 0.022, w * 0.88));  // grip ribs
  G('metal', guard(0.032, 0.095, -0.075, -0.026, 0.012)); G('metal', blk(0.05, 0.057, -0.058, -0.028, 0.006));  // guard + trigger
  G('metal', tube(0.0085, 0.115, 0.17, 0.012, 0, 12)); for (let u = 0.125; u < 0.165; u += 0.008) G('dark', tube(0.0092, u, u + 0.003, 0.012, 0, 12));   // threaded barrel
  G('dark', blk(0.095, 0.108, 0.052, 0.07, 0.006)); for (const x of [-0.008, 0.008]) G('dark', blk(0.094, 0.11, 0.052, 0.066, 0.003, x));   // front post + ears
  G('dark', blk(-0.078, -0.066, 0.052, 0.068, 0.016)); G('metal', place(new THREE.TorusGeometry(0.004, 0.0015, 6, 10), [0, 0.063, 0.072], [0, Math.PI / 2, 0]));   // rear aperture
  for (const x of [-(w / 2 + 0.004), w / 2 + 0.004]) G('metal', tube(0.0035, -0.13, 0.08, -0.004, x, 8));    // collapsed wire stock rods
  G('metal', blk(-0.138, -0.128, -0.04, 0.03, w + 0.016));                                                      // its butt plate
  G('metal', place(new THREE.TorusGeometry(0.007, 0.0018, 6, 10), [0, 0.0, -0.118], [0, Math.PI / 2, 0]));     // sling loop
  for (const u of [-0.05, 0.06]) G('dark', xpin(u, 0.0, w + 0.004, 0.003));
  return { iron: [0.101, 0.07], grip: [0.004, -0.085], fore: null, mount: [-0.01, 0.054], charge: [-0.07, 0.06, 0] };
});
// MP9 / MP7: compact polymer guns with the magazine in the pistol grip and a vertical foregrip that folds down
const pdwGrip = (G, u, v0, len) => { G('f~dark', soft([[u - 0.016, v0], [u + 0.016, v0], [u + 0.012, v0 - len], [u - 0.014, v0 - len]], 0.03, 0.4)); G('dark', xpin(u, v0 - 0.006, 0.034, 0.003)); };
R('mp9', (G) => { const r = rifle(G, { recv: [-0.06, 0.16, -0.025, 0.03], w: 0.042, rail: true, hgType: 'none', hg: [0.16, 0.16], blen: 0.04, muzzle: 'none', mag: 'straight', mag0: -0.045, stock: 'fold', fsight: false, rear: false });
  pdwGrip(G, 0.125, -0.025, 0.075); G('dark', blk(0.1, 0.16, -0.03, -0.02, 0.036));   // folding foregrip on its mount
  G('dark', blk(0.13, 0.14, 0.04, 0.054, 0.012)); G('dark', blk(-0.05, -0.04, 0.04, 0.054, 0.016));   // flip-up sights on the rail
  r.fore = [0.125, -0.07]; r.iron = [0.135, 0.054]; return r; });
R('mp7', (G) => { const r = rifle(G, { recv: [-0.08, 0.18, -0.028, 0.03], w: 0.045, rail: true, hgType: 'slab', hg: [0.18, 0.24], blen: 0.05, muzzle: 'none', mag: 'straight', mag0: -0.045, stock: 'fold', fsight: false, rear: false });
  pdwGrip(G, 0.2, -0.032, 0.07);
  G('dark', blk(0.2, 0.212, 0.042, 0.058, 0.012)); G('dark', blk(-0.07, -0.058, 0.042, 0.058, 0.016));
  for (const x of [-0.026, 0.026]) G('dark', tube(0.004, -0.2, -0.08, 0.0, x, 6)); G('dark', blk(-0.21, -0.195, -0.04, 0.03, 0.06));   // retracted stock rods + butt
  r.fore = [0.2, -0.065]; r.iron = [0.206, 0.058]; return r; });
R('mp5', (G) => rifle(G, { recv: [-0.1, 0.2, -0.028, 0.03], w: 0.045, hgType: 'round', hgR: 0.025, hg: [0.2, 0.32], blen: 0.02, muzzle: 'sil', mag: 'curve', mag0: 0.08, stock: 'm4' }));
R('ump', (G) => { const r = rifle(G, { recv: [-0.1, 0.22, -0.035, 0.035], w: 0.05, rail: true, hgType: 'slab', hg: [0.22, 0.32], blen: 0.05, muzzle: 'none', mag: 'straight', mag0: 0.08, stock: 'skel', fsight: false });
  G('dark', ext([[0.29, 0.035], [0.315, 0.035], [0.31, 0.07], [0.296, 0.07]], 0.02, 0.002)); G('dark', blk(0.3, 0.306, 0.07, 0.082, 0.003));   // hooded front post on the rail
  r.iron = [0.303, 0.08]; return r; });
R('bizon', (G) => { const r = rifle(G, { recv: [-0.1, 0.2, -0.028, 0.03], w: 0.045, top: 'ak', hgType: 'none', hg: [0.2, 0.2], blen: 0.12, muzzle: 'bird', mag: 'none', stock: 'skel' }); G('dark', tube(0.034, 0.05, 0.36, -0.06, 0, 12)); r.fore = [0.28, -0.1]; return r; });
// P90: a bullpup whose rounded body is the stock, with a thumbhole grip, a hand stop below the muzzle, the
// translucent 50-round magazine lying flat along the top and a ring sight over it
R('p90', (G) => {
  const w = 0.058;
  G('body', soft([[-0.25, -0.02], ['q', -0.255, -0.1, -0.2, -0.105], [-0.09, -0.1], ['q', -0.06, -0.1, -0.05, -0.13], [0.04, -0.13], ['q', 0.07, -0.12, 0.08, -0.07],
    [0.13, -0.065], [0.15, -0.115], [0.172, -0.112], [0.165, -0.04], [0.215, -0.02], [0.225, 0.02], [0.16, 0.04], [-0.22, 0.04], ['q', -0.25, 0.035, -0.25, -0.02]], w, 0.38,
    [[[-0.03, -0.1], [0.045, -0.1], [0.06, -0.065], [-0.02, -0.06]]]));                                   // thumbhole
  G('mag|glass', blk(-0.2, 0.13, 0.04, 0.066, w * 0.86)); G('mag|dark', blk(-0.2, 0.13, 0.04, 0.046, w * 0.88));   // magazine: clear polymer over a dark follower
  G('mag|dark', blk(0.1, 0.135, 0.04, 0.07, w * 0.9));                                                    // its catch at the front
  G('dark', blk(-0.06, 0.06, 0.066, 0.078, 0.03)); G('dark', place(new THREE.TorusGeometry(0.018, 0.004, 8, 20), [0, 0.098, -0.02]));   // ring sight
  G('glass', place(CYL(0.016, 0.016, 0.003, 16), [0, 0.098, -0.02], [Math.PI / 2, 0, 0]));
  G('metal', tube(0.0085, 0.215, 0.255, 0.0, 0, 12));
  G('metal', blk(0.025, 0.033, -0.095, -0.07, 0.006));                                                   // trigger in the thumbhole
  G('dark', blk(-0.245, -0.225, -0.1, 0.035, w * 1.02));                                                  // butt pad
  for (const x of [-(w / 2 + 0.002), w / 2 + 0.002]) G('dark', blk(-0.02, 0.0, -0.03, -0.02, 0.004, x));   // ambidextrous charging handles
  if (G.att && G.att.muzzle && G.att.muzzle !== 'standard') muzzle(G, G.att.muzzle, 0.255, 0.0);
  return { iron: [-0.02, 0.098], grip: [-0.04, -0.08], fore: [0.12, -0.075], mount: [0.0, 0.078] };
});
R('glock', (G) => pistol(G, { slide: [-0.08, 0.1] }));
R('usp', (G) => pistol(G, { slide: [-0.08, 0.1], sil: true }));
R('p2000', (G) => pistol(G, { slide: [-0.08, 0.1] }));
R('p250', (G) => pistol(G, { slide: [-0.08, 0.095] }));
R('fiveseven', (G) => pistol(G, { slide: [-0.08, 0.11], sh: 0.036 }));
R('cz75', (G) => pistol(G, { slide: [-0.08, 0.1], mag: 0.03 }));
R('dualies', (G) => pistol(G, { slide: [-0.085, 0.1], frame: 'steel' }));
R('tec9', (G) => { pistol(G, { slide: [-0.09, 0.14], sh: 0.04, w: 0.035, bl: 0.02 }); G('mag|dark', ext([[0.07, -0.01], [0.1, -0.01], [0.105, -0.18], [0.075, -0.18]], 0.03));
  G('dark', tube(0.015, 0.13, 0.215, 0.018, 0, 12)); for (let u = 0.142; u < 0.205; u += 0.013) for (const a of [0, 1.2, -1.2, 2.4, -2.4]) G('metal', place(CYL(0.0034, 0.0034, 0.004, 8), [Math.sin(a) * 0.0145, 0.018 + Math.cos(a) * 0.0145, -u], [Math.cos(a) * 0 + Math.PI / 2 - Math.PI / 2, 0, -a]));   // perforated barrel shroud
  G('metal', tube(0.007, 0.21, 0.225, 0.018, 0, 10));
  return { grip: [-0.06, -0.06], fore: null, mount: [-0.04, 0.04], iron: [0.13, 0.048] }; });
// Desert Eagle: the fixed barrel runs the full length on top of the slide, with its own rail and a big square muzzle
R('deagle', (G) => { const r = pistol(G, { slide: [-0.1, 0.13], sh: 0.045, w: 0.036, frame: 'steel' });
  G('body', ext([[-0.02, 0.04], [0.135, 0.04], [0.135, 0.06], [0.125, 0.066], [-0.005, 0.066], [-0.02, 0.058]], 0.03, 0.002));   // barrel block
  for (let u = -0.01; u < 0.12; u += 0.012) G('dark', blk(u, u + 0.006, 0.066, 0.071, 0.02));             // its rail
  G('dark', place(CYL(0.0065, 0.0065, 0.003, 12), [0, 0.052, -0.1365], [Math.PI / 2, 0, 0]));               // bore
  G('dark', blk(0.135, 0.1365, 0.042, 0.064, 0.026));                                                      // flat muzzle face
  G('dark', blk(0.115, 0.125, 0.071, 0.08, 0.004)); r.iron = [0.12, 0.08]; return r; });
// R8 revolver: a solid frame round a fluted six-shot cylinder, a heavy barrel with a full underlug and top rib, a
// hammer at the back and a round-butt grip raked behind the trigger
R('r8', (G) => {
  const w = 0.034;
  G('body', ext([[-0.06, -0.012], [0.062, -0.012], [0.062, 0.05], [-0.04, 0.05], ['q', -0.06, 0.05, -0.062, 0.03]], w, 0.003, [[[-0.032, -0.006], [0.04, -0.006], [0.04, 0.044], [-0.032, 0.044]]]));   // frame with the cylinder window
  G('steel', tube(0.024, -0.03, 0.038, 0.019, 0, 18));                                                   // cylinder
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; G('dark', blk(-0.024, 0.032, -0.003, 0.003, 0.006).applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0.019, 0).multiply(new THREE.Matrix4().makeRotationZ(a)).multiply(new THREE.Matrix4().makeTranslation(0, 0.023, 0)))); }   // flutes
  G('dark', tube(0.006, 0.038, 0.06, 0.019, 0, 10));                                                     // crane / ejector rod housing
  G('steel', tube(0.0105, 0.06, 0.2, 0.032, 0, 14)); G('steel', blk(0.062, 0.2, 0.008, 0.032, 0.02));      // barrel + full underlug
  G('steel', blk(0.062, 0.2, 0.04, 0.047, 0.012)); for (let u = 0.07; u < 0.19; u += 0.012) G('dark', blk(u, u + 0.004, 0.044, 0.048, 0.013));   // vent rib
  G('dark', place(CYL(0.0045, 0.0045, 0.002, 10), [0, 0.032, -0.2005], [Math.PI / 2, 0, 0]));               // bore
  G('dark', ext([[0.18, 0.046], [0.196, 0.046], [0.196, 0.058], [0.186, 0.058]], 0.004, 0));               // front ramp
  G('dark', blk(-0.05, -0.04, 0.05, 0.058, 0.012));                                                       // rear sight notch
  G('metal', ext([[-0.068, 0.042], [-0.05, 0.036], [-0.046, 0.05], [-0.078, 0.062], [-0.082, 0.056]], 0.01, 0.0015));   // hammer spur
  G('f~wood', soft([[-0.062, -0.006], [-0.02, -0.012], ['q', -0.03, -0.06, -0.05, -0.11], ['q', -0.08, -0.125, -0.1, -0.108], ['q', -0.09, -0.05, -0.072, 0.012]], w * 1.05, 0.42));   // round-butt grip
  G('metal', guard(-0.012, 0.045, -0.055, -0.01, 0.01)); G('metal', blk(0.0, 0.008, -0.04, -0.012, 0.006));
  G('metal', place(CYL(0.0045, 0.0045, w + 0.004, 10), [0, 0.035, 0.04], [0, 0, Math.PI / 2]));          // cylinder release
  return { iron: [0.19, 0.058], grip: [-0.065, -0.06], fore: null, mount: [-0.045, 0.05], charge: [-0.06, 0.05, 0] };
});
R('zeus', (G) => { G('body', ext([[-0.06, -0.02], [0.1, -0.02], [0.12, 0.02], [-0.05, 0.03]], 0.035, 0.006)); G('dark', ext([[-0.05, -0.02], [-0.02, -0.02], [-0.03, -0.1], [-0.07, -0.1]], 0.03)); G('metal', blk(0.1, 0.13, -0.01, 0.015, 0.025)); return { grip: [-0.045, -0.06], fore: null }; });
const DEFAULT_BODY = { sg553: 'metal', ak47: 'metal', galil: 'dark', awp: 'green', aug: 'olive', famas: 'dark', deagle: 'steel', dualies: 'steel', fiveseven: 'dark', zeus: 'yellow', sawedoff: 'metal', p90: 'dark', r8: 'steel', ssg08: 'dark', mag7: 'dark' };

// first-person arms: the human agent's own arm (charbuild.py: glove, bare forearm, rolled sleeve, fingers closed
// round a grip), placed at each hold point; a plain capsule hand until that has loaded (or without it)
let VMH = null;
if (typeof fetch === 'function') fetch('vmhand.json').then((r) => (r.ok ? r.json() : null)).then((d) => {
  if (!d) return;
  const pos = new Float32Array(d.pos), nor = new Float32Array(d.nor), mat = d.mat, idx = d.idx;
  VMH = [0, 1, 2].map((k) => {   // one indexed geometry per material: glove, skin, sleeve
    const tris = []; for (let i = 0; i < idx.length; i += 3) if (mat[idx[i]] === k) tris.push(idx[i], idx[i + 1], idx[i + 2]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(tris);
    return g;
  });
}).catch(() => {});
const _ax = new THREE.Vector3(), _ay = new THREE.Vector3(), _az = new THREE.Vector3(), _am = new THREE.Matrix4();
function vmArm(parts, hand, dir, sleeve, glove, len = 0.55, two = false) {
  const d = new THREE.Vector3(...dir).normalize(), h = new THREE.Vector3(...hand);
  const at = (k) => { const p = h.clone().addScaledVector(d, k); return [p.x, p.y, p.z]; };
  if (VMH) {
    const left = d.x < 0;
    _ax.copy(d);
    _ay.set(left ? 0.9 : -1, left ? 0.6 : 0.25, 0).addScaledVector(_ax, -(left ? 0.9 * d.x + 0.6 * d.y : -d.x + 0.25 * d.y)).normalize();   // the palm: inwards onto the grip, the support hand from below
    _az.crossVectors(_ax, _ay); if (left) _az.negate();   // the left arm is the right one mirrored
    _am.makeBasis(_ax, _ay, _az).setPosition(h);
    VMH.forEach((g0, k) => {
      const g = g0.clone().applyMatrix4(_am);
      if (left) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } g.computeVertexNormals(); }
      parts.push([g, k === 0 ? glove : sleeve]);   // long sleeves to the glove: a bare painted forearm read as a toy's
    });
    parts.push([span(CYL(0.058, 0.066, len, 10), at(0.36), at(0.36 + len)), sleeve]);   // the shirt sleeve on up the arm, out of view
    return;
  }
  parts.push([span(CAP(0.034, 0.05, 8), at(-0.01), at(0.04)), glove]);                    // hand
  parts.push([place(CAP(0.02, 0.06, 6), [h.x, h.y - 0.01, h.z], [0, 0, Math.PI / 2]), glove]);   // fingers wrapped over
  parts.push([span(CYL(0.04, 0.042, 0.05, 10), at(0.05), at(0.1)), glove]);               // cuff
  parts.push([span(CYL(0.047, 0.062, len, 10), at(0.1), at(0.1 + len)), sleeve]);         // sleeve
  parts.push([span(CYL(0.064, 0.064, 0.03, 10), at(0.1 + len * 0.55), at(0.13 + len * 0.55)), shade(sleeve, 0.8)]);  // seam
  void two;
}
const geoCache = new Map();
export function makeGun(id, tex, sleeve = '#3c4e66', glove = '#2a2a2a', hands = true, att = null, more = null) {   // more.full: no hands, but the full-detail model file (the inspect viewer, where the gun fills the screen)
  const w = W_BY_ID[id] || { cat: 'pistol' }, recipe = RECIPE[id] || RECIPE[w.cat === 'pistol' ? 'p250' : w.cat === 'smg' ? 'mp7' : w.cat === 'sniper' ? 'ssg08' : w.cat === 'heavy' ? 'nova' : 'm4a4'];
  const opt = att && att.optic && att.optic !== 'iron' && !w.zoom ? att.optic : null, mz = att && att.muzzle && att.muzzle !== 'standard' && !w.silenced ? att.muzzle : null;
  const ckey = `${id}|${opt || ''}|${mz || ''}|${tex ? 1 : 0}|${HQ ? 1 : 0}`;   // (per quality: a tier change in the settings used to keep the other tier's geometry)
  let cg = geoCache.get(ckey);
  if (!cg) {
    const buckets = {}, G = (k, g) => { if (g) (buckets[k] = buckets[k] || []).push([g, null]); };
    G.att = { muzzle: mz };
    const hold = recipe(G);
    if (opt && hold.mount) { const GO = (k, gg) => G('o~' + k, gg); GO.att = G.att; hold.sight = optic(GO, opt, hold.mount); }   // o~: the attachment optic's own parts (kept on the real gun)
    const geos = {};
    let box = null;
    for (const [k, list] of Object.entries(buckets)) { geos[k] = merge(list); geos[k].computeBoundingBox(); if (k === 'body' || (k === 'slide|body' && !box)) box = geos[k].boundingBox; }
    // the skin wraps the whole gun side-on (u along the barrel, v up): receiver and, when skinned, the furniture too,
    // like a real hydro-dip, with the barrel, bolt and small metal parts left bare
    const painted = Object.keys(geos).filter((k) => k === 'body' || k === 'slide|body' || (tex && (k.startsWith('f~') || k.startsWith('pump|f~'))));
    if (box && geos.body) {
      const u = new THREE.Box3(); for (const k of painted) u.union(geos[k].boundingBox);
      const du = u.max.z - u.min.z || 1, dv = u.max.y - u.min.y || 1;
      for (const k of painted) { const p = geos[k].attributes.position, uv = geos[k].attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (u.max.z - p.getZ(i)) / du, (p.getY(i) - u.min.y) / dv); }
    }
    for (const wk of ['wood', 'f~wood']) if (geos[wk] && !painted.includes(wk)) { const p = geos[wk].attributes.position, uv = geos[wk].attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, -p.getZ(i) * 3, p.getY(i) * 3 + p.getX(i) * 3); }
    let len = 0; for (const g of Object.values(geos)) { g.computeBoundingBox(); len = Math.max(len, -g.boundingBox.min.z); }
    if (hold.iron && !opt && !hold.ownSights) {   // iron sights, R6-style: a raised sight line over the gun, a front post and (long guns) a rear aperture ring
      const fz = -hold.iron[0]; let top = hold.iron[1];
      for (const [k, g] of Object.entries(geos)) { if (k.startsWith('mag|')) continue; const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.012 && p.getZ(i) > fz + 0.03) top = Math.max(top, p.getY(i)); }
      const long = !!hold.fore, line = top + (long ? 0.026 : 0.004), parts = [];
      parts.push([blk(hold.iron[0] - 0.003, hold.iron[0] + 0.003, hold.iron[1] - 0.012, line, 0.003), null]);                       // front post
      if (long) {
        parts.push([blk(hold.iron[0] - 0.006, hold.iron[0] + 0.006, line - 0.012, line - 0.009, 0.026), null]);                       // post wings
        const ur = Math.max(hold.grip[0] - 0.015, hold.iron[0] - 0.24);   // 10-15 cm in front of the eye when aimed in
        parts.push([new THREE.TorusGeometry(0.0075, 0.0022, 6, 16).translate(0, line, -ur), null]);                                 // rear aperture
        let base = -1;   // the stand reaches down to whatever is right under the ring (receiver, rail or dust cover)
        for (const [k, g2] of Object.entries(geos)) { if (k.startsWith('mag|')) continue; const p = g2.attributes.position; for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.014 && Math.abs(p.getZ(i) + ur) < 0.012 && p.getY(i) < line - 0.01) base = Math.max(base, p.getY(i)); }
        if (base < -0.5) base = top - 0.004;
        parts.push([blk(ur - 0.006, ur + 0.006, base - 0.002, line - 0.006, 0.008), null]);                                            // its stand
        parts.push([blk(ur - 0.012, ur + 0.012, base - 0.002, base + 0.004, 0.02), null]);                                             // clamped to the gun
      }
      geos.ironpost = merge(parts); hold.iron = [hold.iron[0], line];
    }
    cg = { geos, hold, len };
    geoCache.set(ckey, cg);
  }
  const g = new THREE.Group(), magGroup = new THREE.Group(), pumpGroup = new THREE.Group(), slideGroup = new THREE.Group(); g.add(magGroup);
  for (const [k0, geo] of Object.entries(cg.geos)) {
    if (k0.startsWith('mag|')) { magGroup.add(new THREE.Mesh(geo, gm(k0.slice(4)))); continue; }
    const k = k0.startsWith('pump|') ? k0.slice(5) : k0.startsWith('slide|') ? k0.slice(6) : k0, furn = k.startsWith('f~');   // pump|: the slide of a pump-action, moved as one piece; slide|: a pistol's slide
    if (k.startsWith('o~')) { const om = new THREE.Mesh(geo, gm(k.slice(2))); om.userData.opticPart = true; g.add(om); continue; }
    (k0 === k ? g : k0.startsWith('slide|') ? slideGroup : pumpGroup).add(new THREE.Mesh(geo, k === 'body' || (furn && tex) ? (tex ? paintMat(tex) : gm(DEFAULT_BODY[id] || 'dark')) : gm(furn ? k.slice(2) : k === 'ironpost' ? 'dark' : k)));
  }
  if (pumpGroup.children.length) g.add(pumpGroup);
  if (slideGroup.children.length) g.add(slideGroup);
  const magBox = new THREE.Box3().setFromObject(magGroup), magPos = magGroup.children.length ? magBox.getCenter(new THREE.Vector3()) : null;
  const grip = new THREE.Vector3(0, cg.hold.grip[1], -cg.hold.grip[0]), fore = cg.hold.fore ? new THREE.Vector3(0, cg.hold.fore[1], -cg.hold.fore[0]) : null;
  let leftArm = null, leftHand = null;
  if (hands) {   // right arm on the grip; the left (support) arm is its own piece so reloads can move it
    const parts = [], lp = [];
    vmArm(parts, [grip.x + 0.005, grip.y + 0.005, grip.z + 0.01], [0.38, -0.5, 0.78], sleeve, glove, 0.6);
    leftHand = fore ? new THREE.Vector3(fore.x - 0.012, fore.y - 0.012, fore.z) : new THREE.Vector3(grip.x - 0.025, grip.y - 0.02, grip.z + 0.015);
    vmArm(lp, leftHand.toArray(), fore ? [-0.55, -0.42, 0.72] : [-0.5, -0.5, 0.7], sleeve, glove, fore ? 0.7 : 0.6);
    g.add(new THREE.Mesh(merge(parts), armMat()));
    leftArm = new THREE.Group(); leftArm.add(new THREE.Mesh(merge(lp), armMat())); g.add(leftArm);
    if (w.shellReload) { const sh = new THREE.Mesh(place(CYL(0.011, 0.011, 0.06, 8), leftHand.toArray(), [Math.PI / 2, 0, 0]), lam('#b8221e')); sh.visible = false; leftArm.add(sh); leftArm.userData.shell = sh; }
  }
  g.add(muzzleFlash(cg.len + (w.silenced ? 0.04 : 0.02), w.cat === 'pistol' ? 0.6 : 1));
  const ch = cg.hold.charge;
  const realId = hands || HQ ? REAL_GUN[id] : null;   // the real model always (skins and attachments ride on it); an attachment optic keeps its own parts on top
  g.userData = { magGroup: magGroup.children.length ? magGroup : null, pump: pumpGroup.children.length ? pumpGroup : null, slide: slideGroup.children.length ? slideGroup : null, magPos, leftArm, leftHand, charge: ch ? new THREE.Vector3(ch[2], ch[1], -ch[0]) : null, flash: g.children[g.children.length - 1], len: cg.len, grip, fore, sight: cg.hold.sight ? new THREE.Vector3(0, cg.hold.sight[1], -cg.hold.sight[0]) : null, optic: opt, iron: !opt && cg.hold.iron ? new THREE.Vector3(0, cg.hold.iron[1], -cg.hold.iron[0]) : null };
  { const bb = new THREE.Box3().setFromObject(g); g.userData.butt = new THREE.Vector3(0, Math.min(bb.max.y - 0.015, grip.y + 0.05), bb.max.z); }   // built gun: the back of the stock
  g.userData.wid = id; sockets(g);
  if (realId) { g.userData.realWant = realId; realGun(g, realId, id, cg, hands, tex, null, !!(more && more.full)); }
  return g;
}
// ---- real gun models (models/, assetbuild.py): the code-built gun stays as the measuring stick (its grip, support hand,
// sights and length are what the hands, aiming and reloads use) and the real model is fitted over it, then the code
// gun is hidden. The model's own moving parts ride the game's existing ones: magazine -> the reload's magazine, slide
// -> the pistol slide, bolt carrier -> a new bolt group that cycles on every shot. Third-person guns use the light,
// merged file. A skin is painted over the model's own finish (its scratches and shading show through).
export const REAL_GUN = { ak47: 'ak_tactical', galil: 'aks', m4a4: 'm4a1', m4a1s: 'ar15', mp5: 'mp5', deagle: 'deagle', xm1014: 'shotgun_m4', nova: 'shotgun_870', awp: 'sniper', ssg08: 'sniper',
  // stage 12: every other gun from its own file (assets.json g_*: moving parts cut out by box, see assetbuild.split_parts)
  glock: 'g_glock', usp: 'g_usp', p2000: 'g_p2000', p250: 'g_p250', fiveseven: 'g_fiveseven', tec9: 'g_tec9', cz75: 'g_cz75', dualies: 'g_dualies', r8: 'g_r8',
  mac10: 'g_mac10', mp9: 'g_mp9', mp7: 'g_mp7', ump: 'g_ump', p90: 'g_p90', bizon: 'g_bizon', mag7: 'g_mag7', sawedoff: 'g_sawedoff', m249: 'g_m249', negev: 'g_negev',
  famas: 'g_famas', aug: 'g_aug', g3sg1: 'g_g3sg1', scar20: 'g_scar20', zeus: 'g_zeus' };
// overall length in metres as modelled (stock as the file has it): the gun is scaled to this, not to the built gun
// (sidearms 1.3x: the first-person arms were sized round the built pistols, and at true size the gloved hands covered
// the slide and its sights when aimed in; long guns are true size)
const REAL_LEN = { g_glock: 0.24, g_usp: 0.25, g_p2000: 0.23, g_p250: 0.26, g_fiveseven: 0.27, g_tec9: 0.38, g_cz75: 0.29, g_dualies: 0.28, g_r8: 0.3,
  g_mac10: 0.3, g_mp9: 0.52, g_mp7: 0.64, g_ump: 0.69, g_p90: 0.5, g_bizon: 0.66, g_mag7: 0.55, g_sawedoff: 0.62, g_m249: 1.04, g_negev: 1.0,
  g_famas: 0.757, g_aug: 0.79, g_g3sg1: 1.02, g_scar20: 1.0, g_zeus: 0.21 };
export const REAL_LEN_OF = (mid) => REAL_LEN[mid] || 0;
// A mesh's connected pieces (triangles that share corners, by position): [[triangle index, ...], ...]. A model that came
// as one mesh still has its magazine, forend or cylinder as a shell of its own; this is how they are found (once per file).
export function meshPieces(geo) {
  const P = geo.attributes.position, ix = geo.index, nt = (ix ? ix.count : P.count) / 3, id = new Map(), vOf = new Int32Array(P.count), par = [];
  for (let i = 0; i < P.count; i++) { const k = Math.round(P.getX(i) * 5e4) + ',' + Math.round(P.getY(i) * 5e4) + ',' + Math.round(P.getZ(i) * 5e4); let j = id.get(k); if (j === undefined) { j = par.length; par.push(j); id.set(k, j); } vOf[i] = j; }
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const V = (t, k) => vOf[ix ? ix.getX(t * 3 + k) : t * 3 + k];
  for (let t = 0; t < nt; t++) { const a = find(V(t, 0)), b = find(V(t, 1)), c = find(V(t, 2)); if (b !== a) par[b] = a; if (find(c) !== a) par[find(c)] = a; }
  const out = new Map(); for (let t = 0; t < nt; t++) { const r = find(V(t, 0)); let l = out.get(r); if (!l) out.set(r, (l = [])); l.push(t); }
  return [...out.values()];
}
export const REAL_NADE = { he: 'frag', smoke: 'g_smoke', flash: 'g_flash', molotov: 'g_molotov', incendiary: 'g_incendiary', decoy: 'g_decoy' };
// names: a moving part the file calls something else (part -> a pattern on its mesh names). cut: a moving part the file
// has only as a shell inside a bigger mesh: every connected piece of the meshes matching `mesh` whose box lies inside
// `box` ([d0, d1, h0, h1] as fractions of the model's own box: d from the butt forward, h from the top down; measured
// with harness guns_comp.mjs) becomes that part. Parts: mag, bolt, slide, pump, cyl (a revolver's cylinder).
const REAL_FIT = { ar15: { dy: -0.004 }, m4a1: { cut: [{ part: 'mag', mesh: '^part_2_', box: [0.42, 0.55, 0.38, 1.01] }] }, ak_tactical: { parts: { '^stock_ak': { k: 0.32, metal: 0, rough: 0.75 }, '^magazine_ak': { k: 0.5, rough: 0.4, tp: 1 }, '^ak body': { rear: 0.3 } } },
  aks: { names: { mag: 'magazine_0$' } }, mp5: { cut: [{ part: 'mag', mesh: 'Reciever', box: [0.59, 0.76, 0.28, 1.01] }] }, deagle: { hideMat: '^Bullet$', names: { mag: '^(Magazine|MagazineBase|BaseInside)_low' } }, shotgun_m4: {},
  shotgun_870: { cut: [{ part: 'pump', box: [0.62, 0.84, 0.2, 0.46] }] }, sniper: {}, g_bizon: { cut: [{ part: 'mag', box: [0.54, 0.94, 0.32, 0.68] }] }, g_p90: { cut: [{ part: 'mag', box: [0.47, 0.76, -0.01, 0.06] }] },
  g_r8: { cut: [{ part: 'cyl', box: [0.39, 0.6, 0.33, 0.55] }] } };   // (and per-model nudges in metres after the automatic fit)
export const realFit = (mid) => REAL_FIT[mid] || null;   // (tests check its patterns against the files)
const cutCache = new Map(), mergeCache = new Map();
export const realStats = new Map();   // per model file: what was cut out and merged (tests and the harness read it)
const subGeo = (geo, tris) => { const g = new THREE.BufferGeometry(), ix = geo.index, out = new (geo.attributes.position.count > 65535 ? Uint32Array : Uint16Array)(tris.length * 3);
  for (const [n, a] of Object.entries(geo.attributes)) g.setAttribute(n, a);   // the same vertex data, another list of triangles: no copy
  for (let i = 0; i < tris.length; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = ix ? ix.getX(tris[i] * 3 + k) : tris[i] * 3 + k;
  g.setIndex(new THREE.BufferAttribute(out, 1)); return g; };
function realParts(src, F, box, tw, mid) {
  if (!tw.names && !tw.cut) return;
  F.updateMatrixWorld(true);
  const made = {}, grp = (k) => { if (!made[k]) { made[k] = new THREE.Group(); made[k].name = k; src.add(made[k]); made[k].updateMatrixWorld(true); } return made[k]; };
  for (const [k, re0] of Object.entries(tw.names || {})) { const re = new RegExp(re0), list = []; src.traverse((o) => { if (o.isMesh && re.test(o.name)) list.push(o); }); for (const o of list) grp(k).attach(o); }
  const inv = new THREE.Matrix4().copy(F.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3(), kz = 1 / (box.max.z - box.min.z), ky = 1 / (box.max.y - box.min.y);
  for (const c of tw.cut || []) {
    const re = new RegExp(c.mesh || '.'), list = []; src.traverse((o) => { if (o.isMesh && re.test(o.name) && !/_piece$/.test(o.name)) list.push(o); });
    for (const o of list) {
      const key = o.geometry.uuid + '|' + c.part + c.box.join(','); let S = cutCache.get(key);
      if (S === undefined) {
        const geo = o.geometry, P = geo.attributes.position, ix = geo.index, sel = [], rest = []; M.multiplyMatrices(inv, o.matrixWorld);
        for (const pc of meshPieces(geo)) { let d0 = 9, d1 = -9, h0 = 9, h1 = -9;
          for (const t of pc) for (let k = 0; k < 3; k++) { v.fromBufferAttribute(P, ix ? ix.getX(t * 3 + k) : t * 3 + k).applyMatrix4(M); const d = (box.max.z - v.z) * kz, h = (box.max.y - v.y) * ky; d0 = Math.min(d0, d); d1 = Math.max(d1, d); h0 = Math.min(h0, h); h1 = Math.max(h1, h); }
          const into = d0 >= c.box[0] && d1 <= c.box[1] && h0 >= c.box[2] && h1 <= c.box[3]; for (const t of pc) (into ? sel : rest).push(t); }
        S = sel.length && rest.length ? { part: subGeo(geo, sel), keep: subGeo(geo, rest), n: sel.length } : null; cutCache.set(key, S);
        const st = realStats.get(mid) || {}; st[c.part] = (st[c.part] || 0) + (S ? S.n : 0); realStats.set(mid, st);
      }
      if (!S) continue;
      const pm = new THREE.Mesh(S.part, o.material); pm.name = c.part + '_piece'; o.parent.add(pm); pm.position.copy(o.position); pm.quaternion.copy(o.quaternion); pm.scale.copy(o.scale); pm.updateMatrixWorld(true);
      o.geometry = S.keep; grp(c.part).attach(pm);
    }
  }
}
// What is left of the model once its moving parts are in the game's groups never moves: meshes that share a material
// become one mesh (one draw call), in the model root's space. The G3 came as 86 meshes, the M4 as 32. Built once per file.
function realMerge(src, mid, tierKey, keepRe) {
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert(), M = new THREE.Matrix4(), by = new Map();
  src.traverse((o) => { if (!o.isMesh || o === src || o.isSkinnedMesh || !o.visible || (keepRe && keepRe.test(o.name)) || o.geometry.groups.length || o.geometry.morphAttributes.position) return;
    for (let p = o.parent; p && p !== src; p = p.parent) if (!p.visible) return;
    const A = o.geometry.attributes, sig = Object.keys(A).sort().map((n) => n + A[n].itemSize + A[n].array.constructor.name[0] + (A[n].normalized ? 'n' : '') + (A[n].isInterleavedBufferAttribute ? 'I' : '')).join(',');
    if (/I/.test(sig)) return; const k = o.material.uuid + '|' + sig; (by.get(k) || by.set(k, []).get(k)).push(o); });
  let saved = 0;
  for (const [k, list] of by) {
    if (list.length < 2) continue;
    const ck = mid + '|' + tierKey + '|' + k + '|' + list.length; let geo = mergeCache.get(ck);
    if (!geo) {
      let nv = 0, ni = 0; for (const o of list) { nv += o.geometry.attributes.position.count; ni += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count; }
      geo = new THREE.BufferGeometry(); const A0 = list[0].geometry.attributes, out = {}, index = new (nv > 65535 ? Uint32Array : Uint16Array)(ni);
      for (const n of Object.keys(A0)) out[n] = new A0[n].array.constructor(nv * A0[n].itemSize);
      let vo = 0, io = 0;
      for (const o of list) {
        const g = o.geometry.clone(); M.multiplyMatrices(inv, o.matrixWorld); g.applyMatrix4(M); const flip = M.determinant() < 0, n = g.attributes.position.count, ix = g.index;
        for (const nm of Object.keys(A0)) out[nm].set(g.attributes[nm].array.subarray(0, n * A0[nm].itemSize), vo * A0[nm].itemSize);
        const cnt = ix ? ix.count : n; for (let i = 0; i < cnt; i += 3) { const a = ix ? ix.getX(i) : i, b = ix ? ix.getX(i + 1) : i + 1, c = ix ? ix.getX(i + 2) : i + 2; index[io++] = vo + a; index[io++] = vo + (flip ? c : b); index[io++] = vo + (flip ? b : c); }
        vo += n; g.dispose();
      }
      for (const n of Object.keys(A0)) geo.setAttribute(n, new THREE.BufferAttribute(out[n], A0[n].itemSize, A0[n].normalized));
      geo.setIndex(new THREE.BufferAttribute(index, 1)); geo.computeBoundingBox(); geo.computeBoundingSphere(); mergeCache.set(ck, geo);
    }
    const m = new THREE.Mesh(geo, list[0].material); m.name = 'static'; m.castShadow = list[0].castShadow; m.frustumCulled = list[0].frustumCulled; m.renderOrder = list[0].renderOrder; src.add(m);
    for (const o of list) o.parent.remove(o); saved += list.length - 1;
  }
  const st = realStats.get(mid) || {}; st['merged_' + tierKey] = saved; realStats.set(mid, st);
}
const realCache = new Map();
export function forgetRealGuns() { realCache.clear(); realLoaded.clear(); hiIn.clear(); }   // (tests: a file that could not be read earlier is asked for again)
export function releaseRealGuns() { for (const p of realCache.values()) p.then((R) => R && R.m && R.m.scene.traverse((o) => { if (o.material) for (const k of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap']) if (o.material[k]) o.material[k].dispose(); })); }
// (the files' materials take the map's light like every other body: baked shade, players' shadows, the ground's sky light. The
// gun in your own hands is drawn with that switched off: game.js drawVm; pictures: thumbs.js studioRender)
export function realGunFile(mid, tier) {
  const k = mid + texTierKey(tier);
  if (!realCache.has(k)) realCache.set(k, modelManifest().then((man) => (man[mid] ? loadGLB(modelFile(man[mid], tier)).then((m) => { if (tier === 'hi') hiIn.add(mid); return { m, auto: man[mid].auto, anchors: man[mid].anchors, hands: man[mid].hands, sights: man[mid].sights }; }) : null)).catch(() => null));
  return realCache.get(k);
}
// a still picture of a gun (inventory, case contents) waits for the real model, so the thumbnail is the same gun as in
// the hand with only the paint changed (it used to be drawn from the stand-in built gun before the file arrived)
const realLoaded = new Set();
export function realReady(id) {
  const mid = HQ ? REAL_GUN[id] : null; if (!mid) return true;
  if (realLoaded.has(mid)) return true;
  realGunFile(mid, 'lo').then(() => realLoaded.add(mid)); return false;
}
// The far level of a gun someone else holds: models/<id>_far.bin (tools/guns/farpoly.mjs), one mesh with the colour baked into its
// points, in the light file's own space. With 10 players the guns in their hands were 29-39 draw calls and 69-86k triangles a frame
// on the Xbox setting (picture rig, Fort Brisket), the M4's light file alone 17k triangles in 4 draws, for a gun 30 pixels long at 20 m.
const farGeoCache = new Map(), farMats = new Map(), _lv1 = new THREE.Vector3(), _lv2 = new THREE.Vector3(), TAN37 = Math.tan(37 * Math.PI / 180);
function farGunGeo(mid) {
  if (!farGeoCache.has(mid)) farGeoCache.set(mid, modelManifest().then((man) => { const f = man[mid] && man[mid].files && man[mid].files.far; return f ? fetch(f).then((r) => (r.ok ? r.arrayBuffer() : null)) : null; }).then((b) => {
    if (!b || b.byteLength < 24) return null; const dv = new DataView(b); if (dv.getUint32(0, true) !== 0x52414647 || dv.getUint32(4, true) !== 2) return null;   // 'GFAR', version 2
    const np = dv.getUint32(8, true), ni = dv.getUint32(12, true), pad = (x) => (x + 3) & ~3; let o = 24;
    const pos = new Float32Array(b.slice(o, o + np * 12)); o += np * 12; const nrm = new Int8Array(b, o, np * 3); o = pad(o + np * 3); const col8 = new Uint8Array(b, o, np * 4); o += np * 4; const mr8 = new Uint8Array(b, o, np * 4), mr = new Uint8Array(np * 2); for (let i = 0; i < np; i++) { mr[i * 2] = mr8[i * 4]; mr[i * 2 + 1] = mr8[i * 4 + 1]; } o += np * 4;   // (each point's roughness and metal from the light file's own maps)
    const col = new Float32Array(np * 3); for (let i = 0; i < np; i++) for (let k = 0; k < 3; k++) { const c = col8[i * 4 + k] / 255; col[i * 3 + k] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }   // (stored sRGB in 8 bits; three wants linear vertex colours)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nrm), 3, true)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('fmr', new THREE.BufferAttribute(mr, 2, true));
    g.setIndex(new THREE.BufferAttribute(np > 65535 ? new Uint32Array(b.slice(o, o + ni * 4)) : new Uint16Array(b.slice(o, o + ni * 2)), 1)); g.computeBoundingSphere(); g.userData.rm = [dv.getFloat32(16, true), dv.getFloat32(20, true)]; return g; }).catch(() => null));
  return farGeoCache.get(mid);
}
function farMat() {   // one material (one program) for every far gun: colour, roughness and metal per point
  let m = farMats.get(0); if (m) return m; const G = TP_GUN;
  m = litPatch(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1, envMapIntensity: G[1] }), 'dyn'); const lit = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => { lit(sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 fmr; varying vec2 vFmr;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvFmr = fmr;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFmr;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFmr.y;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFmr.x;'); };   // (farpoly.mjs baked realMat's limits in: the factor limited, times the map, as the light model draws it
  m.customProgramCacheKey = () => key + '|gunFar'; farMats.set(0, m); return m;
}
// the light model and the far one under a LOD that picks by the gun's size on screen (distance scaled by the camera's field of view, so a
// scoped view keeps the near one); the sun's shadow camera (orthographic) always draws the far one. Only for guns in others' hands.
export function farUpdate(cam) {   // (tests call it on a LOD of their own: the far level through a scope)
  const L = this.levels; if (L.length < 2) return; let far = true;
  if (cam.isPerspectiveCamera) { _lv1.setFromMatrixPosition(cam.matrixWorld); _lv2.setFromMatrixPosition(this.matrixWorld); const d = _lv1.distanceTo(_lv2) * Math.tan(cam.fov * Math.PI / 360) / TAN37; far = GUN_FAR > 0 && d > GUN_FAR * (this._currentLevel ? 0.92 : 1.08); }   // (a band either side, so a gun at the line does not flicker)
  L[0].object.visible = !far; L[1].object.visible = far; this._currentLevel = far ? 1 : 0;
}
function farLevel(src, FG) {
  const inner = src.parent; if (!inner) return null; let lay = 0; src.traverse((o) => { if (o.isMesh && !lay) lay = o.layers.mask; });
  const lod = new THREE.LOD(); lod.name = 'gunLOD'; inner.add(lod); lod.addLevel(src, 0);
  const m = new THREE.Mesh(FG, farMat()); m.name = 'gunFar'; m.position.copy(src.position); m.quaternion.copy(src.quaternion); m.scale.copy(src.scale); m.castShadow = true; if (lay) { m.layers.mask = lay; lod.layers.mask |= lay; }
  lod.addLevel(m, 1); lod.update = farUpdate; return m;
}
function realGun(g, mid, id, cg, hands, tex, cbox = null, full = false) {
  const wantFar = !hands && !full && GUN_FAR > 0, fpLo = hands && fpFileTier(mid) === 'lo';   // fpLo: a phone's first-person gun from the light file (setFpLightFirst)
  const ft = (hands || full) && HQ && !fpLo ? 'hi' : 'lo', ownSights = ft === 'lo' && FP_FULL_ONLY.has(mid);   // ft: the file this build is from; ownSights: a light file of another shape measures its own sights
  Promise.all([realGunFile(mid, ft), wantFar ? farGunGeo(mid) : null]).then(([R, FG]) => {
    if (!R || !R.auto) return;
    const src = R.m.scene.clone(true), { g: F, box } = canonGun(src, R.auto), cb = cbox ? cbox.clone() : new THREE.Box3();
    if (!cbox) for (const [k, geo] of Object.entries(cg.geos)) if (k !== 'ironpost' && !k.startsWith('o~')) { geo.computeBoundingBox(); cb.union(geo.boundingBox); }
    const s = (REAL_LEN[mid] || cb.max.z - cb.min.z) / Math.max(1e-6, box.max.z - box.min.z), tw = REAL_FIT[mid] || {};   // stage-12 guns at their real length (a built gun's length can include a suppressor the file has not got)
    F.scale.setScalar(s * (tw.k || 1));
    F.position.set(-(box.max.x + box.min.x) / 2 * s + (tw.dx || 0), cb.max.y - box.max.y * s + (tw.dy || 0), cb.max.z - box.max.z * s + (tw.dz || 0));
    const ud = g.userData, keep = new Set([ud.flash, ud.leftArm, ud.led]);
    const hide = (o) => o.traverse((c) => { if (c.isMesh && c.material !== armMatC && !keep.has(c) && c !== ud.flash && !c.userData.opticPart) c.visible = false; });
    for (const c of g.children) if (!keep.has(c)) hide(c);
    if (ud.leftArm && ud.leftArm.userData.shell) ud.leftArm.userData.shell.visible = false;
    src.traverse((o) => { if (o.isMesh) { o.castShadow = !hands; o.frustumCulled = !hands; } });   // a gun in a third-person hand is culled with its own bounds (it was drawn every frame wherever its holder stood, into the shadow map too); the first-person one never
    if (tw.hideMat) { const re = new RegExp(tw.hideMat); src.traverse((o) => { if (o.isMesh && re.test(o.material.name || '')) o.visible = false; }); }   // a display piece that came with the file: the Deagle's loose cartridge hung in the air under the barrel
    // per-part fixes (REAL_FIT parts): the AK's butt pad is mapped onto a pale, fully metallic patch of the atlas and read
    // as a white block; it is black rubber. The AK's bakelite magazine (tp: others' hands only; the first-person gun keeps the file's
    // own glossy values, lit apart) is painted orange in the file and with the third-person roughness floor read as a flat red
    // block in sun at every distance: half the colour and its own gloss (0.4), so it is dark bakelite with a highlight, as close up
    src.traverse((o) => { if (o.isMesh) o.material = realMat(o.material, hands); });
    for (const [re, f] of Object.entries(tw.parts || {})) src.traverse((o) => { if (o.isMesh && new RegExp(re).test(o.name) && f.rear && !o.geometry.userData.rear) {
      // the AK's receiver end (rear trunnion and dust cover lip) is painted pale grey in the file: the faces at the back of
      // the receiver that look back down the gun take the receiver's own dark steel (a vertex tint, once per shared mesh)
      F.updateMatrixWorld(true); const ge = o.geometry, P = ge.attributes.position, N = ge.attributes.normal, M = new THREE.Matrix4().copy(F.matrixWorld).invert().multiply(o.matrixWorld), nm = new THREE.Matrix3().getNormalMatrix(M);
      const v = new THREE.Vector3(), zs = []; for (let i = 0; i < P.count; i++) zs.push(v.fromBufferAttribute(P, i).applyMatrix4(M).z);
      const z1 = Math.max(...zs), z0 = Math.min(...zs), cut = z1 - (z1 - z0) * 0.12, col = new Float32Array(P.count * 3).fill(1);
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); if (zs[i] > cut && v.z > 0.35) col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = f.rear; }
      ge.setAttribute('color', new THREE.BufferAttribute(col, 3)); ge.userData.rear = true; } });
    for (const [re, f] of Object.entries(tw.parts || {})) src.traverse((o) => { if (o.isMesh && new RegExp(re).test(o.name) && f.rear && !o.material.vertexColors) { const m = o.material.clone(); m.vertexColors = true; m.onBeforeCompile = o.material.onBeforeCompile; m.customProgramCacheKey = o.material.customProgramCacheKey; o.material = m; }   // (its own copy: the file's one material is shared by every mesh, and vertex colours on it turned every other part, the magazine too, black, having no colour attribute)
      if (o.isMesh && new RegExp(re).test(o.name) && !f.rear && !(f.tp && hands)) { const m = o.material.clone(); m.color.multiplyScalar(f.k ?? 1); if (f.metal !== undefined) { m.metalness = f.metal; m.metalnessMap = null; } if (f.rough !== undefined) { m.roughness = f.rough; m.roughnessMap = null; } m.onBeforeCompile = o.material.onBeforeCompile; m.customProgramCacheKey = o.material.customProgramCacheKey; o.material = m; } });
    g.add(F); g.updateMatrixWorld(true);
    if (cg) realAnchors(g, F, mid, cg, R.anchors, R.hands);
    if (cg) { realSights(g, F, ownSights ? mid + '|lo' : mid, ownSights ? null : R.sights); sockets(g); }   // aim down the real model's own sights   // the hands go where THIS model's pistol grip and handguard are (fparms.js, the soldiers' IK)
    if (hands) {
      realParts(src, F, box, tw, mid); g.updateMatrixWorld(true);   // parts the file names its own way, or has only as a shell inside a bigger mesh
      const P = gunParts(src), cyl = src.getObjectByName('cyl');
      if (cyl) {   // a revolver's cylinder: on a crane hinged under its left side, so it swings out to the left (rotation.z) for the reload
        const bb = new THREE.Box3().setFromObject(cyl), piv = new THREE.Group(); g.worldToLocal(bb.min); g.worldToLocal(bb.max);
        piv.position.set(Math.min(bb.min.x, bb.max.x) + Math.abs(bb.max.x - bb.min.x) * 0.3, Math.min(bb.min.y, bb.max.y) - 0.002, (bb.min.z + bb.max.z) / 2); g.add(piv); g.updateMatrixWorld(true); piv.attach(cyl); ud.cyl = piv;
        if (!ud.magGroup && ud.leftArm) { ud.magGroup = new THREE.Group(); g.add(ud.magGroup); ud.magPos = piv.position.clone().add(new THREE.Vector3(-0.02, 0.015, 0)); } }   // (an empty stand-in for the magazine, at the open cylinder: the reload's hand path and timing run off it, so the speed-loader hand goes to the cylinder)
      // no magazine to be had from the model (it is one shell, the magazine inside the grip): the built magazine stands in,
      // drawn only while it is out of the gun (game.js reloadPose)
      if (!P.mag && ud.magGroup && !ud.cyl && !(W_BY_ID[id] || {}).shellReload && (W_BY_ID[id] || {}).reload) { ud.magGroup.traverse((c) => { if (c.isMesh) c.visible = true; }); ud.magGroup.visible = false; ud.magGhost = true; }
      if (P.mag && !ud.magGroup && ud.leftArm) { const mgp = new THREE.Group(), bb = new THREE.Box3().setFromObject(P.mag); g.add(mgp); g.updateMatrixWorld(true); ud.magGroup = mgp; ud.magPos = g.worldToLocal(bb.getCenter(new THREE.Vector3())); }   // the built stand-in had no magazine of its own (a drum, a top-mounted box): the model's is the one the reload moves
      if (P.mag && ud.magGroup) ud.magGroup.attach(P.mag);
      if (P.slide && ud.slide) ud.slide.attach(P.slide);
      if (P.pump && ud.pump) ud.pump.attach(P.pump);
      if (P.bolt || P.boltback) { const bg = new THREE.Group(); g.add(bg); g.updateMatrixWorld(true); if (P.bolt) bg.attach(P.bolt); if (P.boltback) bg.attach(P.boltback); ud.bolt = bg; ud.boltTravel = mid === 'sniper' ? 0.09 : mid === 'ak_tactical' || mid === 'aks' ? 0.1 : 0.07; }
      const hk = fpLo ? 'fplo:' : 'hi:';   // (the merged geometry is cached by these keys: the light file's parts apart from the full one's)
      g.updateMatrixWorld(true); for (const k of ['mag', 'slide', 'pump', 'bolt', 'boltback']) if (P[k]) realMerge(P[k], mid, hk + k, null);   // a part of many meshes (a belt of loose rounds) moves as one
      if (cyl) realMerge(ud.cyl, mid, hk + 'cyl', null);
    }
    realMerge(src, mid, fpLo ? 'fplo' : hands && HQ ? 'hi' : full && HQ ? 'hi-full' : 'lo', tw.parts ? new RegExp(Object.keys(tw.parts).join('|')) : null);   // what is left never moves: one mesh per material
    g.updateMatrixWorld(true);
    const farM = FG ? farLevel(src, FG) : null; if (farM) g.updateMatrixWorld(true);   // (the merged meshes are new: the paint below is placed by where each mesh sits in the gun)
    if (tex) {   // a skin: painted side-on along the gun (u along the barrel, v up), over the model's own finish
      const du = cb.max.z - cb.min.z || 1, dv = cb.max.y - cb.min.y || 1, inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
      const paint = (o) => {
        if (!o.isMesh || isBuiltArm(o) || !o.visible) return;
        const base = o.material, m = base.clone(), M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), wornU = base.userData.wear ? wearUniforms(0.3 + 1.1 * (tex.userData.float ?? 0.15), 1) : null;   // the item's own wear value: Factory New barely marked, Battle-Scarred chipped to the steel
        m.onBeforeCompile = (sh, rr) => {
          if (base.onBeforeCompile) base.onBeforeCompile.call(m, sh, rr); if (wornU) Object.assign(sh.uniforms, wornU);   // the model material's own passes first (first-person clamp, wear): paint chips where the edges wear
          Object.assign(sh.uniforms, { skinMap: { value: tex }, skinM: { value: M }, skinB: { value: new THREE.Vector4(cb.max.z, du, cb.min.y, dv) } });
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 skinM; varying vec3 vGunP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGunP = (skinM * vec4(position, 1.0)).xyz;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D skinMap; uniform vec4 skinB; varying vec3 vGunP;')
            .replace('#include <map_fragment>', '#include <map_fragment>\n\t{ vec4 sk = texture2D(skinMap, vec2((skinB.x - vGunP.z) / skinB.y, (vGunP.y - skinB.z) / skinB.w)); float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = sk.rgb * mix(0.55, 1.35, smoothstep(0.0, 0.5, l)); }');
        };
        const gk = tex.userData.glow; if (gk) {   // a Mythic finish: its veins glow in the same side-on paint as the colour (the real models dropped the glow: only the built guns' material carried it)
          glowify(m, gk, 0.7); const pc = m.onBeforeCompile; m.onBeforeCompile = (sh, rr) => { pc(sh, rr); sh.uniforms.skinGO = { value: gk.offset };
            sh.fragmentShader = sh.fragmentShader.replace('uniform sampler2D skinMap;', 'uniform sampler2D skinMap; uniform vec2 skinGO;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= texture2D(emissiveMap, vec2((skinB.x - vGunP.z) / skinB.y, (vGunP.y - skinB.z) / skinB.w) * 2.0 + skinGO).rgb;'); }; }
        m.customProgramCacheKey = () => 'realgun-skin' + (gk ? 'g' : '') + (base.customProgramCacheKey ? base.customProgramCacheKey() : '');
        o.material = m;
      };
      src.traverse(paint); if (farM) paint(farM); if (hands) for (const part of [ud.slide, ud.pump]) if (part) part.traverse(paint);   // the slide and the forend are painted with the gun (they were left bare steel in first person); magazine, bolt and cylinder stay bare
    }
    ud.real = mid;
    if (fpLo) { ud.fpLight = mid; realGunFile(mid, 'hi').then((R2) => { if (R2) ud.fpFull = true; }); }   // the full file asked for once the light gun is up (not beside it: they would share the line); game.js swaps when idle
  });
}
// Where the real model's pistol grip and handguard are, measured from its own vertices once per model (the built gun's
// grip was where the hands went; on the real AK that was 8 cm behind and above its grip). In the gun's space, 1 cm
// slices along the barrel: the lowest point of each slice. Parts hanging below the receiver line (magazine, pistol grip,
// stock) stand out; the grip is the one nearest the built gun's grip (the magazine's own meshes left out). The anchor is
// the middle of the grip 4 cm under the receiver; the handguard anchor sits on its underside where the built one was.
const anchorCache = new Map(), _av = new THREE.Vector3();
export const anchorInfo = new Map();   // what the fit found, per model (tests read it)
export const anchorDump = () => { const o = {}; for (const [k, A] of anchorCache) if (A) o[k] = { grip: A.grip.toArray(), butt: A.butt ? A.butt.toArray() : null, fore: A.fore ? A.fore.toArray() : null, foreBack: A.foreBack, foreR: A.foreR, foreY: A.foreY, foreAll: A.foreAll, prof: A.prof }; return o; };   // (tools/guns/anchors.mjs writes these into the manifest)
function realAnchors(g, F, mid, cg, stored = null, hands = null) {
  const ud = g.userData, gk = (cg.hold.grip || []).join(','), key = mid + '|' + gk; let A = anchorCache.get(key);
  // the grip and the place for the other hand as tools/guns/holds.mjs found them on the full file's side view (manifest hands, by weapon): the search below put a third of the grips off the part
  const hd = hands && ud.wid && hands[ud.wid] && !globalThis.__NO_STORED_HANDS ? hands[ud.wid] : null;
  // measured once from the full file and kept in the manifest (models/manifest.json anchors, by the built gun's grip): the light file a soldier carries has other
  // corners, and measured from those its grip came out up to 8 cm off the full file's (AWP, M249); which of the two was measured first then decided where both sets of hands went
  if (A === undefined && stored && stored[gk] && !globalThis.__NO_STORED_ANCHORS) { const q = stored[gk], V3 = (a) => (a ? new THREE.Vector3(a[0], a[1], a[2]) : undefined); A = { grip: V3(q.grip) }; if (q.butt) A.butt = V3(q.butt); if (q.fore) A.fore = V3(q.fore); if (q.foreBack != null) A.foreBack = q.foreBack; if (q.foreR != null) A.foreR = q.foreR; if (q.foreY != null) A.foreY = q.foreY; if (q.foreAll) A.foreAll = 1; if (q.prof) { const nums = (t) => (typeof t === 'string' ? t.split(',').map((x) => (x === '' ? null : +x)) : t); A.prof = { z: q.prof.z, u: nums(q.prof.u), t: nums(q.prof.t), l: nums(q.prof.l), r: nums(q.prof.r) }; } anchorCache.set(key, A); }   // (the section's rows are kept as text: a number a line would treble the file)
  if (A === undefined) {
    A = null;
    try {
      const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), v = new THREE.Vector3(), M = new THREE.Matrix4(), pts = [];
      const magLo = [], ptsE = [];   // (the magazine's own meshes: left out of the search for the grip, but a hand sliding back along the handguard must stop short of them)
      F.traverse((o) => { if (!o.isMesh) return; if (/mag|clip/i.test(o.name || '')) { M.multiplyMatrices(inv, o.matrixWorld); const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); magLo.push(v.z, v.y); } } if (/mag|clip|bullet|round|scope|optic|sight|sling|strap/i.test(o.name || '')) return; M.multiplyMatrices(inv, o.matrixWorld); const P = o.geometry.attributes.position, step = Math.max(1, Math.floor(P.count / 6000));
        for (let i = 0; i < P.count; i += step) { v.fromBufferAttribute(P, i).applyMatrix4(M); pts.push(v.x, v.y, v.z); }
        // the handguard is measured on the surface itself (ptsE: the corners and every 8 mm along each edge: a slice's lowest point lies on an edge). A light file has
        // long flat faces with no corner in most slices: from corners alone the light AK's handguard underside came out 6 cm high, above the gun, and the hand went on top
        const ix = o.geometry.index, nt = (ix ? ix.count : P.count) / 3; for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const i0 = ix ? ix.getX(t * 3 + k) : t * 3 + k, i1 = ix ? ix.getX(t * 3 + (k + 1) % 3) : t * 3 + (k + 1) % 3; if (i0 > i1) continue;
          v.fromBufferAttribute(P, i0).applyMatrix4(M); _av.fromBufferAttribute(P, i1).applyMatrix4(M); ptsE.push(v.x, v.y, v.z); const m = Math.min(40, Math.floor(v.distanceTo(_av) / 0.008)); for (let q = 1; q <= m; q++) { const f = q / (m + 1); ptsE.push(v.x + (_av.x - v.x) * f, v.y + (_av.y - v.y) * f, v.z + (_av.z - v.z) * f); } } });
      let z0 = Infinity, z1 = -Infinity; for (let i = 2; i < pts.length; i += 3) { z0 = Math.min(z0, pts[i]); z1 = Math.max(z1, pts[i]); }
      const n = Math.max(1, Math.ceil((z1 - z0) / 0.01)), lo = new Float32Array(n).fill(Infinity);
      for (let i = 0; i < pts.length; i += 3) { const b = Math.min(n - 1, Math.floor((pts[i + 2] - z0) / 0.01)); if (Math.abs(pts[i]) < 0.04) lo[b] = Math.min(lo[b], pts[i + 1]); }
      const loE = new Float32Array(n).fill(Infinity); for (let i = 0; i < ptsE.length; i += 3) { const b = Math.max(0, Math.min(n - 1, Math.floor((ptsE[i + 2] - z0) / 0.01))); if (Math.abs(ptsE[i]) < 0.04) loE[b] = Math.min(loE[b], ptsE[i + 1]); }
      const fin = [...lo].filter(isFinite).sort((a, b) => a - b), yR = fin[Math.floor(fin.length * 0.7)];   // the receiver / handguard line: most slices end there
      // the pistol grip: the rearmost low point (a local minimum of the slices' bottoms, 4.5 cm or more under the
      // receiver line) from 8 cm in front of the built grip to 18 cm behind it, not in the stock's last 12 cm. (The
      // magazine sits in front of it and the stock behind: both are other minima.)
      const gz = ud.grip.z, runs = [], mins = [];
      // (second try, anywhere along the gun: a file with its stock unfolded where the built gun's is folded has its grip far in front of the built one: the MP9's and the
      // MP7's hands closed on air 20 cm behind the gun. There the magazine is in the grip or in front of it, so the rearmost low point is still the grip.)
      let wideHit = false;
      for (const wide of z1 - z0 > 0.45 ? [0, 1] : [0]) { if (mins.length) break; wideHit = !!wide;   // (long guns only: a pistol's grip is its rear end, which the search leaves out as the stock)
      for (let b = 2; b < n - 2; b++) { const z = z0 + (b + 0.5) * 0.01; if (!(lo[b] < yR - 0.045) || (!wide && (z < gz - 0.08 || z > gz + 0.18)) || z > z1 - 0.12) continue;
        let isMin = true; for (let d = -3; d <= 3; d++) if (d && b + d >= 0 && b + d < n && lo[b + d] < lo[b] - 1e-4) isMin = false; if (isMin) mins.push(b); } }
      const best = mins.length ? { q: { a: mins[mins.length - 1], b: mins[mins.length - 1] } } : null;
      if (best) { // the grip's middle 4 cm under the receiver line: the mean of its points at that height, just in front of its lowest point (the rake)
        let sz = 0, sx = 0, k = 0; const yA = yR - 0.04, zb0 = z0 + (best.q.a + 0.5) * 0.01, za = zb0 - 0.06, zb = zb0 + 0.025;
        for (let i = 0; i < pts.length; i += 3) if (Math.abs(pts[i + 1] - yA) < 0.012 && pts[i + 2] > za && pts[i + 2] < zb && Math.abs(pts[i]) < 0.04) { sz += pts[i + 2]; sx += pts[i]; k++; }
        A = { grip: k > 3 ? new THREE.Vector3(sx / k, yA, sz / k) : new THREE.Vector3(0, yA, zb0 - 0.02) };
      }
      if (hd) A = { grip: new THREE.Vector3(0, hd.mid[0], hd.mid[1]) };
      anchorInfo.set(key, { n, yR, gz, z0, z1, pts: pts.length / 3, mins: mins.map((b) => [+(z0 + (b + 0.5) * 0.01).toFixed(3), +lo[b].toFixed(3)]), grip: A && A.grip ? A.grip.toArray().map((x) => +x.toFixed(3)) : null });   // (foreBack, foreR are added below)
      if (A) { let sy = 0, k = 0; for (let i = 0; i < pts.length; i += 3) if (pts[i + 2] > z1 - 0.02 && Math.abs(pts[i]) < 0.04) { sy += pts[i + 1]; k++; } if (k > 3) A.butt = new THREE.Vector3(0, sy / k, z1 - 0.005); }   // the butt plate: the middle of the rearmost 2 cm
      if (A && ud.fore && wideHit && mins.length) { A.fore = new THREE.Vector3(ud.fore.x, ud.fore.y + (A.grip.y - ud.grip.y), ud.fore.z + (A.grip.z - gz)); A.foreAll = 1; }   // (the built gun's own distance from grip to foregrip, carried to where the file's grip is)
      else if (A && ud.fore) { const b = Math.floor((ud.fore.z - z0) / 0.01); let m = Infinity; for (let d = -3; d <= 3; d++) if (b + d >= 0 && b + d < n) m = Math.min(m, lo[b + d]); if (isFinite(m) && m > yR - 0.06) A.fore = new THREE.Vector3(ud.fore.x, m, ud.fore.z); }
      if (hd && A && ud.fore) { const q = hd.fore || hd.vfore; if (q) { A.fore = new THREE.Vector3(0, q[0], q[1]); A.foreAll = 1; } }
      // the handguard as a hand finds it: how far in front of the grip it starts (the first place, going forward from the
      // grip, clear of everything that hangs 5 cm or more under the receiver line: the magazine, the trigger guard), and its
      // half width where the hand closes (from the points within 5 cm above its underside, from there to 12 cm further forward)
      if (A) { let last = -1; for (let b = 0; b < n; b++) { const z = z0 + (b + 0.5) * 0.01, d = A.grip.z - z; if (d > 0.04 && d < 0.26 && loE[b] < yR - 0.05) last = Math.max(last, d); }
        for (let i = 0; i < magLo.length; i += 2) { const d = A.grip.z - magLo[i]; if (d > 0.04 && d < 0.26 && magLo[i + 1] < yR - 0.05) last = Math.max(last, d); }
        A.foreBack = Math.min(0.3, Math.max(0.15, (last > 0 ? last : 0.12) + 0.05));
        const zb = A.grip.z - A.foreBack, yu = (ud.fore ? (A.fore || ud.fore).y : yR); const ws = []; for (let i = 0; i < ptsE.length; i += 3) if (ptsE[i + 2] < zb + 0.02 && ptsE[i + 2] > zb - 0.12 && ptsE[i + 1] > yu - 0.004 && ptsE[i + 1] < yu + 0.05 && Math.abs(ptsE[i]) < 0.045) ws.push(Math.abs(ptsE[i]));
        { const us = []; for (let b = 0; b < n; b++) { const z = z0 + (b + 0.5) * 0.01; if (z < zb + 0.005 && z > zb - 0.1 && isFinite(loE[b])) us.push(loE[b]); } if (us.length > 3) { us.sort((a, b) => a - b); const u = us[Math.floor(us.length * 0.6)]; if (u > yR - 0.05) A.foreY = u; } }   // its underside there (most of those slices: a vertical grip or a rail cover hangs lower)
        if (ws.length > 12) { ws.sort((a, b) => a - b); A.foreR = Math.min(0.028, Math.max(0.017, ws[Math.floor(ws.length * 0.75)])); } }   // (three quarters of the points lie inside it: rails and sling loops stand out further)
      // the handguard's own section, centimetre by centimetre from 4 cm in front of the grip to the muzzle (mm, gun space: underside, top, and how far each side stands out
      // within 3.5 cm above the underside): the hand closes on the gun as it is where the hand ends up, not on a round bar of a guessed size at the socket's height
      if (A) { const nb = 52, u = new Array(nb).fill(Infinity), t = new Array(nb).fill(-Infinity), xs = Array.from({ length: nb }, () => [[], []]), kOf = (z) => Math.floor((A.grip.z - z) / 0.01) - 4;
        for (let i = 0; i < ptsE.length; i += 3) { const k = kOf(ptsE[i + 2]); if (k < 0 || k >= nb || Math.abs(ptsE[i]) > 0.04) continue; u[k] = Math.min(u[k], ptsE[i + 1]); t[k] = Math.max(t[k], ptsE[i + 1]); }
        for (let i = 0; i < ptsE.length; i += 3) { const k = kOf(ptsE[i + 2]); if (k < 0 || k >= nb || Math.abs(ptsE[i]) > 0.045 || ptsE[i + 1] < u[k] + 0.008 || ptsE[i + 1] > u[k] + 0.035) continue; xs[k][ptsE[i] < 0 ? 0 : 1].push(Math.abs(ptsE[i])); }
        const mm = (x) => Math.round(x * 1000), q9 = (a) => (a.length ? mm(a.sort((p, q) => p - q)[Math.floor(a.length * 0.98)]) : 0);   // (nearly the widest: the barrel and gas tube inside put most points near the middle)
        A.prof = { z: +A.grip.z.toFixed(4), u: u.map((x) => (isFinite(x) ? mm(x) : null)), t: t.map((x) => (isFinite(x) ? mm(x) : null)), l: xs.map((x) => q9(x[0])), r: xs.map((x) => q9(x[1])) }; while (A.prof.u.length && A.prof.u[A.prof.u.length - 1] === null) for (const k of 'utlr') A.prof[k].pop(); }
    } catch (e) { A = null; anchorInfo.set(key, { err: String(e) }); }
    anchorCache.set(key, A);
  }
  if (!A) return;
  ud.grip0 = ud.grip0 || ud.grip.clone(); ud.grip.copy(A.grip);
  if (A.fore && ud.fore && ud.leftHand) { const d = A.fore.clone().sub(ud.fore); ud.fore.copy(A.fore); ud.leftHand.add(d); }
  if (hd && hd.vert && hd.vfore && ud.leftHand) { ud.vgrip = new THREE.Vector3(0, hd.vfore[0], hd.vfore[1] + hd.vert * 0.5 + 0.003); ud.leftHand.copy(ud.vgrip); }   // a vertical foregrip on the model: the first-person support hand wraps it (fparms HOLD.vgrip), and every reload and charge path starts from and comes back to it (they run off leftHand)
  else if (A.fore && ud.fore && A.foreAll) ud.fore.copy(A.fore);   // (a soldier's gun too, where the whole hold moved)
  if (A.butt) ud.butt = A.butt.clone();
  if (A.foreBack) ud.foreBack = A.foreBack; if (A.foreR) ud.foreR = A.foreR; if (A.foreY !== undefined) ud.foreY = A.foreY; if (A.prof) ud.foreProf = A.prof;
  if (hd) ud.hand = hd;
  ud.anchored = mid; sockets(g);
}
// Hand sockets on every gun (third person): grip_R (the middle of the pistol grip, where the right palm closes), support_L
// (the underside of the handguard / foregrip, where the left palm sits) and butt (the middle of the butt plate, which goes
// in the shoulder pocket). Measured from the model (realAnchors) or the built gun, then nudged per gun where the
// measurement lands off the part (HOLD_FIX, gun space, metres; checked on close-ups: kysgo s14/hold). Named child nodes,
// so anything can find them; the first-person grip (ud.grip) is left as it is.
const HOLD_FIX = {};   // e.g. mac10: { s: [0, -0.01, 0] } - none needed on the guns checked (palm-to-socket gap under 1.5 cm)
export function sockets(g) {
  const ud = g.userData, f = HOLD_FIX[ud.wid] || {}, S = ud.sock || (ud.sock = {});
  const put = (k, name, v, off) => { if (!v) { if (S[k]) S[k].visible = false; return; } let n = S[k]; if (!n) { n = S[k] = new THREE.Object3D(); n.name = name; g.add(n); }
    n.position.copy(v); if (off) n.position.add(new THREE.Vector3(...off)); };
  put('R', 'grip_R', ud.grip, f.g); put('L', 'support_L', ud.fore, f.s); put('B', 'butt', ud.butt, f.b);
  put('E', 'sight', ud.iron || ud.sight, f.e);
}
// The real model's own sight line, measured once per model from its vertices (gun space): the top of the gun along its
// centre line in 5 mm slices. Iron sights: the rear notch is the highest point of the rear 60% and the front post the
// highest of the front 45%; the aim point is the post's top (the notch sits on the same line within a few mm, checked in
// sightInfo). A long flat top within 12 mm of the highest point (over 7 cm) is an optic (red dot / holo / scope body): the
// aim point is its window, 62% of the way up from the receiver line, and the eye sits 20 cm behind it.
const sightCache = new Map();
export const sightInfo = new Map();
function realSights(g, F, mid, stored = null) {
  let S = sightCache.get(mid);
  // measured once from the full file and kept in the manifest (tools/guns/sights.mjs): measured here from whichever file came first, a soldier's light
  // file (or a phone's light first-person gun) set your sights up to 15 cm off (P90, R8, MAC-10, PP-Bizon) for the rest of the match
  if (S === undefined && stored && stored.p && !globalThis.__NO_STORED_SIGHTS) { const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]); S = stored.optic ? { p: V3(stored.p), optic: true } : { p: V3(stored.p), rear: stored.rear ? V3(stored.rear) : undefined, optic: false }; sightCache.set(mid, S); }
  if (S === undefined) {
    S = null;
    try {
      g.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), v = new THREE.Vector3(), M = new THREE.Matrix4(), pts = [];
      F.traverse((o) => { if (!o.isMesh || /mag|bullet|round|sling|strap/i.test(o.name || '')) return; M.multiplyMatrices(inv, o.matrixWorld); const P = o.geometry.attributes.position, step = Math.max(1, Math.floor(P.count / 20000));
        for (let i = 0; i < P.count; i += step) { v.fromBufferAttribute(P, i).applyMatrix4(M); if (Math.abs(v.x) < 0.006) pts.push(v.y, v.z); } });
      let z0 = Infinity, z1 = -Infinity; for (let i = 1; i < pts.length; i += 2) { z0 = Math.min(z0, pts[i]); z1 = Math.max(z1, pts[i]); }
      const n = Math.max(2, Math.ceil((z1 - z0) / 0.005)), top = new Float32Array(n).fill(-Infinity);
      for (let i = 0; i < pts.length; i += 2) { const b = Math.min(n - 1, Math.floor((pts[i + 1] - z0) / 0.005)); top[b] = Math.max(top[b], pts[i]); }
      const fin = [...top].filter(isFinite).sort((a, b) => a - b), yR = fin[Math.floor(fin.length * 0.5)];
      // z runs from the muzzle (z0, most negative) to the butt (z1)
      const peak = (a, b) => { let bi = -1; for (let i = Math.floor(a * n); i < Math.min(n, Math.ceil(b * n)); i++) if (isFinite(top[i]) && (bi < 0 || top[i] > top[bi])) bi = i; return bi; };
      const iT = peak(0, 1), yT = top[iT]; let run = 0, best = 0, bs = 0, cur = 0;
      for (let i = 0; i < n; i++) { if (isFinite(top[i]) && top[i] > yT - 0.012) { if (!run) cur = i; run++; if (run > best) { best = run; bs = cur; } } else run = 0; }
      // (a pistol's long flat slide is the receiver line itself, not an optic: an optic stands 3 cm or more above it)
      if (best * 0.005 > 0.07 && yT - yR > 0.03) { const zc = z0 + (bs + best / 2) * 0.005; S = { p: new THREE.Vector3(0, yR + (yT - yR) * 0.62, zc), optic: true }; }
      else { const iF = peak(0, 0.45), iB = peak(0.4, 1); S = { p: new THREE.Vector3(0, top[iF], z0 + (iF + 0.5) * 0.005), rear: new THREE.Vector3(0, top[iB], z0 + (iB + 0.5) * 0.005), optic: false }; }
      sightInfo.set(mid, { optic: S.optic, p: S.p.toArray().map((x) => +x.toFixed(4)), rear: S.rear ? S.rear.toArray().map((x) => +x.toFixed(4)) : null, yR: +yR.toFixed(4) });
    } catch (e) { S = null; sightInfo.set(mid, { err: String(e) }); }
    sightCache.set(mid, S);
  }
  if (!S) return;
  const ud = g.userData; if (ud.optic) return;   // an attachment optic keeps the built rail and its own sight
  ud.iron = S.p.clone(); ud.sightSrc = S.optic ? 'optic' : 'iron'; ud.sightRelief = S.optic ? 0.2 : null; ud.ironRear = S.rear ? S.rear.clone() : null;
}
// first person: the gun sits 40 cm from the eye with the sun often behind you, so any flat face turned to the camera
// mirrors the sun at full strength (the AK's receiver end read as a white block). The gun's own sun highlight is kept
// below white and its finish never polished below roughness 0.45; reflections of the sky and the fill are untouched
// ---- wear on the real models (Medium and up) -------------------------------------------------------------------------
// The files bring their own colour, normal, roughness and metal maps; what they lack is use. One shared 128 px tiling
// texture (built here once, 64 KB, no download) carries four kinds of mark: R hairline scratches, G slow blotches (where
// dust settles and where hands rub), B fingerprint ridges, A fine grain. The shader lays them over the model's own maps
// in its texture space, and reads how sharply the surface turns (screen derivatives) to wear edges through: a metal
// part polishes bright along its edges, paint and polymer scuff paler and smoother there, dust dulls the hollows (the
// model's own occlusion map), an oil film darkens and gloss-coats patches of steel, and smooth plastic shows prints.
// Which treatment a pixel gets comes from the model's own metalness and roughness there, so steel, polymer, wood and
// rubber on one mesh each wear their own way. No extra meshes or draw calls; two texture reads. Low tiers skip it all.
let wearTexC = null;
export function wearTexture() {
  if (wearTexC) return wearTexC;
  const N = 128, d = new Uint8Array(N * N * 4); let sd = 1234567; const rnd = () => (sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const lat = (n) => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
  const L = [[8, lat(8), 0.5], [16, lat(16), 0.3], [32, lat(32), 0.2]];   // tiling value noise, three octaves
  const noise = (x, y) => { let v = 0; for (const [n, a, w] of L) { const fx = x / N * n, fy = y / N * n, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const g = (i, j) => a[((j % n + n) % n) * n + ((i % n + n) % n)]; v += w * ((g(x0, y0) * (1 - sx) + g(x0 + 1, y0) * sx) * (1 - sy) + (g(x0, y0 + 1) * (1 - sx) + g(x0 + 1, y0 + 1) * sx) * sy); } return v; };
  const R = new Float32Array(N * N), B = new Float32Array(N * N);
  for (let k = 0; k < 70; k++) {   // scratches: straight hairlines, mostly along one direction (the way a gun goes in and out of a holster or a rack), wrapping at the edges
    let x = rnd() * N, y = rnd() * N; const a = (rnd() < 0.7 ? 0.2 : 1.6) + (rnd() - 0.5) * 0.7, len = 6 + rnd() * rnd() * 70, w = 0.35 + rnd() * 0.65, dx = Math.cos(a), dy = Math.sin(a);
    for (let t = 0; t < len; t += 0.5) { const fade = Math.sin(Math.PI * t / len); for (let o = -1; o <= 1; o++) { const px = ((Math.round(x - dy * o) % N) + N) % N, py = ((Math.round(y + dx * o) % N) + N) % N, i = py * N + px; R[i] = Math.max(R[i], w * fade * (o ? 0.25 : 1)); } x += dx * 0.5; y += dy * 0.5; }
  }
  const prints = Array.from({ length: 5 }, () => [rnd() * N, rnd() * N, 9 + rnd() * 6, rnd() * 3.14, 0.6 + rnd() * 0.4]);   // fingerprints: oval patches of concentric ridges
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let b = 0;
    for (const [cx, cy, r, a, e] of prints) { let ux = x - cx, uy = y - cy; ux -= Math.round(ux / N) * N; uy -= Math.round(uy / N) * N; const px = ux * Math.cos(a) + uy * Math.sin(a), py = (uy * Math.cos(a) - ux * Math.sin(a)) / e, q = Math.hypot(px, py);
      if (q < r) b = Math.max(b, (0.5 + 0.5 * Math.sin(q * 2.6 + Math.atan2(py, px) * 1.5 + noise(x * 3, y * 3) * 3)) * (1 - (q / r) ** 3)); }
    B[y * N + x] = b; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; d[i * 4] = Math.round(255 * Math.min(1, R[i])); d[i * 4 + 1] = Math.round(255 * Math.min(1, Math.max(0, (noise(x, y) - 0.25) * 2))); d[i * 4 + 2] = Math.round(255 * B[i]); d[i * 4 + 3] = Math.round(255 * rnd()); }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return (wearTexC = t);
}
const WEAR_GLSL = `
#ifdef USE_MAP
  {
    vec4 gwA = texture2D(gWearT, vMapUv * gWearS.x), gwB = texture2D(gWearT, vMapUv * gWearS.y + 0.37);   // fine marks, and the slow patches that say where they gather
    vec3 gdn = fwidth(normalize(vNormal)); float gcurv = length(gdn) / (length(fwidth(vViewPosition)) + 1e-5);   // how sharply the surface turns, per metre
    float gmet = step(0.5, metalnessFactor), gK = gWearK.x;
    float gedge = smoothstep(70.0, 300.0, gcurv) * smoothstep(0.25, 0.6, gwB.g + gwA.a * 0.35) * clamp(gK, 0.0, 1.4);
    float gscr = gwA.r * smoothstep(0.3, 0.6, gwB.g) * clamp(gK * 1.2, 0.0, 1.0);
    float glum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    // edges: bare polished steel on metal and on paint over metal; on polymer, wood and rubber a paler, smoother rub
    vec3 gbare = mix(mix(diffuseColor.rgb, vec3(glum), 0.5) * 1.35 + 0.05, vec3(0.62, 0.63, 0.66), max(gmet, gWearK.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, gbare, gedge * 0.85);
    metalnessFactor = mix(metalnessFactor, 1.0, gedge * max(gmet, gWearK.y));
    roughnessFactor = mix(roughnessFactor, 0.28 + 0.2 * (1.0 - max(gmet, gWearK.y)), gedge);
    // scratches: a bright hairline through the finish on metal, a pale scuff on everything else
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + 0.06, gscr * (0.35 + 0.35 * gmet));
    roughnessFactor = mix(roughnessFactor, mix(min(1.0, roughnessFactor + 0.2), max(0.1, roughnessFactor * 0.45), gmet), gscr);
    // oil on steel: a darker, glossier film in patches; fingerprints on anything smooth: ridges of skin oil
    float goil = smoothstep(0.55, 0.8, gwB.g) * gmet * 0.7 * gWearK.z;
    roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.6, goil); diffuseColor.rgb *= 1.0 - goil * 0.1;
    float gprint = gwA.b * smoothstep(0.35, 0.15, gwB.g) * (1.0 - smoothstep(0.45, 0.8, roughnessFactor)) * gWearK.z;
    roughnessFactor = clamp(roughnessFactor + gprint * 0.22, 0.04, 1.0); diffuseColor.rgb *= 1.0 + gprint * 0.06;
    // dust: a pale matte film, thickest in the hollows the model's own occlusion map marks and in slow patches
    float gdust = smoothstep(0.5, 0.95, gwB.g * 0.55 + gwA.a * 0.3 + 0.1) * gWearK.w * 0.45;
    #ifdef USE_AOMAP
      gdust = clamp(gdust + (1.0 - texture2D(aoMap, vAoMapUv).r) * 1.4 * gWearK.w, 0.0, 1.0);
    #endif
    gdust *= 1.0 - gedge;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.39, 0.34), gdust * 0.3); roughnessFactor = mix(roughnessFactor, 0.95, gdust * 0.6); metalnessFactor *= 1.0 - gdust * 0.5;
  }
#endif`;
// the wear numbers of a material: x how worn (0 factory new .. 1.4 battle scarred), y paint over metal (1: edges chip to
// steel even where the model's own map says not metal: skins), z oil and prints, w dust
const wearUniforms = (k = 0.6, paint = 0) => ({ gWearT: { value: wearTexture() }, gWearS: { value: new THREE.Vector2(6.0, 2.3) }, gWearK: { value: new THREE.Vector4(k, paint, 1, 0.55 + 0.4 * Math.min(1, k)) } });
function wearPatch(sh, U) {
  Object.assign(sh.uniforms, U);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D gWearT; uniform vec2 gWearS; uniform vec4 gWearK;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>' + WEAR_GLSL);
}
// first person: the gun sits 40 cm from the eye with the sun often behind you, so any flat face turned to the camera
// mirrors the sun at full strength (the AK's receiver end read as a white block). The gun's own sun highlight is kept
// below white and its finish never polished below roughness 0.45; reflections of the sky and the fill are untouched
const vmClamp = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = max(roughnessFactor, 0.45);')
  .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n\treflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.45));'); };
// a real model's material as the game draws it: worn (Medium and up), and tamed for the first-person view
const realMats = [new WeakMap(), new WeakMap(), new WeakMap(), new WeakMap()];
const TP_GUN = [0.5, 0.55, 0.55];   // metalness at most, the reflection map's share, roughness at least
function realMat(m, hands) {
  const wear = HQ && m.isMeshStandardMaterial && !m.transparent, C = realMats[(hands ? 1 : 0) + (wear ? 2 : 0)];
  if (!wear && !hands) return m;
  if (C.has(m)) return C.get(m);
  const c = m.clone(), prev = m.onBeforeCompile, key = m.customProgramCacheKey, U = wear ? wearUniforms() : null;
  c.onBeforeCompile = (sh, r) => { if (prev) prev.call(c, sh, r); if (hands) vmClamp(sh); if (wear) wearPatch(sh, U); };   // (the clamp first: the wear then works on the clamped roughness)
  c.customProgramCacheKey = () => (key ? key.call(m) : '') + (hands ? '-vmgun' : '') + (wear ? '-wear' : '');
  if (wear) { c.extensions = { ...(c.extensions || {}), derivatives: true }; c.userData.wear = U; }
  // In another player's hands, under the map's sun: the files call nearly everything bare metal (metalness 0.95 and up), so a blued or painted receiver had no colour
  // of its own and showed only the sun's wide glare and the pale sky: light grey to white in daylight, brighter than skin beside it. Gun finishes are a dark coat over
  // the steel: half the metal, and less of the sky in it. (The gun in your own hands keeps the file's values: it is lit apart, by drawVm.)
  if (!hands && c.isMeshStandardMaterial) { const G = TP_GUN; c.metalness = Math.min(c.metalness, G[0]); c.envMapIntensity = G[1]; c.roughness = Math.max(c.roughness, G[2]); }
  C.set(m, c); return c;
}
let armMatC = null;
export const isBuiltArm = (o) => !!armMatC && o.material === armMatC;   // the built arms (fparms.js hides them while the real arms hold the gun)
const armMat = () => armMatC || (armMatC = HQ ? gunSurface(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.9, envMapIntensity: 0.4 }), 'gcloth', { tile: 22, normal: 1.6, albedo: 1.0, rough: 0.1 }) : new THREE.MeshMatcapMaterial({ vertexColors: true, matcap: matcapTex('satin') }));   // woven sleeve / glove fabric
// muzzle flashes: four shapes painted once into one small picture (a tight star, a ragged burst, a long-tongued one, a
// fat ball), and every shot picks one, turns it, and sizes it by the gun and by chance, so no two shots flash alike
let flashTex = null;
function flashAtlas() {
  if (flashTex) return flashTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); let sd = 97; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 4; k++) {
    const cx = 32 + (k & 1) * 64, cy = 32 + (k >> 1) * 64, R = [22, 28, 20, 30][k];
    x.save(); x.beginPath(); x.rect(cx - 32, cy - 32, 64, 64); x.clip(); x.globalCompositeOperation = 'lighter';
    const gr = x.createRadialGradient(cx, cy, 0, cx, cy, R); gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.25, 'rgba(255,220,120,.9)'); gr.addColorStop(0.6, 'rgba(255,140,40,.35)'); gr.addColorStop(1, 'rgba(255,100,0,0)');
    x.fillStyle = gr; x.fillRect(cx - 32, cy - 32, 64, 64);
    const n = [6, 9, 4, 5][k];
    for (let a = 0; a < n; a++) { const an = a / n * 6.283 + rnd() * 0.7, len = (k === 2 && a === 0 ? 31 : 14 + rnd() * 16), wd = 1.5 + rnd() * (k === 3 ? 5 : 3);
      x.strokeStyle = `rgba(255,${200 + Math.round(rnd() * 40)},${120 + Math.round(rnd() * 60)},${0.5 + rnd() * 0.4})`; x.lineWidth = wd; x.lineCap = 'round'; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(an) * len, cy + Math.sin(an) * len); x.stroke(); }
    x.restore();
  }
  return (flashTex = new THREE.CanvasTexture(c));
}
function muzzleFlash(z, k = 1) {
  const tex = flashAtlas().clone(); tex.repeat.set(0.5, 0.5); tex.needsUpdate = true;   // (shares the picture; its own corner of it)
  const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const a = new THREE.Mesh(new THREE.PlaneGeometry(0.16 * k, 0.16 * k), m); g.add(a);
  const b = new THREE.Mesh(new THREE.PlaneGeometry(0.1 * k, 0.26 * k), m); b.rotation.y = Math.PI / 2; b.position.z = -0.08 * k; g.add(b);
  const c2 = b.clone(); c2.rotation.set(0, Math.PI / 2, Math.PI / 2); g.add(c2);
  g.position.set(0, 0.006, -z); g.visible = false; g.userData.tex = tex;
  return g;
}
// a shot: this flash's shape, turn and size for it. Bigger for a shotgun or a long rifle cartridge; a suppressor hides
// most of it (a dim flicker on some shots, nothing on others)
const FLASH_K = { pistol: 1, zeus: 0.5, smg: 0.85, rifle: 1, heavy: 1.25, sniper: 1.35 };
export function fireFlash(flash, w, sup = false) {
  if (!flash) return;
  const t = flash.userData.tex, c = (Math.random() * 4) | 0; if (t) t.offset.set((c & 1) * 0.5, (c >> 1) * 0.5);
  const s = (FLASH_K[w && w.cat] || 1) * (sup ? 0.3 : 1) * (0.7 + Math.random() * 0.6);
  flash.rotation.z = Math.random() * 6.283; flash.scale.set(s * (0.85 + Math.random() * 0.3), s * (0.85 + Math.random() * 0.3), s * (0.6 + Math.random() * 0.9));
  flash.visible = !(sup && Math.random() < 0.5);
}
// ---- knives ---------------------------------------------------------------------------------------------------------
export function makeKnife(knifeId, tex, sleeve = '#3c4e66', glove = '#2a2a2a', hands = true) {
  const k = KNIFE_BY_ID[knifeId], model = k ? k.model : 'default', g = new THREE.Group();
  const buckets = {}, G = (key, geo) => { (buckets[key] = buckets[key] || []).push([geo, null]); };
  const paintKey = tex ? 'body' : null;
  // a blade with a real grind: full thickness along the spine (v >= full), thinning to an edge at v = edge
  const blade = (pts, thick, edge, full) => {
    const geo = ext(pts, thick, 0.0007), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = Math.min(1, Math.max(0, (p.getY(i) - edge) / ((full - edge) || 1))); p.setX(i, p.getX(i) * (0.12 + 0.88 * t)); }
    geo.computeVertexNormals(); return geo;
  };
  const pin = (u, v, len = 0.03) => place(CYL(0.0028, 0.0028, len, 8), [0, v, -u], [0, 0, Math.PI / 2]);
  const guardAndHandle = (w, len, hook) => {   // a folder's handle: two scales, steel liners, pins, a bolster and a clip
    G('steelk', ext([[-0.014, -0.016], [0.004, -0.015], [0.004, 0.017], [-0.014, 0.017]], w, 0.002));   // bolster
    G('gripk', ext([[-len, -0.014], ['q', -len * 0.5, -0.019, -0.014, -0.015], [-0.014, 0.017], ['q', -len * 0.5, 0.019, -len, 0.015], ['q', -len - 0.008, 0, -len, -0.014]], w - 0.002, 0.0025));
    for (const x of [-(w / 2 - 0.0035), w / 2 - 0.0035]) G('steelk', ext([[-len + 0.004, -0.013], [-0.014, -0.014], [-0.014, 0.016], [-len + 0.004, 0.014]], 0.0016, 0).translate(x, 0, 0));
    for (const u of [-0.03, -len * 0.55, -len + 0.012]) G('steelk', pin(u, 0, w + 0.002));
    G('steelk', blk(-len + 0.006, -len * 0.45, 0.004, 0.009, 0.0016, w / 2 + 0.0015));                    // pocket clip
    if (hook) G('darkk', pin(0.005, 0.012, w * 0.6));
  };
  switch (model) {
    case 'hotdog': G('bun', place(CAP(0.042, 0.3, 10), [0, -0.012, -0.15], [Math.PI / 2, 0, 0], [1.3, 1, 0.75])); G(paintKey || 'sausage', place(CAP(0.026, 0.36, 10), [0, 0.022, -0.15], [Math.PI / 2, 0, 0])); for (let i = 0; i < 6; i++) G('mustard', place(BOX(0.04, 0.006, 0.012), [i % 2 ? 0.008 : -0.008, 0.048, -0.02 - i * 0.05], [0, i % 2 ? 0.6 : -0.6, 0])); break;
    case 'dildo': break;   // built below as a jointed, springy shaft
    case 'plunger': G('woodk', place(CYL(0.012, 0.012, 0.5, 8), [0, 0, -0.12], [Math.PI / 2, 0, 0])); G(paintKey || 'red', place(SPH(0.075, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), [0, 0, -0.38], [-Math.PI / 2, 0, 0], [1, 0.8, 1])); break;
    case 'chicken': G(paintKey || 'yellowk', place(SPH(0.05, 12, 9), [0, 0.02, -0.14], [0, 0, 0], [1, 1.1, 2.3])); G(paintKey || 'yellowk', place(CYL(0.018, 0.022, 0.12, 8), [0, 0.07, -0.28], [0.6, 0, 0])); G(paintKey || 'yellowk', place(SPH(0.03, 10, 8), [0, 0.11, -0.32])); G('orange', place(new THREE.ConeGeometry(0.012, 0.04, 6), [0, 0.105, -0.355], [-Math.PI / 2, 0, 0])); G('red', place(BOX(0.006, 0.03, 0.04), [0, 0.14, -0.32])); break;
    case 'baguette': G(paintKey || 'bread', place(CAP(0.034, 0.52, 10), [0, 0.02, -0.2], [Math.PI / 2 + 0.05, 0, 0], [1, 1, 0.85])); for (let i = 0; i < 5; i++) G('crust', place(BOX(0.05, 0.006, 0.014), [0, 0.052, -0.04 - i * 0.09], [0, 0.7, 0])); break;
    case 'fish': G(paintKey || 'salmon', place(SPH(0.06, 12, 9), [0, 0.02, -0.15], [0, 0, 0], [0.4, 1, 3])); G(paintKey || 'salmon2', ext([[0.0, 0.0], [-0.08, 0.06], [-0.08, -0.06]], 0.01, 0.002).translate(0, 0.02, 0.04)); G('eyek', place(SPH(0.01, 6, 4), [0.022, 0.035, -0.29])); break;
    case 'banana': { const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0.02), new THREE.Vector3(0, 0.1, -0.18), new THREE.Vector3(0, 0.0, -0.4)); G(paintKey || 'yellowk', new THREE.TubeGeometry(curve, 12, 0.026, 8)); G('brown', place(CYL(0.01, 0.014, 0.04, 6), [0, 0.0, 0.03], [Math.PI / 2, 0, 0])); break; }
    // the real knives: ground blades (thick spine thinning to a sharp edge), fullers, sawbacks, guards, handle scales
    // with pins and liners, finger rings: shaped after the classic patterns, at real sizes
    case 'karambit': {
      G(paintKey || 'blade', blade([[0, 0.012], ['q', 0.07, 0.045, 0.15, 0.006], ['q', 0.175, -0.012, 0.17, -0.042], ['q', 0.13, -0.004, 0.06, -0.008], ['q', 0.02, -0.01, 0, -0.012]], 0.0055, -0.03, 0.02));
      G('gripk', ext([[-0.105, -0.016], ['q', -0.05, -0.024, 0, -0.014], [0, 0.015], ['q', -0.05, 0.022, -0.105, 0.014]], 0.02, 0.002));
      for (const x of [-0.0105, 0.0105]) G('steelk', ext([[-0.104, -0.014], ['q', -0.05, -0.022, 0, -0.012], [0, 0.013], ['q', -0.05, 0.02, -0.104, 0.012]], 0.0015, 0).translate(x, 0, 0));   // liners
      for (const u of [-0.02, -0.06, -0.09]) G('steelk', pin(u, 0));
      G('steelk', place(new THREE.TorusGeometry(0.019, 0.0055, 8, 18), [0, 0, 0.125], [0, Math.PI / 2, 0]));
      G('gripk', place(new THREE.TorusGeometry(0.019, 0.0085, 8, 18), [0, 0, 0.125], [0, Math.PI / 2, 0], [0.75, 1, 1]));
      break;
    }
    case 'gut': {
      G(paintKey || 'blade', blade([[0, -0.016], [0.15, -0.014], ['q', 0.2, -0.008, 0.212, 0.008], ['q', 0.2, 0.016, 0.175, 0.016], ['q', 0.165, 0.004, 0.15, 0.012], ['q', 0.14, 0.02, 0.12, 0.02], [0, 0.02]], 0.0055, -0.016, 0.004));
      G('darkk', blk(0.02, 0.11, 0.008, 0.011, 0.006));                                      // fuller
      guardAndHandle(0.026, 0.11, true);
      break;
    }
    case 'butterfly': {
      G(paintKey || 'blade', blade([[0, -0.013], [0.155, -0.011], ['q', 0.2, -0.004, 0.205, 0.007], ['q', 0.185, 0.011, 0.15, 0.012], [0.1, 0.016], [0, 0.016]], 0.005, -0.013, 0.006));
      for (const x of [-0.0095, 0.0095]) {                                                    // two channel handles with skeleton cut-outs
        G('steelk', ext([[-0.135, -0.015], [0, -0.015], ['q', 0.006, 0, 0, 0.013], [-0.135, 0.013], ['q', -0.141, -0.001, -0.135, -0.015]], 0.011, 0.0015,
          [[[-0.118, -0.007], [-0.075, -0.007], [-0.075, 0.005], [-0.118, 0.005]], [[-0.062, -0.007], [-0.018, -0.007], [-0.018, 0.005], [-0.062, 0.005]]]).translate(x, 0, 0));
      }
      G('steelk', pin(-0.006, -0.008, 0.032)); G('steelk', pin(-0.006, 0.008, 0.032));        // pivot pins
      G('darkk', blk(-0.142, -0.132, -0.01, 0.008, 0.026));                                    // latch
      break;
    }
    case 'bayonet': {
      G(paintKey || 'blade', blade([[0, -0.018], [0.2, -0.016], ['q', 0.255, -0.01, 0.272, 0.006], [0.215, 0.012], [0.13, 0.02], [0, 0.02]], 0.0058, -0.018, 0.004));
      G('darkk', blk(0.015, 0.15, 0.007, 0.0105, 0.0064));                                    // fuller
      for (let i = 0; i < 9; i++) G(paintKey || 'blade', ext([[0.03 + i * 0.011, 0.0195], [0.0355 + i * 0.011, 0.027], [0.041 + i * 0.011, 0.0195]], 0.004, 0));   // sawback
      G('steelk', ext([[-0.013, -0.036], [0, -0.034], [0, 0.03], [-0.013, 0.03]], 0.024, 0.002));          // crossguard
      G('steelk', place(new THREE.TorusGeometry(0.011, 0.004, 6, 14), [0, 0.042, 0.007], [0, Math.PI / 2, 0]));   // muzzle ring
      G('gripk', ext([[-0.125, -0.017], ['q', -0.07, -0.021, -0.013, -0.018], [-0.013, 0.019], ['q', -0.07, 0.022, -0.125, 0.018]], 0.027, 0.003));
      for (let i = 0; i < 7; i++) G('darkk', blk(-0.115 + i * 0.014, -0.111 + i * 0.014, -0.0185, 0.02, 0.0285));   // grip ribs
      G('steelk', ext([[-0.142, -0.016], [-0.124, -0.018], [-0.124, 0.019], [-0.142, 0.016]], 0.03, 0.003)); G('darkk', pin(-0.134, 0, 0.032));   // pommel
      break;
    }
    case 'huntsman': {
      G(paintKey || 'blade', blade([[0, -0.02], [0.2, -0.019], ['q', 0.26, -0.012, 0.28, 0.006], [0.225, 0.014], ['q', 0.17, 0.02, 0.13, 0.022], [0, 0.022]], 0.006, -0.02, 0.006));
      for (let i = 0; i < 8; i++) G(paintKey || 'blade', ext([[0.02 + i * 0.012, 0.0215], [0.026 + i * 0.012, 0.029], [0.032 + i * 0.012, 0.0215]], 0.0042, 0));
      G('darkk', blk(0.01, 0.16, 0.006, 0.0095, 0.0066));
      G('steelk', ext([[-0.012, -0.04], [0, -0.038], [0, 0.034], [-0.012, 0.03]], 0.026, 0.002));
      G('gripk', ext([[-0.13, -0.017], ['q', -0.11, -0.025, -0.095, -0.018], ['q', -0.08, -0.025, -0.065, -0.018], ['q', -0.05, -0.025, -0.035, -0.018], ['q', -0.022, -0.024, -0.012, -0.02], [-0.012, 0.02], [-0.13, 0.017]], 0.028, 0.003));   // finger grooves
      for (const u of [-0.03, -0.075, -0.115]) G('steelk', pin(u, 0, 0.03));
      G('steelk', ext([[-0.146, -0.016], [-0.129, -0.018], [-0.129, 0.019], [-0.146, 0.016]], 0.03, 0.003));
      break;
    }
    default: {   // a folding flipper: drop point, thumb stud, scales, liners, pins and a pocket clip
      G(paintKey || 'blade', blade([[0, -0.014], [0.15, -0.012], ['q', 0.205, -0.004, 0.215, 0.012], ['q', 0.16, 0.02, 0.05, 0.019], [0, 0.018]], 0.005, -0.014, 0.006));
      G('steelk', pin(0.022, 0.011, 0.016));                                                    // thumb stud
      guardAndHandle(0.024, 0.11, false);
      break;
    }
  }
  const KC = { bun: '#e0a85a', sausage: '#b8402a', mustard: '#f2d33c', pink: '#ff4ad2', pink2: '#e030b8', woodk: '#8a5a2a', red: '#b8221e', yellowk: '#f2d33c', orange: '#e8702a', bread: '#d8a050', crust: '#9a6024', salmon: '#e8806a', salmon2: '#c8604a', eyek: '#111', brown: '#5a3a1a', gripk: '#26221f', steelk: '#8a9098', darkk: '#2a2c30' };
  for (const [key, list] of Object.entries(buckets)) {
    const geo = merge(list);
    if (key === 'body' || key === 'blade') { geo.computeBoundingBox(); const b = geo.boundingBox, p = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (b.max.z - p.getZ(i)) / ((b.max.z - b.min.z) || 1), (p.getY(i) - b.min.y) / ((b.max.y - b.min.y) || 1)); }
    const mt = key === 'body' ? paintMat(tex) : key === 'blade' ? gm('blade') : key === 'steelk' ? gm('steel') : key === 'gripk' ? gm('grip') : (HQ ? new THREE.MeshPhongMaterial({ color: KC[key] || '#888', shininess: key === 'pink' || key === 'pink2' ? 70 : 20, specular: '#444' }) : lam(KC[key] || '#888'));
    g.add(new THREE.Mesh(geo, mt));
  }
  const grip = new THREE.Vector3(0, 0, 0.06);
  let flop = null, strokeHand = null;
  if (model === 'dildo') {   // a chain of soft segments on springs (game.js swings them), balls at the base, glossy
    const mt = tex ? paintMat(tex) : (HQ ? new THREE.MeshPhongMaterial({ color: '#ff4ad2', shininess: 90, specular: '#ffd0f0' }) : lam('#ff4ad2'));
    const base = new THREE.Group(); base.position.set(0, 0.02, -0.03); g.add(base);
    base.add(new THREE.Mesh(place(SPH(0.034, 12, 9), [-0.026, -0.02, 0.03]), mt), new THREE.Mesh(place(SPH(0.034, 12, 9), [0.026, -0.02, 0.03]), mt));
    flop = []; let parent = base; const N = 5, seg = 0.066;
    for (let i = 0; i < N; i++) {
      const j = new THREE.Group(); j.position.z = i ? -seg : 0; parent.add(j);
      const r0 = 0.03 - i * 0.0015;
      j.add(new THREE.Mesh(place(CAP(r0, seg, 12), [0, 0, -seg / 2], [Math.PI / 2, 0, 0]), mt));   // capsules overlap at the joints: one smooth shaft
      if (i === N - 1) j.add(new THREE.Mesh(place(SPH(0.036, 14, 10), [0, 0, -seg - 0.012], [0, 0, 0], [1, 1, 1.25]), mt), new THREE.Mesh(place(CYL(0.037, 0.037, 0.012, 14), [0, 0, -seg + 0.006], [Math.PI / 2, 0, 0]), mt));
      flop.push(j); parent = j;
    }
    if (hands) {   // the stroking hand for the inspect, hidden until then
      const P = []; vmArm(P, [0, 0, 0], [-0.35, -0.7, 0.62], sleeve, glove, 0.32);
      strokeHand = new THREE.Mesh(merge(P), armMat()); strokeHand.visible = false; strokeHand.position.set(-0.004, 0.02, -0.08); g.add(strokeHand);
    }
  }
  const kb = !knifeId && !tex && (hands || HQ) ? new THREE.Box3().setFromObject(g) : null;   // the standard knife: the real Ka-Bar is fitted over it
  if (hands) { const parts = []; vmArm(parts, [0, -0.005, 0.05], [0.35, -0.5, 0.78], sleeve, glove, 0.6); g.add(new THREE.Mesh(merge(parts), armMat())); }
  g.userData = { flash: null, len: 0.3, grip, fore: null, flop, strokeHand };
  if (kb) realGun(g, 'kabar', 'knife', null, hands, null, kb);
  return g;
}

// ---- grenades and the bomb ------------------------------------------------------------------------------------------
// the Finger Gun skin: a bare hand doing finger guns (index out as the barrel, thumb up as the hammer, the rest curled)
export function makeFingerGun(sleeve = '#3c4e66', skin = '#d9a77e') {
  const P = [], g = new THREE.Group();
  P.push([place(SPH(0.03, 14, 10), [0, -0.005, 0.0], [0, 0, 0], [0.75, 0.95, 1.25]), skin]);                       // palm
  P.push([span(CAP(0.0085, 0.05, 10), [0, 0.012, -0.03], [0, 0.016, -0.1]), skin]);                                  // index finger, pointed
  P.push([span(CAP(0.0075, 0.012, 8), [0, 0.016, -0.1], [0, 0.014, -0.118]), skin]);                                 // its tip
  P.push([span(CAP(0.009, 0.028, 10), [0.008, 0.02, -0.005], [0.01, 0.05, -0.02]), skin]);                           // thumb up: the hammer
  for (let k = 0; k < 3; k++) P.push([place(new THREE.TorusGeometry(0.012, 0.0075, 8, 12, Math.PI * 1.25), [0, -0.012 - k * 0.0165, -0.03], [0, Math.PI / 2, -0.4]), skin]);   // curled fingers
  P.push([place(SPH(0.003, 8, 6), [0, 0.0235, -0.112], [0, 0, 0], [1.6, 0.6, 1.2]), '#f0d2c0']);                     // fingernail
  vmArm(P, [0, -0.02, 0.035], [0.38, -0.5, 0.78], sleeve, skin, 0.6);
  g.add(new THREE.Mesh(merge(P), HQ ? gunSurface(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.62, envMapIntensity: 0.4 }), 'gpoly', { tile: 60, normal: 0.5, albedo: 0.4 }) : new THREE.MeshMatcapMaterial({ vertexColors: true, matcap: matcapTex('satin') })));
  const flash = new THREE.Object3D(); flash.visible = false; g.add(flash);   // no muzzle flash: it's a finger
  g.userData = { magGroup: null, magPos: null, leftArm: null, leftHand: null, charge: null, flash, len: 0.12, grip: new THREE.Vector3(0, -0.02, 0.035), fore: null, sight: null, optic: null, iron: new THREE.Vector3(0, 0.026, -0.112) };
  return g;
}

// grenades and the bomb: built part by part in real finishes (painted steel, spoon and pin, glass and cloth, tape)
const NADE = { he: '#46502e', flash: '#7d8188', smoke: '#3e4a36', molotov: '#3a6a34', incendiary: '#6a6e72', decoy: '#8a8a4a' };
function partsGroup(B) {
  const g = new THREE.Group();
  for (const [k, list] of Object.entries(B)) {
    const geo = merge(list.map((x) => [x, null]));
    const mt = k.startsWith('#') ? (HQ ? (() => { const m = new THREE.MeshStandardMaterial({ color: k, metalness: 0.15, roughness: 0.6 }); return gunSurface(m, 'gpaint', { wear: 0.7 }); })() : lam(k)) : gm(k);
    g.add(new THREE.Mesh(geo, mt));
  }
  return g;
}
const paintMatCache = new Map();
export function makeGrenade(type, sleeve = '#3c4e66', glove = '#2a2a2a', hands = false) {
  const B = {}, A = (k, geo) => (B[k] = B[k] || []).push(geo), col = NADE[type] || '#555', body = col;
  const fuze = () => {   // the fuze, its spoon (lever) along the body and the pull ring
    A('steel', place(CYL(0.011, 0.014, 0.018, 12), [0, 0.06, 0])); A('steel', place(CYL(0.009, 0.009, 0.01, 12), [0, 0.073, 0]));
    A('steel', ext([[-0.004, 0.07], [0.004, 0.07], [0.006, 0.052], ['q', 0.012, 0.0, 0.004, -0.045], [-0.002, -0.044], ['q', 0.006, 0.0, -0.002, 0.05]], 0.012, 0.001).translate(0, 0, 0).applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2)).translate(0.03, 0, 0));
    A('steel', place(new THREE.TorusGeometry(0.012, 0.0022, 8, 18), [-0.016, 0.066, 0], [0, Math.PI / 2, 0]));
    A('steel', place(CYL(0.0016, 0.0016, 0.03, 6), [-0.006, 0.066, 0], [0, 0, Math.PI / 2]));
  };
  if (type === 'he') {   // M67 style: a smooth steel ball with a fuze collar
    A(body, place(SPH(0.034, 20, 14), [0, 0, 0], [0, 0, 0], [1, 1.08, 1])); A(body, place(CYL(0.016, 0.02, 0.012, 16), [0, 0.042, 0]));
    A('#c8b45a', place(CYL(0.0345, 0.0345, 0.004, 24), [0, 0.008, 0]));   // yellow identification band
    fuze();
  } else if (type === 'molotov') {   // a glass bottle with fuel inside and a rag stuffed in the neck
    A('bottle', new THREE.LatheGeometry([[0, -0.075], [0.03, -0.075], [0.034, -0.068], [0.035, 0.015], ['n'], [0.02, 0.04], [0.013, 0.052], [0.013, 0.07], [0.015, 0.074], [0, 0.074]].filter((p) => p[0] !== 'n').map(([x, y]) => new THREE.Vector2(x, y)), 18));
    A('fuel', place(CYL(0.031, 0.031, 0.06, 18), [0, -0.042, 0]));
    A('rag', place(CYL(0.012, 0.009, 0.05, 8), [0.002, 0.085, 0], [0, 0, 0.18])); A('rag', place(SPH(0.016, 8, 6), [0.008, 0.112, 0], [0.4, 0, 0.6], [1, 0.7, 1.2]));
  } else {   // cylinders: flashbang (M84, holes), smoke (M18, green with a band), incendiary, decoy
    const h = type === 'decoy' ? 0.085 : 0.11, r = type === 'flash' ? 0.024 : 0.031;
    A(body, place(CYL(r, r, h, 18), [0, 0, 0])); A('steel', place(CYL(r + 0.001, r + 0.001, 0.006, 18), [0, h / 2 - 0.003, 0])); A('steel', place(CYL(r + 0.001, r + 0.001, 0.006, 18), [0, -h / 2 + 0.003, 0]));
    if (type === 'flash') for (let row = 0; row < 3; row++) for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + row * 0.39; A('dark', place(CYL(0.0035, 0.0035, 0.004, 8), [Math.cos(a) * r, -0.03 + row * 0.03, Math.sin(a) * r], [0, -a, Math.PI / 2])); }
    if (type === 'smoke') { A('#d8d0b0', place(CYL(r + 0.0005, r + 0.0005, 0.018, 18), [0, 0.012, 0])); for (let k = 0; k < 4; k++) A('dark', place(CYL(0.003, 0.003, 0.003, 8), [Math.cos(k * 1.57) * 0.015, h / 2, Math.sin(k * 1.57) * 0.015])); }
    if (type === 'incendiary') A('#8a2a1e', place(CYL(r + 0.0005, r + 0.0005, 0.012, 18), [0, 0.02, 0]));
    if (type === 'decoy') A('#2a2a2a', place(CYL(r + 0.0005, r + 0.0005, 0.02, 18), [0, 0.0, 0]));
    fuze();
  }
  const g = partsGroup(B), fb = REAL_NADE[type] && (hands || HQ) ? new THREE.Box3().setFromObject(g) : null;   // every grenade: its real model is fitted over the built one
  if (hands) { const P = []; vmArm(P, [0.0, -0.02, 0.04], [0.35, -0.5, 0.78], sleeve, glove, 0.6); g.add(new THREE.Mesh(merge(P), armMat())); }
  g.userData = { flash: null, grip: new THREE.Vector3(0, 0, 0), fore: null };
  if (fb) realGun(g, REAL_NADE[type], type, null, hands, null, fb);
  return g;
}
export function makeBomb(sleeve = '#3c4e66', glove = '#2a2a2a', hands = false) {
  const B = {}, A = (k, geo) => (B[k] = B[k] || []).push(geo);
  for (let k = 0; k < 4; k++) A('putty', blk(-0.125, 0.125, 0.014, 0.058, 0.062, -0.099 + k * 0.066));   // four wrapped charges, side by side
  for (const z of [-0.085, 0.0, 0.085]) A('tape', place(BOX(0.27, 0.05, 0.022), [0, 0.036, z]));   // black tape bands round them
  A('dark', blk(-0.05, 0.05, 0.058, 0.086, 0.12));   // the control box on top
  A('metal', place(BOX(0.078, 0.003, 0.032), [0, 0.0868, -0.025])); A('lcd', place(BOX(0.07, 0.002, 0.024), [0, 0.0878, -0.025]));   // display + bezel
  for (let i = 0; i < 12; i++) A('tape', blk(-0.0055, 0.0055, 0.086, 0.09, 0.012, -0.022 + (i % 3) * 0.022).translate(0, 0, -(0.0 + Math.floor(i / 3) * 0.0125) + 0.002));   // rubber keypad
  A('metal', place(CYL(0.005, 0.005, 0.03, 12), [0.05, 0.1, 0.035]));   // antenna stub
  for (let k = 0; k < 3; k++) A(['wireR', 'wireB', 'wireY'][k], new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.06, 0.075, -0.035 + k * 0.012), new THREE.Vector3(-0.085, 0.082, -0.03 + k * 0.01), new THREE.Vector3(-0.12, 0.062, -0.02 + k * 0.012), new THREE.Vector3(-0.11 + k * 0.03, 0.06, 0.045)]), 16, 0.0026, 6));
  const g = partsGroup(B);
  if (hands) { const P = []; vmArm(P, [0.11, 0.0, 0.08], [0.4, -0.5, 0.75], sleeve, glove, 0.6); vmArm(P, [-0.11, 0.0, 0.08], [-0.4, -0.5, 0.75], sleeve, glove, 0.6); g.add(new THREE.Mesh(merge(P), armMat())); }
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 6), basic('#f00')); led.position.set(0.045, 0.09, -0.048); g.add(led);
  g.userData = { led, flash: null, grip: new THREE.Vector3(0.1, 0, 0.06), fore: null };
  if (hands || HQ) { const bb = new THREE.Box3(); for (const c of g.children) if (c !== led && c.isMesh && c.material !== armMatC) bb.expandByObject(c); realGun(g, 'g_c4', 'c4', null, hands, null, bb); }   // the real charge over the built one (the LED stays: it blinks)
  return g;
}

// ---- map props (one merged mesh each, lit by the baked sun) ---------------------------------------------------------
let propMatC = null, leafMatC = null;
const propMat = () => propMatC || (propMatC = litPatch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'dyn'));
const leafMat = () => leafMatC || (leafMatC = litPatch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'dyn'));
function frond(len, a, tilt) {   // a palm frond: a bent, tapering leaf strip
  const g = new THREE.PlaneGeometry(len, 0.5, 8, 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + len / 2, k = x / len, y = p.getY(i) * (1 - k * 0.8) * (0.4 + Math.sin(k * Math.PI) * 0.8); p.setXYZ(i, x, -k * k * len * 0.45 + Math.abs(y) * 0.25, y); }
  g.rotateX(0); g.rotateZ(tilt); g.rotateY(a); g.computeVertexNormals(); return g;
}
export function makeProp(p) {
  const g = new THREE.Group(), P = [], L = [];
  switch (p.type) {
    case 'palm': {
      let x = 0, y = 0; const lean = 0.06;
      for (let k = 0; k < 6; k++) { const nx = x + lean * k * 0.25, ny = y + 0.85; P.push([span(CYL(0.13 - k * 0.012, 0.15 - k * 0.012, 0.9, 8), [x, y, 0], [nx, ny, 0]), k % 2 ? '#7a5e40' : '#6e5438']); x = nx; y = ny; }
      for (let k = 0; k < 9; k++) L.push([frond(2.6, k * 0.7 + 0.3, 0.25 + (k % 3) * 0.12).translate(x, y, 0), k % 2 ? '#4a7a32' : '#3e6a2a']);
      P.push([place(SPH(0.16, 8, 6), [x, y + 0.02, 0]), '#5a4a2a']); break;
    }
    case 'tree': P.push([place(CYL(0.13, 0.2, 2.4, 8), [0, 1.2, 0]), '#5e4430']); for (const [dx, dy, dz, r] of [[0, 3.2, 0, 1.3], [0.7, 2.7, 0.3, 0.9], [-0.6, 2.8, -0.4, 0.95], [0.1, 3.9, 0.2, 0.8]]) P.push([place(new THREE.IcosahedronGeometry(r, 1), [dx, dy, dz]), dy > 3.5 ? '#4a8a3a' : '#3a7230']); break;
    case 'goat': P.push([place(CAP(0.2, 0.45, 8), [0, 0.78, 0], [0, 0, Math.PI / 2], [1, 1, 0.85]), '#e8e4d8']); for (const [x, z] of [[-0.3, -0.12], [0.3, -0.12], [-0.3, 0.12], [0.3, 0.12]]) P.push([place(CYL(0.035, 0.03, 0.55, 6), [x, 0.28, z]), '#d8d0c0'], [place(CYL(0.04, 0.04, 0.05, 6), [x, 0.02, z]), '#333']);
      P.push([place(CAP(0.09, 0.12, 8), [0.52, 1.0, 0], [0, 0, -0.9]), '#e8e4d8'], [place(new THREE.ConeGeometry(0.025, 0.2, 6), [0.5, 1.2, -0.06], [0.3, 0, 0.5]), '#8a7a6a'], [place(new THREE.ConeGeometry(0.025, 0.2, 6), [0.5, 1.2, 0.06], [-0.3, 0, 0.5]), '#8a7a6a'], [place(CAP(0.03, 0.08, 6), [0.62, 0.85, 0]), '#ccc']); break;
    case 'pole': P.push([place(CYL(0.035, 0.035, 3.0, 14), [0, 1.5, 0]), '#d8dce4'], [place(CYL(0.22, 0.24, 0.05, 20), [0, 0.025, 0]), '#b8bcc4'], [place(CYL(0.12, 0.12, 0.06, 16), [0, 2.98, 0]), '#b8bcc4']); break;   // chrome dance pole
    case 'speaker': P.push([place(BOX(0.6, 1.1, 0.5), [0, 0.55, 0]), '#16161a']); for (const [y, r] of [[0.32, 0.2], [0.78, 0.11]]) P.push([place(CYL(r, r, 0.03, 18), [0, y, -0.26], [Math.PI / 2, 0, 0]), '#2c2c32'], [place(CYL(r * 0.35, r * 0.35, 0.04, 12), [0, y, -0.27], [Math.PI / 2, 0, 0]), '#46464e']); break;
    case 'stool': P.push([place(CYL(0.19, 0.17, 0.08, 16), [0, 0.76, 0]), '#5a1840'], [place(CYL(0.03, 0.03, 0.72, 8), [0, 0.38, 0]), '#b8bcc4'], [place(CYL(0.18, 0.2, 0.03, 16), [0, 0.015, 0]), '#a8acb4'], [place(new THREE.TorusGeometry(0.14, 0.012, 6, 16), [0, 0.3, 0], [Math.PI / 2, 0, 0]), '#b8bcc4']); break;
    case 'discoball': P.push([place(CYL(0.008, 0.008, 0.6, 4), [0, 3.7, 0]), '#888']); break;   // the ball itself is lit, below
    case 'tv': P.push([place(BOX(0.9, 0.7, 0.5), [0, 1.25, 0]), '#2a2a2a'], [place(BOX(0.72, 0.52, 0.02), [0, 1.25, -0.255]), '#3a6a9a'], [place(BOX(1.2, 0.9, 0.6), [0, 0.45, 0]), '#6a4a2a']); for (let k = 0; k < 5; k++) P.push([place(BOX(0.2, 0.04, 0.12), [-0.4 + k * 0.05, 0.92 + k * 0.04, 0.1]), '#111']); break;
    case 'barrel': P.push([place(CYL(0.3, 0.3, 0.88, 14), [0, 0.44, 0]), '#3a6a8a']); for (const y of [0.12, 0.44, 0.76]) P.push([place(CYL(0.31, 0.31, 0.04, 14), [0, y, 0]), '#2a4a62']); P.push([place(CYL(0.29, 0.29, 0.01, 14), [0, 0.885, 0]), '#2e5470'], [place(CYL(0.04, 0.04, 0.02, 8), [0.15, 0.89, 0.05]), '#222']); break;
    case 'dummy': for (const x of [-0.1, 0.1]) P.push([place(CAP(0.07, 0.7, 8), [x, 0.45, 0]), '#e8d040']); P.push([place(CAP(0.17, 0.4, 10), [0, 1.15, 0], [0, 0, 0], [1, 1, 0.65]), '#e8d040'], [place(SPH(0.13, 12, 9), [0, 1.62, 0]), '#e8d040'], [place(BOX(0.22, 0.02, 0.02), [0, 1.64, -0.125]), '#111']);
      for (const x of [-0.24, 0.24]) P.push([place(CAP(0.055, 0.5, 8), [x, 1.08, 0], [0, 0, x > 0 ? 0.12 : -0.12]), '#e8d040']); break;
    case 'duck': P.push([place(SPH(0.25, 12, 9), [0, 0.2, 0], [0, 0, 0], [1.2, 0.8, 0.9]), '#f2d33c'], [place(SPH(0.15, 12, 9), [0.22, 0.48, 0]), '#f2d33c'], [place(new THREE.ConeGeometry(0.06, 0.14, 8), [0.4, 0.46, 0], [0, 0, -Math.PI / 2], [1, 1, 0.5]), '#e8702a'], [place(SPH(0.025, 6, 4), [0.33, 0.53, 0.07]), '#111'], [place(SPH(0.025, 6, 4), [0.33, 0.53, -0.07]), '#111']); break;
    case 'lamp': P.push([place(CYL(0.06, 0.09, 4, 8), [0, 2, 0]), '#3a3a3a'], [place(CYL(0.14, 0.16, 0.2, 8), [0, 0.1, 0]), '#333'], [place(CYL(0.025, 0.025, 0.6, 6), [0.28, 3.95, 0], [0, 0, Math.PI / 2]), '#3a3a3a'], [place(CYL(0.08, 0.18, 0.14, 10), [0.55, 3.88, 0]), '#2a2a2a']);
      break;
    case 'model': { const m = model(p.model, { hq: HQ }); if (p.scale) m.scale.setScalar(p.scale); g.add(m); break; }   // a real model file (glb.js, browserdev/assetbuild.py)
    default: break;
  }
  if ((p.type === 'palm' || p.type === 'tree') && p.fit > 0) {   // under a roof (a 5.5 m palm stood in the hospital's 3.6 m lobby, its crown through the ceiling): a potted plant that fits the room
    const k = Math.min(1, (p.fit - 0.85) / (p.type === 'palm' ? 5.5 : 4.7));   // in its pot (0.4 m) it ends 0.45 m under the ceiling
    if (k < 1) { for (const [geo] of [...P, ...L]) geo.scale(k, k, k).translate(0, 0.4, 0);
      P.push([place(CYL(0.36, 0.26, 0.46, 12), [0, 0.23, 0]), '#a4553a'], [place(CYL(0.33, 0.33, 0.03, 12), [0, 0.45, 0]), '#3a2c20']); g.userData.potted = k; }
  }
  if (P.length) g.add(new THREE.Mesh(merge(P), propMat()));
  if (L.length) g.add(new THREE.Mesh(merge(L), leafMat()));
  if (p.type === 'discoball') {   // a mirror ball: faceted, bright, slowly turning (game.js spins props with spin)
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 2), new THREE.MeshBasicMaterial({ color: '#dfe2f0' }));
    ball.geometry = ball.geometry.toNonIndexed(); ball.geometry.computeVertexNormals();
    const col = new Float32Array(ball.geometry.attributes.position.count * 3); for (let i = 0; i < col.length; i += 9) { const k = 0.55 + ((i * 2654435761) % 97) / 97 * 0.45; col.fill(k, i, i + 9); }
    ball.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3)); ball.material.vertexColors = true; ball.position.set(0, 3.3, 0); g.add(ball); g.userData.spin = ball;
  }
  if (p.type === 'lamp') { const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), basic('#ffe9a8')); bulb.position.set(0.55, 3.8, 0); g.add(bulb); }
  if (p.type === 'glass') {   // a pane that shatters when shot: thin frame + see-through glass
    const w = p.w || 2, h = p.h || 1.6, y0 = p.base || 1.0;
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), new THREE.MeshStandardMaterial({ color: 0xa8c8d8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.28, depthWrite: false }));
    pane.position.set(0, y0 + h / 2, 0); g.add(pane); g.userData.pane = pane;
    for (const [bw, bh, bx, by] of [[w + 0.08, 0.06, 0, y0], [w + 0.08, 0.06, 0, y0 + h], [0.06, h, -w / 2, y0 + h / 2], [0.06, h, w / 2, y0 + h / 2]]) { const f = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.07), new THREE.MeshStandardMaterial({ color: 0x4a4a4a, roughness: 0.6 })); f.position.set(bx, by, 0); g.add(f); }
  }
  // what a bullet can break: [height of its centre, radius]
  const BREAK = { tv: [1.25, 0.55], lamp: [3.85, 0.3], duck: [0.3, 0.35], speaker: [0.8, 0.5], stool: [0.4, 0.4], discoball: [3.3, 0.5], barrel: [0.6, 0.5], glass: [(p.base || 1) + (p.h || 1.6) / 2, Math.max(p.w || 2, p.h || 1.6) / 2] };
  if (BREAK[p.type]) g.userData.breakable = { cy: BREAK[p.type][0], r: BREAK[p.type][1], kind: p.type, w: p.w || 2 };
  g.position.set(p.x, p.y || 0, p.z); g.rotation.y = p.rot || 0;
  return g;
}
