// Joint angles of a posed soldier, in degrees, measured from the bones' world places (not from what the solver meant to do).
// Used by pose.test.mjs and by the picture rig. Every angle is given the way an anatomy book gives it, with the range a
// healthy adult has (RANGE below: AAOS / Kapandji figures, rounded outwards a few degrees).
//   spine  (pelvis -> chest): flex + forward / - back, side, twist          neck (chest -> head): the same
//   clav   (collar bone): up (shrug), fwd (protraction)                      shoulder: lift from hanging, across (0 = out to the side, 90 = forward, more = across the chest; only for an arm lifted 60 to 125 degrees), back
//   elbow: bend (0 straight), hinge (cos between the bend and the elbow's own hinge: under 0 = bent backwards)
//   forearm: twist of forearm + wrist from the neutral (thumb to the bend side): + palm up / - palm down;  wrist: bend, twist left at the wrist itself
//   hip: flex + forward / - back, out;  knee: bend, hinge;  ankle: + toes down / - toes up from the standing angle
export const RANGE = {
  spineFlex: [-25, 62], spineSide: [-32, 32], spineTwist: [-42, 42],
  neckFlex: [-60, 62], neckSide: [-42, 42], neckTwist: [-80, 80],
  clavUp: [-12, 38], clavFwd: [-25, 32],
  shLift: [0, 172], shAcross: [-45, 135], shBack: [0, 58],
  elbow: [0, 150], elbowHinge: [0.5, 1.001],
  forearm: [-88, 95], wristBend: [0, 78], wristTwist: [-80, 80],
  hipFlex: [-30, 128], hipOut: [-32, 52],
  knee: [0, 152], kneeHinge: [0.5, 1.001],
  ankle: [-32, 55],
};
const D = 180 / Math.PI;
export function measurer(THREE) {
  const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
  const corr = new WeakMap();
  // the body's own right / up / back axes as a bone carries them (equal to the body's at the bind pose)
  const bindQ = (r, b) => { const q = Q(); for (let o = b; o && o !== r.g; o = o.parent) q.premultiply(o.userData && o.userData.q0 ? o.userData.q0 : o.quaternion); return q; };   // a bone's turn at the bind pose, in the body's axes
  const frame = (r, b) => { let c = corr.get(b); if (!c) { c = bindQ(r, b).invert(); corr.set(b, c); } return b.getWorldQuaternion(Q()).multiply(c); };
  const euler = (qa, qb) => { const e = new THREE.Euler().setFromQuaternion(qa.clone().invert().multiply(qb), 'YXZ'); return { flex: -e.x * D, side: e.z * D, twist: e.y * D }; };   // about the right axis negative = forward
  const twistOf = (b, axis) => { const d = b.quaternion.clone().multiply(b.userData.q0.clone().invert()), p = axis.clone().multiplyScalar(axis.x * d.x + axis.y * d.y + axis.z * d.z); const t = new THREE.Quaternion(p.x, p.y, p.z, d.w).normalize(); let a = 2 * Math.atan2(Math.hypot(t.x, t.y, t.z) * Math.sign(t.x * axis.x + t.y * axis.y + t.z * axis.z || 1), t.w); if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI; return a * D; };
  const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, a.dot(b) / (a.length() * b.length() || 1)))) * D;
  return function measure(r) {
    const B = r.bones, P = (n) => B[n].getWorldPosition(V()), M = {};
    const fh = frame(r, B.Hips), fc = frame(r, B.Spine2), fhd = frame(r, B.Head);
    const s = euler(fh, fc), n = euler(fc, fhd); M.spineFlex = s.flex; M.spineSide = s.side; M.spineTwist = s.twist; M.neckFlex = n.flex; M.neckSide = n.side; M.neckTwist = n.twist;
    const cR = V().set(1, 0, 0).applyQuaternion(fc), cU = V().set(0, 1, 0).applyQuaternion(fc), cF = V().set(0, 0, -1).applyQuaternion(fc);
    for (const [side, sx] of [['Left', -1], ['Right', 1]]) {
      const k = side[0], sh = P(side + 'Shoulder'), a = P(side + 'Arm'), e = P(side + 'ForeArm'), w = P(side + 'Hand'), m = B[side + 'HandMiddle1'] ? P(side + 'HandMiddle1') : null;
      const cl = a.clone().sub(sh).normalize(), c0 = (r._clav0 ??= {})[side] ??= B[side + 'Arm'].position.clone().normalize().applyQuaternion(bindQ(r, B[side + 'Shoulder']));   // the collar bone's line at the bind pose, in the body's axes
      M['clavUp' + k] = (Math.asin(Math.max(-1, Math.min(1, cl.dot(cU)))) - Math.asin(c0.y)) * D; M['clavFwd' + k] = (Math.asin(Math.max(-1, Math.min(1, cl.dot(cF)))) - Math.asin(-c0.z)) * D;
      const u = e.clone().sub(a), f = w.clone().sub(e), out = cR.clone().multiplyScalar(sx);
      M['shLift' + k] = ang(u, cU.clone().negate()); const un = u.clone().normalize();
      M['shAcross' + k] = M['shLift' + k] > 60 && M['shLift' + k] < 125 ? Math.atan2(un.dot(cF), un.dot(out)) * D : 0;   // (an arm raised near the body's own up axis has no 'across' to speak of) M['shBack' + k] = Math.max(0, Math.asin(Math.max(-1, Math.min(1, -un.dot(cF)))) * D) * (M['shLift' + k] <= 100 ? 1 : 0);
      M['elbow' + k] = ang(u, f);
      const hinge = V().set(0, sx, 0).applyQuaternion(frame(r, B[side + 'Arm'])), bend = V().crossVectors(u, f); M['elbowHinge' + k] = M['elbow' + k] > 12 ? bend.normalize().dot(hinge) : 1;
      const tf = twistOf(B[side + 'ForeArm'], B[side + 'ForeArm'].position.clone().normalize()), th = twistOf(B[side + 'Hand'], B[side + 'Hand'].position.clone().normalize());
      M['forearm' + k] = (tf + th) * sx; M['wristTwist' + k] = th * sx; M['foreTwist' + k] = tf * sx;
      if (m) M['wristBend' + k] = ang(f, m.clone().sub(w));
    }
    const hR = V().set(1, 0, 0).applyQuaternion(fh), hU = V().set(0, 1, 0).applyQuaternion(fh), hF = V().set(0, 0, -1).applyQuaternion(fh);
    for (const [side, sx] of [['Left', -1], ['Right', 1]]) {
      const k = side[0], h = P(side + 'UpLeg'), kn = P(side + 'Leg'), an = P(side + 'Foot'), toe = B[side + 'ToeBase'] ? P(side + 'ToeBase') : null;
      const t = kn.clone().sub(h), sh = an.clone().sub(kn), tn = t.clone().normalize();
      M['hipFlex' + k] = Math.atan2(tn.dot(hF), -tn.dot(hU)) * D; M['hipOut' + k] = Math.asin(Math.max(-1, Math.min(1, tn.dot(hR) * sx))) * D;
      M['knee' + k] = ang(t, sh);
      const hinge = V().set(-1, 0, 0).applyQuaternion(frame(r, B[side + 'UpLeg'])), bend = V().crossVectors(t, sh); M['kneeHinge' + k] = M['knee' + k] > 12 ? bend.normalize().dot(hinge) : 1;
      if (toe) { const a0 = (r._ank0 ??= {})[side] ??= (() => { const fp = B[side + 'Foot'].position.clone().negate(), tp = B[side + 'ToeBase'].position.clone().applyQuaternion(B[side + 'Foot'].userData.q0); return ang(fp, tp); })(); M['ankle' + k] = ang(kn.clone().sub(an), toe.clone().sub(an)) - a0; }
    }
    return M;
  };
}
// which measured angles are outside a person's range: [[name, value, lo, hi], ...]
export function outOfRange(M, slack = 0) {
  const bad = [];
  for (const k in M) { const R = RANGE[k] || RANGE[k.slice(0, -1)]; if (!R || !Number.isFinite(M[k])) { if (R) bad.push([k, M[k], R[0], R[1]]); continue; } if (M[k] < R[0] - slack || M[k] > R[1] + slack) bad.push([k, +M[k].toFixed(1), R[0], R[1]]); }
  return bad;
}
