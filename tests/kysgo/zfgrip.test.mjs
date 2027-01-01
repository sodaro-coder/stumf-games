// Foregrips (worker fgrip): the guns whose model carries a vertical foregrip are held by it, the support hand wraps it in third person and in first
// person, the light and far levels keep the hand where it is, and after every reload the hand comes back to the same grip (every gun, both views).
// First person: game.js reloadPose (inside its start function) is cut out as text and run on the real first-person gun and the real arms (fparms.js),
// as lit_scene.mjs does for the composite. Third person: the game's own soldier, soldierEvent('reload') with vmanim.js tpReloadOf.
import { check } from './env.mjs';
import { readFileSync, existsSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url);
export const FOREGRIP = ['mp9', 'mp7', 'famas', 'm4a4', 'aug', 'scar20'];   // what the models really carry (side views of every gun, /mnt/project-files/kysgo/foregrips.md)

export default async function () {
  console.log('foregrips: held by the foregrip in both views, the same grip after every reload');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K)), M = await import(new URL('models.js', K)), D = await import(new URL('data.js', K)), PP = await import(new URL('people.js', K)), G = await import(new URL('grasp.js', K)), A = await import(new URL('fparms.js', K)), VM = await import(new URL('vmanim.js', K));
  const real = globalThis.fetch, cib = globalThis.createImageBitmap, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), mm = (x) => (x * 1000).toFixed(0);
  globalThis.fetch = async (u) => { try { if (!/^(chars\.(json|bin)|models\/)/.test(String(u))) return { ok: false }; const f = new URL(String(u), K); if (!existsSync(f)) return { ok: false }; const b = readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
  const GLB = await import(new URL('glb.js', K)); GLB.forgetModels(); M.forgetRealGuns(); M.setModelQuality(1, 7); G.graspSync(true);
  const man = JSON.parse(readFileSync(new URL('models/manifest.json', K), 'utf8')), guns = D.WEAPONS.filter((w) => M.REAL_GUN[w.id]), W = (b) => b.getWorldPosition(new THREE.Vector3());
  try {
    const vert = guns.filter((w) => ((man[M.REAL_GUN[w.id]].hands || {})[w.id] || {}).vert).map((w) => w.id).sort();
    check('the guns measured with a vertical foregrip are the ones whose models carry one (M4A4, SCAR-20, FAMAS, AUG, MP7, MP9)', vert.join() === [...FOREGRIP].sort().join(), vert.join(' '));
    // ---- first person: the real arms on the real gun, game.js's own reloadPose
    const src = readFileSync(new URL('game.js', K), 'utf8'), a = src.indexOf('    const sm = (a, b, x) =>'), b = src.indexOf('// ---- effects: tracers');
    const me = { reloadEmpty: true }, reloadPose = new Function('THREE', 'W_BY_ID', 'me', src.slice(a, b) + '\nreturn reloadPose;')(THREE, D.W_BY_ID, me);
    A.loadArms('hi'); for (let k = 0; k < 200 && !A.armsReady(); k++) await sleep(20);
    if (!A.armsReady()) { check('the first-person arms load without a screen', false); return; }
    const sc = new THREE.Scene(), fp = [], fpBad = [], fpVert = [];
    for (const w of guns) { if (!w.reload) continue; const small = w.cat === 'pistol', vm = M.makeGun(w.id, null, '#3c4e66', '#2a2a2a', true); vm.scale.multiplyScalar(small ? 0.62 : 0.85); sc.add(vm); for (let k = 0; k < 200 && !vm.userData.anchored; k++) await sleep(10);
      const ud = vm.userData; if (!ud.anchored || !ud.leftArm) { fpBad.push(w.id + ' (no model)'); sc.remove(vm); continue; }
      const arms = A.makeArms('#5e5440'); sc.add(arms.root); A.hideBuiltArms(vm, true); const kind = small ? 'pistol' : ud.pump ? 'shotgun' : 'rifle';
      const frame = (k, empty) => { me.reloadEmpty = empty; if (small) { vm.position.set(0.17, -0.16, -0.44); vm.rotation.set(0, 0.28, 0); } else { vm.position.set(0.19, -0.2, -0.46); vm.rotation.set(0, 0.16, 0); } ud.lhHold = null; reloadPose(vm, w, k); sc.updateMatrixWorld(true); A.poseArms(arms, vm, kind); sc.updateMatrixWorld(true);
        return { kn: vm.worldToLocal(W(arms.B['Finger_3_1.L'])), wr: vm.worldToLocal(W(arms.B['Hand_1.L'])) }; };
      const h0 = frame(-1, false); let away = 0; for (const empty of [true, false]) for (let k = 0; k <= 1.0001; k += 1 / 90) away = Math.max(away, frame(k, empty).kn.distanceTo(h0.kn)); const h1 = frame(-1, false);
      const r = { id: w.id, back: Math.max(h1.kn.distanceTo(h0.kn), h1.wr.distanceTo(h0.wr)), away, end: 0 };
      if (ud.vgrip) { const g = ud.vgrip, T = ((man[M.REAL_GUN[w.id]].hands || {})[w.id] || {}).vert || 0.036, kn = h1.kn; r.gap = Math.hypot(kn.y - g.y, kn.z - (g.z - T / 2)); r.side = kn.x; r.kn = kn; fpVert.push(r); }
      fp.push(r); sc.remove(vm); sc.remove(arms.root); }
    const nb = fp.filter((r) => r.back > 0.001 || r.away < 0.03);
    check('first person, every gun: after a full reload (empty and tactical) the support hand is back on the same grip (wrist and middle knuckle within 1 mm of where they were; the hand did leave it)', fp.length >= 32 && !nb.length && !fpBad.length, `${fp.length} guns, worst ${mm(Math.max(...fp.map((r) => r.back)))} mm` + (nb.length ? ', not back: ' + nb.map((r) => `${r.id} ${mm(r.back)}/${mm(r.away)} mm`).join(' ') : '') + (fpBad.length ? ', ' + fpBad.join(' ') : ''));
    const vb = fpVert.filter((r) => !(r.gap < 0.02 && r.side < 0.01 && r.side > -0.03));
    check('first person: on the six guns with a vertical foregrip the support hand wraps it: the middle knuckle beside its front edge (within 2 cm), on its left side', fpVert.length === 6 && !vb.length, fpVert.map((r) => `${r.id} ${mm(r.gap)} mm`).join(' ') + (vb.length ? ' | off: ' + vb.map((r) => r.id + ' ' + r.kn.toArray().map((x) => x.toFixed(3)).join(',')).join(' ') : ''));
    check('first person: the vertical-grip hold is looks only (fparms HOLD.vgrip and models.js ud.vgrip; the aim, recoil and spread code does not read them)', /vgrip: \{ at: \[/.test(readFileSync(new URL('fparms.js', K), 'utf8')) && !/vgrip/.test(['sim.js', 'ballistics.js', 'weapons.js', 'data.js', 'controller.js'].map((f) => readFileSync(new URL(f, K), 'utf8')).join('') + src.replace(/ud\.vgrip|vgrip: \{/g, '')));
    // ---- third person: the game's soldier, reload by soldierEvent, every real gun; the light and the far level of a foregrip gun hold the same
    C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await sleep(20); await PP.loadPerson('man_tee', 0);
    if (!C.charsReady() || !PP.personReady('man_tee', 0)) { check('the person loads without a screen', false); return; }
    const look = { ...S.AGENT_BY_ID.a_t_gamer.look, lod: 0 }, dt = 1 / 60, tp = [], tpBad = [], lod = [];
    const soldier = async (w, far) => { const p = C.makeSoldier({ ...look }, 'T', true); sc.add(p.g); M.setTpGun(p, w.id, null); let gm = null; for (let k = 0; k < 200; k++) { await sleep(10); gm = p.tpGun.children[0]; if (gm && gm.userData.real && gm.userData.hand) break; }
      if (!gm || !gm.userData.real) { sc.remove(p.g); return null; }
      gm.traverse((o) => { if (o.name === 'gunLOD' && o.levels.length > 1) { o.update = () => {}; o.levels[0].object.visible = !far; o.levels[1].object.visible = !!far; } });   // the level the camera would pick, fixed before the first solve (the grasp field is built from what is drawn)
      return { p, gm }; };
    const pose = (p, n) => { for (let k = 0; k < n; k++) { sc.updateMatrixWorld(true); C.poseSoldier(p, { dt, yaw: 0, air: false, aim: 1 }); } sc.updateMatrixWorld(true); };
    const at = (p, gm) => ({ kn: gm.worldToLocal(W(p.bones.LeftHandMiddle1)), wr: gm.worldToLocal(W(p.bones.LeftHand)) });
    for (const w of guns) { if (!w.reload) continue; const s0 = await soldier(w, false); if (!s0) { tpBad.push(w.id); continue; } const { p, gm } = s0;
      pose(p, +(process.env.FG_N || 150)); const h0 = at(p, gm); p.reloadS = VM.tpReloadOf(w); C.soldierEvent(p, 'reload'); let away = 0; for (let k = 0; k < Math.ceil((p.reloadD || 1.6) / dt) + 2; k++) { pose(p, 1); away = Math.max(away, at(p, gm).kn.distanceTo(h0.kn)); }
      pose(p, +(process.env.FG_N || 150)); const h1 = at(p, gm), H = gm.userData.hand || {}, r = { id: w.id, back: h1.kn.distanceTo(h0.kn), away, s: gm.scale.x };
      if (H.vert && H.vfore) { const g = (h) => Math.hypot(h.kn.y - H.vfore[0], h.kn.z - H.vfore[1]) * gm.scale.x; r.gap0 = g(h0); r.gap = g(h1); }
      if (FOREGRIP.includes(w.id)) { gm.traverse((o) => { if (o.name === 'gunLOD' && o.levels.length > 1) { o.levels[0].object.visible = false; o.levels[1].object.visible = true; } }); pose(p, 30); r.lodSw = at(p, gm).kn.distanceTo(h1.kn) * gm.scale.x; }   // the camera walks away: the far level comes in
      tp.push(r); sc.remove(p.g);
      if (FOREGRIP.includes(w.id)) { const s1 = await soldier(w, true); if (s1) { pose(s1.p, +(process.env.FG_N || 150)); const hf = at(s1.p, s1.gm); lod.push({ id: w.id, d: hf.kn.distanceTo(h0.kn) * gm.scale.x }); sc.remove(s1.p.g); } } }
    const tb = tp.filter((r) => r.back * r.s > 0.005 || r.away * r.s < 0.03);
    check('third person, every gun: after a reload the support hand is back on the same grip (middle knuckle within 5 mm of where it was before; it did leave for the magazine)', tp.length >= 32 && !tb.length && !tpBad.length, `${tp.length} guns, worst ${mm(Math.max(...tp.map((r) => r.back * r.s)))} mm` + (tb.length ? ', not back: ' + tb.map((r) => `${r.id} ${mm(r.back * r.s)}/${mm(r.away * r.s)} mm`).join(' ') : '') + (tpBad.length ? ', no model: ' + tpBad.join(' ') : ''));
    const tv = tp.filter((r) => r.gap !== undefined), tvb = tv.filter((r) => !(r.gap < 0.03 && Math.abs(r.gap - r.gap0) < 0.003));
    check('third person: after the reload the hand is on the vertical foregrip again (the middle knuckle\'s bone within 3 cm of the grip\'s front edge, as before the reload to 3 mm) on all six', tv.length === 6 && !tvb.length, tv.map((r) => `${r.id} ${mm(r.gap0)}->${mm(r.gap)} mm`).join(' '));
    const sw = tp.filter((r) => r.lodSw !== undefined), lb = sw.filter((r) => r.lodSw > 0.001).concat(lod.filter((r) => r.d > 0.008));
    check('third person: on a foregrip gun the hand does not move when the gun changes to its far level (within 1 mm), and a gun first solved at the far level holds within 8 mm of the light level', sw.length === 6 && lod.length === 6 && !lb.length, 'switch ' + sw.map((r) => `${r.id} ${mm(r.lodSw)}`).join(' ') + ' mm | first solved far ' + lod.map((r) => `${r.id} ${mm(r.d)}`).join(' ') + ' mm');
  } finally { globalThis.fetch = real; globalThis.createImageBitmap = cib; G.graspSync(false); M.setModelQuality(1); }
}
