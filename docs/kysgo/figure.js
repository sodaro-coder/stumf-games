// Stylised figures on the game's own skeleton: the story's two children (Frank at eleven, his little brother Danny).
// A child is never a person body made small and never a realistic child's body: it is the simple figure the party's
// children are (setpieces.js kid): a big round head with two dark eyes and no other face, a short round body, short
// thick limbs, mitten hands, plain clothes in flat colours. Here it is skinned to the soldier's bones so it walks,
// turns, sits and falls with every clip and pose the bodies share (chars.js makeSoldier, look.figure).
// The bones take a child's proportions (legs and forearms shorter, the spine as it is; the hips come down to match and
// the clips' hip path with them, as people.js does for each person's own joints). Each limb is one tube along its bones,
// both bones sharing the ring at a joint, so an elbow or a knee bends round, not as two sticks. One skinned mesh, one
// material, vertex colours: one draw call. No texture, no file to load.
import * as THREE from '../sdk/three.module.min.js';
import { litPatch } from './world.js';

// how much of the rig each part keeps: thigh and shin, upper arm and forearm, the spine's links (all from the rig at rest)
const K0 = { leg: 0.74, arm: 0.8, fore: 0.78, spine: 1.04 };
let MAT = null;
const mat = () => MAT || (MAT = litPatch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }), 'body'));
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _m = new THREE.Matrix4(), _n = new THREE.Matrix3();

// a growing list of skinned points: position (world, at rest), normal, colour, up to two bones each
function sink() {
  const P = [], N = [], C = [], SI = [], SW = [], I = []; let n = 0;
  return { P, N, C, SI, SW, I, get n() { return n; },
    pt(p, nr, col, b0, b1 = b0, w1 = 0) { P.push(p.x, p.y, p.z); N.push(nr.x, nr.y, nr.z); C.push(col.r, col.g, col.b); SI.push(b0, b1, 0, 0); SW.push(1 - w1, w1, 0, 0); return n++; },
    tri(a, b, c) { I.push(a, b, c); } };
}
// a tube along points pts[i] with radii [across, depth] (ra[i], rb[i]); ring k of segment j is driven by bone bi[j], shared half and half with
// the next bone at the joint. col(j, s) is the colour of a ring (segment j, s 0..1 along it). Closed with a round end at each end
function tube(S, pts, ra, rb, bi, col, sides = 14, per = 6) {
  const rings = []; const last = pts.length - 2;
  for (let j = 0; j <= last; j++) for (let k = j === 0 ? 0 : 1; k <= per; k++) {
    const s = k / per, c = new THREE.Vector3().lerpVectors(pts[j], pts[j + 1], s), d = new THREE.Vector3().subVectors(pts[j + 1], pts[j]).normalize();
    let b0 = bi[j], b1 = b0, w = 0; if (s < 0.25 && j > 0) { b1 = bi[j - 1]; w = 0.5 * (1 - s / 0.25); } else if (s > 0.75 && j < last) { b1 = bi[j + 1]; w = 0.5 * (s - 0.75) / 0.25; }
    rings.push({ c, d, a: THREE.MathUtils.lerp(ra[j], ra[j + 1], s), b: THREE.MathUtils.lerp(rb[j], rb[j + 1], s), b0, b1, w, col: col(j, s) }); }
  // each ring's direction: the mean of the segments meeting there (no pinch at a bend)
  for (let i = 1; i < rings.length - 1; i++) rings[i].d = rings[i].d.clone().add(rings[i + 1].d).normalize();
  const up0 = new THREE.Vector3(), idx = [], ring = (R, cl) => { up0.set(0, 0, 1); if (Math.abs(R.d.z) > 0.9) up0.set(0, 1, 0); _e1.crossVectors(R.d, up0).normalize(); _e2.crossVectors(_e1, R.d).normalize();
    const row = []; for (let q = 0; q < sides; q++) { const t = q / sides * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t); _v.copy(R.c).addScaledVector(_e1, cs * R.a).addScaledVector(_e2, sn * R.b); _a.copy(_e1).multiplyScalar(cs / R.a).addScaledVector(_e2, sn / R.b).normalize(); row.push(S.pt(_v, _a, cl, R.b0, R.b1, R.w)); } return row; };
  for (const R of rings) idx.push(ring(R, R.col));
  // where the colour changes (a sleeve's end, the waist) the cloth stops at an edge: a second row of points in the same place carries the first colour up to it
  for (let i = 0; i + 1 < idx.length; i++) { const nx = rings[i].col.equals(rings[i + 1].col) ? idx[i + 1] : ring(rings[i + 1], rings[i].col);
    for (let q = 0; q < sides; q++) { const a = idx[i][q], b = idx[i][(q + 1) % sides], c = nx[q], d = nx[(q + 1) % sides]; S.tri(a, c, b); S.tri(b, c, d); } }
  for (const [R, row0, sg] of [[rings[0], idx[0], -1], [rings[rings.length - 1], idx[idx.length - 1], 1]]) {   // round ends: a half dome of the ring's own size (a shoulder is a ball that turns in place)
    up0.set(0, 0, 1); if (Math.abs(R.d.z) > 0.9) up0.set(0, 1, 0); _e1.crossVectors(R.d, up0).normalize(); _e2.crossVectors(_e1, R.d).normalize(); const h = Math.min(R.a, R.b), e1 = _e1.clone(), e2 = _e2.clone(); let row = row0;
    for (let m = 1; m <= 3; m++) { const ph = m / 4 * Math.PI / 2, ck = Math.cos(ph), sk = Math.sin(ph), nr = [];
      for (let q = 0; q < sides; q++) { const t = q / sides * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t); _v.copy(R.c).addScaledVector(e1, cs * R.a * ck).addScaledVector(e2, sn * R.b * ck).addScaledVector(R.d, sg * h * sk); _a.copy(e1).multiplyScalar(cs * ck / R.a).addScaledVector(e2, sn * ck / R.b).addScaledVector(R.d, sg * sk / h).normalize(); nr.push(S.pt(_v, _a, R.col, R.b0, R.b1, R.w)); }
      for (let q = 0; q < sides; q++) { const a = row[q], b = row[(q + 1) % sides], c = nr[q], d = nr[(q + 1) % sides]; if (sg > 0) { S.tri(a, c, b); S.tri(b, c, d); } else { S.tri(a, b, c); S.tri(b, d, c); } } row = nr; }
    const tip = S.pt(_v.copy(R.c).addScaledVector(R.d, sg * h), _a.copy(R.d).multiplyScalar(sg), R.col, R.b0, R.b1, R.w);
    for (let q = 0; q < sides; q++) { const a = row[q], b = row[(q + 1) % sides]; if (sg > 0) S.tri(b, a, tip); else S.tri(a, b, tip); } }   // (the last small ring to the tip: wound the other way from the cone it replaced, or the dome's top was a hole)
}
// an ellipsoid at c (radii r), turned by quaternion q, driven by one bone
function blob(S, c, r, q, bone, col, w = 16, h = 12, cut = 1) {
  const idx = []; for (let i = 0; i <= h; i++) { const th = i / h * Math.PI * cut, row = []; for (let k = 0; k <= w; k++) { const ph = k / w * Math.PI * 2, x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph);
    _v.set(x * r.x, y * r.y, z * r.z).applyQuaternion(q).add(c); _a.set(x / r.x, y / r.y, z / r.z).normalize().applyQuaternion(q); row.push(S.pt(_v, _a, col, bone)); } idx.push(row); }
  for (let i = 0; i < h; i++) for (let k = 0; k < w; k++) { const a = idx[i][k], b = idx[i][k + 1], c2 = idx[i + 1][k], d = idx[i + 1][k + 1]; S.tri(a, b, c2); S.tri(b, d, c2); }
}

// F: { top, legs, skin, hair, shoes, eyes } colours; leg/arm/fore/spine: proportion overrides. bones: the soldier's bones (chars.json order),
// root: the rig's root (cm, z up; its world matrix as built, the body standing at the origin). Moves the bones to the figure's joints; returns
// { meshes, hipsOff } (hipsOff: where the hips now rest from the rig's, in the root's centimetres: the clips' hip path moves by it)
export function figureMeshes(F, bones, root) {
  const K = { ...K0, ...F }, by = {}; bones.forEach((b, i) => { by[b.name.replace('mixamorig', '')] = i; });
  const B = (n) => bones[by[n]]; let o = root; while (o.parent) o = o.parent; o.updateMatrixWorld(true);
  const foot0 = B('LeftFoot').getWorldPosition(new THREE.Vector3()).y;
  for (const s of ['Left', 'Right']) { B(s + 'Leg').position.multiplyScalar(K.leg); B(s + 'Foot').position.multiplyScalar(K.leg); B(s + 'ForeArm').position.multiplyScalar(K.arm); B(s + 'Hand').position.multiplyScalar(K.fore); }
  for (const n of ['Spine', 'Spine1', 'Spine2', 'Neck']) B(n).position.multiplyScalar(K.spine);
  o.updateMatrixWorld(true);
  const rise = B('LeftFoot').getWorldPosition(new THREE.Vector3()).y - foot0, sc = root.getWorldScale(new THREE.Vector3()).x;   // the feet came up this far: the hips come down as far
  const hipsOff = new THREE.Vector3(0, 0, -rise / sc); B('Hips').position.add(hipsOff); o.updateMatrixWorld(true);
  const J = (n) => B(n).getWorldPosition(new THREE.Vector3()), col = (c) => new THREE.Color(c || '#888888');
  const cTop = col(F.top), cLegs = col(F.legs), cSkin = col(F.skin || '#e0b090'), cHair = col(F.hair || '#3a2618'), cShoe = col(F.shoes || '#e8e8e4'), cEye = col(F.eyes || '#141210');
  const S = sink(), up = new THREE.Vector3(0, 1, 0), fw = new THREE.Vector3(0, 0, -1), q0 = new THREE.Quaternion();   // a body faces -z (as the camera does)
  // the body: pelvis in the trousers (its round bottom fills the seat between the legs), a round tummy and chest in the top, to the base of the neck
  const hips = J('Hips'), sp = J('Spine'), s1 = J('Spine1'), s2 = J('Spine2'), nk = J('Neck'), hd = J('Head');
  const pel = hips.clone().addScaledVector(up, -0.045), chestTop = nk.clone().lerp(s2, 0.1);
  tube(S, [pel, sp, s1, s2, chestTop], [0.138, 0.14, 0.142, 0.15, 0.14], [0.1, 0.108, 0.112, 0.105, 0.08], [by.Hips, by.Spine, by.Spine1, by.Spine2, by.Spine2], (j, s) => (j === 0 && s < 0.85 ? cLegs : cTop), 18, 4);
  tube(S, [chestTop.clone().addScaledVector(up, -0.045), nk, hd], [0.046, 0.047, 0.046], [0.044, 0.045, 0.044], [by.Neck, by.Neck, by.Head], () => cSkin, 12, 3);   // the neck
  // the head: big and round, a cap of hair over its crown and back, two dark eyes, round ears; no mouth or nose (the party's children have none)
  const hr = F.head || 0.165, hc = hd.clone().addScaledVector(up, hr * 0.78).addScaledVector(fw, 0.012);
  blob(S, hc, new THREE.Vector3(hr * 0.97, hr * 1.04, hr), q0, by.Head, cSkin, 24, 18);
  blob(S, hc.clone().addScaledVector(up, hr * 0.03).addScaledVector(fw, -0.008), new THREE.Vector3(hr * 1.04, hr * 1.08, hr * 1.05), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.2), by.Head, cHair, 24, 12, 0.5);   // the crown, down to a fringe over the brow
  blob(S, hc.clone().addScaledVector(up, -hr * 0.02).addScaledVector(fw, -0.02), new THREE.Vector3(hr * 1.03, hr * 1.04, hr * 1.04), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.3), by.Head, cHair, 24, 12, 0.6);   // and the back of the head down to the nape
  for (const x of [-1, 1]) { blob(S, hc.clone().addScaledVector(up, hr * 0.05).addScaledVector(fw, hr * 0.9).add(new THREE.Vector3(x * hr * 0.33, 0, 0)), new THREE.Vector3(hr * 0.1, hr * 0.12, hr * 0.08), q0, by.Head, cEye, 10, 8);
    blob(S, hc.clone().addScaledVector(up, -hr * 0.05).add(new THREE.Vector3(x * hr * 0.97, 0, 0)), new THREE.Vector3(hr * 0.12, hr * 0.2, hr * 0.14), q0, by.Head, cSkin, 10, 8); }
  // arms: a short sleeve over the shoulder and half the upper arm, then skin; a round mitten of a hand and a thumb. The sleeve's top turns with the
  // arm, not shared with the collar bone (half and half, a lowered arm pinched it into fins); its round top is the shoulder, turning in place
  for (const s of ['Left', 'Right']) { const sh = J(s + 'Shoulder'), ar = J(s + 'Arm'), fa = J(s + 'ForeArm'), ha = J(s + 'Hand'), mid = J(s + 'HandMiddle1'), th = J(s + 'HandThumb1'), so = ar.clone().lerp(sh, 0.12);
    tube(S, [so, ar, fa, ha], [0.06, 0.056, 0.044, 0.036], [0.058, 0.054, 0.042, 0.034], [by[s + 'Arm'], by[s + 'Arm'], by[s + 'ForeArm'], by[s + 'ForeArm']], (j, x) => (j === 0 || (j === 1 && x < 0.5) ? cTop : cSkin), 12, 5);
    const hdir = mid.clone().sub(ha).normalize(), hq = new THREE.Quaternion().setFromUnitVectors(up, hdir);
    blob(S, ha.clone().addScaledVector(hdir, 0.05), new THREE.Vector3(0.042, 0.062, 0.03), hq, by[s + 'Hand'], cSkin, 12, 10);
    const tdir = J(s + 'HandThumb2').sub(th).normalize(); blob(S, th.clone().addScaledVector(tdir, 0.02), new THREE.Vector3(0.016, 0.034, 0.016), new THREE.Quaternion().setFromUnitVectors(up, tdir), by[s + 'HandThumb1'], cSkin, 8, 6); }
  // legs: trousers to the ankle over short thick legs, each starting in a ball at its hip joint (it turns in place there: started higher, the
  // top swung out behind as a knob with every step); trainers
  for (const s of ['Left', 'Right']) { const ul = J(s + 'UpLeg'), lg = J(s + 'Leg'), ft = J(s + 'Foot'), toe = J(s + 'ToeBase');
    tube(S, [ul, lg, ft], [0.082, 0.07, 0.058], [0.082, 0.07, 0.058], [by[s + 'UpLeg'], by[s + 'Leg'], by[s + 'Leg']], () => cLegs, 14, 6);
    // a trainer: from behind the ankle to past the toes, its sole on the ground at rest; it turns with the foot (the toes bend with it only a little)
    const fwd = toe.clone().sub(ft).setY(0).normalize(), heel = ft.clone().addScaledVector(fwd, -0.035), tip = toe.clone().addScaledVector(fwd, 0.045); heel.y = Math.max(0.05, ft.y - 0.02); tip.y = 0.035;
    const fd = tip.clone().sub(heel), len = fd.length(); fd.normalize(); const fq = new THREE.Quaternion().setFromUnitVectors(up, fd);
    blob(S, heel.clone().lerp(tip, 0.5), new THREE.Vector3(0.058, len * 0.6, 0.05), fq, by[s + 'Foot'], cShoe, 14, 10);
    blob(S, ft.clone().addScaledVector(up, -0.01), new THREE.Vector3(0.055, 0.045, 0.058), q0, by[s + 'Foot'], cShoe, 12, 8); }   // and its ankle, up round the end of the trouser leg
  // into the root's own space (the mesh hangs from the root: its points are in centimetres, z up)
  const inv = _m.copy(root.matrixWorld).invert(), nm = _n.getNormalMatrix(inv), P = new Float32Array(S.P), N = new Float32Array(S.N);
  for (let i = 0; i < P.length; i += 3) { _v.fromArray(P, i).applyMatrix4(inv).toArray(P, i); _a.fromArray(N, i).applyMatrix3(nm).normalize().toArray(N, i); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(S.C), 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(S.SI, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(S.SW, 4)); g.setIndex(S.n > 65535 ? new THREE.Uint32BufferAttribute(S.I, 1) : new THREE.Uint16BufferAttribute(S.I, 1)); g.computeBoundingSphere();
  const sm = new THREE.SkinnedMesh(g, mat()); sm.name = 'figure'; sm.frustumCulled = false; root.add(sm); o.updateMatrixWorld(true);
  sm.bind(new THREE.Skeleton(bones));   // inverses from the bones as they stand now: the figure's rest
  return { meshes: [sm], hipsOff };
}
// the game's clips for a figure: the same turns; the hips' path keeps its shape, lowered with the shorter legs
const CLIPS = new Map();
export function figureClips(clips, off) {
  const key = off.z.toFixed(2); let out = CLIPS.get(key); if (out && out.of === clips) return out.c;
  const c = {}; for (const [k, clip] of Object.entries(clips)) { let moved = false; const tr = clip.tracks.map((t) => { if (!/Hips\.position$/.test(t.name)) return t; moved = true; const n = t.clone(), a = n.values; for (let i = 0; i < a.length; i += 3) { a[i] += off.x; a[i + 1] += off.y; a[i + 2] += off.z; } return n; });
    c[k] = moved ? new THREE.AnimationClip(clip.name, clip.duration, tr) : clip; c[k].loop = clip.loop; }
  CLIPS.set(key, { of: clips, c }); return c;
}
