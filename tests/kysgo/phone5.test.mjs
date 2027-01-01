// phone5: weak phones (Performance / Potato, where a weak Android lands): bodies, guns and props take the room's lamp light (they stood
// pure black in the Mansion) from the same bake the walls carry on their corners, read as a texture by those few pixels only; the
// underside of a plain roof is the plaster ceiling on every tier (Performance showed the red-brown roof tiles overhead).
import { check } from './env.mjs';
import { readFileSync, existsSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K)), Wm = await import(new URL('world.js', K)), G = await import(new URL('graphics.js', K));
const AND = 'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const build = (id, tier, ua = AND) => { const gfx = new G.GraphicsSettingsManager(G.codeOf(tier), { navigator: { userAgent: ua, hardwareConcurrency: 8, maxTouchPoints: 5 } });
  return Wm.buildWorld({ tex: { canvas: () => null } }, MAPS[id], new THREE.Scene(), gfx.q, { ...gfx.worldOpts(), bakeK: 2, probes: false, streamDelay: 1e9 }); };
export default async function () {
  console.log('phone5: weak phones: lamp light on bodies, plaster ceilings');
  for (const tier of ['low', 'potato']) {
    const W = build('mansion', tier), L = Wm.LIGHT, t = L.lampTex.value, d = t && t.image && t.image.data;
    let mx = 0; if (d) for (let i = 0; i < d.length; i += 4) mx = Math.max(mx, d[i]);
    check(`${tier}: the Mansion's lamp bake reaches bodies, guns and props (lampInfo on, a ${MAPS.mansion.build().w * 2}-wide texture with light in it)`, L.lampInfo.value.x === 1 && t.isDataTexture && t.image.width === MAPS.mansion.build().w * 2 && mx > 40, `info ${L.lampInfo.value.x}, ${t && t.image && t.image.width}, max ${mx}`);
    check(`${tier}: the walls and floors still carry it on their corners (no lamp texture read in the surface shader)`, W.chunks.some((c) => c.material.defines && c.material.defines.VLAMP !== undefined) && !W.chunks.some((c) => c.material.defines && c.material.defines.LAMPS !== undefined));
    let ceil = null; W.group.traverse((o) => { if (o.isMesh && o.name === 'roofs' && o.userData.ceiling) ceil = o; });
    check(`${tier}: plain roofs have a plaster ceiling underneath (not roof tiles), lit by its room's lamps`, ceil && ceil.geometry.attributes.position.count >= 4 && (ceil.userData.roofs || []).some((r) => r.ceil) && ceil.geometry.attributes.vlamp && Math.max(...ceil.geometry.attributes.vlamp.array) > 20, ceil ? 'lamp ' + (ceil.geometry.attributes.vlamp ? Math.max(...ceil.geometry.attributes.vlamp.array) : 'none') : 'no ceiling mesh');
    W.dispose();
  }
  { const W = build('dust', 'low'); check('a map with no lamps (Dust) keeps the body lamp off on Performance', Wm.LIGHT.lampInfo.value.x === 0); W.dispose(); }
  { const W = build('mansion', 'high'), t = Wm.LIGHT.lampTex.value; check('Medium and up: unchanged (the lamp texture is the surfaces\' own, LAMPS in the surface shader)', Wm.LIGHT.lampInfo.value.x === 1 && W.chunks.some((c) => c.material.defines && c.material.defines.LAMPS !== undefined) && t.isDataTexture); W.dispose(); }
  await fpLight();
}
// phones: your own gun comes up from its light file, the full one follows and is swapped in at an idle moment (models.js setFpLightFirst, game.js vmUpgrade)
async function fpLight() {
  console.log('phone5: the first-person gun from its light file first, the full one swapped in when idle');
  const C = await import(new URL('chars.js', K)), M = await import(new URL('models.js', K)), D = await import(new URL('data.js', K)), A = await import(new URL('fparms.js', K)), G = await import(new URL('grasp.js', K));
  const real = globalThis.fetch, cib = globalThis.createImageBitmap, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), asked = [];
  globalThis.fetch = async (u) => { try { if (!/^(chars\.(json|bin)|models\/)/.test(String(u))) return { ok: false }; asked.push(String(u)); const f = new URL(String(u), K); if (!existsSync(f)) return { ok: false }; const b = readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
  const GLB = await import(new URL('glb.js', K)); GLB.forgetModels(); M.forgetRealGuns(); M.setModelQuality(1, 7); G.graspSync(true); M.setFpLightFirst(true);
  const src = readFileSync(new URL('game.js', K), 'utf8');
  try {
    const guns = D.WEAPONS.filter((w) => M.REAL_GUN[w.id]), man = JSON.parse(readFileSync(new URL('models/manifest.json', K), 'utf8'));
    const wait = async (g, k = 'real') => { for (let i = 0; i < 400 && !g.userData[k]; i++) await sleep(10); return !!g.userData[k]; };
    const bx = (g) => { g.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), b = new THREE.Box3(), v = new THREE.Vector3(), m = new THREE.Matrix4(); g.traverse((o) => { if (!o.isMesh) return; for (let p = o; p; p = p.parent) if (!p.visible) return; m.multiplyMatrices(inv, o.matrixWorld); const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i++) b.expandByPoint(v.fromBufferAttribute(P, i).applyMatrix4(m)); }); return b; };
    const sig = (g) => { const u = g.userData, n = (o) => { let c = 0; if (o) o.traverse((x) => { if (x.isMesh && x.visible) c++; }); return c; }; return { mag: n(u.magGroup), bolt: !!u.bolt, slide: !!u.slide, pump: !!u.pump, cyl: !!u.cyl, ghost: !!u.magGhost, la: u.leftArm ? u.leftArm.position.clone() : null, iron: u.iron ? u.iron.clone() : null, vgrip: u.vgrip ? u.vgrip.clone() : null, box: bx(g) }; };
    // every real gun: built light first (only the light file asked for), then the full file arrives; the full build has the same moving parts and hand places
    const lo = new Map(), bad = [], order = [], FULL = ['g_mac10', 'g_r8'];   // (their light files are another shape in first person: models.js FP_FULL_ONLY)
    for (const w of guns) { const mid = M.REAL_GUN[w.id]; if (M.realHiIn(mid)) continue; asked.length = 0; const g = M.makeGun(w.id, null, '#3c4e66', '#2a2a2a', true);
      if (!(await wait(g))) { bad.push(w.id + ' no model'); continue; }
      const f = man[mid].files; if (FULL.includes(mid)) { if (g.userData.fpLight) bad.push(w.id + ' light but listed full-only'); continue; }
      if (!g.userData.fpLight || asked.includes(f.hi) && asked.indexOf(f.hi) < asked.indexOf(f.lo)) bad.push(w.id + ' not light first');
      lo.set(w.id, { g, s: sig(g) }); if (!(await wait(g, 'fpFull'))) bad.push(w.id + ' full never came'); order.push(asked.indexOf(f.lo) < asked.indexOf(f.hi)); }
    check('phones: every real gun in first person (but the MAC-10 and R8) comes up from its light file first and the full file is asked for after it', lo.size >= 12 && !bad.length && order.every(Boolean), `${lo.size} models` + (bad.length ? ': ' + bad.join(', ') : ''));
    const diff = [], mm = (a, b) => (a && b ? a.distanceTo(b) * 1000 : a || b ? 99 : 0);
    for (const w of guns) { const L = lo.get(w.id); if (!L) continue; const g = M.makeGun(w.id, null, '#3c4e66', '#2a2a2a', true); if (!(await wait(g))) { diff.push(w.id + ' no full'); continue; } const h = sig(g), l = L.s;
      if (g.userData.fpLight) diff.push(w.id + ' still light'); if (h.mag > 0 !== l.mag > 0 || h.bolt !== l.bolt || h.slide !== l.slide || h.pump !== l.pump || h.cyl !== l.cyl || h.ghost !== l.ghost) diff.push(`${w.id} parts ${JSON.stringify(l)} vs ${JSON.stringify(h)}`);
      const dl = mm(l.la, h.la), dv = mm(l.vgrip, h.vgrip), db = Math.max(l.box.min.distanceTo(h.box.min), l.box.max.distanceTo(h.box.max)) * 1000; if (dl > 1 || dv > 1) diff.push(`${w.id} hands ${dl.toFixed(1)}/${dv.toFixed(1)} mm`); if (db > 2) diff.push(`${w.id} shape ${db.toFixed(0)} mm`); L.iron = mm(l.iron, h.iron); L.db = db; }
    const iw = [...lo].map(([k, v]) => [k, v.iron || 0]).sort((a, b) => b[1] - a[1]);
    check('the light and the full first-person gun have the same moving parts (magazine, bolt, slide, pump, cylinder), outline (within 2 mm) and support hand (within 1 mm)', lo.size >= 12 && !diff.length, diff.join(' | ') + ` largest outline gap ${Math.max(...[...lo.values()].map((v) => v.db || 0)).toFixed(1)} mm`);
    check('sights come from the full file on both (manifest sights, tools/guns/sights.mjs): the light gun aims where the full one does', Object.values(man).filter((e) => e.sights).length >= 33 && iw[0] && iw[0][1] < 0.01, `${Object.values(man).filter((e) => e.sights).length} models; largest gap ${iw[0] ? iw[0][0] + ' ' + iw[0][1].toFixed(2) + ' mm' : '-'}`);
    // the light gun reloads right: game.js reloadPose on it with the real arms, the support hand back on its grip after a full reload
    const a0 = src.indexOf('    const sm = (a, b, x) =>'), b0 = src.indexOf('// ---- effects: tracers'), me = { reloadEmpty: true }, reloadPose = new Function('THREE', 'W_BY_ID', 'me', src.slice(a0, b0) + '\nreturn reloadPose;')(THREE, D.W_BY_ID, me);
    A.loadArms('hi'); for (let k = 0; k < 200 && !A.armsReady(); k++) await sleep(20); const sc = new THREE.Scene(), rb = [], Wp = (b) => b.getWorldPosition(new THREE.Vector3());
    for (const id of ['m4a4', 'ak47', 'mp5', lo.has('awp') ? 'awp' : 'ssg08', 'deagle', 'nova', 'xm1014', 'famas', 'p90']) { const L = lo.get(id), w = D.W_BY_ID[id]; if (!L || !A.armsReady()) { rb.push(id + ' -'); continue; } const vm = L.g, ud = vm.userData, small = w.cat === 'pistol'; vm.scale.setScalar(small ? 0.62 : 0.85); sc.add(vm); const arms = A.makeArms('#5e5440'); sc.add(arms.root); A.hideBuiltArms(vm, true);
      const fr = (k) => { vm.position.set(0.19, -0.2, -0.46); vm.rotation.set(0, 0.16, 0); ud.lhHold = null; if (ud.leftArm && (ud.magGroup || w.shellReload)) reloadPose(vm, w, k); sc.updateMatrixWorld(true); A.poseArms(arms, vm, small ? 'pistol' : ud.pump ? 'shotgun' : 'rifle'); sc.updateMatrixWorld(true); return vm.worldToLocal(Wp(arms.B['Finger_3_1.L'])); };
      const h0 = fr(-1); let away = 0; for (let k = 0; k <= 1.0001; k += 1 / 60) away = Math.max(away, fr(k).distanceTo(h0)); const back = fr(-1).distanceTo(h0) * 1000; if (back > 1 || (w.reload && away < 0.02)) rb.push(`${id} ${back.toFixed(1)} mm / left ${(away * 100).toFixed(0)} cm`); sc.remove(vm); sc.remove(arms.root); }
    check('the light first-person gun reloads with its own parts: the support hand leaves and comes back to the same grip within 1 mm (M4A4, AK, MP5, AWP or SSG 08, Deagle, Nova, XM1014, FAMAS, P90)', !rb.length, rb.join(', '));
    // game.js vmUpgrade, cut out as text and run: the full copy is built off screen and swapped in only when nothing is moving
    const i0 = src.indexOf('    function vmUpgrade() {'), i1 = src.indexOf('\n    }\n', i0) + 6;
    const env = { vm: null, vmNext: null, vmKey: 'k', vmOld: null, vmArms: null, me: {}, mouseBtn: [false], touch: new Set(), scene: new THREE.Scene() };
    const up = new Function('env', 'hideBuiltArms', `with (env) { const vmScene = scene, E = { input: { touch: { buttons: touch } } }; ${src.slice(i0, i1)} return vmUpgrade; }`)(env, A.hideBuiltArms);
    const mk = () => M.makeGun('m4a4', null, '#3c4e66', '#2a2a2a', true), L = lo.get('m4a4');
    if (!L) { check('vmUpgrade: an M4A4 light gun to swap', false); return; }
    const v0 = mk(); M.forgetRealGuns(); GLB.forgetModels(); const v1 = M.makeGun('m4a4', null, '#3c4e66', '#2a2a2a', true); await wait(v1); await wait(v1, 'fpFull');   // a fresh light gun (the cache was cleared, so it is built light again)
    v1.userData.remake = mk; v1.userData.base = new THREE.Vector3(0.19, -0.2, -0.46); v1.userData.cls = 'rifle'; v1.scale.setScalar(0.85); v1.position.set(0.2, -0.21, -0.45); env.scene.add(v1); env.vm = v1;
    const idle = { deploy: 0, reload: 0, inspect: 0, flourishT: 0, ads: 0, scoped: 0, throwK: 0, knifeSwing: 0, lastShotAt: -1e9 }, busy = [['reloading', { reload: 1.2 }], ['drawing', { deploy: 0.3 }], ['aimed in', { ads: 0.4 }], ['scoped', { scoped: 1 }], ['inspecting', { inspect: 1 }], ['just fired', { lastShotAt: performance.now() - 200 }]];
    env.me = { ...idle, reload: 1 }; up(); const copy = env.vmNext; for (let k = 0; k < 400 && !(copy && copy.userData.real); k++) await sleep(10);
    const held = []; for (const [n, st] of busy) { env.me = { ...idle, ...st }; up(); if (env.vm !== v1) held.push(n); }
    env.mouseBtn[0] = true; env.me = { ...idle }; up(); if (env.vm !== v1) held.push('trigger held'); env.mouseBtn[0] = false;
    env.touch.add('fire'); up(); if (env.vm !== v1) held.push('touch fire held'); env.touch.clear();
    check('vmUpgrade: the full copy is fitted off screen and not swapped in while reloading, drawing, aimed in, scoped, inspecting, within 0.5 s of a shot or with the trigger held', copy && copy.userData.real && !copy.userData.fpLight && !held.length && !copy.parent, held.join(', '));
    env.me = { ...idle }; up(); const n = env.vm;
    check('vmUpgrade: when idle it takes the light gun\'s place (same position, scale, handling place) and the light one leaves the scene', n === copy && !v1.parent && n.parent === env.scene && n.position.distanceTo(v1.position) < 1e-9 && Math.abs(n.scale.x - 0.85) < 1e-9 && n.userData.base === v1.userData.base && n.userData.remake === mk && !n.userData.fpLight);
    up(); check('vmUpgrade: nothing more once the full gun is in (no second copy)', env.vm === n && !env.vmNext);
    const v2 = M.makeGun('m4a4', null, '#3c4e66', '#2a2a2a', true); await wait(v2); check('once the full file is in, the next first-person gun is built from it at once', !v2.userData.fpLight);
    M.setFpLightFirst(false); M.forgetRealGuns(); GLB.forgetModels(); const v3 = M.makeGun('m4a4', null, '#3c4e66', '#2a2a2a', true); await wait(v3); check('desktop / console (light-first off): the full file from the start, as before', !v3.userData.fpLight);
  } finally { globalThis.fetch = real; globalThis.createImageBitmap = cib; G.graspSync(false); M.setModelQuality(1); M.setFpLightFirst(false); }
}
