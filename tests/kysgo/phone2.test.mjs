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
      let raw = true; p.g.traverse((o) => { if (o.isSkinnedMesh && !(o.material.defines && 'KYS_RAWSKY' in o.material.defines && 'KYS_BODY' in o.material.defines)) raw = false; });
      for (let k = 0; k < 20; k++) { await sleep(5); M.setTpGun(p, gun, null); }
      for (const pose of ['idle', 'aim']) { for (let k = 0; k < 120; k++) { sc.updateMatrixWorld(true); M.setTpGun(p, gun, null); C.poseSoldier(p, { dt, yaw: 0, air: false, rest: 0, aim: pose === 'aim' ? 1 : 0 }); } sc.updateMatrixWorld(true);
        const wp = (n) => p.bones[n].getWorldPosition(new THREE.Vector3()), y0 = p.g.getWorldPosition(new THREE.Vector3()).y, r = { id, pose, raw };
        for (const s of ['Left', 'Right']) { const h = wp(s + 'UpLeg'), kn = wp(s + 'Leg'), ft = wp(s + 'Foot'); r[s] = { knee: h.clone().sub(kn).angleTo(ft.clone().sub(kn)) * 180 / Math.PI, foot: ft.y - y0 }; }
        rows.push(r); }
      sc.remove(p.g); }
    check('both scanned soldiers measured standing and aiming', rows.length === 4, rows.length + ' rows');
    check('their materials keep the raised sky light they had live (KYS_RAWSKY) and take the bodies\' lamp light (KYS_BODY)', rows.length > 0 && rows.every((r) => r.raw));
    // live: feet at 0.117 m (the ankle bone over a flat foot), knees 164-167; before this fix both heels were lifted 7-13 cm and the knees folded to 104-124 degrees
    const fl = rows.flatMap((r) => [r.Left.foot, r.Right.foot]), kn = rows.flatMap((r) => [r.Left.knee, r.Right.knee]);
    check('idle and aiming, both feet flat on the floor (ankle 10-15 cm up, as live)', fl.length && fl.every((y) => y > 0.1 && y < 0.15), fl.map((y) => (y * 100).toFixed(1)).join(' ') + ' cm');
    check('knees soft, not folded (150-172 degrees)', kn.length && kn.every((a) => a > 150 && a < 172), kn.map((a) => a.toFixed(0)).join(' '));
  } finally { GLB.forgetModels(); M.forgetRealGuns(); globalThis.fetch = real; globalThis.createImageBitmap = cib; M.setModelQuality(1); }
}
const IPHONE = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', hardwareConcurrency: 6, maxTouchPoints: 5 };
const PC = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131', hardwareConcurrency: 12, deviceMemory: 8 };
// ---- heat: phones draw 60 a second at most unless the player says otherwise; the cap never drops a frame a 60 Hz screen shows
export async function heat() {
  const G = await import(new URL('graphics.js', K));
  const ph = new G.GraphicsSettingsManager(0, { navigator: IPHONE }), pc = new G.GraphicsSettingsManager(0, { navigator: PC }), none = new G.GraphicsSettingsManager(0, { navigator: IPHONE, overrides: { gCap: 0 } }), c30 = new G.GraphicsSettingsManager(0, { navigator: IPHONE, overrides: { gCap: 30 } });
  check('no frame cap by default on a phone (as live) or a desktop', !(ph.p.fpsCap > 0) && !(pc.p.fpsCap > 0), `phone ${ph.p.fpsCap}, desktop ${pc.p.fpsCap}`);
  const c60 = new G.GraphicsSettingsManager(0, { navigator: IPHONE, overrides: { gCap: 60 } }), str = new G.GraphicsSettingsManager(0, { navigator: IPHONE, overrides: { gCap: '60' } }), bad = new G.GraphicsSettingsManager(0, { navigator: IPHONE, overrides: { gCap: 45 } });
  check('Frame cap is still the player\'s choice on a phone: 60 and 30 as saved before (number or text), None, junk falls back to no cap', c60.p.fpsCap === 60 && str.p.fpsCap === 60 && none.p.fpsCap === 0 && c30.p.fpsCap === 30 && !(bad.p.fpsCap > 0) && G.GFX_UI.find((r) => r[0] === 'gCap')[2].some((o) => o[0] === 60) && G.GFX_UI.find((r) => r[0] === 'gCap')[2].some((o) => o[0] === 30), `${c60.p.fpsCap} ${str.p.fpsCap} ${none.p.fpsCap} ${c30.p.fpsCap} ${bad.p.fpsCap}`);
  const run = (hz, cap, jit, n = 6000) => { let a = 0, drawn = 0, seed = 7; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; for (let i = 0; i < n; i++) { const o = G.capStep(a, 1 / hz + (r() - 0.5) * 2 * jit, cap); a = o.acc; if (o.draw) drawn++; } return drawn / (n / hz); };
  const r = { s60: run(60, 60, 0), j60: run(60, 60, 0.001), s120: run(120, 60, 0.0025), s90: run(90, 60, 0.0025), c30: run(60, 30, 0.0025), c120: run(120, 30, 0.0025) };
  check('the cap: a 60 Hz screen keeps all 60 frames at a 60 cap; 90 and 120 Hz screens draw 60; a 30 cap draws 30 on 60 and 120 Hz', r.s60 === 60 && r.j60 > 59.8 && Math.abs(r.s120 - 60) < 0.5 && Math.abs(r.s90 - 60) < 0.5 && Math.abs(r.c30 - 30) < 0.5 && Math.abs(r.c120 - 30) < 0.5, Object.entries(r).map(([k, v]) => k + ' ' + v.toFixed(1)).join(', '));
}
// ---- a phone host that switches apps: the clients hold a clean pause and say why, never a silent frozen match
export async function away() {
  const A = await import(new URL('away.js', K));
  const lis = {}, doc = { hidden: false, visibilityState: 'visible', addEventListener: (k, f) => { lis[k] = f; }, removeEventListener: (k) => { delete lis[k]; } }, win = { addEventListener: (k, f) => { lis['w' + k] = f; }, removeEventListener: (k) => { delete lis['w' + k]; } };
  const wire = []; let now = 0; const w = new A.AwayWatch(), deliver = () => { for (const [t, d] of wire.splice(0)) { if (t === 'away') w.away(now, d.t); else if (t === 'back') w.back(now); else if (t === 'snap') w.snap(now); } };
  const h = A.hostAway((t, d) => wire.push([t, d]), doc, win), states = [];
  const step = (s, snaps) => { for (let t = 0; t < s; t += 0.05) { now += 0.05; if (snaps) wire.push(['snap', 0]); deliver(); } states.push(w.tick(now)); };
  step(2, true); const live = states.at(-1).state;
  doc.hidden = true; doc.visibilityState = 'hidden'; lis.visibilitychange(); step(0.1, false); const p1 = states.at(-1);   // the phone's page stops: no snapshots from here
  step(10, false); const p2 = states.at(-1);
  doc.hidden = false; doc.visibilityState = 'visible'; lis.visibilitychange(); step(0.5, true); const back = states.at(-1).state;
  doc.hidden = true; doc.visibilityState = 'hidden'; lis.visibilitychange(); step(A.AWAY.limit + 1, false); const gone = states.at(-1).state;
  check('host hides its page: clients are paused at once with a countdown, then live again when it is back', live === 'live' && p1.state === 'paused' && p2.state === 'paused' && p2.left < p1.left && back === 'live', `${live} -> ${p1.state} ${p1.left.toFixed(1)} s -> ${p2.state} ${p2.left.toFixed(1)} s -> ${back}`);
  check('a host that never comes back ends the match cleanly after ' + A.AWAY.limit + ' s (it froze until the connection timed out)', gone === 'gone');
  // a desktop host's hidden tab keeps sending (game.js's worker timer): its snapshots overrule the word 'away'
  const w2 = new A.AwayWatch(); let t2 = 0; w2.snap(0); w2.away(0.01, 30); for (let i = 0; i < 40; i++) { t2 += 0.05; w2.snap(t2); } check('a host whose snapshots keep coming is never shown as paused', w2.tick(t2 + 0.02).state === 'live');
  // quiet without a word (loading a level): shown as waiting, never ended from the client
  const w3 = new A.AwayWatch(); w3.snap(0); check('a host quiet without a word is shown as waiting after ' + A.AWAY.silent + ' s and never ended by the client', w3.tick(1).state === 'live' && w3.tick(2).state === 'waiting' && w3.tick(500).state === 'waiting');
  lis.wpagehide && (wire.length = 0, doc.hidden = false, doc.visibilityState = 'visible', lis.visibilitychange(), lis.wpagehide(), check('closing or leaving the page sends the word too (pagehide)', wire.some(([t]) => t === 'away')));
  h.dispose(); check('the host stops listening when the match ends', !lis.visibilitychange && !lis.wpagehide);
  const src = readFileSync(new URL('game.js', K), 'utf8');
  check('game.js: the host tells its clients, the clients watch and pause, and it is cleaned up', /hostAway\(\(t, d\) =>/.test(src) && /session\.on\('away'/.test(src) && /session\.on\('back'/.test(src) && /hostWatch\.snap\(/.test(src) && /awayH\.dispose\(\)/.test(src));
}
// ---- smoothness: a map's lamp fixtures one draw, its roofs one draw a material (the pictures are the same: checked in the rig)
export async function draws() {
  const { world } = await import('./sim.test.mjs'); const n = {};
  for (const id of ['barracks', 'mansion', 'outpost']) { const W = world(id); let fx = 0, lamps = 0, roofs = 0, kinds = new Set(), boxes = 0; W.group.traverse((o) => { if (!o.isMesh) return; if (o.name === 'lampFixtures') { fx++; lamps = o.userData.at.length; } if (o.name === 'roofs') { roofs++; for (const r of o.userData.roofs) kinds.add(r.kind); } if (o.geometry && o.geometry.type === 'BoxGeometry' && Math.abs((o.geometry.parameters.height || 0) - 0.3) < 1e-6 && o.geometry.parameters.width >= 2) boxes++; });
    n[id] = { fx, lamps, roofs, kinds: kinds.size, left: boxes, all: (W.group.children.find((c) => c.name === 'roofs') || { userData: { roofs: [] } }).userData.roofs.length }; W.dispose(); }
  check('lamp fixtures are one mesh (one draw) wherever a map has them', Object.values(n).every((v) => v.lamps === 0 || v.fx === 1), JSON.stringify(Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v.fx + '/' + v.lamps]))));
  check('roofs: one mesh a material (the plain ones two: tiles, ceiling), none left on their own', Object.values(n).every((v) => v.left === 0 && v.roofs <= v.kinds + 1 && v.all > 0), Object.entries(n).map(([k, v]) => `${k} ${v.all} roofs -> ${v.roofs} meshes`).join(', '));
}
// ---- your own touch layout: saved values are cleaned, buttons stay whole on the screen
export async function layout() {
  const M = await import(new URL('mobile.js', K));
  const c = M.cleanLayout({ fire: [0.9, 0.8], aim: [2, -1], jump: ['x', 1], evil: [0.5, 0.5], row2: [0.5] });
  check('a saved touch layout keeps only known buttons with two numbers, clamped on screen', c.fire && c.fire[0] === 0.9 && c.aim && c.aim[0] === 0.98 && c.aim[1] === 0.02 && !c.jump && !c.evil && !c.row2, JSON.stringify(c));
  const st = M.placeStyle([0.5, 0.5], 76, 76); check('a moved button is kept whole inside the safe area', /^clamp\(env\(safe-area-inset-left/.test(st.left) && /100% - env\(safe-area-inset-bottom,0px\) - 76px/.test(st.top) && st.right === 'auto');
  const U = readFileSync(new URL('ui.js', K), 'utf8'), G = readFileSync(new URL('game.js', K), 'utf8');
  check('Settings has Arrange touch buttons; the match uses the saved layout', /id="tArrange"/.test(U) && /touchLayoutEditor\(S\.tPos/.test(U) && /layout: \(\) => S\.tPos/.test(G));
}
// ---- the menus at phone size (tools/phone/menucheck.mjs: the style sheets' cascade; sizes estimated): finger-sized targets, readable text, nothing in the notch or under the status bar
export async function menus() {
  const { execFileSync } = await import('node:child_process'), { mkdtempSync } = await import('node:fs'), os = await import('node:os');
  const tool = new URL('../../tools/phone/menucheck.mjs', import.meta.url).pathname, root = new URL('../../kysgo', import.meta.url).pathname, dir = mkdtempSync(os.tmpdir() + '/menus-'), res = [];
  for (const [w, h, ins] of [[844, 390, '47,0,47,21'], [932, 430, '59,0,59,21'], [667, 375, '0,0,0,0'], [390, 844, '0,47,0,34'], [430, 932, '0,59,0,34']]) {
    const out = `${dir}/${w}x${h}.json`; execFileSync(process.execPath, [tool, root, String(w), String(h), ins, out]); const j = JSON.parse(readFileSync(out, 'utf8')); res.push([`${w}x${h}`, j.rows.length, j.rows.filter((r) => !r.ok).map((r) => r.name)]); }
  check('menus, pause, end screen and story overlays at five phone sizes: every target 44 px or more, text 11 px or more, clear of the notch and the status bar', res.every(([, n, bad]) => n >= 28 && bad.length === 0), res.map(([s, n, bad]) => `${s}: ${bad.length ? bad.join('/') : 'ok'} of ${n}`).join(', '));
}
