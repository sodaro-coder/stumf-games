// Hands on every real gun (the model files, read here without a screen; this file runs last, since the loaded files would stay with the tests after it): the firing hand closed on the grip under the trigger
// guard, the other hand closed on the forend, the vertical grip or the firing hand; measured from the same solve the game runs
// (grasp.js: each finger folded onto the gun's own surface). The person: man_tee, the body the Neon Soda Gamer wears.
import { check } from './env.mjs';
import { supportLook } from './gripmeasure.mjs';
import { readFileSync, existsSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url);

export default async function () {
  console.log('hands: fingers closed on every real gun, none through it');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K)), M = await import(new URL('models.js', K)), D = await import(new URL('data.js', K)), PP = await import(new URL('people.js', K)), G = await import(new URL('grasp.js', K));
  const real = globalThis.fetch, cib = globalThis.createImageBitmap, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  globalThis.fetch = async (u) => { try { if (!/^(chars\.(json|bin)|models\/)/.test(String(u))) return { ok: false }; const f = new URL(String(u), K); if (!existsSync(f)) return { ok: false }; const b = readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });   // the files' pictures are not needed to measure a hold
  const GLB = await import(new URL('glb.js', K)); GLB.forgetModels(); M.forgetRealGuns();   // (the tests before this one ran without the files)
  M.setModelQuality(1); G.graspSync(true);
  check('with graspSync on (tests, tools) every hand is solved every frame: the per-frame budget goes by the clock, and with it these measures changed from run to run (a fifth gun over 8 mm about one run in two)', /inTick >= BUDGET && !o\.now && !SYNC\)/.test(readFileSync(new URL('grasp.js', K), 'utf8')));
  try {
    C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await sleep(20); await PP.loadPerson('man_tee', 0);
    if (!C.charsReady() || !PP.personReady('man_tee', 0)) { check('the person loads without a screen', false); return; }
    const man = JSON.parse(readFileSync(new URL('models/manifest.json', K), 'utf8')), sc = new THREE.Scene(), look = { ...S.AGENT_BY_ID.a_t_gamer.look, lod: 0 }, dt = 1 / 60, mm = (x) => (x * 1000).toFixed(1);
    const guns = D.WEAPONS.filter((w) => M.REAL_GUN[w.id]); let noHand = [], noModel = [];
    for (const w of guns) if (!(man[M.REAL_GUN[w.id]].hands || {})[w.id]) noHand.push(w.id);
    check('every real gun has its grip measured (models/manifest.json hands: tools/guns/holds.mjs)', guns.length >= 34 && !noHand.length, `${guns.length} guns` + (noHand.length ? ', missing: ' + noHand.join(' ') : ''));
    const rows = [], W = (b) => b.getWorldPosition(new THREE.Vector3());
    for (const w of guns) { const p = C.makeSoldier({ ...look }, 'T', true); sc.add(p.g); M.setTpGun(p, w.id, null); let gm = null; for (let k = 0; k < 150; k++) { await sleep(10); gm = p.tpGun.children[0]; if (gm && gm.userData.real) break; }
      if (!gm || !gm.userData.real || !gm.userData.hand) { noModel.push(w.id); sc.remove(p.g); continue; }
      for (let k = 0; k < 60; k++) { sc.updateMatrixWorld(true); C.poseSoldier(p, { dt, yaw: 0, air: false, aim: 1 }); } sc.updateMatrixWorld(true);
      const g = p.grasp || {}, R = g.Right, L = g.Left, H = gm.userData.hand, s = gm.scale.x, mk = gm.worldToLocal(W(p.bones.RightHandMiddle1)), ix = gm.worldToLocal(W(p.bones.RightHandIndex1));
      const kn = L && !H.vert && H.fore ? ['Index1', 'Middle1', 'Ring1', 'Pinky1'].map((b) => G.gunGap(gm, W(p.bones['LeftHand' + b]))) : null;
      const sl = H.fore && !H.vert && /rifle|smg|heavy|sniper/.test(w.cat) ? supportLook(THREE, G, p, gm) : null;   // (what the eye sees of the other hand on a handguard: gripmeasure.mjs)
      rows.push({ sl, id: w.id, cat: w.cat, wrist: !!H.wrist, R, L, wrapL: !!L, below: (H.trig[0] - mk.y) * s, idxUp: (ix.y - mk.y) * s, hold: p.holdErr, miss: R && R.trg ? R.trg.miss : 9, vert: !!H.vert, vertHeld: p.vertGap !== undefined && !!H.vert, shortL: H.fore && !H.vert ? p.shortL || 0 : 0, knSpread: kn ? Math.max(...kn) - Math.min(...kn) : 0 });
      sc.remove(p.g); }
    { const off = rows.filter((r) => r.shortL > 0.015).map((r) => r.id + ' ' + (r.shortL * 100).toFixed(1) + ' cm'), m4 = rows.find((r) => r.id === 'm4a1s');
      check('the other hand stays on the handguard: never pushed more than 1.5 cm back past where the handguard starts onto the receiver (the M4A1-S held up at the eye put it 4.1 cm onto the magazine well, the MP5 5.8: the support side now reaches on, chars.js reachX)', !off.length && m4 && m4.shortL < 0.015, off.length ? 'off: ' + off.join(', ') : 'M4A1-S ' + (m4 ? (m4.shortL * 100).toFixed(1) : '-') + ' cm'); }
    check('every real gun loads here and both hands are folded on its surface', !noModel.length && rows.every((r) => r.R && r.L), noModel.length ? 'not loaded: ' + noModel.join(' ') : `${rows.length} guns`);
    const worst = (f) => { let b = null; for (const r of rows) { const v = f(r); if (v !== null && (!b || v > b.v)) b = { v, id: r.id }; } return b || { v: 0, id: '-' }; }, fmt = (b) => `${mm(b.v)} mm (${b.id})`;
    // ---- nothing through the gun
    { const pr = worst((r) => (r.R ? Math.max(r.R.pens.Middle || 0, r.R.pens.Ring || 0, r.R.pens.Pinky || 0) : null)), pl = worst((r) => (r.L ? Math.max(r.L.pens.Index || 0, r.L.pens.Middle || 0, r.L.pens.Ring || 0, r.L.pens.Pinky || 0) : null)), n = rows.filter((r) => Math.max(...Object.values(r.R.pens).filter((x, i) => Object.keys(r.R.pens)[i] !== 'Thumb'), ...Object.values(r.L.pens).filter((x, i) => Object.keys(r.L.pens)[i] !== 'Thumb')) > 0.002).length;
      check('no finger goes through the gun: the flesh of every finger of both hands (bars along each finger bone, 7 to 11 mm thick, offset to the palm side as on the mesh) stays out of the gun\'s surface within 2 mm on every gun', pr.v <= 0.002 && pl.v <= 0.002, `firing hand deepest ${fmt(pr)}, other hand ${fmt(pl)}; guns with a finger over 2 mm in: ${n}`); }
    // ---- the firing hand: middle and ring fingers' pads on the grip, under the trigger guard
    { const pd = worst((r) => Math.max(r.R.gaps.Middle, r.R.gaps.Ring)), pk = worst((r) => r.R.gaps.Pinky), far = rows.filter((r) => r.R.gaps.Pinky > 0.005).map((r) => r.id);
      check('the firing hand\'s middle and ring fingers lie on the grip of every gun: pads within 5 mm of its surface', pd.v <= 0.005, `worst ${fmt(pd)}; little finger worst ${fmt(pk)}` + (far.length ? ', over 5 mm on: ' + far.join(' ') : ''));
      const lo = rows.filter((r) => !(r.below > (r.wrist ? 0 : 0.004) && r.below < 0.075)).map((r) => r.id + ' ' + mm(r.below)), up = rows.filter((r) => !(r.idxUp > 0.008)).map((r) => r.id);
      check('the hand sits on the grip, not at the guard: the middle finger\'s first joint lies below the trigger (0.4 to 7.5 cm under the guard\'s middle; level with it at the least on the wrist of a stock, which runs straight back from the guard) and the index finger\'s above it, beside the guard', !lo.length && !up.length, lo.length || up.length ? 'off: ' + lo.concat(up).join(', ') : `${rows.length} guns, ${mm(Math.min(...rows.map((r) => r.below)))} to ${mm(Math.max(...rows.map((r) => r.below)))} mm under the guard's middle`);
      const hr = worst((r) => r.hold.Right || 0), hl = worst((r) => r.hold.Left || 0);
      check('both hands reach where they close (under 2 cm short on any gun)', hr.v < 0.02 && hl.v < 0.02, `firing ${fmt(hr)}, other ${fmt(hl)}`); }
    // ---- the other hand: index, middle and ring fingers' pads on the forend / the vertical grip / the firing hand
    { const pd = worst((r) => Math.max(r.L.gaps.Index, r.L.gaps.Middle, r.L.gaps.Ring)), pk = worst((r) => r.L.gaps.Pinky), far = rows.filter((r) => r.L.gaps.Pinky > 0.005).length;
      check('the other hand\'s index, middle and ring fingers lie on what it holds on every gun: pads within 8 mm, on four guns at most within 17 mm (5 mm on all before the fingers on a handguard were folded as one so they no longer fan apart: where the section differs under them, on the AWP, G3SG1, SSG 08 and XM1014, the middle finger stands off it; the little finger, two bones in this rig and the last along a slanted hand, closes with the ring finger where it reaches nothing)', pd.v <= 0.017 && rows.filter((r) => Math.max(r.L.gaps.Index, r.L.gaps.Middle, r.L.gaps.Ring) > 0.008).length <= 4, `worst ${fmt(pd)}; little finger worst ${fmt(pk)}, over 5 mm on ${far} of ${rows.length} guns`); }
    // ---- per gun: the other hand's fingers close together on what they hold, the knuckles along it, a vertical grip held as a grip
    { const sp = (r) => { const a = ['Index', 'Middle', 'Ring'].map((f) => (r.L.ang[f] || [0])[0]); return Math.max(...a) - Math.min(...a); }, bad = rows.filter((r) => r.L && r.L.ang && sp(r) > 1.92).map((r) => r.id + ' ' + (sp(r) * 57.3).toFixed(0));
      check('the other hand\'s index, middle and ring fingers fold together: their first joints within 110 degrees of each other on every gun (one finger straight up while the rest curl into a fist read as a gesture)', !bad.length, bad.length ? 'apart: ' + bad.join(', ') : `worst ${(Math.max(...rows.map(sp)) * 57.3).toFixed(0)} degrees`);
      const kb = rows.filter((r) => r.knSpread > 0.032).map((r) => r.id + ' ' + mm(r.knSpread));
      check('under a handguard the other hand\'s knuckles lie along it: the four knuckles\' distances to the gun within 3.2 cm of each other (the hand was tipped away: the little finger\'s knuckle 5 to 7 cm off on the M249, UMP and XM1014)', kb.length <= 2, kb.length ? 'over: ' + kb.join(', ') : `worst ${mm(Math.max(...rows.map((r) => r.knSpread)))} mm`);
      const vg = rows.filter((r) => r.vert), vn = vg.filter((r) => !r.vertHeld || (r.hold.Left || 0) > 0.015 || Math.max(...['Index', 'Middle', 'Ring'].map((f) => r.L.gaps[f])) > 0.005).map((r) => r.id);
      check('a vertical grip is held as a grip (M4A4, SCAR-20, MP7, MP9, AUG, FAMAS): the hand on it within 1.5 cm, index, middle and ring pads on it', vg.length >= 6 && !vn.length, `${vg.length} guns` + (vn.length ? ', not held: ' + vn.join(' ') : ''));
      const ix = vg.filter((r) => r.L.ang.Index && r.L.ang.Index[0] < 0.3).map((r) => r.id);
      check('on a vertical grip the index wraps it under the rail (its root joint bent 17 degrees or more), not pointing forward along the gun', !ix.length, ix.length ? 'pointing: ' + ix.join(' ') : 'all wrapped'); }
    // ---- per gun, the other hand on a handguard as a viewer sees it (measured on the posed skin, gripmeasure.mjs): each finger's flesh against the gun's top line where it
    // is (mm, + above it), the fan between neighbouring fingers seen from the gun's side (degrees), the flesh gap between neighbours (mm), each fingertip's side of the gun
    // (mm across, + the far side) and the thumb's. Before this work every pad lay on the gun within ~1 mm, yet the fingers stood up the far side fanned 50 to 90 degrees apart
    // with gaps up to 22 mm between them (grasp.js now folds them as one: sharedFold).
    for (const r of rows.filter((x) => x.sl)) { const F = r.sl.fingers, f0 = (x) => (x * 1000).toFixed(0), fn = ['Index', 'Middle', 'Ring', 'Pinky'], fan = Math.max(...r.sl.side), gapA = Math.max(r.sl.gap[0], r.sl.gap[1]), gapP = r.sl.gap[2] || 0;
      const far = fn.filter((k) => !(F[k].side > 0)), th = F.Thumb.side < 0.005 || F.Thumb.rise > -0.005;
      check(`${r.id}: the other hand on the handguard as a viewer sees it: every fingertip under the top line, the fingers fanned no more than 12 degrees apart seen from the side, index to ring within 15 mm of each other (the little finger 24), all four tips on the far side, the thumb on the near side or over the top`,
        r.sl.maxTipRise <= 0.002 && fan <= 12 && gapA <= 0.015 && gapP <= 0.024 && !far.length && th,
        `rise ${fn.map((k) => f0(F[k].rise)).join('/')} mm, fan seen from the side ${r.sl.side.map((x) => x.toFixed(0)).join('/')} deg (3d ${r.sl.spread.map((x) => x.toFixed(0)).join('/')}; - closing in), gaps ${r.sl.gap.map(f0).join('/')} mm, tips across ${fn.map((k) => f0(F[k].side)).join('/')} mm, thumb ${f0(F.Thumb.side)} mm`); }
    // ---- firing: the trigger finger's pad gets to the trigger
    { const t = rows.filter((r) => r.miss > 0.02).map((r) => r.id + ' ' + mm(r.miss));   // (fire2: the finger now curls onto the blade instead of reaching it straight, and the miss is to the blade's face (its top 1.2 cm), not one point: a curled finger gives up ~5 mm of reach; fire.test.mjs checks the skin's tip on the trigger)
      check('firing, the index finger\'s pad comes within 2 cm of the trigger blade\'s face on most guns (a stock\'s wrist or a whole-hand guard keeps it further on a few)', t.length <= 9, `${rows.length - t.length} of ${rows.length}; further: ${t.join(', ') || 'none'}`); }
    // ---- a shot bends the trigger finger; the fold is kept from frame to frame
    { const p = C.makeSoldier({ ...look }, 'T', true); sc.add(p.g); M.setTpGun(p, 'ak47', null); for (let k = 0; k < 150; k++) { await sleep(10); if (p.tpGun.children[0] && p.tpGun.children[0].userData.real) break; }
      const flex = () => { let a = 0; for (let k = 1; k <= 3; k++) { const b = p.bones['RightHandIndex' + k]; a += 2 * Math.acos(Math.min(1, Math.abs(b.userData.q0.clone().invert().multiply(b.quaternion).w))); } return a; }, step = (aim = 1) => { sc.updateMatrixWorld(true); C.poseSoldier(p, { dt, yaw: 0, air: false, aim }); };
      const FM = await import('./firemeasure.mjs'), gmA = () => p.tpGun.children[0], tt = () => { sc.updateMatrixWorld(true); const L = FM.firingLook(THREE, G, p, gmA()); return L ? L.fingers.Index.trig : 9; };   // (the index pad's distance to the trigger, on the skin)
      for (let k = 0; k < 60; k++) step(0); const a0 = flex(), d0 = tt(); for (let k = 0; k < 60; k++) step(); const s0 = G.graspStats.solves; for (let k = 0; k < 120; k++) step(); const held = G.graspStats.solves - s0; for (let k = 0; k < 8; k++) { p.flashT = 0.05; step(); } const a1 = flex(), d1 = tt();
      check('a real AK: at the low ready the index lies along the frame, its pad 2.5 cm or more from the trigger; in the aim and the shot the pad goes onto the trigger (within 2.2 cm of the guard\'s middle)', d0 > 0.025 && d1 < 0.022, `pad to trigger ${(d0 * 1000).toFixed(0)} -> ${(d1 * 1000).toFixed(0)} mm; index turned ${(a0 * 57.3).toFixed(0)} -> ${(a1 * 57.3).toFixed(0)} degrees`);
      check('a steady hold keeps its fold: two seconds of aiming fold the hands again at most four times (a fold is kept while the gun stays within 2.5 mm and 2 degrees in the hand)', held <= 4, `${held} solves in 120 frames`); sc.remove(p.g); }
  } finally { GLB.forgetModels(); M.forgetRealGuns(); globalThis.fetch = real; globalThis.createImageBitmap = cib; M.setModelQuality(1); G.graspSync(false); }
}
