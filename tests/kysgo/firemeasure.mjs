// What a viewer sees of the FIRING hand on a gun, measured on the posed skin (the mesh as drawn): how close the palm lies to the grip, whether the middle,
// ring and little fingers' flesh touches the grip and ends round its front on the far side, which side of the grip the thumb's end is on and where it points,
// and the trigger finger: its pad's distance to the trigger, how far its flesh stands off the gun, the way it points. Shared by fire.test.mjs and harness tools.
const idx = new WeakMap(), FN = ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'];
function handVerts(mesh, B, side) {   // the body mesh's vertices of each bone of one hand (by their heaviest weight), the palm's under 'Hand'
  let m = idx.get(mesh); if (m && m[side]) return m[side]; if (!m) idx.set(mesh, (m = {}));
  const bones = mesh.skeleton.bones, si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight, want = new Map([[bones.indexOf(B[side + 'Hand']), 'Hand']]);
  for (const fn of FN) for (let k = 1; k <= 3; k++) { const b = B[side + 'Hand' + fn + k]; if (b) want.set(bones.indexOf(b), fn + k); }
  const out = {}; for (let i = 0; i < si.count; i++) { let bw = 0, bi = -1; for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w > bw) { bw = w; bi = si.getComponent(i, c); } } const nm = want.get(bi); if (nm) (out[nm] || (out[nm] = [])).push(i); }
  return (m[side] = out);
}
export function bodyOf(p) { let body = null; p.g.traverse((o) => { if (o.isSkinnedMesh && /person_body/.test(o.name) && o.visible !== false) body = body || o; }); return body; }
// p: a posed soldier holding gm (a real gun with gm.userData.hand). All lengths in metres, gun space (x right, y up, z back), from the grip's measured front edge.
export function firingLook(THREE, G, p, gm, side = 'Right') {
  const f = G.gunField(gm), body = bodyOf(p), H = gm.userData.hand; if (!f || !body || !H) return null;
  const B = p.bones, V = handVerts(body, B, side), sW = new THREE.Vector3().setFromMatrixColumn(gm.matrixWorld, 0).length(), inv = new THREE.Matrix4().copy(gm.matrixWorld).invert(), v = new THREE.Vector3();
  const toG = (w) => w.applyMatrix4(inv).multiplyScalar(sW), at = (i) => toG(body.getVertexPosition(i, v).applyMatrix4(body.matrixWorld)).clone(), joint = (nm) => toG(B[side + 'Hand' + nm].getWorldPosition(new THREE.Vector3()));
  const gap = (q) => G.fieldAt(f, q.x, q.y, q.z), hw = toG(B[side + 'Hand'].getWorldPosition(new THREE.Vector3())), m1 = joint('Middle1'), i1 = joint('Index1'), p1 = joint('Pinky1');
  const fwd = m1.clone().sub(hw).normalize(), nrm = new THREE.Vector3().crossVectors(fwd, i1.clone().sub(p1)).normalize().multiplyScalar(side === 'Left' ? 1 : -1);   // the palm's normal (out of the palm)
  const res = { fingers: {} };
  // the palm: its palm-side skin (not the back of the hand), each point's distance to the gun; p20 = the 20th smallest part
  { const ds = []; for (const i of V.Hand || []) { const q = at(i); if (q.clone().sub(hw).dot(nrm) > 0.004) ds.push(gap(q)); } ds.sort((a, b) => a - b); res.palmN = ds.length; res.palm = ds.length ? ds[Math.floor(ds.length * 0.2)] : 9; res.palm50 = ds.length ? ds[Math.floor(ds.length * 0.5)] : 9; res.palmTouch = ds.filter((d) => d < 0.006).length / Math.max(1, ds.length); }
  const trig = H.trig ? new THREE.Vector3(0, H.trig[0], H.trig[1]).multiplyScalar(sW) : null, s = sW, grip = new THREE.Vector3(0, H.mid[0] * s, H.mid[1] * s), up = new THREE.Vector3(0, -H.a[0], -H.a[1]).normalize();   // (up the grip's front edge)
  for (const fn of FN) { const last = V[fn + '3'] ? 3 : 2, dv = V[fn + last]; if (!dv) continue; const j = joint(fn + last), jm = joint(fn + 2), pts = dv.map(at); let far = 0; for (const q of pts) far = Math.max(far, q.distanceTo(j));
    const tip = new THREE.Vector3(); let n = 0, pad = 9; for (const q of pts) { pad = Math.min(pad, gap(q)); if (q.distanceTo(j) > 0.7 * far) { tip.add(q); n++; } } tip.multiplyScalar(1 / Math.max(1, n));
    let flesh = 9; const gb = []; for (let k = 1; k <= last; k++) { let m = 9; for (const i of V[fn + k] || []) m = Math.min(m, gap(at(i))); gb.push(m); flesh = Math.min(flesh, m); }   // (gb: each bone's nearest flesh to the gun)
    let worst = 0; for (let k = 2; k <= last; k++) for (const i of V[fn + k] || []) worst = Math.max(worst, gap(at(i)));   // the farthest any of its middle and end flesh stands off the gun
    const d = tip.clone().sub(jm), ang = Math.atan2(d.y, -d.z) * 57.2958;   // in the side plane: 0 = forward along the bore, 90 = straight up, -90 = straight down
    res.fingers[fn] = { tip: tip.clone(), side: tip.x, pad, flesh, gb, worst, ang, dir: d.clone().normalize(), trig: trig ? tip.distanceTo(trig) : 9, ahead: tip.clone().sub(grip).dot(new THREE.Vector3(0, 0, -1)), up: tip.clone().sub(grip).dot(up) }; }
  // how far in front of the grip's front edge (the measured line through the middle knuckle's place, down the grip) each finger's middle joint stands: a finger that wraps the
  // grip crosses its front at the joint; one whose knuckle stands in front of the grip wraps the air (or the magazine) ahead of it
  { const mk = new THREE.Vector3(0, H.mk[0] * s, H.mk[1] * s), n = new THREE.Vector3(0, H.n[0], H.n[1]).normalize(); res.ahead = {}; for (const fn of ['Index', 'Middle', 'Ring', 'Pinky']) { const b = B[side + 'Hand' + fn + '2']; if (b) res.ahead[fn] = -joint(fn + '2').sub(mk).dot(n); } res.knAhead = -m1.clone().sub(mk).dot(n); res.wrist = hw.clone().sub(grip); }
  // the trigger finger's bends (degrees, at its middle and end joints, from the bones and the skin's tip), where its tip stands against the guard's front (the first solid point ahead of the trigger along the bore,
  // + behind it), and the line from its middle joint to its tip against the bore (degrees, 3D): what the eye reads as curled onto the trigger, or laid straight along the frame
  { const a = joint('Index1'), b = joint('Index2'), c = joint('Index3'), t = res.fingers.Index.tip, ang = (p, q, r) => Math.acos(Math.max(-1, Math.min(1, q.clone().sub(p).normalize().dot(r.clone().sub(q).normalize())))) * 57.2958;
    let gf = null; if (trig) for (const dy of [-0.006, -0.012, -0.018]) for (let z = trig.z - 0.012; z > trig.z - 0.09; z -= 0.001) if (gap(new THREE.Vector3(0, trig.y + dy, z)) < 0.002) { if (gf === null || z < gf) gf = z; break; }
    const d = t.clone().sub(b).normalize(); res.index = { pip: ang(a, b, c), dip: ang(b, c, t), guardF: gf, tipBehind: gf === null ? null : t.z - gf, bore: Math.acos(Math.max(-1, Math.min(1, -d.z))) * 57.2958, gaps: res.fingers.Index.gb }; }
  return res;
}
