// phone2: the scanned standard soldiers read as they do live (their raised sky light kept, feet flat in the idle stance), and
// a body in a lit room is lit by the room's lamps whatever the baked sky above it (the model files, read without a screen).
import { check } from './env.mjs';
import { readFileSync, existsSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url);
export default async function () {
  console.log('phone2: scanned soldiers lit and standing as live; lamp light on bodies indoors');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const W = await import(new URL('world.js', K));
  // ---- the body shader: the lamp term sits after the sky terms (it was inside the irradiance, where the baked sky visibility took it away under a roof)
  { const m = W.litPatch(new THREE.MeshStandardMaterial(), 'dyn'), sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} }; m.onBeforeCompile(sh);
    const f = sh.fragmentShader, iSky = f.indexOf('litBk.a * 2.0, bakeOn)'), iLamp = f.indexOf('texture2D(lampTex, vWP.xz * shInfo.xy)'), iIrr = f.indexOf('irradiance += PI * texture2D(lampTex');
    check('lamp light on a body is added after the baked sky visibility, not scaled by it', iSky > 0 && iLamp > iSky && iIrr < 0, `sky at ${iSky}, lamp at ${iLamp}`);
    check('the sky normalisation can be left out per material (KYS_RAWSKY)', /#ifndef KYS_RAWSKY\s*\n\s*iblIrradiance \*= mix\(1\.0, ambK\.y/.test(f)); }
  const C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K)), M = await import(new URL('models.js', K));
  const real = globalThis.fetch, cib = globalThis.createImageBitmap, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  globalThis.fetch = async (u) => { try { if (!/^(chars\.(json|bin)|models\/)/.test(String(u))) return { ok: false }; const f = new URL(String(u), K); if (!existsSync(f)) return { ok: false }; const b = readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
  const GLB = await import(new URL('glb.js', K)); GLB.forgetModels(); M.forgetRealGuns(); M.setModelQuality(1);
  try {
    C.loadChars(true); for (let k = 0; k < 200 && !C.charsReady(); k++) await sleep(20);
    let v0 = -1, st = 0; for (let k = 0; k < 300 && st < 10; k++) { await sleep(30); const v = C.soldierModelsV(); if (v === v0) st++; else { st = 0; v0 = v; } }
    const sc = new THREE.Scene(), dt = 1 / 60, rows = [];
    for (const [id, gun] of [['a_t_default', 'ak47'], ['a_ct_default', 'm4a4']]) {
      const a = S.AGENT_BY_ID[id], p = C.makeSoldier({ ...a.look }, a.team, true); sc.add(p.g); M.setTpGun(p, gun, null);
      if (!p.model) { check(id + ': the scanned soldier loads without a screen', false); sc.remove(p.g); continue; }
      let raw = true; p.g.traverse((o) => { if (o.isSkinnedMesh && !(o.material.defines && 'KYS_RAWSKY' in o.material.defines)) raw = false; });
      for (let k = 0; k < 20; k++) { await sleep(5); M.setTpGun(p, gun, null); }
      for (const pose of ['idle', 'aim']) { for (let k = 0; k < 120; k++) { sc.updateMatrixWorld(true); M.setTpGun(p, gun, null); C.poseSoldier(p, { dt, yaw: 0, air: false, rest: 0, aim: pose === 'aim' ? 1 : 0 }); } sc.updateMatrixWorld(true);
        const wp = (n) => p.bones[n].getWorldPosition(new THREE.Vector3()), y0 = p.g.getWorldPosition(new THREE.Vector3()).y, r = { id, pose, raw };
        for (const s of ['Left', 'Right']) { const h = wp(s + 'UpLeg'), kn = wp(s + 'Leg'), ft = wp(s + 'Foot'); r[s] = { knee: h.clone().sub(kn).angleTo(ft.clone().sub(kn)) * 180 / Math.PI, foot: ft.y - y0 }; }
        rows.push(r); }
      sc.remove(p.g); }
    check('both scanned soldiers measured standing and aiming', rows.length === 4, rows.length + ' rows');
    check('their materials keep the raised sky light they had live (KYS_RAWSKY)', rows.length > 0 && rows.every((r) => r.raw));
    // live: feet at 0.117 m (the ankle bone over a flat foot), knees 164-167; before this fix both heels were lifted 7-13 cm and the knees folded to 104-124 degrees
    const fl = rows.flatMap((r) => [r.Left.foot, r.Right.foot]), kn = rows.flatMap((r) => [r.Left.knee, r.Right.knee]);
    check('idle and aiming, both feet flat on the floor (ankle 10-15 cm up, as live)', fl.length && fl.every((y) => y > 0.1 && y < 0.15), fl.map((y) => (y * 100).toFixed(1)).join(' ') + ' cm');
    check('knees soft, not folded (150-172 degrees)', kn.length && kn.every((a) => a > 150 && a < 172), kn.map((a) => a.toFixed(0)).join(' '));
  } finally { GLB.forgetModels(); M.forgetRealGuns(); globalThis.fetch = real; globalThis.createImageBitmap = cib; M.setModelQuality(1); }
}
