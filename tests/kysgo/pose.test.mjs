// How a soldier stands and holds a weapon, seen from outside: every joint stays inside a person's range in every state
// the game can put a body in, and the hands, the butt plate and the eye are where a shooter has them. Angles are measured
// from the posed bones (posemeasure.mjs), not from what the solver meant to do. The guns here are the built ones (no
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
  const measure = measurer(THREE), dt = 1 / 60, sc = new THREE.Scene(), look = S.AGENT_BY_ID.a_t_ops.look;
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
  check('aimed long guns: the line through the sights passes within 4 cm of the right eye; the butt plate stays within 13 cm of its place on the chest (it rides high and inboard, towards the eye, following the chest) and beds at most 10 cm on the built guns\' long stocks', eyeMiss < 0.04 && buttOff < 0.13 && bed <= 0.1001, `eye off the sight line by up to ${(eyeMiss * 100).toFixed(1)} cm, butt plate up to ${(buttOff * 100).toFixed(1)} cm from the pocket, bedded up to ${(bed * 100).toFixed(1)} cm`);
  { const p = mk('ak47'); for (let k = 0; k < 70; k++) step(p, {}); sc.updateMatrixWorld(true); const gm = p.tpGun.children[0], q = gm.getWorldQuaternion(new THREE.Quaternion()), d = new THREE.Vector3(0, 0, -1).applyQuaternion(q), pe = p.pocketErr;
    for (let k = 0; k < 4; k++) { p.flashT = 0.05; step(p, {}); } for (let k = 0; k < 20; k++) step(p, {}); sc.updateMatrixWorld(true); const d2 = new THREE.Vector3(0, 0, -1).applyQuaternion(gm.getWorldQuaternion(new THREE.Quaternion()));
    check('at the ready the muzzle points forward and down with the butt still in the shoulder; a shot brings the gun level on the aim', d.y < -0.3 && d.y > -0.6 && d.z < -0.7 && pe - (p.bedIn || 0) < 0.05 && Math.abs(d2.y) < 0.05 && d2.z < -0.99, `ready: ${Math.round(-Math.asin(d.y) * 180 / Math.PI)} degrees down, butt ${((pe - (p.bedIn || 0)) * 100).toFixed(1)} cm off its place (bedded ${((p.bedIn || 0) * 100).toFixed(1)} cm); firing: ${(Math.asin(d2.y) * 180 / Math.PI).toFixed(1)} degrees`); sc.remove(p.g); }
  { const p = mk('fists'); for (let k = 0; k < 60; k++) step(p, {}); sc.updateMatrixWorld(true); const m = measure(p), B = p.bones, w = (n) => B[n].getWorldPosition(new THREE.Vector3()), hands = [w('RightHand'), w('LeftHand')], hips = w('Hips');
    check('empty hands hang by the thighs with a soft elbow (they crossed in front of the face)', hands.every((h) => h.y < hips.y + 0.08 && h.y > hips.y - 0.3) && hands[0].x > 0.15 && hands[1].x < -0.15 && m.elbowR > 8 && m.elbowR < 45 && m.elbowL > 8 && m.elbowL < 45, `hands ${hands.map((h) => ((h.y - hips.y) * 100).toFixed(0)).join(' / ')} cm from hip height, elbows ${Math.round(m.elbowR)} / ${Math.round(m.elbowL)}`); sc.remove(p.g); }
}
