// A person (man_tee, the body the Neon Soda Gamer wears) holding every long gun: the butt plate in the shoulder pocket,
// both hands closed round what they hold, the hands a person's size. Measured from the posed bones and the body's own
// mesh. The guns here are the built ones (no model files without a screen); the real models' holds are measured in the
// picture rig (harness polish_meas.mjs).
import { check } from './env.mjs';
import { readFileSync, existsSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url);

export default async function () {
  console.log('hold: the butt in the shoulder, the hands closed on the gun (a person\'s body)');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K)), M = await import(new URL('models.js', K)), D = await import(new URL('data.js', K)), PP = await import(new URL('people.js', K));
  const real = globalThis.fetch; globalThis.fetch = async (u) => { try { if (!/^(chars\.(json|bin)|models\/people\/man_tee(\.\d)?\.(json|bin))$/.test(String(u))) return { ok: false }; const f = new URL(String(u), K); if (!existsSync(f)) return { ok: false }; const b = readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  let ok = true; try { C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await new Promise((r) => setTimeout(r, 20)); await PP.loadPerson('man_tee', 0); } catch (e) { ok = false; }
  globalThis.fetch = real;
  if (!ok || !C.charsReady() || !PP.personReady('man_tee', 0)) { check('the person loads without a screen', false); return; }
  const sc = new THREE.Scene(), look = { ...S.AGENT_BY_ID.a_t_gamer.look, lod: 0 }, dt = 1 / 60, W = (b) => b.getWorldPosition(new THREE.Vector3());
  const mk = (gun) => { const p = C.makeSoldier({ ...look }, 'T', true); sc.add(p.g); M.setTpGun(p, gun, null); return p; };
  const step = (p, o) => { sc.updateMatrixWorld(true); C.poseSoldier(p, { dt, yaw: 0, air: false, ...o }); };
  check('the gamer is a person on the soldier\'s bones', !!mk('ak47').person);
  // ---- the butt plate: every gun with a stock, aimed, at the ready and crouched
  const long = D.WEAPONS.filter((w) => ['rifle', 'smg', 'heavy', 'sniper'].includes(w.cat)); let worst = 0, worstId = '', bed = 0, stocked = 0, eye = 0, eyeId = '', gapL = 0, gapR = 0; const cats = new Set();
  for (const w of long) for (const st of [{ aim: 1 }, {}, { crouch: 1, aim: 1 }]) { const p = mk(w.id); for (let k = 0; k < 50; k++) step(p, st); sc.updateMatrixWorld(true);
    const gm = p.tpGun.children[0], Sk = gm.userData.sock || {}, has = Sk.B && Sk.R && (Sk.B.position.z - Sk.R.position.z) * gm.scale.x > 0.12;
    if (has) { stocked++; cats.add(w.cat); if (p.pocketErr > worst) { worst = p.pocketErr; worstId = w.id; } bed = Math.max(bed, p.bedIn || 0); if (st.aim && !st.crouch && (p.sightMiss || 0) > eye) { eye = p.sightMiss; eyeId = w.id; } }
    gapR = Math.max(gapR, p.holdErr.Right || 0); gapL = Math.max(gapL, p.holdErr.Left || 0); sc.remove(p.g); }
  check('every rifle, SMG, shotgun, machine gun and sniper with a stock: the butt plate sits within 3 cm of the shoulder pocket, aimed, at the ready and crouched (it rode up to 11 cm inboard, at the throat)', stocked >= 60 && cats.size === 4 && worst <= 0.03, `${stocked} holds, worst ${(worst * 100).toFixed(1)} cm (${worstId}), bedded up to ${(bed * 100).toFixed(1)} cm`);
  check('the head comes to the gun as far as a neck goes: the sight line passes within 9 cm of the eye (a high optic over a straight stock is looked over, not craned down to)', eye < 0.09, `worst ${(eye * 100).toFixed(1)} cm (${eyeId})`);
  check('both palms end on the gun (under 3 cm)', gapR < 0.03 && gapL < 0.03, `right ${(gapR * 100).toFixed(1)} cm, left ${(gapL * 100).toFixed(1)} cm`);
  // ---- the hands: closed round the grip and the handguard
  const flex = (p, side, fn) => { let a = 0; for (let k = 1; k <= 3; k++) { const b = p.bones[side + 'Hand' + fn + k]; if (b && b.userData.q0) a += 2 * Math.acos(Math.min(1, Math.abs(b.userData.q0.clone().invert().multiply(b.quaternion).w))); } return a; };
  let minR = 9, minL = 9, pinkR = 9, idx = 0, farL = 0, thumbL = 9, thumbR = 9, n = 0, wristL = 0, wristId = '', wristBack = 0, elbowLow = 9;
  for (const id of ['ak47', 'm4a4', 'awp', 'nova', 'mp9', 'ump', 'negev', 'famas']) { const p = mk(id); for (let k = 0; k < 50; k++) step(p, { aim: 1 }); sc.updateMatrixWorld(true); n++;
    for (const fn of ['Middle', 'Ring']) minR = Math.min(minR, flex(p, 'Right', fn)); pinkR = Math.min(pinkR, flex(p, 'Right', 'Pinky')); for (const fn of ['Index', 'Middle', 'Ring', 'Pinky']) minL = Math.min(minL, flex(p, 'Left', fn)); 
    const gm = p.tpGun.children[0], Sk = gm.userData.sock, dir = p._gd, up = p._gu, grip = gm.localToWorld(Sk.R.position.clone());
    if (Sk.L && Sk.L.visible !== false) { const ax = p.wrapLast && p.wrapLast.Left; if (ax) for (const fn of ['Index', 'Middle', 'Ring']) { const tip = W(p.bones['LeftHand' + fn + '3']).sub(ax.p); tip.addScaledVector(ax.d, -tip.dot(ax.d)); farL = Math.max(farL, tip.length() - ax.rad); } }
    if (Sk.L && Sk.L.visible !== false) { const B = p.bones, el = W(B.LeftForeArm), wr = W(B.LeftHand), fa = wr.clone().sub(el).normalize(), hl = W(B.LeftHandMiddle1).sub(wr).normalize(), nn = new THREE.Vector3().crossVectors(hl, W(B.LeftHandIndex1).sub(W(B.LeftHandPinky1))).normalize(), bend = Math.acos(Math.max(-1, Math.min(1, fa.dot(hl)))), backA = Math.asin(Math.min(1, Math.abs(fa.dot(nn)))), sh = W(B.LeftArm);
      if (bend > wristL) { wristL = bend; wristId = id; } wristBack = Math.max(wristBack, backA); elbowLow = Math.min(elbowLow, wr.y - el.y); void sh; }
    thumbR = Math.min(thumbR, flex(p, 'Right', 'Thumb')); thumbL = Math.min(thumbL, flex(p, 'Left', 'Thumb')); void dir; void up; void grip;
    for (let k = 0; k < 40; k++) step(p, {}); sc.updateMatrixWorld(true); idx = Math.max(idx, flex(p, 'Right', 'Index')); sc.remove(p.g); }   // (the trigger finger at the low ready: it goes onto the trigger only while the gun is up in the aim)
  check('the firing hand is a fist on the grip: the middle and ring fingers each fold 130 degrees or more over their three joints, the little finger (two bones in this rig) 75 or more; at the low ready the trigger finger lies straight along the frame', minR > 2.27 && pinkR > 1.3 && idx < 0.5, `least fold ${(minR * 57.3).toFixed(0)} degrees on ${n} guns, little finger ${(pinkR * 57.3).toFixed(0)}; trigger finger at most ${(idx * 57.3).toFixed(0)}`);
  check('the support hand closes round the handguard: every finger folds 80 degrees or more and its last joint lies within 3.5 cm of the part\'s surface (it was an open palm under the magazine)', minL > 1.4 && farL < 0.035, `least fold ${(minL * 57.3).toFixed(0)} degrees, furthest fingertip joint ${(farL * 100).toFixed(1)} cm off`);
  check('the support wrist is nearly straight on its forearm: bent under 30 degrees in all on every gun (it was 53 to 76: 45 back and 45 sideways, the fingers pointing along the rail), the elbow below the hand', wristL < 0.524 && elbowLow > 0.05, `worst ${(wristL * 57.3).toFixed(0)} degrees (${wristId}), of it back ${(wristBack * 57.3).toFixed(0)}; the elbow at least ${(elbowLow * 100).toFixed(0)} cm under the wrist`);
  // ---- the headset: built at the person's own head (ears 9.9 cm out and 20.5 cm above the hat group's origin, hair to 35 cm)
  { const p = mk('fists'), box = new THREE.Box3(), v = new THREE.Vector3(); let tris = 0, cupL = 0, cupR = 0, mic = 9; p.head.traverse((o) => { if (!o.isMesh) return; for (let q = o; q && q !== p.head; q = q.parent) if (!q.visible) return; o.updateMatrix(); for (let q = o.parent; q && q !== p.head; q = q.parent) q.updateMatrix(); const P = o.geometry.attributes.position; tris += P.count / 3; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); for (let q = o; q && q !== p.head; q = q.parent) v.applyMatrix4(q.matrix); box.expandByPoint(v); if (Math.abs(v.y - 0.205) < 0.03 && Math.abs(v.z + 0.02) < 0.03) { if (v.x > 0) cupR = Math.max(cupR, v.x); else cupL = Math.max(cupL, -v.x); } if (v.z < -0.14) mic = Math.min(mic, Math.hypot(v.x + 0.025, v.y - 0.14)); } });
    check('the headset fits the head: a band over the crown that rests on the hair (top 34 to 36.5 cm; the old hoop stood 3 cm clear), a cup on each ear (11 to 14 cm out), a boom that ends beside the mouth', p.person && box.max.y > 0.34 && box.max.y < 0.365 && cupL > 0.11 && cupL < 0.14 && cupR > 0.11 && cupR < 0.14 && mic < 0.06 && box.min.z > -0.18 && tris < 2600, `top ${(box.max.y * 100).toFixed(1)} cm, cups ${(cupL * 100).toFixed(1)} / ${(cupR * 100).toFixed(1)} cm, mic ${(mic * 100).toFixed(1)} cm from the mouth's corner, ${tris} triangles`); sc.remove(p.g); }
  // ---- a shot: the trigger finger goes onto the trigger
  { const p = mk('ak47'); for (let k = 0; k < 50; k++) step(p, {}); const a0 = flex(p, 'Right', 'Index'); for (let k = 0; k < 6; k++) { p.flashT = 0.05; step(p, { aim: 1 }); } const a1 = flex(p, 'Right', 'Index');
    check('aiming and firing, the index finger bends onto the trigger (from along the frame at the low ready)', a1 > a0 + 0.5, `${(a0 * 57.3).toFixed(0)} -> ${(a1 * 57.3).toFixed(0)} degrees`); sc.remove(p.g); }
  // ---- a person's hand: about 0.108 of the height from the wrist to the tip of the middle finger (measured on the mesh)
  { const p = mk('fists'); sc.updateMatrixWorld(true); let top = -9, bot = 9, tip = 0; const B = p.bones, wr = W(B.RightHand), f = W(B.RightHandMiddle1).sub(wr).normalize(), v = new THREE.Vector3(), hb = new Set();
    for (const m of p.person.meshes) { if (m.userData.part.kind !== 'skin') continue; hb.clear(); for (const [k, b] of Object.entries(B)) if (/^RightHand/.test(k)) { const i = m.skeleton.bones.indexOf(b); if (i >= 0) hb.add(i); } const P = m.geometry.attributes.position, si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight; m.skeleton.update();
      for (let i = 0; i < P.count; i++) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld); top = Math.max(top, v.y); bot = Math.min(bot, v.y); if (hb.has(si.getX(i)) && sw.getX(i) > 0.5) tip = Math.max(tip, v.sub(wr).dot(f)); } }
    let feet = 9; for (const m of p.person.meshes) { const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i += 7) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld); feet = Math.min(feet, v.y); top = Math.max(top, v.y); } }
    const h = top - feet, ratio = tip / h;
    check('the hand is a person\'s size: wrist joint to middle fingertip between 0.104 and 0.115 of the height (the norm is about 0.108 from the wrist crease, a centimetre nearer the fingers than the joint)', ratio > 0.104 && ratio < 0.115, `hand ${(tip * 100).toFixed(1)} cm, height ${(h * 100).toFixed(1)} cm, ratio ${ratio.toFixed(4)}`); sc.remove(p.g); }
}
