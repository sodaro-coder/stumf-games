// How a soldier stands and holds a weapon, seen from outside: every joint stays inside a person's range in every state
// the game can put a body in, and the hands, the butt plate and the eye are where a shooter has them. Angles are measured
// from the posed bones (posemeasure.mjs), not from what the solver meant to do. The shemagh agent is measured on the built soldier
// (its person body, man_op, is measured by the picture rig and outfits.test.mjs). The guns here are the built ones (no
// model files without a screen): their stocks are up to 10 cm longer than the real models'.
import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
import { measurer, outOfRange, RANGE } from './posemeasure.mjs';
const K = new URL('../../kysgo/', import.meta.url);
export const STATES = { aim: { aim: 1 }, ready: {}, crouch: { crouch: 1, aim: 1 }, crouchReady: { crouch: 1 }, crouchWalk: { crouch: 1, vz: -1.5 }, walk: { vz: -1.3 }, run: { vz: -5 }, sprint: { vz: -7 }, strafeL: { vx: -2.5 }, strafeR: { vx: 2.5 }, back: { vz: 2.2 },
  diag: { vx: 2, vz: -2 }, up: { aim: 1, pitch: 1.2 }, down: { aim: 1, pitch: -1.2 }, upReady: { pitch: 0.9 }, downWalk: { pitch: -0.9, vz: -1.3 }, jump: { air: true, vy: 3 }, fall: { air: true, vy: -6, vz: -3 }, leanL: { aim: 1, lean: -1 }, leanR: { aim: 1, lean: 1 }, rest: { rest: 1 }, kneel: { plant: 0.5 } };

export default async function () {
  console.log('pose: joints inside human ranges, weapons held like a shooter holds them');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K)), M = await import(new URL('models.js', K)), D = await import(new URL('data.js', K));
  const real = globalThis.fetch; globalThis.fetch = async (u) => { try { if (!/^chars\.(json|bin)$/.test(String(u))) return { ok: false }; const b = readFileSync(new URL(String(u), K)); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await new Promise((r) => setTimeout(r, 20)); globalThis.fetch = real;
  if (!C.charsReady()) { check('the character file loads without a screen', false); return; }
  const measure = measurer(THREE), dt = 1 / 60, sc = new THREE.Scene(), look = { ...S.AGENT_BY_ID.a_t_ops.look, person: undefined };
  const mk = (gun) => { const p = C.makeSoldier(look, 'T', false); sc.add(p.g); M.setTpGun(p, gun, null); return p; };
  const step = (p, o) => { sc.updateMatrixWorld(true); C.poseSoldier(p, { dt, yaw: 0, air: false, ...o }); };
  const worst = {}, note = (m, tag) => { for (const b of outOfRange(m)) { const k = b[0], over = Math.max(b[2] - b[1], b[1] - b[3]); if (!worst[k] || over > worst[k].over) worst[k] = { over, v: b[1], tag }; } };
  const seen = {}; const span = (m) => { for (const k in m) { const s = seen[k] || (seen[k] = [Infinity, -Infinity]); if (m[k] < s[0]) s[0] = m[k]; if (m[k] > s[1]) s[1] = m[k]; } };
  // every state on a rifle, a pistol, a sniper, a knife, a grenade, the bomb and empty hands: sampled through two seconds (every stride phase)
  let frames = 0, finite = true;
  for (const gun of ['ak47', 'deagle', 'knife', 'fists', 'awp', 'hegrenade', 'c4']) for (const [st, o] of Object.entries(STATES)) { if (['awp', 'hegrenade', 'c4'].includes(gun) && !['aim', 'ready', 'crouch', 'walk', 'run', 'up', 'down', 'jump'].includes(st)) continue; const p = mk(gun);
    for (let k = 0; k < 72; k++) { step(p, o); if (k >= 24 && k % 4 === 0) { sc.updateMatrixWorld(true); const m = measure(p); note(m, gun + ' ' + st); span(m); frames++; if (!Object.values(m).every(Number.isFinite)) finite = false; } } sc.remove(p.g); }
  // every weapon aimed and at the ready; one of each class running and crouched as well
  const holds = {}; let gapR = 0, gapL = 0, eyeMiss = 0, buttOff = 0, bed = 0, locked = [], lowElb = 180, hiElb = 0;
  for (const w of D.WEAPONS.filter((x) => x.cat !== 'knife')) for (const st of ['aim', 'ready', 'run', 'crouch']) { if ((st === 'run' || st === 'crouch') && !['glock', 'mp9', 'ump', 'nova', 'negev', 'ak47', 'm4a4', 'awp'].includes(w.id)) continue; const p = mk(w.id); for (let k = 0; k < 45; k++) step(p, STATES[st]); sc.updateMatrixWorld(true); const m = measure(p); note(m, w.id + ' ' + st); span(m); frames++;
    gapR = Math.max(gapR, (p.holdErr || {}).Right || 0); gapL = Math.max(gapL, (p.holdErr || {}).Left || 0);
    if (st === 'aim') { eyeMiss = Math.max(eyeMiss, p.sightMiss || 0); buttOff = Math.max(buttOff, (p.pocketErr || 0) - (p.bedIn || 0)); bed = Math.max(bed, p.bedIn || 0); lowElb = Math.min(lowElb, m.elbowR, m.elbowL); hiElb = Math.max(hiElb, m.elbowR, m.elbowL); if (m.elbowR < 15 || m.elbowL < 15) locked.push(w.id); holds[w.id] = m; }
    sc.remove(p.g); }
  // a shot, a reload, a hit and a shove on top of an aimed rifle and pistol
  for (const gun of ['ak47', 'glock']) { const p = mk(gun);
    for (let k = 0; k < 200; k++) { if (k === 40 || k === 46 || k === 52) { p.flashT = 0.05; C.soldierEvent(p, 'fire'); } if (k === 70) C.soldierEvent(p, 'reload'); if (k === 120) { p.flinch = { t: 0.22, d: 0.22, x: 0, z: 1, zone: 'chest', k: 1 }; C.soldierShove(p, 0.3, 1, 1.6, 'chest'); } if (k === 160) C.soldierShove(p, 1, 0, 1, 'legs');
      step(p, { aim: k < 100 ? 1 : 0 }); if (k >= 30 && k % 3 === 0) { sc.updateMatrixWorld(true); const m = measure(p); note(m, gun + ' events'); span(m); frames++; } } sc.remove(p.g); }
  const bad = Object.entries(worst).map(([k, w]) => `${k} ${w.v} (${w.tag})`);
  check(`no joint leaves a person's range in ${frames} sampled poses (22 states through their strides on a rifle, a pistol, a knife and empty hands, 8 on a sniper, a grenade and the bomb, 35 weapons aimed and ready, shots, a reload and hits)`, bad.length === 0 && finite && frames > 1000, bad.slice(0, 8).join('; '));
  const r1 = (k) => `${Math.round(seen[k + 'R'][0])}..${Math.round(seen[k + 'R'][1])} / ${Math.round(seen[k + 'L'][0])}..${Math.round(seen[k + 'L'][1])}`;
  check('elbows never bend backwards or sideways: every fold is on the joint\'s own hinge (it lay 0.5 to -0.9 off it on every hold)', Math.min(seen.elbowHingeR[0], seen.elbowHingeL[0]) > 0.97 && Math.min(seen.kneeHingeR[0], seen.kneeHingeL[0]) > 0.97, `elbow hinge ${Math.min(seen.elbowHingeR[0], seen.elbowHingeL[0]).toFixed(3)}, knee hinge ${Math.min(seen.kneeHingeR[0], seen.kneeHingeL[0]).toFixed(3)}; elbows ${r1('elbow')} of ${RANGE.elbow.join('..')} degrees`);
  check('wrists: the turn at the wrist itself stays under 45 degrees, the forearm carries the rest (the wrists were wrung 100 to 160 degrees)', Math.max(-seen.wristTwistR[0], seen.wristTwistR[1], -seen.wristTwistL[0], seen.wristTwistL[1]) < 45 && Math.max(seen.wristBendR[1], seen.wristBendL[1]) <= RANGE.wristBend[1], `wrist twist ${r1('wristTwist')}, forearm + wrist ${r1('forearm')} of ${RANGE.forearm.join('..')}, wrist bend up to ${Math.round(Math.max(seen.wristBendR[1], seen.wristBendL[1]))}`);
  check('the back never arches backwards past 25 degrees, looking straight up included (it was bent 56 degrees back at the pitch limit)', seen.spineFlex[0] >= RANGE.spineFlex[0] && seen.spineFlex[1] <= RANGE.spineFlex[1], `back ${Math.round(seen.spineFlex[0])}..${Math.round(seen.spineFlex[1])}, side ${Math.round(seen.spineSide[0])}..${Math.round(seen.spineSide[1])}, twist ${Math.round(seen.spineTwist[0])}..${Math.round(seen.spineTwist[1])}; neck ${Math.round(seen.neckFlex[0])}..${Math.round(seen.neckFlex[1])}, side ${Math.round(seen.neckSide[0])}..${Math.round(seen.neckSide[1])}`);
  check('collar bones take part of every reach, inside their range', seen.clavFwdL[1] > 15 && seen.clavUpR[1] > 10 && seen.clavFwdL[1] <= RANGE.clavFwd[1] && seen.clavUpR[1] <= RANGE.clavUp[1], `forward up to ${Math.round(seen.clavFwdL[1])} of ${RANGE.clavFwd[1]}, lifted up to ${Math.round(seen.clavUpR[1])} of ${RANGE.clavUp[1]}`);
  check('ankles: a shin leans at most ~30 degrees over a flat foot, then the heel lifts (the squat stood on flat feet at 73)', Math.min(seen.ankleR[0], seen.ankleL[0]) >= RANGE.ankle[0] && Math.max(seen.ankleR[1], seen.ankleL[1]) <= RANGE.ankle[1], `ankles ${r1('ankle')}; knees ${r1('knee')}; hips ${r1('hipFlex')}`);
  // the holds themselves
  check('every weapon: both palms close on the gun (under 3 cm from the grip and the handguard) aimed, ready, running and crouched', gapR < 0.03 && gapL < 0.03, `largest gap right ${(gapR * 100).toFixed(1)} cm, left ${(gapL * 100).toFixed(1)} cm`);
  check('aimed, no elbow is locked straight and none is folded shut', locked.length === 0 && lowElb >= 15 && hiElb <= 135, `elbows bent ${Math.round(lowElb)}..${Math.round(hiElb)} degrees; locked: ${locked.join(' ') || 'none'}`);
  check('aimed long guns: the butt plate stays within 4 cm of the shoulder pocket (it rode up to 13 cm inboard, to the throat, so that the eye met the sights) and beds at most 10 cm on the built guns\' long stocks; the head comes down to the stock as far as a neck goes, so the sight line passes within 11 cm of the right eye on the built soldier (9 on a person: hold.test)', eyeMiss < 0.11 && buttOff < 0.04 && bed <= 0.1001, `eye off the sight line by up to ${(eyeMiss * 100).toFixed(1)} cm, butt plate up to ${(buttOff * 100).toFixed(1)} cm from the pocket, bedded up to ${(bed * 100).toFixed(1)} cm`);
  { const p = mk('ak47'); for (let k = 0; k < 70; k++) step(p, {}); sc.updateMatrixWorld(true); const gm = p.tpGun.children[0], q = gm.getWorldQuaternion(new THREE.Quaternion()), d = new THREE.Vector3(0, 0, -1).applyQuaternion(q), pe = p.pocketErr;
    for (let k = 0; k < 4; k++) { p.flashT = 0.05; step(p, {}); } for (let k = 0; k < 20; k++) step(p, {}); sc.updateMatrixWorld(true); const d2 = new THREE.Vector3(0, 0, -1).applyQuaternion(gm.getWorldQuaternion(new THREE.Quaternion()));
    check('at the ready the muzzle points forward and down with the butt still in the shoulder; a shot brings the gun level on the aim', d.y < -0.3 && d.y > -0.6 && d.z < -0.7 && pe - (p.bedIn || 0) < 0.05 && Math.abs(d2.y) < 0.05 && d2.z < -0.99, `ready: ${Math.round(-Math.asin(d.y) * 180 / Math.PI)} degrees down, butt ${((pe - (p.bedIn || 0)) * 100).toFixed(1)} cm off its place (bedded ${((p.bedIn || 0) * 100).toFixed(1)} cm); firing: ${(Math.asin(d2.y) * 180 / Math.PI).toFixed(1)} degrees`); sc.remove(p.g); }
  { const p = mk('fists'); for (let k = 0; k < 60; k++) step(p, {}); sc.updateMatrixWorld(true); const m = measure(p), B = p.bones, w = (n) => B[n].getWorldPosition(new THREE.Vector3()), hands = [w('RightHand'), w('LeftHand')], hips = w('Hips');
    check('empty hands hang by the thighs with a soft elbow (they crossed in front of the face)', hands.every((h) => h.y < hips.y + 0.08 && h.y > hips.y - 0.3) && hands[0].x > 0.15 && hands[1].x < -0.15 && m.elbowR > 8 && m.elbowR < 45 && m.elbowL > 8 && m.elbowL < 45, `hands ${hands.map((h) => ((h.y - hips.y) * 100).toFixed(0)).join(' / ')} cm from hip height, elbows ${Math.round(m.elbowR)} / ${Math.round(m.elbowL)}`); sc.remove(p.g); }
}

// Changing state: nothing jumps, a turn in place is stepped, and the body stays on the sim's hit boxes.
export async function transitions() {
  console.log('pose: changes of hold and stance are eased, turns are stepped, heights match the hit boxes');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K)), M = await import(new URL('models.js', K)), D = await import(new URL('data.js', K)), Wp = await import(new URL('weapons.js', K));
  if (!C.charsReady()) return;
  const measure = measurer(THREE), dt = 1 / 60, sc = new THREE.Scene(), V3 = () => new THREE.Vector3();
  const mk = () => { const p = C.makeSoldier({ ...S.AGENT_BY_ID.a_t_ops.look, person: undefined }, 'T', false); sc.add(p.g); return p; };
  // one soldier through: ready, aim, kneel, stand, walk, run, stop, pistol, pistol aim, knife, empty hands, rifle, a turn, a strafe, a jump
  { const p = mk(), SEQ = [[60, 'ak47', {}], [30, 'ak47', { aim: 1 }], [40, 'ak47', { aim: 1, crouch: 1 }], [40, 'ak47', { crouch: 1 }], [40, 'ak47', {}], [50, 'ak47', { vz: -1.3 }], [40, 'ak47', { vz: -5 }], [50, 'ak47', {}], [40, 'deagle', {}], [30, 'deagle', { aim: 1 }], [40, 'knife', {}], [40, 'fists', {}], [40, 'ak47', {}], [60, 'ak47', { turn: 2.5 }], [50, 'ak47', {}], [40, 'ak47', { vx: 2.5 }], [40, 'ak47', { air: true, vy: 3 }], [40, 'ak47', {}]];
    const prev = {}, worst = { Hips: 0, Head: 0, RightHand: 0, LeftHand: 0, RightFoot: 0, LeftFoot: 0, gun: 0 }, at = {}; let yaw = 0, f = 0, x = 0, z = 0, bad = [];
    for (const [n, gun, o] of SEQ) for (let k = 0; k < n; k++, f++) { if (o.turn) yaw += o.turn * dt; const vx = o.vx || 0, vz = o.vz || 0, c = Math.cos(yaw), s = Math.sin(yaw), wx = vx * c + vz * s, wz = -vx * s + vz * c; x += wx * dt; z += wz * dt;
      p.g.position.set(x, 0, z); p.g.rotation.y = yaw; M.setTpGun(p, gun, null); sc.updateMatrixWorld(true); C.poseSoldier(p, { dt, yaw, air: false, ...o, vx: wx, vz: wz }); sc.updateMatrixWorld(true);
      if (f % 6 === 0) for (const b of outOfRange(measure(p))) bad.push(b[0] + ' ' + b[1] + ' @' + f);
      for (const nm in worst) { const v = nm === 'gun' ? (p.tpGun.children[0] ? p.tpGun.children[0].getWorldPosition(V3()) : null) : p.bones[nm].getWorldPosition(V3()); if (!v) { prev[nm] = null; continue; } p.g.worldToLocal(v); if (prev[nm] && f > 5) { const d = v.distanceTo(prev[nm]); if (d > worst[nm]) { worst[nm] = d; at[nm] = gun + ' ' + JSON.stringify(o) + ' +' + k; } } prev[nm] = v; } }
    const cm = (k) => (worst[k] * 100).toFixed(1);
    check('through 12 changes of weapon, stance and gait no hand moves more than 12 cm in a frame, the weapon 14, the head 6 (a weapon switch moved the hands 50 to 66 cm in one frame, a change of gait the feet 35)', worst.RightHand < 0.12 && worst.LeftHand < 0.12 && worst.gun < 0.14 && worst.Head < 0.06 && worst.Hips < 0.06 && worst.RightFoot < 0.22 && worst.LeftFoot < 0.22, `hands ${cm('RightHand')} / ${cm('LeftHand')} cm (${at.LeftHand}), weapon ${cm('gun')}, head ${cm('Head')}, hips ${cm('Hips')}, feet ${cm('RightFoot')} / ${cm('LeftFoot')} (${at.RightFoot})`);
    check('and every joint stays in range on the way', bad.length === 0, bad.slice(0, 6).join('; ')); sc.remove(p.g); }
  // a turn in place: 143 degrees in a second, then still
  { const p = mk(); M.setTpGun(p, 'ak47', null); let yaw = 0, slide = 0, twist = 0, lag = 0; const last = {};
    const run = (n, w) => { for (let k = 0; k < n; k++) { yaw += w * dt; p.g.rotation.y = yaw; sc.updateMatrixWorld(true); C.poseSoldier(p, { dt, yaw, air: false }); sc.updateMatrixWorld(true);
      for (const sd of ['Left', 'Right']) { const f = p.ft[sd], v = p.bones[sd + 'ToeBase'].getWorldPosition(V3()), down = !(f.t > 0) && f.lift === 0; if (down && last[sd]) slide = Math.max(slide, Math.hypot(v.x - last[sd].x, v.z - last[sd].z)); last[sd] = down ? v : null; }
      twist = Math.max(twist, Math.abs(measure(p).spineTwist)); lag = Math.max(lag, Math.abs(p.ft.lag)); } };
    run(60, 0); const s0 = p.ft.Left.steps + p.ft.Right.steps; run(60, 2.5); run(70, 0); const steps = p.ft.Left.steps + p.ft.Right.steps - s0, F = p.ft, off = Math.max(...['Left', 'Right'].map((k) => Math.hypot(F[k].x - F[k].ix, F[k].z - F[k].iz)));
    check('turning in place he steps round: the feet never slide while they are down, the pelvis trails by under 35 degrees, the back twists under 42', steps >= 3 && steps <= 10 && slide < 0.004 && lag < 0.61 && twist < 42 && off < 0.035, `${steps} steps for 143 degrees, a planted foot moved ${(slide * 1000).toFixed(1)} mm at most, pelvis ${Math.round(lag * 180 / Math.PI)} degrees behind, back twist ${Math.round(twist)}, feet ${(off * 100).toFixed(1)} cm from the stance at the end`);
    const sA = F.Left.steps + F.Right.steps; run(120, 0.25); check('a slow drift of the aim (14 degrees a second) is taken by the back and one step now and then, not a shuffle', F.Left.steps + F.Right.steps - sA <= 3, String(F.Left.steps + F.Right.steps - sA)); sc.remove(p.g); }
  // heights: the drawn head against the sim's eye and head box, standing, kneeling, in a crouch walk, walking and running
  { const eyeOf = (o, gun = 'ak47', n = 90) => { const p = mk(); M.setTpGun(p, gun, null); let z = 0, lo = 9, hi = 0; for (let k = 0; k < n; k++) { z += (o.vz || 0) * dt; p.g.position.z = z; sc.updateMatrixWorld(true); C.poseSoldier(p, { dt, yaw: 0, air: false, ...o }); if (k > n - 40) { sc.updateMatrixWorld(true); const y = p.bones.Head.getWorldPosition(V3()).y + 0.115; lo = Math.min(lo, y); hi = Math.max(hi, y); } } sc.remove(p.g); return [lo, hi]; };
    const box = (crouch) => Wp.hitboxes({ x: 0, y: 0, z: 0, yaw: 0, crouch })[0][1], bs = box(0), bc = box(1), U = D.U, eS = 64 * U, eC = 46 * U;
    const st = eyeOf({ aim: 1 }), kn = eyeOf({ aim: 1, crouch: 1 }), cw = eyeOf({ crouch: 1, vz: -1.5 }), wk = eyeOf({ vz: -1.3 }), rn = eyeOf({ vz: -5 }), f2 = (a) => a.map((x) => x.toFixed(2)).join('-');
    check('the sim\'s eye heights and head boxes are what they were (1.63 m standing, 1.17 crouched; head 1.50-1.86 and 1.08-1.34)', Math.abs(D.PHYS.eye - eS) < 1e-9 && Math.abs(D.PHYS.crouchEye - eC) < 1e-9 && Math.abs(bs[1] - 1.5) < 1e-6 && Math.abs(bs[4] - 1.86) < 1e-6 && Math.abs(bc[1] - 1.08) < 1e-3 && Math.abs(bc[4] - 1.3392) < 1e-3);
    check('standing and aiming, the drawn eyes are within 4 cm of the sim\'s', Math.abs(st[0] - eS) < 0.04 && Math.abs(st[1] - eS) < 0.04, f2(st) + ' against ' + eS.toFixed(2));
    check('kneeling and in a crouch walk the drawn eyes are within 5 cm of the sim\'s crouched eye and inside the crouched head box (the squat held them 13 cm under it)', [kn, cw].every((e) => Math.abs(e[0] - eC) < 0.05 && Math.abs(e[1] - eC) < 0.05 && e[0] > bc[1] && e[1] < bc[4]), `kneel ${f2(kn)}, crouch walk ${f2(cw)} against ${eC.toFixed(2)}`);
    check('walking, the drawn eyes stay inside the standing head box; running they dip at most 15 cm under the sim\'s eye (they ran 21 cm under it)', wk[0] > bs[1] && wk[1] < bs[4] && rn[0] > eS - 0.15 && rn[1] > bs[1], `walk ${f2(wk)}, run ${f2(rn)}`); }
}

// Fingers: off the trigger until he fires, wrapped round the handguard, loosely curled when empty.
export async function fingers() {
  console.log('pose: fingers');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K)), M = await import(new URL('models.js', K));
  if (!C.charsReady()) return;
  const dt = 1 / 60, sc = new THREE.Scene(), V3 = () => new THREE.Vector3(), D = 180 / Math.PI;
  const mk = (gun) => { const p = C.makeSoldier({ ...S.AGENT_BY_ID.a_t_ops.look, person: undefined }, 'T', false); sc.add(p.g); M.setTpGun(p, gun, null); return p; }, step = (p, o = {}) => { sc.updateMatrixWorld(true); C.poseSoldier(p, { dt, yaw: 0, air: false, ...o }); sc.updateMatrixWorld(true); };
  const w = (p, n) => p.bones[n].getWorldPosition(V3()), bend = (p, a, b, c) => { const u = w(p, b).sub(w(p, a)), v = w(p, c).sub(w(p, b)); return u.angleTo(v) * D; };   // how far a finger folds at its middle joint
  const curl = (p, side, f) => bend(p, side + 'Hand' + f + '1', side + 'Hand' + f + '2', side + 'Hand' + f + '3');
  for (const gun of ['ak47', 'glock']) { const p = mk(gun); for (let k = 0; k < 50; k++) step(p, {});   // (the low ready: off the trigger; up in the aim it goes on)
    const gm = p.tpGun.children[0], dir = new THREE.Vector3(0, 0, -1).applyQuaternion(gm.getWorldQuaternion(new THREE.Quaternion())), fd = w(p, 'RightHandIndex2').sub(w(p, 'RightHandIndex1')).normalize(), off = curl(p, 'Right', 'Index'), along = Math.acos(Math.min(1, fd.dot(dir))) * D, grip = curl(p, 'Right', 'Middle');
    for (let k = 0; k < 12; k++) step(p, { aim: 1 }); p.flashT = 0.05; step(p, { aim: 1 }); step(p, { aim: 1 }); const on = curl(p, 'Right', 'Index'), tipIn = w(p, 'RightHandIndex3').sub(w(p, 'RightHandIndex2')).normalize().x; p.flashT = 0; p.aimK = 0; for (let k = 0; k < 40; k++) step(p, {}); const after = curl(p, 'Right', 'Index');   // (the game counts flashT and aimK down itself)
    check(`${gun}: at the low ready the trigger finger lies straight along the frame, goes onto the trigger in the aim and for the shot and comes off again when the gun comes down; the other fingers stay closed on the grip`, off < 15 && along < 35 && on > 40 && tipIn < -0.3 && after < 15 && grip > 35, `firing the fingertip turns in across the guard (${tipIn.toFixed(2)}); off the trigger: bent ${Math.round(off)} degrees, ${Math.round(along)} from the bore; firing ${Math.round(on)}; 0.7 s later ${Math.round(after)}; middle finger ${Math.round(grip)}`); sc.remove(p.g); }
  { const p = mk('ak47'); for (let k = 0; k < 50; k++) step(p, { aim: 1 }); const L = ['Index', 'Middle', 'Ring', 'Pinky'].map((f) => [1, 2, 3].reduce((s, k) => { const b = p.bones['LeftHand' + f + k]; return s + (b ? b.quaternion.angleTo(b.userData.q0) * D : 0); }, 0));   // each finger's whole fold, knuckle to tip
    check('the support hand\'s fingers are folded round the gun (none flat, none past a fist)', L.every((a) => a > 35 && a < 215), L.map(Math.round).join(' / '));
    const q0 = p.bones.LeftHandMiddle2.quaternion.clone(); step(p, { aim: 1 }); check('a steady hold keeps its solved grip from frame to frame', p.bones.LeftHandMiddle2.quaternion.angleTo(q0) < 1e-6 && p.wrapC.Left.ok && p.wrapC.Right.ok); sc.remove(p.g); }
  { const p = mk('fists'); for (let k = 0; k < 40; k++) step(p); const c = ['Index', 'Middle', 'Ring', 'Pinky'].map((f) => { const b = p.bones['RightHand' + f + '1']; return b.quaternion.angleTo(b.userData.q0) * D; });   // each finger's fold at its knuckle
    check('empty hands are loosely curled, the little finger most and the index least (not flat, not a fist)', c[0] > 5 && c[3] > c[0] + 8 && c[3] < 60, c.map(Math.round).join(' / '));
    // the fold is towards the palm (the palms face the thighs): the right hand's fingers turn in to the left, the left hand's to the right, and stay in line with each other
    const seg = (s, f) => w(p, s + 'Hand' + f + '3').sub(w(p, s + 'Hand' + f + '2')).normalize(), rI = seg('Right', 'Index'), lI = seg('Left', 'Index'), rP = w(p, 'RightHandPinky2').sub(w(p, 'RightHandPinky1')).normalize(), fan = Math.abs(rI.z - rP.z);
    check('fingers close towards the palm, not sideways across the hand', rI.x < -0.15 && lI.x > 0.15 && fan < 0.35, `index tip segment: right ${rI.x.toFixed(2)} left ${lI.x.toFixed(2)} sideways (in is - / +); index against little finger fore-aft ${fan.toFixed(2)}`);
    for (let k = 0; k < 60; k++) step(p, { vz: -5 }); const cr = ['Index', 'Middle', 'Ring', 'Pinky'].map((f) => { const b = p.bones['RightHand' + f + '1']; return b.quaternion.angleTo(b.userData.q0) * D; });
    check('running, the empty hands close to loose fists', cr.every((a) => a > 45 && a < 95), cr.map(Math.round).join(' / ')); sc.remove(p.g); }
}
