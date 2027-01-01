// fingers: first-person support fingers stop at the gun's surface instead of going through it (a whole finger out of the Nova's pump on its near side,
// tips through the UMP's and M249's rails, the AK's vents, the Bizon's tube). The real arms (fparms.js) on every long gun held by a handguard or a pump,
// at rest, at the far end of the pump stroke and as the hand leaves and comes back in a reload (game.js reloadPose cut out as text, as zfgrip.test does).
// The test: the gun's cross-section (grasp.js gunField: cells within 2.5 mm of the surface) on the row through each finger joint; where the gun is there,
// the joint must be at or past its FAR face (x >= the section's right edge - 2 mm): a joint inside the outline, or left of it (the near side), is a finger through the gun.
import { check } from './env.mjs';
import { readFileSync, existsSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url);

export default async function () {
  console.log('fingers: first-person support fingers on the gun, not through it');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const M = await import(new URL('models.js', K)), D = await import(new URL('data.js', K)), G = await import(new URL('grasp.js', K)), A = await import(new URL('fparms.js', K));
  const real = globalThis.fetch, cib = globalThis.createImageBitmap, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), mm = (x) => (x * 1000).toFixed(1);
  globalThis.fetch = async (u) => { try { if (!/^(chars\.(json|bin)|models\/)/.test(String(u))) return { ok: false }; const f = new URL(String(u), K); if (!existsSync(f)) return { ok: false }; const b = readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
  const GLB = await import(new URL('glb.js', K)); GLB.forgetModels(); M.forgetRealGuns(); M.setModelQuality(1, 7); G.graspSync(true);
  try {
    const src = readFileSync(new URL('game.js', K), 'utf8'), a = src.indexOf('    const sm = (a, b, x) =>'), b = src.indexOf('// ---- effects: tracers');
    const me = { reloadEmpty: true }, reloadPose = new Function('THREE', 'W_BY_ID', 'me', src.slice(a, b) + '\nreturn reloadPose;')(THREE, D.W_BY_ID, me);
    A.loadArms('hi'); for (let k = 0; k < 200 && !A.armsReady(); k++) await sleep(20);
    if (!A.armsReady()) { check('the first-person arms load without a screen', false); return; }
    const sc = new THREE.Scene(), rows = [], bad = [], skipped = [];
    for (const w of D.WEAPONS) { if (['pistol', 'knife', 'zeus'].includes(w.cat) || !M.REAL_GUN[w.id]) continue;
      const vm = M.makeGun(w.id, null, '#3c4e66', '#2a2a2a', true); vm.scale.multiplyScalar(0.85); sc.add(vm); for (let k = 0; k < 300 && !vm.userData.anchored; k++) await sleep(10);
      const ud = vm.userData; if (!ud.anchored || !ud.fore || ud.vgrip) { sc.remove(vm); if (!ud.anchored) skipped.push(w.id); continue; }   // (a vertical grip is wrapped, not fitted; a gun with no handguard keeps the old hand)
      const arms = A.makeArms('#5e5440'); sc.add(arms.root); A.hideBuiltArms(vm, true); const kind = ud.pump ? 'shotgun' : 'rifle';
      const f = G.gunField(vm), inv = new THREE.Matrix4(), P = new THREE.Vector3(); let worst = 9, at = '', n = 0;
      const moments = [['rest', -1, 0], ['reload 0.04', 0.04, 0], ['reload 0.98', 0.98, 0]].concat(ud.pump ? [['pump', -1, 0.075]] : []);
      for (const [name, k, pz] of moments) { vm.position.set(0.19, -0.2, -0.46); vm.rotation.set(0, 0.16, 0); ud.lhHold = null; reloadPose(vm, w, k); if (ud.pump) { ud.pump.position.z = pz; if (pz && ud.leftArm) ud.leftArm.position.z += pz; }
        sc.updateMatrixWorld(true); A.poseArms(arms, vm, kind); sc.updateMatrixWorld(true); if (ud.lhHold) continue;   // (only while the hand holds the handguard or pump: a magazine or charging hold is not fitted)
        inv.copy(vm.matrixWorld).invert(); const sW = vm.scale.x;
        for (let fi = 2; fi <= 5; fi++) for (const bn of [`Finger_${fi}_2.L`, `Finger_${fi}_3.L`, `Finger_${fi}_3.L_end`]) { const bone = arms.B[bn]; if (!bone) continue; n++;
          bone.getWorldPosition(P).applyMatrix4(inv).multiplyScalar(sW); if (pz) P.z -= pz * sW;   // (the pump's field is read where it stands at rest)
          let lo = 9, hi = -9; for (let x = -0.056; x <= 0.056; x += 0.002) if (G.fieldAt(f, x, P.y, P.z) < 0.0025) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
          if (hi < lo) continue; const m = P.x - (hi - 0.002); if (m < worst) { worst = m; at = `${name} ${bn.replace('.L', '')}`; } } }
      rows.push({ id: w.id, worst, at, n }); if (worst < 0) bad.push(`${w.id} ${at} ${mm(-worst)} mm`);
      sc.remove(vm); sc.remove(arms.root); }
    check('first person, every long gun held by a handguard or a pump: no support finger joint inside the gun\'s section or out on its near side (at rest, pump stroke, leaving and back from a reload)', rows.length >= 15 && !bad.length && !skipped.length,
      `${rows.length} guns, ${rows.reduce((s, r) => s + r.n, 0)} joints, closest ${mm(Math.min(...rows.map((r) => r.worst)))} mm` + (bad.length ? ' | through: ' + bad.join(', ') : '') + (skipped.length ? ' | no model: ' + skipped.join(' ') : ''));
    const FP = readFileSync(new URL('fparms.js', K), 'utf8');
    check('first person: the support fingers are fitted only in looks (fparms fitFingers; the aim, recoil and spread code does not read it)', /export function fitFingers/.test(FP) && !/fitFingers|FIT\./.test(['sim.js', 'ballistics.js', 'weapons.js', 'data.js', 'controller.js'].filter((n) => existsSync(new URL(n, K))).map((n) => readFileSync(new URL(n, K), 'utf8')).join('')));
    // the grandma's dress: nothing under the skirt shows as skin or underwear in any pose (pictures: harness fingers_strip.mjs, shots/fingers_2*.png)
    const PJ = readFileSync(new URL('people.js', K), 'utf8'), PM = readFileSync(new URL('../tools/people/people.mjs', K), 'utf8'), BM = readFileSync(new URL('../tools/people/build.mjs', K), 'utf8');
    check('a dress\'s inside (its back faces) and its pale underlayer are drawn as a dark slip, at every level (the printed inside and the pink underlayer showed between the knees in the floor emotes)', /const LINING = 'if \(!gl_FrontFacing\)/.test(PJ) && /lining: part\.name === 'dress'/.test(PJ) && /map \+= LINING \+ LINING_UV/.test(PJ) && /if \(vPI\.y > 5\.0\) \{ \$\{LINING/.test(PJ));
    check('the grandma\'s halter dress keeps the skin under its armholes (openTop: the torso there was taken away and showed as holes) and the tier hems are not drawn as black lines', /toigo_dress_with_tiered_skirt', as: 'dress', drape: \{ mid: 1 \}, openTop: 25 \}/.test(PM) && /it\.openTop !== undefined/.test(BM) && /const HEM_UP = /.test(PJ));
    const WJ = readFileSync(new URL('world.js', K), 'utf8');
    check('club (kept as live): props under its roof get back the sky in their reflections only, not 40% of the sky light too (the lamp post by the shutter stood pale lilac; rig Ultra post 88/60/100, live 40/29/49, now 61/42/72)', /litOpen = mix\(litOpen, 1\.0, litLive\);/.test(WJ) && !/0\.4 \* litLive/.test(WJ));
    const GJ = readFileSync(new URL('game.js', K), 'utf8');
    check('fairness: Ultra\'s wide occlusion ring at 0.3 (fair2; 0.42 here) and the weak tiers\' lamp light on floors at 0.3 (soldiers at the stadium were 2.4x easier to see on a weak phone than on Ultra, and Ultra saw them less easily than live; rig table in fingers_NOTES)', /return \(1\.0 - o \/ 8\.0 \* 0\.3\) \* \(1\.0 - o2 \/ 8\.0 \* 0\.35\);/.test(GJ) && /mix\(0\.5, 0\.3, abs\(N\.y\)\);/.test(WJ));
  } finally { globalThis.fetch = real; globalThis.createImageBitmap = cib; G.graspSync(false); M.setModelQuality(1); }
}
