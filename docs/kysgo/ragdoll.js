// Ragdoll: a body going limp. When a soldier dies, his joints become point masses (verlet) held at their bone lengths,
// the torso a rigid box of hips, shoulders, neck and the top of the legs; gravity takes him down, knees and elbows fold
// only the way a person's do, and every point is a ball of its own size that lands on the map's floor, steps, stairs and
// crates and stops against walls (the map is a height grid: a cell taller than a step is a wall). Each frame the bones
// are turned so they run between their points (the clip's twist and the hands and fingers stay as they were), so the
// skinned body, its wounds and its gear follow.
// The shot's push is the round's real momentum (ballistics.js: mass x velocity) given to the few kilograms around the
// hit, so a pistol hardly moves a body and he simply drops; a shotgun or a .338 up close shoves the hit part back.
// Fixed 1/60 s steps (at most 6 a frame: a slow frame slows the fall, it never throws the body). A body that has stopped
// moving sleeps and costs nothing. A severed limb's points leave the simulation.
import * as THREE from '../sdk/three.module.min.js';

const STEP = 1 / 60, ITER = 10, G = 9.81, VMAX2 = (12 * STEP) ** 2, SOFT_ACC = 24, SOFT_T = 0.7, SOFT = SOFT_ACC * STEP * STEP / (0.3 * ITER);
// [name, bone, radius m, kg, m2]. The weights are a person's: each segment's share of an 80 kg body (Dempster's table:
// head and neck 8.1%, trunk 49.7%, upper arm 2.8%, forearm 1.6%, hand 0.6%, thigh 10%, shank 4.65%, foot 1.45%), a limb
// segment's weight split between the joints at its two ends; they add up to 80 kg. The last number is the part's face
// to a blast (0.69 m2 for the whole front of a person): a blast pushes by area, so a hand flies and a trunk heaves.
// 'HeadC' is the middle of the skull (from the Head bone and the top of the head)
const PTS = [['Hips', 'Hips', 0.12, 12, 0.09], ['Chest', 'Spine2', 0.14, 14, 0.11], ['Neck', 'Neck', 0.07, 1.5, 0.015], ['HeadC', 'Head', 0.11, 5, 0.04],
  ['LArm', 'LeftArm', 0.07, 4.5, 0.03], ['LFore', 'LeftForeArm', 0.05, 1.76, 0.0215], ['LHand', 'LeftHand', 0.045, 1.12, 0.019],
  ['RArm', 'RightArm', 0.07, 4.5, 0.03], ['RFore', 'RightForeArm', 0.05, 1.76, 0.0215], ['RHand', 'RightHand', 0.045, 1.12, 0.019],
  ['LUp', 'LeftUpLeg', 0.09, 7.5, 0.06], ['LLeg', 'LeftLeg', 0.07, 5.86, 0.05], ['LFoot', 'LeftFoot', 0.05, 2.56, 0.0275], ['LToe', 'LeftToeBase', 0.035, 0.46, 0.0075],
  ['RUp', 'RightUpLeg', 0.09, 7.5, 0.06], ['RLeg', 'RightLeg', 0.07, 5.86, 0.05], ['RFoot', 'RightFoot', 0.05, 2.56, 0.0275], ['RToe', 'RightToeBase', 0.035, 0.46, 0.0075]];
export const RAG_MASS = Object.fromEntries(PTS.map((q) => [q[0], q[3]])), RAG_KG = PTS.reduce((s, q) => s + q[3], 0);
const BL_MEAN = PTS.reduce((s, q) => s + q[4], 0) / RAG_KG;
// the limbs between the joints are capsules: points along each (share of the way, radius) are tested against the map
// like the joints, and what the map does to one is handed to the two joints it lies between. Without them a thigh lay
// THROUGH the edge of a crate or a kerb, its two ends hanging down either side.
const CAPS = [['LUp', 'LLeg', 0.35, 0.085], ['LUp', 'LLeg', 0.7, 0.075], ['RUp', 'RLeg', 0.35, 0.085], ['RUp', 'RLeg', 0.7, 0.075], ['LLeg', 'LFoot', 0.4, 0.06], ['LLeg', 'LFoot', 0.75, 0.05], ['RLeg', 'RFoot', 0.4, 0.06], ['RLeg', 'RFoot', 0.75, 0.05],
  ['LArm', 'LFore', 0.5, 0.055], ['RArm', 'RFore', 0.5, 0.055], ['LFore', 'LHand', 0.5, 0.045], ['RFore', 'RHand', 0.5, 0.045], ['Hips', 'Chest', 0.5, 0.13]];
// how far a joint turns, degrees. Hip, shoulder and neck: the furthest the limb swings [forward, back, outward, inward]
// from hanging straight down (the head: from upright), an ellipse between the four. Knee and elbow are hinges: they
// fold up to their number one way only (a knee back, an elbow forward or across), never the other; the plane a knee
// folds in turns with the thigh in its socket (hipTurn), and a straight knee gives a few degrees sideways. (Anatomy books' ranges for a limp adult, not a gymnast's.)
export const LIMITS = { hip: [115, 25, 50, 25], sho: [170, 55, 150, 45], neck: [55, 50, 40, 40], knee: 150, kneeSide: 5, hipTurn: 40, elbow: 150, elbowBack: 9, ankle: [0.78, 1.2] };
// what a limp body slides on: cloth and skin on the map's floors (kinetic friction, about what a dragged dummy shows)
const MU = { concrete: 0.65, tile: 0.5, metal: 0.45, wood: 0.5, plank: 0.5, sand: 0.75, dirt: 0.7, grass: 0.6, snow: 0.32, ice: 0.12, carpet: 0.85, water: 0.5, asphalt: 0.7, marble: 0.42 }, MU_DEF = 0.62, MU_RAMP = 1.6;   // (the maps' ramps are stairs: a body catches on the treads)
const muAt = (W, x, z) => { const i = W.idx && W.mat && W.matName ? W.idx(Math.floor(x), Math.floor(z)) : -1; return (i >= 0 && MU[W.matName(W.mat[i])]) || MU_DEF; };
const CALM = 80 * (0.3 * STEP) ** 2;   // the whole body under 0.3 m/s
const KT = Math.tan(LIMITS.hipTurn * Math.PI / 180), KS = Math.sin(LIMITS.kneeSide * Math.PI / 180);
const LEAN_PTS = [['Chest', 4.5, 0.9], ['Neck', 4.5, 0.9], ['HeadC', 4, 0.8], ['LArm', 4, 0.8], ['RArm', 4, 0.8], ['Hips', 2.6, 1.2], ['LUp', 2, 0], ['RUp', 2, 0]];   // m/s2 towards a wall behind, while he slumps
const TORSO = ['Hips', 'Chest', 'Neck', 'LArm', 'RArm', 'LUp', 'RUp'];
const LINKS = [['Neck', 'HeadC'], ['LArm', 'LFore'], ['LFore', 'LHand'], ['RArm', 'RFore'], ['RFore', 'RHand'],
  ['LUp', 'LLeg'], ['LLeg', 'LFoot'], ['LFoot', 'LToe'], ['RUp', 'RLeg'], ['RLeg', 'RFoot'], ['RFoot', 'RToe']];
// not closer than this share of their starting distance: elbows and knees do not fold flat, the head does not sink into the chest, feet don't fold into the shin
const MINS = [['LArm', 'LHand', 0.42], ['RArm', 'RHand', 0.42], ['LUp', 'LFoot', 0.38], ['RUp', 'RFoot', 0.38], ['HeadC', 'Chest', 0.85], ['HeadC', 'LArm', 0.8], ['HeadC', 'RArm', 0.8],
  ['LLeg', 'LToe', 0.85], ['RLeg', 'RToe', 0.85], ['LHand', 'Chest', 0.3], ['RHand', 'Chest', 0.3], ['LFoot', 'RFoot', 0.0], ['LLeg', 'RLeg', 0.0],
  // a limp body does not stay folded tight: the weight of a leg and the give in a joint open a knee bent double and a
  // trunk doubled over the thighs. These four are SOFT (the 4th number: the share of the gap closed per pass, about
  // SOFT_ACC m/s2 at a 30 cm fold) and only start SOFT_T seconds in: he crumples as he did, then eases out to lie as a
  // body lies instead of staying in a ball. (The old knee rule did this by accident, shoving the knee forward ten
  // times a step: see knees().)
  ['LUp', 'LFoot', 0.82, SOFT], ['RUp', 'RFoot', 0.82, SOFT], ['Chest', 'LLeg', 0.8, SOFT], ['Chest', 'RLeg', 0.8, SOFT]];
// bones turned to follow their points: [bone, from point, to point] (direction only, twist kept); the hips and the chest
// take a whole frame (up and across) from their points
const AIM = [['LeftArm', 'LArm', 'LFore'], ['LeftForeArm', 'LFore', 'LHand'], ['RightArm', 'RArm', 'RFore'], ['RightForeArm', 'RFore', 'RHand'],
  ['LeftUpLeg', 'LUp', 'LLeg'], ['LeftLeg', 'LLeg', 'LFoot'], ['LeftFoot', 'LFoot', 'LToe'], ['RightUpLeg', 'RUp', 'RLeg'], ['RightLeg', 'RLeg', 'RFoot'], ['RightFoot', 'RFoot', 'RToe'], ['Neck', 'Neck', 'HeadC']];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();

function frameOf(P, o, upFrom, upTo, l, r, out) {   // an orthonormal frame: y up the body, x across it (left to right)
  const y = _a.copy(P[upTo].p).sub(P[upFrom].p).normalize(), x = _b.copy(P[r].p).sub(P[l].p); x.addScaledVector(y, -x.dot(y)).normalize(); const z = _c.crossVectors(x, y);
  out.makeBasis(x, y, z); return o ? out.setPosition(o) : out;
}

// start: r (a soldier rig with r.bones), W (the world: topAt), opts: { dir: unit {x,y,z} of the shot, imp: kg m/s, at: point name hit, vel: body velocity }
export function startRagdoll(r, W, { dir = null, imp = 0, at = 'Chest', vel = null, lost = null, blast = null } = {}) {
  const B = r.bones; if (!B || !B.Hips || !(B.Spine2 || B.Spine1) || !B.Head || !B.LeftLeg || !B.RightLeg) return null;
  const chestB = B.Spine2 || B.Spine1;   // one of the two soldier files has no third spine bone
  r.g.updateMatrixWorld(true);
  const P = {}, gone = new Set();
  if (lost) for (const n of lost) for (const [pn, bn] of PTS) { let b = B[bn]; while (b) { if (b === B[n]) { gone.add(pn); break; } b = b.parent; } }
  // the pose he was in a frame ago (ragdollTrack, while he was folding): each part keeps the speed it had, so the limp
  // body carries on from the fall instead of starting still. In the air a body keeps its fall; on his feet the floor has it
  const T = r.rdT && r.rdT.n >= 2 && Math.abs((r.t || 0) - r.rdT.at) < 0.12 && r.rdT.dt > 1e-4 ? r.rdT : null, feetB = B.LeftFoot.getWorldPosition(_a).y, air = !!(W && W.topAt && vel && feetB - W.topAt(r.g.position.x, r.g.position.z) > 0.35); let pi = -1;
  for (const [pn, bn, rad, m, area] of PTS) { pi++;
    const b = (pn === 'Chest' ? chestB : B[bn]) || (pn === 'LToe' ? B.LeftFoot : pn === 'RToe' ? B.RightFoot : null); if (!b) return null;
    const p = b.getWorldPosition(new THREE.Vector3());
    if (pn === 'HeadC') { const top = B.HeadTop_End ? B.HeadTop_End.getWorldPosition(new THREE.Vector3()) : p.clone().add(new THREE.Vector3(0, 0.2, 0)); p.lerp(top, 0.45); }
    if ((pn === 'LToe' || pn === 'RToe') && !B[bn]) { p.y -= 0.05; p.z -= 0.12; }
    const v = vel ? new THREE.Vector3(vel.x || 0, air ? (vel.y || 0) : Math.max(0, vel.y || 0), vel.z || 0) : new THREE.Vector3();
    if (T) { v.set((T.b[pi * 3] - T.a[pi * 3]) / T.dt, (T.b[pi * 3 + 1] - T.a[pi * 3 + 1]) / T.dt, (T.b[pi * 3 + 2] - T.a[pi * 3 + 2]) / T.dt); const s = v.length(); if (s > 6) v.multiplyScalar(6 / s); }   // (a snapped bone is not a speed)
    // a point that starts in the ground (a foot on a ramp: the stance was made for level floor) starts ON it: left
    // there, the first step lifted it out and the lift read as speed (measured: +160 J in the first three steps on a ramp)
    if (W && W.topAt) { const fl = W.topAt(p.x, p.z) + rad; if (p.y < fl && fl - p.y < 0.4) p.y = fl; }
    P[pn] = { p, d: p.clone(), o: p.clone().addScaledVector(v, -STEP), rad, w: 1 / m, m, vx: v.x, vz: v.z, bl: area / m / BL_MEAN, off: gone.has(pn) };
  }
  // a hand or a foot that starts INSIDE a wall or a crate (he died hugging it: limbs reach past the body's own collision
  // radius) is drawn back towards the hips until it is out. Left inside, the first step put it on TOP of the wall and
  // dragged the body up after it (measured: 583 -> 3149 J, a toe at 33 m/s).
  if (W && W.topAt) for (const q of Object.values(P)) { const h = P.Hips.p; for (let k = 1; k <= 20 && W.topAt(q.p.x, q.p.z) > q.p.y - q.rad + 0.33; k++) { q.p.x += (h.x - q.p.x) * 0.1; q.p.z += (h.z - q.p.z) * 0.1; } q.o.x = q.p.x - q.vx * STEP; q.o.z = q.p.z - q.vz * STEP; }
  // the round's push: momentum over the few kg around the hit (shared with the neighbours), a person's whole mass is never moved by a bullet
  if (dir && imp > 0 && P[at] && !blast) {
    const near = { Chest: ['Chest', 'Neck', 'LArm', 'RArm'], HeadC: ['HeadC', 'Neck'], Hips: ['Hips', 'LUp', 'RUp'], LArm: ['LArm', 'LFore'], RArm: ['RArm', 'RFore'], LUp: ['LUp', 'LLeg'], RUp: ['RUp', 'RLeg'] }[at] || [at];
    let kg = 0; for (const n of near) kg += P[n].m * (n === at ? 1 : 0.6); const dv = imp / kg;   // the round's momentum, shared by the part hit and (less) the parts it is joined to: 15 kg m/s of .338 moves a 5 kg head at 2.5 m/s and a trunk at 0.7
    for (const n of near) { const q = P[n], k = n === at ? 1 : 0.6; q.o.x -= dir.x * dv * k * STEP; q.o.y -= dir.y * dv * k * STEP; q.o.z -= dir.z * dv * k * STEP; }
  }
  // a blast: every part is pushed away from it by its face to the blast over its weight (hands and feet fly, the trunk
  // heaves), the near side more than the far; the body as a whole leaves at imp x 0.09 m/s (4 m/s beside a grenade, 1 m/s at nine metres)
  if (blast && imp > 0) { const bx = blast[0], by = blast[1], bz = blast[2], dh = Math.max(0.5, Math.hypot(P.Hips.p.x - bx, P.Hips.p.y - by, P.Hips.p.z - bz));
    for (const q of Object.values(P)) { const dx = q.p.x - bx, dy = q.p.y - by, dz = q.p.z - bz, d = Math.max(0.5, Math.hypot(dx, dy, dz)), up = Math.max(0.35, dy / d), il = 1 / Math.hypot(dx / d, up, dz / d), k = imp * 0.09 * q.bl * Math.min(1.6, Math.max(0.6, dh / d)) * STEP;
      q.o.x -= dx / d * il * k; q.o.y -= up * il * k; q.o.z -= dz / d * il * k; } }
  // a wall right behind the body (along the shot, or at his back): he goes back into it and slumps down it, sitting or
  // leaning, instead of falling in front of it. The upper body is carried to the wall in the first second (the weight
  // going back after the hit), the hips slide back to its foot, and the wall's friction slows the slide down it.
  let lean = null;
  if (W && W.topAt) {
    const ch = P.Chest.p;
    const bk = new THREE.Vector3().subVectors(P.RArm.p, P.LArm.p).cross(new THREE.Vector3(0, 1, 0)).normalize();   // (shoulders right-to-left x up = the back)
    const cands = []; if (dir && Math.hypot(dir.x, dir.z) > 0.2) cands.push(new THREE.Vector3(dir.x, 0, dir.z).normalize()); if (!dir || dir.x * bk.x + dir.z * bk.z > -0.3) cands.push(bk);   // (not when the shot came from behind: he goes forward, away from it)
    // (taller than his shoulders: a waist-high crate is not a wall to slump against. He was carried back into it while
    // his chest went over the top: measured 21 m/s and bones stretched to more than twice their length)
    for (const d of cands) { for (let k = 0.25; k <= 1.45 && !lean; k += 0.05) if (W.topAt(ch.x + d.x * k, ch.z + d.z * k) > ch.y + 0.2) lean = { x: d.x, z: d.z, d: k, cx: ch.x, cz: ch.z }; if (lean) break; }
  }
  const C = [];
  const link = (a, b, stiff = 1) => { if (P[a].off || P[b].off) return; C.push({ a: P[a], b: P[b], L: P[a].p.distanceTo(P[b].p), s: stiff, min: 0 }); };
  for (let i = 0; i < TORSO.length; i++) for (let j = i + 1; j < TORSO.length; j++) link(TORSO[i], TORSO[j], 1);
  for (const [a, b] of LINKS) link(a, b, 1);
  for (const [a, b, k, soft] of MINS) { if (P[a].off || P[b].off) continue; const L = P[a].p.distanceTo(P[b].p); C.push({ a: P[a], b: P[b], L: k > 0 ? L * k : P[a].rad + P[b].rad, s: soft || 1, min: 1, soft: !!soft }); }
  for (const [a, b] of [['LLeg', 'LToe'], ['RLeg', 'RToe']]) if (!P[a].off && !P[b].off) C.push({ a: P[a], b: P[b], L: P[a].p.distanceTo(P[b].p) * LIMITS.ankle[1], s: 1, min: -1 });   // (and no further: a foot does not point past the shin's line)
  // each bone's starting world rotation and direction (what the pose was: the bones only swing from there)
  const aims = [];
  for (const [bn, f, t] of AIM) { const b = B[bn]; if (!b || P[f].off || P[t].off) continue; aims.push({ b, f: P[f], t: P[t], q0: b.getWorldQuaternion(new THREE.Quaternion()), d0: P[t].p.clone().sub(P[f].p).normalize() }); }
  const F0h = frameOf(P, null, 'Hips', 'Chest', 'LUp', 'RUp', new THREE.Matrix4()), F0c = frameOf(P, null, 'Chest', 'Neck', 'LArm', 'RArm', new THREE.Matrix4());
  const qh = new THREE.Quaternion().setFromRotationMatrix(F0h).invert(), qc = new THREE.Quaternion().setFromRotationMatrix(F0c).invert();
  const hipsOff = B.Hips.getWorldPosition(new THREE.Vector3()).sub(P.Hips.p).applyQuaternion(qh);   // where the hip bone sits in the pelvis frame
  r.rd = { P, C, aims, slack: new Float32Array(9), drift: new Float32Array(PTS.length * 3), dT: 0, far: 1, calm: false, calmT: 0, caps: CAPS.filter((c) => !P[c[0]].off && !P[c[1]].off).map((c) => ({ a: P[c[0]], b: P[c[1]], t: c[2], q: { p: new THREE.Vector3(), o: new THREE.Vector3(), rad: c[3] } })), t: 0, acc: 0, still: 0, asleep: false, W, lean, g0p: r.g.position.clone(), g0q: r.g.quaternion.clone(),
    hips: { q0: B.Hips.getWorldQuaternion(new THREE.Quaternion()), inv: qh, off: hipsOff }, chest: { b: chestB, q0: chestB.getWorldQuaternion(new THREE.Quaternion()), inv: qc },
    head: B.Head ? { b: B.Head, q0: B.Head.getWorldQuaternion(new THREE.Quaternion()), inv: qc.clone() } : null };
  // a pose the animation left past a limit (a rifle hold, a kneel) is not snapped back in one step: each joint starts
  // with what it is over as slack, and the slack runs out in a third of a second
  limits(r.rd, 2); r.rdT = null;
  return r.rd;
}

const rampAt = (W, x, z) => { const B = W.B, i = B && B.rid && W.idx ? W.idx(Math.floor(x), Math.floor(z)) : -1; return i >= 0 && B.rid[i] >= 0 ? B.ramps[B.rid[i]] : null; };
const onRamp = (W, x, z) => !!rampAt(W, x, z);
function collide(W, q, fric) {
  const rad = q.rad, p = q.p, o = q.o;
  if (W && W.topAt) {
    // walls: a neighbouring cell taller than a step above this point stops it (pushed back out on that axis)
    const lim = Math.max(p.y, o.y) - rad + 0.33;
    for (const [dx, dz] of [[rad, 0], [-rad, 0], [0, rad], [0, -rad]]) {
      const cx = Math.floor(p.x + dx), cz = Math.floor(p.z + dz);
      if (cx === Math.floor(p.x) && cz === Math.floor(p.z)) continue;
      if (W.topAt(cx + 0.5, cz + 0.5) > lim) { if (dx > 0) p.x = cx - rad - 1e-3; else if (dx < 0) p.x = cx + 1 + rad + 1e-3; else if (dz > 0) p.z = cz - rad - 1e-3; else p.z = cz + 1 + rad + 1e-3;
        // pushed back out of the wall, it stops against it: the push itself is not speed (it read as a bounce off the wall as fast as the point went in)
        if (dx > 0 ? o.x > p.x : dx < 0 && o.x < p.x) o.x = p.x; if (dz > 0 ? o.z > p.z : dz < 0 && o.z < p.z) o.z = p.z;
        if (fric) { o.y = p.y + (o.y - p.y) * 0.35; if (dx) o.z = p.z + (o.z - p.z) * 0.6; else o.x = p.x + (o.x - p.x) * 0.6; } }   // against the wall: its friction slows the slide down it (and along it)
    }
    let fl = W.topAt(p.x, p.z);
    if (fl > Math.max(p.y, o.y) - rad + 0.33) { p.x = o.x; p.z = o.z; fl = W.topAt(p.x, p.z);
      // still in it (a joint's limit or a bone put it there, last place and all): out through the nearest side that is open
      if (fl > p.y - rad + 0.33 && fl - p.y < 6) { const cx = Math.floor(p.x), cz = Math.floor(p.z), lm = p.y - rad + 0.33; let best = 9, bx = 0, bz = 0;
        for (let k = 1; k <= 2 && best > 8; k++) { if (W.topAt(cx - k + 0.5, cz + 0.5) <= lm && p.x - cx + k - 1 < best) { best = p.x - cx + k - 1; bx = cx - k + 1 - rad - 1e-3; bz = p.z; } if (W.topAt(cx + k + 0.5, cz + 0.5) <= lm && cx + k - p.x < best) { best = cx + k - p.x; bx = cx + k + rad + 1e-3; bz = p.z; }
          if (W.topAt(cx + 0.5, cz - k + 0.5) <= lm && p.z - cz + k - 1 < best) { best = p.z - cz + k - 1; bx = p.x; bz = cz - k + 1 - rad - 1e-3; } if (W.topAt(cx + 0.5, cz + k + 0.5) <= lm && cz + k - p.z < best) { best = cz + k - p.z; bx = p.x; bz = cz + k + rad + 1e-3; } }
        if (best < 8) { p.x = o.x = bx; p.z = o.z = bz; fl = W.topAt(p.x, p.z); } } }   // ran into a wall's cell itself: back out
    // came in sideways under the edge of something higher (a kerb, a crate's lid, a parapet it does not clear by a
    // hand): the edge stops it. It used to be hoisted on top in one step, and the rest of the body yanked after it:
    // measured 570 J out of nowhere for a body falling against a 1 m parapet. A ramp is a slope, not an edge.
    else if (p.y < fl + rad - 0.06) { const fo = W.topAt(o.x, o.z); if (fo < fl - 0.06 && !onRamp(W, p.x, p.z)) { p.x = o.x; p.z = o.z; fl = fo; } }
    if (p.y < fl + rad + 0.002) {   // on the floor (or resting on it: lifted out by an earlier pass, it is exactly ON it by the last one, and the last one is where friction is; with a plain 'below' here a body lying flat had no friction at all and span on the floor for seconds): lifted out, and friction drags it (cloth on sand or stone)
      // put on the surface, and the lift is not speed (a point raised 30 cm in one step read as 18 m/s upward: a body
      // falling against a ledge was flung, measured 22 m/s and 570 J from nowhere). What speed it had INTO the ground the
      // ground takes: on a ramp that is into the slope, so going up one costs speed instead of being free height.
      const d = Math.max(0, fl + rad - p.y); if (d > 0.45) return;   // (deep inside something: not a floor to stand it on; its links pull it out)
      p.y += d; o.y += d;
      { let nx = 0, ny = 1, nz = 0; const R = rampAt(W, p.x, p.z); if (R) { const s = (R.h1 - R.h0) / R.n, il = 1 / Math.hypot(s, 1); ny = il; if (R.dir === 'x') nx = -s * il; else if (R.dir === '-x') nx = s * il; else if (R.dir === 'z') nz = -s * il; else nz = s * il; }
        const vn = (p.x - o.x) * nx + (p.y - o.y) * ny + (p.z - o.z) * nz; if (vn < 0) { o.x += nx * vn; o.y += ny * vn; o.z += nz * vn; }
        // friction: what lies on the floor is slowed by the floor's grip times its weight (mu g), not by a share of its
        // speed: a body thrown down slides a few metres and stops, and one moving slower than a step's worth of grip stays
        if (fric) { const dec = (R ? MU_RAMP : muAt(W, p.x, p.z)) * ny * G * STEP * STEP, tx = p.x - o.x, tz = p.z - o.z, s = Math.hypot(tx, tz); if (s <= dec * 1.5) { const f2 = W.topAt(o.x, o.z) + rad; if (R && f2 - p.y < 0.05) { p.x = o.x; p.z = o.z; if (p.y < f2) { o.y += f2 - p.y; p.y = f2; } } else { o.x = p.x; o.z = p.z; } }   // it grips: its speed is gone. On stairs the part itself stays where it lay (with its speed alone stopped it crept down a millimetre a step, for ever); on a floor it keeps the step's small move, or a foot would hold against any push and a prone body stood propped on chest and toes like a plank
          else { const k = (s - dec) / s; o.x = p.x - tx * k; o.z = p.z - tz * k; }
          if (o.y < p.y) o.y = p.y - (p.y - o.y) * 0.2; } }
    }
  }
}

export function stepRagdoll(r, dt) {
  const rd = r.rd; if (!rd) return false;
  r.g.position.copy(rd.g0p); r.g.quaternion.copy(rd.g0q); r.g.updateMatrixWorld(true);   // the body stays where it fell, whatever the network says about the dead player
  rd.t += dt; if (rd.asleep) return true;
  rd.acc = Math.min(rd.acc + dt, STEP * 6);
  const P = rd.P, pts = Object.values(P);
  let moved = 0;
  while (rd.acc >= STEP) {
    rd.acc -= STEP;
    const damp = rd.t < 0.25 ? 0.995 : rd.calm ? 0.9 : 0.985;   // (nearly still: what is left is the passes arguing, and it dies out)
    for (const q of pts) { if (q.off) continue; const vx = (q.p.x - q.o.x) * damp, vy = (q.p.y - q.o.y) * damp, vz = (q.p.z - q.o.z) * damp; q.o.copy(q.p); q.p.x += vx; q.p.y += vy - G * STEP * STEP; q.p.z += vz; }
    if (rd.lean) { const h = P.Hips, L = rd.lean, tx = L.cx + L.x * (L.d - 0.3), tz = L.cz + L.z * (L.d - 0.3), k = rd.t < 1 ? 0.05 : 0.12; h.p.x += (tx - h.p.x) * k; h.p.z += (tz - h.p.z) * k; }   // the seat goes back to the foot of the wall
    if (rd.lean) for (const n of LEAN_PTS) { const q = P[n[0]]; if (!q || q.off) continue; const a = n[1] * STEP * STEP * (rd.t < 1.3 ? 1 : n[2]); q.p.x += rd.lean.x * a; q.p.z += rd.lean.z * a;
      // his shoulders rub on the wall: they keep to where they met it instead of rolling off sideways along it
      const ax = -rd.lean.z, az = rd.lean.x; if (q.s0 == null) q.s0 = q.p.x * ax + q.p.z * az; const ds = (q.s0 - (q.p.x * ax + q.p.z * az)) * 0.12 * n[1] / 4.5; q.p.x += ax * ds; q.p.z += az * ds; }   // back into the wall, then his weight resting on it
    let ke0 = 0; for (const q of pts) if (!q.off) ke0 += q.m * q.p.distanceToSquared(q.o); rd.calm = ke0 < CALM; rd.calmT = rd.calm ? rd.calmT + STEP : 0;
    for (let it = 0; it < ITER; it++) {
      for (const c of rd.C) {
        const a = c.a, b = c.b; _a.copy(b.p).sub(a.p); const d = _a.length() || 1e-6;
        if (c.min && ((c.min > 0 ? d >= c.L : d <= c.L) || (c.soft && rd.t < SOFT_T))) continue;
        const k = (d - c.L) / d / (a.w + b.w) * c.s; a.p.addScaledVector(_a, k * a.w); b.p.addScaledVector(_a, -k * b.w);
      }
      limits(rd, 0);
      const last = it === ITER - 1;
      if (it & 1) for (const c of rd.caps) { const a = c.a, b = c.b, t = c.t, q = c.q; if (a.off || b.off) continue; q.p.lerpVectors(a.p, b.p, t); q.o.lerpVectors(a.o, b.o, t); _a.copy(q.p); _b.copy(q.o); collide(rd.W, q, false);
        if (q.p.x === _a.x && q.p.y === _a.y && q.p.z === _a.z && q.o.x === _b.x && q.o.y === _b.y && q.o.z === _b.z) continue;
        // what the map did to the middle goes to the two joints: where it was put, and the speed it lost (a middle resting
        // on an edge must take its joints' fall away too, or they 'fall' at 4 m/s standing still). A joint's last place
        // is never left inside a wall by this (there its sideways speed is simply gone), nor the joint itself (it stays).
        const den = (1 - t) * (1 - t) * a.w + t * t * b.w, ka = (1 - t) * a.w / den, kb = t * b.w / den, W = rd.W; _a.subVectors(q.p, _a); _b.subVectors(q.o, _b); a.p.addScaledVector(_a, ka); b.p.addScaledVector(_a, kb); a.o.addScaledVector(_b, ka); b.o.addScaledVector(_b, kb);
        for (let e = 0; e < 2; e++) { const j = e ? b : a, k = e ? kb : ka; if (W.topAt(j.p.x, j.p.z) > j.p.y - j.rad + 0.33) { j.p.x -= _a.x * k; j.p.z -= _a.z * k; j.o.x -= _b.x * k; j.o.z -= _b.z * k; } else if (W.topAt(j.o.x, j.o.z) > j.o.y - j.rad + 0.33) { j.o.x = j.p.x; j.o.z = j.p.z; } } }
      for (const q of pts) if (!q.off) collide(rd.W, q, last);   // (the joints themselves last: none is left in a floor or a wall by what its limb's middle was told)
    }
    // nothing leaves a step faster than 12 m/s (a fall from over 7 m): when a limb caught behind an edge comes free, or
    // walls and bones disagree for a few steps, the catch-up is a move, not a throw. (Measured without it: a body blown
    // over a crate, knees catching its edge, 583 -> 3139 J and feet at 32 m/s.)
    for (const q of pts) { if (q.off) continue; const d2 = q.p.distanceToSquared(q.o); if (d2 > VMAX2) { const k = Math.sqrt(VMAX2 / d2); q.o.set(q.p.x - (q.p.x - q.o.x) * k, q.p.y - (q.p.y - q.o.y) * k, q.p.z - (q.p.z - q.o.z) * k); } }
    // bones, joints and the map only ever take speed away (nothing in a limp body is a spring): if the passes above left
    // the body with more motion than gravity and its own momentum gave it this step, all of it is scaled back to that.
    // (Measured without: a body dropping onto its knees, the knee's limit and the floor each pushing the shin, feet at
    // 12 m/s and 1175 J where 250 J went in; the body stood back up.)
    { let ke1 = 0; for (const q of pts) if (!q.off) ke1 += q.m * q.p.distanceToSquared(q.o); if (ke1 > ke0 && ke1 > 1e-12) { const k = Math.sqrt(ke0 / ke1); for (const q of pts) if (!q.off) q.o.set(q.p.x - (q.p.x - q.o.x) * k, q.p.y - (q.p.y - q.o.y) * k, q.p.z - (q.p.z - q.o.z) * k); } }
    for (const q of pts) if (!q.off) moved = Math.max(moved, q.p.distanceToSquared(q.o));
    for (let k = 0; k < 9; k++) rd.slack[k] *= 0.9;
  }
  // asleep once nothing has moved more than ~1.5 mm a step for half a second (or after 8 s whatever happens)
  if (moved < 2.3e-6) rd.still += dt; else rd.still = 0;
  // ...or once no part has gone anywhere in half a second (2 cm), though something in it still trembles in place
  if (rd.t - rd.dT >= 0.5) { let far = 0, k = 0; const D = rd.drift; for (const q of pts) { if (!q.off) far = Math.max(far, Math.abs(q.p.x - D[k]) + Math.abs(q.p.y - D[k + 1]) + Math.abs(q.p.z - D[k + 2])); D[k] = q.p.x; D[k + 1] = q.p.y; D[k + 2] = q.p.z; k += 3; } if (far < 0.02 && rd.dT > 0) rd.still = 1; rd.far = rd.dT > 0 ? far : 1; rd.dT = rd.t; }
  if (rd.still > 0.5 || (rd.calmT > 0.8 && rd.far < 0.13) || rd.t > 8) rd.asleep = true;   // (calm for most of a second, the whole body under 0.3 m/s, and no part going anywhere: a foot still swinging off a crate's edge is light enough to pass for calm, and it froze in mid swing)
  applyBones(r);
  return rd.asleep;
}
// Joint limits. The trunk is one stiff piece; its two frames (pelvis and chest: up, forward, across) say where each limb
// may go. A hip, a shoulder and the neck swing inside an ellipse of angles; a knee and an elbow are hinges whose plane
// is the trunk's forward carried along the upper limb (so a thigh raised to the front still bends its knee the right
// way: the old rule, the knee kept ahead of the hip-foot line, let the shin fold forward once the hip was bent).
// A joint past its limit is put back on it by moving the far end and the joint against each other by their weights.
// mode 0: enforce; 3: enforce for the drawing (see move); 1: only measure (returns the worst angle past a limit, degrees); 2: measure and keep it as slack.
const _U = new THREE.Vector3(), _X = new THREE.Vector3(), _Fw = new THREE.Vector3(), _O = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _ax = new THREE.Vector3(), _f2 = new THREE.Vector3(), _o2 = new THREE.Vector3(), _t = new THREE.Vector3(), _ql = new THREE.Quaternion(), RAD = Math.PI / 180;
// (_t holds where C should be.) In a step's passes the far end and its joint move against each other by their weights,
// 4 cm a pass at most (a limit met at speed is closed over a few passes, not in one jump through a wall). kids: for
// the drawing (see applyBones) the far end alone moves, and what hangs from it goes with it, so every bone keeps its
// length; there a move is never a speed.
function nudge(q, k) { const o = q.o, p = q.p, v0 = (p.x - o.x) ** 2 + (p.y - o.y) ** 2 + (p.z - o.z) ** 2; p.addScaledVector(_t, k); const v1 = (p.x - o.x) ** 2 + (p.y - o.y) ** 2 + (p.z - o.z) ** 2; if (v1 > v0 && v1 > 1e-12) { const s = Math.sqrt(v0 / v1); o.set(p.x - (p.x - o.x) * s, p.y - (p.y - o.y) * s, p.z - (p.z - o.z) * s); } }
function move(C, J, wj, kids) { _t.sub(C.p); if (kids) { nudge(C, 1); for (const q of kids) if (!q.off) { q.p.add(_t); q.o.add(_t); } return; }
  const l2 = _t.lengthSq(); if (l2 > 1.6e-3) _t.multiplyScalar(0.04 / Math.sqrt(l2)); const k = 1 / (C.w + wj); C.p.addScaledVector(_t, C.w * k); J.p.addScaledVector(_t, -wj * k); }
function cone(J, C, sign, lim, slack, mode, kids) {   // the limb J->C against the axis (sign: -1 hangs down, +1 stands up), forward _Fw, outward _O
  _d.subVectors(C.p, J.p); const len = _d.length(); if (len < 1e-5) return 0; _d.multiplyScalar(1 / len);
  const u = _d.dot(_U) * sign, f = _d.dot(_Fw), o = _d.dot(_O), h = Math.hypot(f, o); if (h < 1e-4) return 0;
  const th = Math.atan2(h, u), cf = f / h, so = o / h, a = (cf > 0 ? lim[0] : lim[1]) * RAD, b = (so > 0 ? lim[2] : lim[3]) * RAD, mx = 1 / Math.sqrt(cf * cf / (a * a) + so * so / (b * b)) + slack;
  if (th <= mx || mode) return Math.max(0, th - mx);
  const s = Math.sin(mx), c = Math.cos(mx) * sign; _t.copy(J.p).addScaledVector(_U, c * len).addScaledVector(_Fw, cf * s * len).addScaledVector(_O, so * s * len); move(C, J, J.w, kids); return 0;   // (the limb and its joint, each by its weight: a share left out is a push from nowhere, and a body held up on its hips' limits crept across the floor on it)
}
function hinge(J, K, E, knee, slack, mode, kids) {   // upper limb J->K, lower K->E
  _ax.subVectors(K.p, J.p).normalize(); _e.subVectors(E.p, K.p); const len = _e.length(); if (len < 1e-5) return 0; _e.multiplyScalar(1 / len);
  _ql.setFromUnitVectors(_d.copy(_U).negate(), _ax); _f2.copy(_Fw).applyQuaternion(_ql); _o2.copy(_O).applyQuaternion(_ql);
  let sa = _e.dot(_ax), sf = _e.dot(_f2), so = _e.dot(_o2), over = 0, nf = sf, no = so; const sl = Math.sin(Math.min(1.5, slack));
  if (knee) { if (nf > sl) { over = Math.max(over, Math.atan2(nf, Math.abs(sa)) - slack); nf = sl; } const side = KT * Math.max(0, -nf) + KS + sl; if (Math.abs(no) > side) { over = Math.max(over, Math.asin(Math.min(1, Math.abs(no))) - Math.asin(Math.min(1, side - sl)) - slack); no = Math.sign(no) * side; } }   // (the thigh turns in its socket, so the plane the knee folds in swings up to hipTurn either way; a straight knee gives kneeSide sideways)
  else { const bk = -Math.sin(LIMITS.elbowBack * RAD) - sl; if (nf < bk) { over = Math.max(over, Math.asin(Math.min(1, -nf)) - LIMITS.elbowBack * RAD - slack); nf = bk; } }
  let h2 = nf * nf + no * no; if (h2 > 1) { const k = 1 / Math.sqrt(h2); nf *= k; no *= k; h2 = 1; }
  let na = Math.sqrt(1 - h2) * (sa < 0 ? -1 : 1); const fx = (knee ? LIMITS.knee : LIMITS.elbow) * RAD + slack, cm = Math.cos(Math.min(Math.PI, fx));
  if (na < cm) { over = Math.max(over, Math.acos(Math.max(-1, na)) - fx); const hh = Math.sqrt(h2), sm = Math.sqrt(1 - cm * cm); if (hh > 1e-4) { nf *= sm / hh; no *= sm / hh; } else nf = knee ? -sm : sm; na = cm;
    if (knee) for (let k = 0; k < 4; k++) { const lm = KT * Math.max(0, -nf) + KS + sl; if (Math.abs(no) <= lm + 1e-6) break; no = Math.sign(no) * lm; nf = -Math.sqrt(Math.max(0, sm * sm - no * no)); } }   // (folded right up, it still folds in the knee's own plane)
  if (mode || over <= 1e-4) return Math.max(0, over);
  _t.copy(K.p).addScaledVector(_ax, na * len).addScaledVector(_f2, nf * len).addScaledVector(_o2, no * len); move(E, K, K.w, kids); return 0;
}
function frame(P, from, to, l, r) { _U.subVectors(P[to].p, P[from].p).normalize(); _X.subVectors(P[r].p, P[l].p); _X.addScaledVector(_U, -_X.dot(_U)).normalize(); _Fw.crossVectors(_U, _X); }
function limits(rd, mode) {
  const P = rd.P, S = rd.slack, fin = mode === 3; if (fin) mode = 0; let worst = 0, i = 0; const J = (v) => { if (mode === 2) S[i] = v > 0 ? v * 1.08 + 0.02 : 0; if (v > worst) { worst = v; rd.lw = i; } i++; };
  frame(P, 'Hips', 'Chest', 'LUp', 'RUp');
  for (const [h, k, f, sg, t] of LEGS) { const H = P[h], K = P[k], F = P[f]; _O.copy(_X).multiplyScalar(sg); if (H.off || K.off) { i += 2; continue; } J(cone(H, K, -1, LIMITS.hip, mode === 2 ? 0 : S[i], mode, fin && [F, P[t]])); if (F.off) { i++; continue; } J(hinge(H, K, F, true, mode === 2 ? 0 : S[i], mode, fin && [P[t]])); }
  frame(P, 'Chest', 'Neck', 'LArm', 'RArm');
  for (const [h, k, f, sg] of ARMS) { const H = P[h], K = P[k], F = P[f]; _O.copy(_X).multiplyScalar(sg); if (H.off || K.off) { i += 2; continue; } J(cone(H, K, -1, LIMITS.sho, mode === 2 ? 0 : S[i], mode, fin && [F])); if (F.off) { i++; continue; } J(hinge(H, K, F, false, mode === 2 ? 0 : S[i], mode, fin && NONE)); }
  if (!P.HeadC.off) { _O.copy(_X); J(cone(P.Neck, P.HeadC, 1, LIMITS.neck, mode === 2 ? 0 : S[i], mode, fin && NONE)); }
  return worst / RAD;
}
const NONE = [], LEGS = [['LUp', 'LLeg', 'LFoot', -1, 'LToe'], ['RUp', 'RLeg', 'RFoot', 1, 'RToe']], ARMS = [['LArm', 'LFore', 'LHand', -1], ['RArm', 'RFore', 'RHand', 1]];
// the worst angle any joint is past its limit right now, degrees (0: none; the slack a pose started with is allowed)
export function ragdollLimits(r, sim) { return r.rd ? (sim ? r.rd.simOver : r.rd.drawOver) || 0 : 0; }   // (as drawn; sim: as the step left the points, before the drawing's last correction)
// while a body folds before it is let go (the collapse), the game notes where its joints are each frame, so the limp
// body can start with the speed each part had
export function ragdollTrack(r, dt) {
  const B = r.bones; if (!B || !B.Hips || r.rd) return; r.g.updateMatrixWorld(true);
  let T = r.rdT; if (!T) T = r.rdT = { a: new Float32Array(PTS.length * 3), b: new Float32Array(PTS.length * 3), dt: 0, n: 0, at: 0 }; if (Math.abs((r.t || 0) - T.at) > 0.12) T.n = 0;
  const s = T.a; T.a = T.b; T.b = s; let i = 0;
  for (const [pn, bn] of PTS) { const b = (pn === 'Chest' ? B.Spine2 || B.Spine1 : B[bn]) || B.Hips, e = b.matrixWorld.elements; s[i++] = e[12]; s[i++] = e[13]; s[i++] = e[14]; }
  T.dt = dt; T.n++; T.at = r.t || 0;
}
const _F = new THREE.Matrix4();
// What is drawn never bends a way a person does not: for the drawing alone the joints are put on their limits once
// more, each limb moved from its joint outward with what hangs from it (every bone keeps its length), and the points
// are then put back as the step left them. (Done to the points themselves, as the last word of a step, it pushed the
// far ends about with nothing pushing back: a body on the floor turned slowly round its hips for eight seconds.)
// A body that has all but stopped is drawn from where its points have been lately, not where the last step left them:
// what still moves then is passes disagreeing by a centimetre one step and back the next (a foot on a stair's edge, a
// forearm over a parapet), and that is not shown.
const _save = new Float32Array(PTS.length * 6);
function applyBones(r) {
  const rd = r.rd, P = rd.P, sm = rd.calmT > 0.1 ? 0.12 : 1; let k = 0;
  for (const n in P) { const q = P[n]; _save[k++] = q.p.x; _save[k++] = q.p.y; _save[k++] = q.p.z; _save[k++] = q.o.x; _save[k++] = q.o.y; _save[k++] = q.o.z; q.d.lerp(q.p, sm); q.p.copy(q.d); }
  rd.simOver = limits(rd, 1); limits(rd, 3); limits(rd, 3); rd.drawOver = limits(rd, 1); drawBones(r); k = 0;
  for (const n in P) { const q = P[n]; q.p.set(_save[k], _save[k + 1], _save[k + 2]); q.o.set(_save[k + 3], _save[k + 4], _save[k + 5]); k += 6; }
}
function drawBones(r) {
  const rd = r.rd, B = r.bones, P = rd.P;
  // hips: position and the pelvis frame
  _q.setFromRotationMatrix(frameOf(P, null, 'Hips', 'Chest', 'LUp', 'RUp', _F)).multiply(rd.hips.inv).multiply(rd.hips.q0);
  setWorld(B.Hips, _q, _a.copy(rd.hips.off).applyQuaternion(_q2.setFromRotationMatrix(_F)).add(P.Hips.p));
  // chest (the spine between keeps the pose it had: the chest's own frame carries the shoulders)
  _q.setFromRotationMatrix(frameOf(P, null, 'Chest', 'Neck', 'LArm', 'RArm', _F)).multiply(rd.chest.inv).multiply(rd.chest.q0);
  setWorld(rd.chest.b, _q, null);
  for (const a of rd.aims) {
    _a.copy(a.t.p).sub(a.f.p).normalize(); _q.setFromUnitVectors(a.d0, _a).multiply(a.q0);
    setWorld(a.b, _q, null);
    if (a.b === B.Neck && rd.head) { _q3.setFromUnitVectors(a.d0, _a).multiply(rd.head.q0); setWorld(rd.head.b, _q3, null); }
  }
}
function setWorld(b, qWorld, pWorld) {
  const par = b.parent; par.updateWorldMatrix(true, false);
  par.getWorldQuaternion(_q2); b.quaternion.copy(_q2.invert().multiply(qWorld));
  if (pWorld) { b.position.copy(par.worldToLocal(_b.copy(pWorld))); }
  b.updateMatrixWorld(true);
}
export function stopRagdoll(r) { r.rd = null; }
// an explosion's push on a body already down: every point within the radius is given a velocity away from the blast
// (falling off with distance, more for the light parts, a little upward) and the body wakes up to move again
export function ragdollPush(r, x, y, z, radius, imp) {
  const rd = r.rd; if (!rd) return false; let hit = false;
  for (const q of Object.values(rd.P)) { if (q.off) continue; const dx = q.p.x - x, dy = q.p.y - y, dz = q.p.z - z, d = Math.hypot(dx, dy, dz); if (d > radius) continue;
    const k = imp * (1 - d / radius) * 0.81 * q.bl / Math.max(0.3, d), ux = dx / (d || 1), uz = dz / (d || 1);
    q.o.x -= ux * k * STEP; q.o.z -= uz * k * STEP; q.o.y -= (0.6 + Math.max(0, dy / (d || 1))) * k * STEP; hit = true; }
  if (hit) { rd.asleep = false; rd.still = 0; rd.t = Math.min(rd.t, 4); rd.dT = 0; rd.calmT = 0; rd.far = 1; }
  return hit;
}
// is this a part that's been cut off? (its points are dropped; game.js tells the ragdoll after a dismemberment)
export function ragdollLose(r, lost) { const rd = r.rd; if (!rd || !lost) return; const B = r.bones;
  for (const [pn, bn] of PTS) { let b = B[bn]; while (b) { if (lost.some((n) => B[n] === b)) { rd.P[pn].off = true; break; } b = b.parent; } }
  rd.C = rd.C.filter((c) => !c.a.off && !c.b.off); rd.aims = rd.aims.filter((a) => !a.f.off && !a.t.off); }
