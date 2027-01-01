// First-person arms: a real rigged pair of arms (models/fparms.glb, CC BY "FREE [FPS Arms] GameReady - RIGGED" by
// bamenwo05: tactical fingerless gloves with their own photo textures, every finger jointed), wearing the team's sleeve
// in a photographed nylon weave. The shoulders stay put under the camera; each frame the hands are put on the gun with
// two-bone IK (shoulder -> elbow -> wrist, the elbow hanging down and out like a person's) and turned to a hold made for
// that kind of weapon, then the fingers close round what they hold: the trigger hand round the pistol grip with the
// index finger at the trigger, the support hand under the handguard / round the pump / round the firing hand on a pistol.
// The hand targets ride the gun's own moving parts (the reload's support-hand path, the pump, the bolt), so the hands
// follow every reload, rack, draw, recoil and inspect the gun group already does. Until the file has loaded (and on
// Performance, where the light file is used) nothing changes: the built arms stay.
import * as THREE from '../sdk/three.module.min.js';
import { loadGLB, modelManifest, modelFile } from './glb.js';
import { gunSurface, isBuiltArm } from './models.js';
import { gunField, fieldAt } from './grasp.js';

let SRC = null, SRCK = '';
export function loadArms(tier = 'hi') {
  if (SRCK === tier && SRC) return SRC; SRCK = tier;
  SRC = modelManifest().then((m) => (m.fparms ? loadGLB(modelFile(m.fparms, tier)) : null)).catch(() => null);
  SRC.then((g) => { READY = g; });
  return SRC;
}
let READY = null;
export const armsReady = () => !!READY;

function cloneRig(src) {
  const c = src.clone(true), a = [], b = []; src.traverse((o) => a.push(o)); c.traverse((o) => b.push(o));
  const map = new Map(a.map((o, i) => [o, b[i]]));
  b.forEach((o, i) => { if (o.isSkinnedMesh) { const sk = a[i].skeleton; o.bind(new THREE.Skeleton(sk.bones.map((x) => map.get(x)), sk.boneInverses), o.bindMatrix); o.frustumCulled = false; } });
  return c;
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
const sleeveMats = new Map();
function sleeveMat(col) {
  if (!sleeveMats.has(col)) sleeveMats.set(col, gunSurface(new THREE.MeshStandardMaterial({ color: new THREE.Color(col), metalness: 0, roughness: 0.92, envMapIntensity: 0.35, side: THREE.DoubleSide }), 'gcloth', { tile: 24, normal: 1.8, albedo: 1.0, rough: 0.1 }));
  return sleeveMats.get(col);
}
// one hold: where the wrist goes and how the hand is turned, in the gun's own space (x right, y up, -z down the barrel),
// and how far each finger closes (0 straight .. 1 a fist): [thumb, index, middle, ring, little]
// fwd: wrist -> middle knuckle; palm: the way the palm faces
export const HOLD = {
  // the trigger hand: the web of the hand high on the back of the grip, palm on its right side, knuckles down the front
  // strap; the fingers wrap round to the left side, the index finger lies on the trigger
  // (the hand's line 9 degrees out to the right and 1.5 cm higher than it was: turned 13 degrees in, its knuckles stood on the grip's far side, the index 4 to 5 cm across behind the grip, never at the trigger)
  grip: { at: [0.03, 0.045, 0.055], fwd: [0.15, -0.2, -0.95], palm: [-1, 0, 0.1], curl: [0.55, 0.42, 0.95, 1.0, 1.0] },
  // the support hand under a handguard: palm up against it, the hand turned forward-right, fingers up round the far
  // side, thumb along the near side
  // (palm: solve() takes the knuckle line from it and the left hand is the right's mirror, so for this hand [0, -1] turns the palm UP; with [0, 1] the back of the hand was up and the
  // fingers closed down into a fist hanging 2 to 3 cm under every handguard, the thumb on the far side; the wrist 1.3 cm higher puts the palm on the underside, harness close1_fp.mjs)
  // (fwd 55 degrees across the gun, not 30: at 30 the knuckle line ran along the gun's width, so the fingers folded in a plane along the barrel, up INTO the underside, and on a
  // narrow gun out of its near side; across it they fold round the section, up the far side. The wrist 1.5 cm nearer the near side keeps the palm under the middle. fitFingers
  // then seats the palm and stops each finger at the surface; harness fingers_fp.mjs)
  fore: { at: [-0.045, -0.032, 0.06], fwd: [0.8, 0.15, -0.58], palm: [0, -1, -0.2], curl: [0.35, 0.7, 0.8, 0.85, 0.9] },
  under: { at: [-0.03, -0.032, 0.07], fwd: [0.5, 0.2, -0.84], palm: [0, -1, -0.2], curl: [0.35, 0.7, 0.8, 0.85, 0.9] },
  // a vertical foregrip (M4A4, SCAR-20, FAMAS, AUG, MP7, MP9): the support hand wraps it as the trigger hand wraps the pistol grip, from the other
  // side: palm on its left side, web of the hand up under the rail, fingers round the front to the right side, thumb over the top along the left
  vgrip: { at: [-0.025, 0.016, 0.075], fwd: [0.2, -0.25, -0.95], palm: [-1, 0, -0.1], curl: [0.2, 0.9, 0.95, 1.0, 1.0] },
  // a pump: the same, a fuller grip round the forend
  pump: { at: [-0.045, -0.029, 0.02], fwd: [0.8, 0.2, -0.58], palm: [0, -1, -0.2], curl: [0.45, 0.85, 0.95, 1.0, 1.0] },
  // a pistol's support hand: palm on the left of the grip over the firing hand's fingers, thumb forward along the frame
  pistol: { at: [-0.035, 0.012, 0.03], fwd: [0.32, -0.35, -0.88], palm: [1, 0, 0.1], curl: [0.15, 0.95, 1.0, 1.0, 1.0] },
  // a knife: a fist round the handle, edge forward; the support hand rests low, open
  knife: { at: [0.02, 0.0, 0.045], fwd: [-0.15, -0.4, -0.9], palm: [-1, 0, 0.1], curl: [0.7, 0.95, 1.0, 1.0, 1.0] },
  // the support hand over the top of the gun (a charging handle pulled, a slide racked or press-checked): palm down,
  // fingers across to the right side
  over: { at: [-0.025, 0.012, 0.015], fwd: [0.85, -0.25, -0.45], palm: [0, -1, 0], curl: [0.45, 0.9, 0.95, 1.0, 1.0] },
  // the support hand round a magazine (pulled out, brought up, seated): palm on its left side, fingers round the front
  mag: { at: [-0.032, -0.02, 0.0], fwd: [0.2, -0.35, -0.9], palm: [1, 0, 0.1], curl: [0.3, 0.75, 0.85, 0.9, 0.95] },
  // a grenade or the bomb: the hand round it
  ball: { at: [0.03, -0.01, 0.05], fwd: [-0.3, -0.15, -0.94], palm: [-1, 0.2, 0], curl: [0.6, 0.6, 0.65, 0.7, 0.75] },
};
// the trigger finger off the trigger: how far it curls (0 straight: it then lies along the frame above the guard)
export const IDX_REST = { curl: 0.05 };
const _curlR = [0, 0, 0, 0, 0];
export const SIGN = { R: -1, L: -1 };   // measured: which way the knuckle line runs for a given palm, per hand
const FING = ['Finger_1', 'Finger_2', 'Finger_3', 'Finger_4', 'Finger_5'];   // thumb, index, middle, ring, little (from the bind pose: 1 sits by the wrist)

const skinMats = new Map();
function skinMat(col) {   // a bare forearm: smooth skin, no weave
  if (!skinMats.has(col)) skinMats.set(col, new THREE.MeshStandardMaterial({ color: new THREE.Color(col), metalness: 0, roughness: 0.55, envMapIntensity: 0.3, side: THREE.DoubleSide }));
  return skinMats.get(col);
}
export function makeArms(sleeve = '#5e5440', bare = false) {
  if (!READY) return null;
  const root = cloneRig(READY.scene), B = {};
  root.traverse((o) => {
    if (o.isBone) B[o.name.replace(/_\d+$/, '').replace(/_end$/, '_end')] = o;
    if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; o.renderOrder = 1;
      if (/arm/i.test(o.material.name || '') && !/hand/i.test(o.material.name || '')) o.material = bare ? skinMat(sleeve) : sleeveMat(sleeve); else { o.material = o.material.clone(); o.material.envMapIntensity = 0.45; } }
  });
  root.updateMatrixWorld(true);
  const side = (s) => {
    const S = { s, up: B['Arm_1.' + s], lo: B['Arm_2.' + s], hand: B['Hand_1.' + s], palm: B['Hand_2.' + s], fingers: [] };
    if (!S.up || !S.lo || !S.hand) return null;
    // the rest frame of the hand (from the file's own pose): fingers' direction and the knuckle line
    const w = S.hand.getWorldPosition(new THREE.Vector3()), mid = B['Finger_3_1.' + s].getWorldPosition(new THREE.Vector3()), idx = B['Finger_2_1.' + s].getWorldPosition(new THREE.Vector3()), lit = B['Finger_5_1.' + s].getWorldPosition(new THREE.Vector3());
    const f = mid.clone().sub(w).normalize(), ac = lit.clone().sub(idx); ac.addScaledVector(f, -ac.dot(f)).normalize();
    S.rest = new THREE.Matrix4().makeBasis(f, ac, new THREE.Vector3().crossVectors(f, ac)); S.q0 = S.hand.getWorldQuaternion(new THREE.Quaternion());
    S.restInvQ = new THREE.Quaternion().setFromRotationMatrix(S.rest).invert();
    S.palmN = new THREE.Vector3().crossVectors(f, ac).multiplyScalar(s === 'R' ? 1 : -1);
    for (const fn of FING) { const ch = []; for (let k = 1; k <= 4; k++) { const b = B[`${fn}_${k}.${s}`]; if (b) ch.push({ b, q0: b.quaternion.clone() }); } S.fingers.push(ch); }
    S.tips = FING.map((fn, i) => B[`${fn}_${S.fingers[i].length}.${s}_end`] || null); S.axF = new THREE.Vector3(); S.fit = null;   // (the fingertips' end bones, and the axis the fingers close about as the hand is now turned: fitFingers reads both)
    // the axis each finger closes about (in the hand's rest frame): across the knuckles, so the tips go to the palm
    S.curlAxis = ac.clone().multiplyScalar(s === 'R' ? -1 : 1);
    S.la = S.up.getWorldPosition(new THREE.Vector3()).distanceTo(S.lo.getWorldPosition(new THREE.Vector3())); S.lb = S.lo.getWorldPosition(new THREE.Vector3()).distanceTo(w);
    S.sh0 = S.up.position.clone();
    return S;
  };
  const R = side('R'), L = side('L');
  if (!R || !L) return null;
  const A = { root, B, R, L, sleeve };
  A.dispose = () => { root.traverse((o) => { if (o.isMesh && o.material && !sleeveMats.has(A.sleeve)) o.material.dispose && o.material.dispose(); }); };
  return A;
}

// where a hold puts the wrist and how it turns the hand, in world space, from an object's frame
function holdWorld(obj, anchor, H, outP, outF, outA, scale = 1) {
  obj.updateWorldMatrix(true, false);
  outP.set(anchor.x + H.at[0] * scale, anchor.y + H.at[1] * scale, anchor.z + H.at[2] * scale).applyMatrix4(obj.matrixWorld);
  outF.set(...H.fwd).transformDirection(obj.matrixWorld); outA.set(...H.palm).transformDirection(obj.matrixWorld);   // (the palm; solve() turns it into the knuckle line)
}
// two-bone IK (world space), the elbow toward the pole; the wrist then takes the hold's turn
function solve(S, target, fwd, across, pole, curl, grip) {
  const up = S.up, lo = up.children.includes(S.lo) ? S.lo : S.lo, hand = S.hand;
  up.position.copy(S.sh0); up.updateMatrixWorld(true);
  const a = up.getWorldPosition(_a), la = S.la, lb = S.lb;
  // out of reach: the shoulder comes forward (it does when you reach out to a long handguard), never the hand off the gun
  let d = target.distanceTo(a); const reach = (la + lb) * 0.985;
  if (d > reach) { const k = d - reach; _b.copy(target).sub(a).normalize().multiplyScalar(k); up.parent.updateWorldMatrix(true, false); _m.copy(up.parent.matrixWorld).invert(); _c.copy(a).add(_b).applyMatrix4(_m); up.position.copy(_c); up.updateMatrixWorld(true); up.getWorldPosition(a); d = target.distanceTo(a); }
  const dd = Math.min(Math.max(d, Math.abs(la - lb) + 1e-3), la + lb - 1e-4), dir = _b.copy(target).sub(a).normalize();
  const cosA = (la * la + dd * dd - lb * lb) / (2 * la * dd), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const n = _c.copy(pole).sub(a); n.addScaledVector(dir, -n.dot(dir)); if (n.lengthSq() < 1e-8) n.set(0, -1, 0); n.normalize();
  const elbow = _d.copy(a).addScaledVector(dir, la * cosA).addScaledVector(n, la * sinA);
  aim(up, lo.getWorldPosition(_e), elbow);
  aim(lo, hand.getWorldPosition(_e), target);
  // the hand: its rest frame (fingers, knuckle line) onto the hold's
  const f = fwd.clone().normalize(), pa = across.clone(); pa.addScaledVector(f, -pa.dot(f)).normalize();
  const ac = new THREE.Vector3().crossVectors(f, pa).multiplyScalar(S.s === 'R' ? SIGN.R : SIGN.L);   // the knuckle line from the palm (each hand is the other's mirror)
  _m2.makeBasis(f, ac, _e.crossVectors(f, ac));
  _q.setFromRotationMatrix(_m2).multiply(S.restInvQ).multiply(S.q0);
  hand.parent.getWorldQuaternion(_q2).invert(); hand.quaternion.copy(_q2.multiply(_q)); hand.updateMatrixWorld(true);
  // fingers: each joint closes about the knuckle line (as the hand is now turned); the thumb about its own, less
  S.fingers.forEach((ch) => ch.forEach((j) => j.b.quaternion.copy(j.q0)));
  hand.updateMatrixWorld(true);
  const dq = hand.getWorldQuaternion(_q2).multiply(_q.copy(S.q0).invert()), axF = _ax2.copy(S.curlAxis).applyQuaternion(dq).normalize(), fN = _ax3.copy(f); S.axF.copy(axF);
  S.fingers.forEach((ch, i) => { const k = curl[i] ?? 0.5, per = i === 0 ? [0.2, 0.35, 0.45, 0.35] : [0.95, 1.25, 0.9, 0.6];
    const ax = i === 0 ? _e.copy(axF).multiplyScalar(0.5).addScaledVector(fN, S.s === 'R' ? -0.8 : 0.8).normalize() : axF;
    ch.forEach((j, n2) => turnWorld(j.b, ax, (per[n2] || 0.5) * k)); });
  void grip;
}
const _ax = new THREE.Vector3(), _ax2 = new THREE.Vector3(), _ax3 = new THREE.Vector3(), _tq = new THREE.Quaternion(), _tq2 = new THREE.Quaternion();
function turnWorld(b, axis, ang) { b.parent.getWorldQuaternion(_tq); _ax.copy(axis).applyQuaternion(_tq.invert()).normalize(); b.quaternion.premultiply(_tq2.setFromAxisAngle(_ax, ang)); b.updateMatrixWorld(true); }
function aim(b, from, to) {   // turn b so its child at `from` points at `to`
  const p = b.getWorldPosition(new THREE.Vector3()), u = from.clone().sub(p).normalize(), v = to.clone().sub(p).normalize();
  _tq.setFromUnitVectors(u, v); b.getWorldQuaternion(_tq2); _tq.multiply(_tq2); b.parent.getWorldQuaternion(_tq2).invert(); b.quaternion.copy(_tq2.multiply(_tq)); b.updateMatrixWorld(true);
}

// the support thumb along the gun: its two outer bones turned to point along dir (world); in: towards the gun's middle, up: towards its top, as parts of the way down the barrel
export const THUMB_LAY = { in: 0.3, up: 0.12, upV: -0.35 };   // (upV: on a vertical grip the hand sits up under the rail, so the thumb runs a little down its side: level it stood over the top at the front)
const _tD = new THREE.Vector3(), _tP = new THREE.Vector3(), _tC = new THREE.Vector3(), _tT = new THREE.Vector3();
function layThumb(S, dir) { const ch = S.fingers[0]; S.hand.updateMatrixWorld(true);
  for (let i = 1; i < ch.length - 1; i++) { const b = ch[i].b, c = ch[i + 1].b; b.getWorldPosition(_tP); c.getWorldPosition(_tC); const len = _tC.distanceTo(_tP); aim(b, _tC.clone(), _tT.copy(_tP).addScaledVector(dir, len)); } }
// The support fingers fitted to the gun they hold. One fixed curl for every gun put the fingers of a hand under a narrow handguard or pump THROUGH it
// (a whole finger out of the Nova's pump on the near side, tips through the UMP's and M249's rails, the AK's vents, the Bizon's tube). Here the
// gun's own surface (grasp.js gunField: distance to the nearest surface on a 4 mm grid, gun space) is read, and each finger closes the way a hand
// closes on a bar: all three joints together, each one stopping when a further turn would push flesh of the bones it carries into the gun or the
// tip up over the gun's top line (a claw over the rail). So a wide handguard takes a flat hand and a narrow tube a tighter one, and no finger
// passes a surface (the sweep's steps move a fingertip under 5 mm, less than a finger is thick, so it meets the outside of a hollow handguard
// before it could jump into it). A finger that meets nothing keeps the hold's curl. The flesh: each finger bone as a rounded bar, radius from the
// arms' own skin (vertices weighted to each bone, fparms.glb, harness fingers_rig.mjs), 2 mm to the palm side.
export const FIT = { on: true, tol: 0.001, step: 0.04, rate: [1, 1.15, 0.8], cap: [1.45, 1.75, 1.25], lift: 0.5, touch: 0.004, c: 0.002, palm: 0.012, seat: 0.001, dropMax: 0.035, over: 1.25, open: [-0.5, -0.9, -0.35] };
const FR = [null, [0.0105, 0.0088, 0.0068], [0.011, 0.0094, 0.0072], [0.0108, 0.0085, 0.0066], [0.0096, 0.0072, 0.0052]];   // index, middle, ring, little: [first, middle, end bone] (metres)
const SMP = [[0.55, 1], [0.5, 1], [0.45, 0.9]], FPER = [0.95, 1.25, 0.9];   // where along each bone the flesh is read; FPER: solve()'s per-joint share of a hold's curl
const _fi = new THREE.Matrix4(), _fk = new THREE.Matrix4(), _fv = new THREE.Vector3(), _fs = new THREE.Vector3(), _fw = new THREE.Vector3(), _fkG = new THREE.Vector3(), FP = [0, 1, 2, 3].map(() => new THREE.Vector3()), FV = [0, 1, 2].map(() => new THREE.Vector3()), FPEN = [0, 0, 0], FTH = [0, 0, 0], FTH2 = [0, 0, 0];
let FGAP = 0;
// one fold of one finger (gun space): the flesh inside the gun per bone (FPEN, metres summed), and the least gap (FGAP)
let FXR = null;
function foldCost(f, r, th) { const k = _fkG; let cum = 0, bx = FP[0].x, by = FP[0].y, bz = FP[0].z; FGAP = 9;
  for (let j = 0; j < 3; j++) { cum += th[j]; const v = FV[j], c = Math.cos(cum), s = Math.sin(cum), kd = (k.x * v.x + k.y * v.y + k.z * v.z) * (1 - c);
    _fs.set(v.x * c + (k.y * v.z - k.z * v.y) * s + k.x * kd, v.y * c + (k.z * v.x - k.x * v.z) * s + k.y * kd, v.z * c + (k.x * v.y - k.y * v.x) * s + k.z * kd); _fw.crossVectors(k, _fs).normalize();
    let pen = 0; for (const t of SMP[j]) { const x = bx + _fs.x * t + _fw.x * FIT.c, y = by + _fs.y * t + _fw.y * FIT.c, z = bz + _fs.z * t + _fw.z * FIT.c; let d = fieldAt(f, x, y, z) - r[j];
      if (j && f.top) { const iz = Math.max(0, Math.min(f.nz - 1, Math.round((z - f.z0) / 0.004 - 0.5))), tp = f.top[iz]; if (tp > -1 && x < FXR[iz] + 0.5 * r[j]) d = Math.min(d, tp - y - FIT.lift * r[j]); }   // (and never up over the top line where it is over the gun: fingertips on the top of a rail read as a claw; beside a narrow gun the finger may stand higher, and closes until it meets it)
      if (d < FGAP) FGAP = d; if (d < -FIT.tol) pen += -FIT.tol - d; }
    FPEN[j] = pen; bx += _fs.x; by += _fs.y; bz += _fs.z; }
  return FPEN; }
// the support hand's knuckles and palm against the gun (metres, - inside): the least flesh gap of the knuckle line and the middle of the palm as balls
function palmGap(S, vm, f, shiftZ) { vm.updateWorldMatrix(true, false); const sW = _fv.setFromMatrixColumn(vm.matrixWorld, 0).length(); _fi.copy(vm.matrixWorld).invert(); let gap = 9;
  const at = (p, r) => { p.applyMatrix4(_fi).multiplyScalar(sW); p.z -= shiftZ; gap = Math.min(gap, fieldAt(f, p.x, p.y, p.z) - r); };
  for (let i = 1; i < 5; i++) at(S.fingers[i][0].b.getWorldPosition(FP[0]), FR[i][0] + 0.001);
  at(S.hand.getWorldPosition(FP[0]).lerp(S.fingers[2][0].b.getWorldPosition(FP[1]), 0.6), FIT.palm); return gap; }
const penFrom = (j) => { let p = 0; for (let i = j; i < 3; i++) p += FPEN[i]; return p; };
export function fitFingers(S, vm, H, shiftZ = 0) {
  const f = gunField(vm); if (!f) return false;   // (built over a few frames: until then the hold's own curl)
  vm.updateWorldMatrix(true, false); const sW = _fv.setFromMatrixColumn(vm.matrixWorld, 0).length(); _fi.copy(vm.matrixWorld).invert(); _fk.multiplyMatrices(_fi, S.hand.matrixWorld);
  let key = f.key + '|' + (H.curl.join()) + '|' + Math.round(shiftZ * 2000); for (let i = 0; i < 16; i++) key += ',' + Math.round(_fk.elements[i] * (i % 4 === 3 || i > 11 ? 2000 * sW : 500));   // (hand in gun space to half a millimetre: the same as last frame, the same fold)
  const ch4 = S.fingers.slice(1);
  if (!S.fit || S.fit.key !== key) {
    ch4.forEach((ch) => ch.forEach((j) => j.b.quaternion.copy(j.q0))); S.hand.updateMatrixWorld(true);
    _fkG.copy(S.axF).transformDirection(_fi); const out = [];
    if (!f.xmax) { const X = f.xmax = new Float32Array(f.nz).fill(-9); for (let z = 0; z < f.nz; z++) for (let y = 0; y < f.ny; y++) for (let x = f.nx - 1; x >= 0; x--) if (f.g[z * f.sxy + y * f.nx + x] * 0.00025 < 0.0025) { X[z] = Math.max(X[z], f.x0 + (x + 0.5) * 0.004); break; } }   // (the gun's far side, slice by slice, at any height)
    FXR = f.xmax;
    ch4.forEach((ch, n) => { const i = n + 1, r = FR[i], tip = S.tips[i]; if (ch.length < 3 || !tip) { out.push(null); return; }
      for (let j = 0; j < 4; j++) { (j < 3 ? ch[j].b : tip).getWorldPosition(FP[j]).applyMatrix4(_fi).multiplyScalar(sW); FP[j].z -= shiftZ; }
      for (let j = 0; j < 3; j++) FV[j].subVectors(FP[j + 1], FP[j]);
      // close all three joints together; a joint stops when its turn would push any bone it carries further into the gun (or over its top)
      let b0 = 0, b1 = 0, bp = Infinity; for (let a = 0; a >= FIT.open[0] - 1e-6; a -= 0.1) for (let c = 0; c >= FIT.open[1] - 1e-6; c -= 0.1) { FTH[0] = a; FTH[1] = c; FTH[2] = Math.max(FIT.open[2], 0.4 * c); foldCost(f, r, FTH); const p = FPEN[0] + FPEN[1] + FPEN[2] + 0.0004 * (-a - c); if (p < bp - 1e-6) { bp = p; b0 = a; b1 = c; } }   // (the file's hand is half closed, the middle joints 50 degrees: where that already lies in the gun, a knuckle under a narrow tube, the finger first opens, up to FIT.open (radians, root/middle/end), to lie along the underside)
      FTH[0] = b0; FTH[1] = b1; FTH[2] = Math.max(FIT.open[2], 0.4 * b1);
      foldCost(f, r, FTH); let cur = [FPEN[0], FPEN[1], FPEN[2]], mv = 7, touched = FGAP < FIT.touch;
      for (let it = 0; it < 120 && mv; it++) for (let j = 0; j < 3; j++) { if (!(mv & (1 << j))) continue;
        FTH2[0] = FTH[0]; FTH2[1] = FTH[1]; FTH2[2] = FTH[2]; FTH2[j] += FIT.step * FIT.rate[j]; if (FTH2[j] > Math.min(FIT.cap[j], FPER[j] * (H.curl[i] ?? 0.8) * FIT.over)) { mv &= ~(1 << j); continue; }
        const was = cur[j] + (j < 1 ? cur[1] : 0) + (j < 2 ? cur[2] : 0); foldCost(f, r, FTH2);
        if (penFrom(j) > was + 1e-5) { mv &= ~(1 << j); touched = true; continue; }
        FTH[j] = FTH2[j]; cur = [FPEN[0], FPEN[1], FPEN[2]]; if (FGAP < FIT.touch) touched = true; }
      let th = [FTH[0], FTH[1], FTH[2]];
      if (!touched) { const k = H.curl[i] ?? 0.5, o = FPER.map((p) => p * k); foldCost(f, r, o); if (FPEN[0] + FPEN[1] + FPEN[2] === 0) th = o; }   // nothing in reach: the hold's own curl
      if (FIT.log) { foldCost(f, r, th); FIT.log.push({ i, th: th.map((x) => +x.toFixed(2)), touched, pen: FPEN.map((x) => +(x * 1000).toFixed(1)), gap: +(FGAP * 1000).toFixed(1), P: FP.map((p) => p.toArray().map((x) => +(x * 100).toFixed(1))) }); }   // (tools: harness fingers_probe.mjs)
      out.push(th); });
    S.fit = { key, th: out }; }
  // the fold onto the bones, as solve() turns them: each joint about the same axis, the outer ones carried by the inner
  ch4.forEach((ch, n) => { const th = S.fit.th[n]; if (!th) return; ch.forEach((j) => j.b.quaternion.copy(j.q0)); S.hand.updateMatrixWorld(true); for (let j = 0; j < 3; j++) turnWorld(ch[j].b, S.axF, th[j]); });
  return true;
}
const _hm = new THREE.Matrix4(), _href = { updateWorldMatrix() {}, matrixWorld: null };
const _tR = new THREE.Vector3(), _fR = new THREE.Vector3(), _aR = new THREE.Vector3(), _tL = new THREE.Vector3(), _fL = new THREE.Vector3(), _aL = new THREE.Vector3(), _pole = new THREE.Vector3();
// per frame, after the gun group has been posed: kind 'rifle' | 'pistol' | 'shotgun' | 'knife' | 'ball'
export function poseArms(A, vm, kind, cam) {
  const ud = vm.userData; if (!A || !ud) return;
  // the shoulders: under and behind the eye, the support side a little forward and in (a shooter's stance)
  A.root.position.set(0, -1.52, 0.16); A.root.updateMatrixWorld(true);
  const sc = vm.scale.x || 1;
  const grip = ud.grip || new THREE.Vector3();
  // a knife turned in the fingers (a flip): the hand holds where it was, the blade spins about its own length
  let ref = vm;
  if (ud.holdSpin) { vm.updateWorldMatrix(true, false); _hm.copy(vm.matrixWorld).multiply(_m.makeRotationZ(-ud.holdSpin)); ref = _href; _href.matrixWorld = _hm; }
  if (kind === 'knife' || kind === 'ball') {
    holdWorld(ref, grip, HOLD[kind], _tR, _fR, _aR, 1 / sc);
    solve(A.R, _tR, _fR, _aR, _pole.set(0.6, -0.9, 0.3).add(_tR), HOLD[kind].curl);
    // the free hand: low and relaxed, out of the way
    _tL.set(-0.2, -0.36, -0.3); _fL.set(0.2, 0.3, -0.93); _aL.set(0.9, 0.2, 0.2);
    solve(A.L, _tL, _fL, _aL, _pole.set(-0.6, -0.9, 0.3).add(_tL), [0.3, 0.35, 0.4, 0.45, 0.5]);
    return;
  }
  holdWorld(vm, grip, HOLD.grip, _tR, _fR, _aR, 1 / sc);
  { const k = ud.trigK === undefined ? 1 : Math.max(0, Math.min(1, ud.trigK)), c = HOLD.grip.curl; _curlR[0] = c[0]; _curlR[1] = IDX_REST.curl + (c[1] - IDX_REST.curl) * k; _curlR[2] = c[2]; _curlR[3] = c[3]; _curlR[4] = c[4];   // the trigger finger: on the trigger (the hold's own curl) while aiming or firing, laid straight along the frame otherwise (game.js sets ud.trigK)
    solve(A.R, _tR, _fR, _aR, _pole.set(0.7, -0.9, 0.35).add(_tR), _curlR); }
  const arm = ud.leftArm, lh = ud.leftHand || grip;
  const H = ud.lhHold && HOLD[ud.lhHold] ? HOLD[ud.lhHold] : kind === 'pistol' ? HOLD.pistol : kind === 'shotgun' ? HOLD.pump : ud.vgrip ? HOLD.vgrip : ud.fore ? HOLD.fore : HOLD.under;   // (under: a gun with no handguard, the MAC-10, keeps the old palm-up hand under the grip; held as a pistol the hand could not reach it)   // (a reload or an inspect turns the hand for what it is doing)
  if (arm) holdWorld(arm, lh, H, _tL, _fL, _aL, 1 / sc); else holdWorld(vm, lh, H, _tL, _fL, _aL, 1 / sc);
  const onFore = FIT.on && (H === HOLD.fore || H === HOLD.pump), shZ = H === HOLD.pump && ud.pump ? ud.pump.position.z * sc : 0;
  if (onFore) { const dk = H === HOLD.pump ? 'pump' : 'fore', dr = ud._fpDrop || (ud._fpDrop = {});   // the hand seated: raised or lowered until its knuckles and palm lie on the underside (they stood 1 cm inside the Nova's tube, 3 cm under the M249's), measured once a gun at the hold's rest
    if (dr[dk] === undefined && !ud.lhHold && !(ud.leftArm && ud.leftArm.position.lengthSq() > 1e-8)) { const f = gunField(vm); if (f) { let d = 0; _tD.set(0, -1, 0).transformDirection(vm.matrixWorld);
      for (let it = 0; it < 8; it++) { _tP.copy(_tL).addScaledVector(_tD, d); solve(A.L, _tP, _fL, _aL, _pole.set(-0.75, -0.9, 0.25).add(_tP), H.curl); const g = palmGap(A.L, vm, f, shZ) - FIT.seat; if (Math.abs(g) < 0.0005) break; d = Math.max(-FIT.dropMax, Math.min(FIT.dropMax, d - 0.9 * g)); } dr[dk] = d; } }
    if (dr[dk]) _tL.addScaledVector(_tD.set(0, -1, 0).transformDirection(vm.matrixWorld), dr[dk]); }
  solve(A.L, _tL, _fL, _aL, _pole.set(-0.75, -0.9, 0.25).add(_tL), H.curl);
  if (onFore) fitFingers(A.L, vm, H, shZ);   // (on a pump the hand rides the forend: the gun's surface is read where the forend stands at rest)
  if (H === HOLD.fore || H === HOLD.vgrip || H === HOLD.pump || H === HOLD.under) {   // the support thumb laid along the near side of the gun, pointing down the barrel (turned by the hold's fixed curl it stood out over the rail or under it, a separate piece)
    vm.updateWorldMatrix(true, false); _tD.set(THUMB_LAY.in, H === HOLD.vgrip ? THUMB_LAY.upV : THUMB_LAY.up, -1).transformDirection(vm.matrixWorld); layThumb(A.L, _tD); }
}
// the gun's built arm meshes: hidden while the real arms hold it (they come back if the real arms go)
export function hideBuiltArms(vm, hide = true) {
  vm.traverse((o) => { if (o.isMesh && isBuiltArm(o)) o.visible = !hide; });
}
