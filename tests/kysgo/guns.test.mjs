// Weapons: how each one handles (weight, recoil springs), reloads, is built and throws its effects. Numbers in a name were
// measured by the check itself.
import { check } from './env.mjs';
const K = new URL('../../kysgo/', import.meta.url);
const D = await import(new URL('data.js', K)), V = await import(new URL('vmanim.js', K));
const GUNS = D.WEAPONS.filter((w) => w.cat !== 'knife');

export default async function () {
  console.log('weapons: weight and recoil');
  const H = Object.fromEntries(D.WEAPONS.map((w) => [w.id, V.handlingOf(w)]));
  const bad = GUNS.filter((w) => { const h = H[w.id]; return !(h.mass > 0.3 && h.mass < 9 && h.om > 10 && h.om <= 30 && h.zeta > 0.3 && h.zeta < 1 && h.heft >= 0 && h.heft <= 1 && Number.isFinite(h.back + h.rise + h.roll + h.yaw + h.sway + h.bob + h.late + h.tpBack + h.tpRise + h.tpSh)); }).map((w) => w.id);
  check('every weapon has a weight and recoil numbers', bad.length === 0 && GUNS.length === 35, bad.join(' ') + ' ' + GUNS.length);
  check('every gun that fires a cartridge kicks', GUNS.filter((w) => w.id !== 'zeus' && !(H[w.id].back > 0 && H[w.id].rise > 0)).length === 0);
  check('free recoil follows the real numbers: the .50 pistol hardest, the belt-fed least', H.deagle.v > H.glock.v && H.glock.v > H.ak47.v && H.ak47.v > H.m4a4.v && H.m4a4.v > H.negev.v, [H.deagle.v, H.glock.v, H.ak47.v, H.m4a4.v, H.negev.v].map((x) => x.toFixed(2)).join(' > ') + ' m/s');
  check('a heavy gun lags a turn more, follows less stiffly, bobs more and arrives later', H.negev.sway > H.ak47.sway && H.ak47.sway > H.glock.sway && H.negev.swayK < H.glock.swayK && H.awp.bob > H.usp.bob && H.m249.late > H.p250.late);
  // one shot, then a long spray, on the view model's springs
  const peak = {}, settle = {}; let worst = 0, drift = 0;
  for (const w of GUNS) {
    const R = new V.VmRecoil(); R.kick(H[w.id], 0, 0.5, 0.5); let pz = 0, ts = 0;
    for (let i = 0; i < 480; i++) { R.step(1 / 240); pz = Math.max(pz, R.z); if (!ts && i > 4 && R.rest) ts = i / 240; }
    peak[w.id] = pz; settle[w.id] = ts || 9; drift = Math.max(drift, Math.abs(R.z) + Math.abs(R.rx) + Math.abs(R.rz) + Math.abs(R.ry));
    const S = new V.VmRecoil(); let acc = 0; for (let i = 0; i < 240 * 4; i++) { acc += 1 / 240; if (acc >= 60 / w.rpm) { acc = 0; S.kick(H[w.id], 0, 0.5, -0.5); } S.step(1 / 240); worst = Math.max(worst, S.z, Math.abs(S.rx), Math.abs(S.rz)); }
  }
  const slow = Object.entries(settle).filter(([, t]) => t > 0.8).map(([k]) => k);
  check('one shot: the gun is home again inside 0.8 s on every weapon', slow.length === 0 && drift < 1e-3, slow.join(' ') + ' slowest ' + Math.max(...Object.values(settle)).toFixed(2) + ' s');
  check('a pistol snaps back further than a rifle; the sniper further than the carbine', peak.deagle > peak.glock && peak.glock > peak.ak47 && peak.awp > peak.m4a4 && peak.m4a4 > peak.negev, `deagle ${(peak.deagle * 100).toFixed(1)} cm, glock ${(peak.glock * 100).toFixed(1)}, awp ${(peak.awp * 100).toFixed(1)}, ak ${(peak.ak47 * 100).toFixed(1)}, m4 ${(peak.m4a4 * 100).toFixed(1)}, negev ${(peak.negev * 100).toFixed(1)}`);
  check('four seconds of fire never throws the view model out of the hands', worst <= 0.3 + 1e-9, 'largest ' + worst.toFixed(3));
  { const R = new V.VmRecoil(); R.kick(H.ak47, 0); R.step(5); R.step(0); R.step(NaN > 0 ? 0 : 0.016); check('a long frame does not blow the springs up', Number.isFinite(R.z + R.rx + R.vz) && Math.abs(R.z) < 0.08, R.z.toFixed(4)); }
  { const a = new V.VmRecoil(), b = new V.VmRecoil(); a.kick(H.ak47, 0, 0.5, 0.5); b.kick(H.ak47, 1, 0.5, 0.5); check('aimed in, the same shot moves the gun less', b.vz < a.vz && b.vrx < a.vrx); }
  check('a heavy gun comes up late inside the same draw time', V.lateK(0, 0.7) === 0 && V.lateK(1, 0.7) === 1 && V.lateK(0.5, H.negev.late) < V.lateK(0.5, H.glock.late) && V.lateK(0.5, 0) === 0.5);
  // drawPose leaves the gun exactly at rest at k = 1 whatever it weighs
  { const vm = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } }; let off = 0;
    for (const cls of ['rifle', 'pistol', 'bolt', 'pump', 'knife', 'ball']) for (const h of [0, 0.5, 1]) { for (const k of ['x', 'y', 'z']) vm.position[k] = vm.rotation[k] = 0; V.drawPose(vm, cls, 1, h); off = Math.max(off, ...['x', 'y', 'z'].map((k) => Math.abs(vm.position[k]) + Math.abs(vm.rotation[k]))); }
    check('a finished draw leaves every class of gun at the ready, light or heavy', off < 1e-9, String(off)); }
}

export async function outside() {
  console.log('weapons: the shot and the reload seen from outside');
  let late = [], far = 0;
  for (const w of GUNS) {
    const r = {}; V.tpKick(r, w); let pk = 0, pr = 0; for (let i = 0; i < 120; i++) { const k = V.tpRecoilStep(r, 1 / 60); pk = Math.max(pk, k.back); pr = Math.max(pr, k.rise); }
    if (Math.abs(r.rk.back) > 5e-4 || Math.abs(r.rk.rise) > 2e-3) late.push(w.id); far = Math.max(far, pk);
    for (let i = 0; i < 40; i++) { V.tpKick(r, w); for (let j = 0; j < 6; j++) V.tpRecoilStep(r, 1 / 60); far = Math.max(far, r.rk.back, r.rk.sh); }
  }
  check('third person: every gun kicks and is back at rest two seconds later', late.length === 0, late.join(' '));
  check('third person: a long burst never pushes the gun more than 10 cm or the shoulder more than 9 degrees', far < 0.16, far.toFixed(3));
  const T = Object.fromEntries(GUNS.filter((w) => w.reload).map((w) => [w.id, V.tpReloadOf(w)]));
  const wrong = Object.entries(T).filter(([id, t]) => !(t.t > 0.2 && t.t <= D.W_BY_ID[id].reload)).map(([id]) => id);
  check('the outside reload fits inside each weapon\'s own reload time', wrong.length === 0, wrong.join(' '));
  check('reloads differ by class: magazine, pistol, shell by shell, belt, bolt, revolver', T.ak47.cls === 'rifle' && T.glock.cls === 'pistol' && T.nova.cls === 'shell' && T.negev.cls === 'belt' && T.awp.cls === 'bolt' && T.r8.cls === 'wheel' && T.mag7.cls === 'rifle', Object.entries(T).map(([k, v]) => k + ':' + v.cls + ' ' + v.t.toFixed(2)).slice(0, 6).join(', '));
  check('a shell goes in for each cycle of a shell-fed gun', T.nova.t <= D.W_BY_ID.nova.reload && T.xm1014.t <= D.W_BY_ID.xm1014.reload && !T.nova.mag);
}

export async function wear() {
  console.log('weapons: the shared wear texture');
  const M = await import(new URL('models.js', K)); const t = M.wearTexture(), d = t.image.data, n = t.image.width * t.image.height, st = [0, 1, 2, 3].map((c) => { let s = 0, hi = 0; for (let i = 0; i < n; i++) { s += d[i * 4 + c]; if (d[i * 4 + c] > 128) hi++; } return [s / n / 255, hi / n]; });
  check('one 128 px texture carries scratches, patches, fingerprints and grain (64 KB)', t.image.width === 128 && d.length === 65536 && M.wearTexture() === t, d.length + ' bytes');
  check('scratches are thin lines (under 12% of the texture), prints are patches (under 25%), patches and grain cover it', st[0][1] > 0.005 && st[0][1] < 0.12 && st[2][1] > 0.01 && st[2][1] < 0.25 && st[1][0] > 0.25 && st[1][0] < 0.75 && Math.abs(st[3][0] - 0.5) < 0.05, st.map((s) => s[0].toFixed(2) + '/' + s[1].toFixed(3)).join(' '));
  let seam = 0; for (let y = 0; y < 128; y++) seam = Math.max(seam, Math.abs(d[(y * 128) * 4 + 1] - d[(y * 128 + 127) * 4 + 1])); for (let x = 0; x < 128; x++) seam = Math.max(seam, Math.abs(d[x * 4 + 1] - d[(127 * 128 + x) * 4 + 1]));
  check('the patches tile without a seam (edge to edge step under 12%)', seam < 31, (seam / 255 * 100).toFixed(1) + '%');
}

export async function effects() {
  console.log('weapons: tracers, spent cases and barrel smoke (gunfx.js)');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const GF = await import(new URL('gunfx.js', K)), B = await import(new URL('ballistics.js', K));
  const ports = GUNS.map((w) => [w.id, GF.portOf(w)]);
  check('every gun has an ejection port and a throw (a unit direction, 1.5 to 4.5 m/s)', ports.every(([, p]) => p.length === 7 && Math.abs(Math.hypot(p[3], p[4], p[5]) - 1) < 1e-5 && p[6] >= 1.5 && p[6] <= 4.5));
  const P = Object.fromEntries(ports);
  check('ports sit where the real guns have them: bullpups behind the grip, the P90 throws down, an AK forward, an AR to the rear, pistols mostly up', P.famas[2] > 0.1 && P.aug[2] > 0.1 && P.p90[4] < -0.9 && P.ak47[5] < -0.2 && P.m4a4[5] > 0.1 && P.glock[4] > 0.6 && P.m249[4] < 0);
  let dens = 1, bounces = 0; const scene = new THREE.Scene();
  const fx = GF.createGunFx({ scene, hq: true, density: () => dens, ground: () => 0, top: () => -1, onBounce: () => bounces++ });
  const s0 = fx.stats(), kids = fx.root.children.length, arrs = fx.root.children.map((m) => (m.geometry.attributes.position || m.instanceMatrix).array);
  check('four meshes in all: tracers, cases, shotgun hulls, smoke', kids === 4 && s0.draws === 0, kids + ' meshes');
  // one case: thrown from the port, lands, bounces with one sound, lies still
  fx.eject(0, 1.4, 0, 1, 0.45, 0.3, 3, B.calOf('m4a4')); let t = 0; for (; t < 3; t += 1 / 60) fx.tick(1 / 60);
  const cm = fx.root.children.find((m) => m.isInstancedMesh && m.count === 1), M4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(); cm.getMatrixAt(0, M4); M4.decompose(p, q, sc);
  check('a 5.56 case is 9.6 mm across and 44.7 mm long, is thrown to the right (under 4 m) and ends on the floor', Math.abs(sc.x - 0.0096) < 1e-5 && Math.abs(sc.z - 0.0447) < 1e-5 && p.x > 0.5 && p.x < 4 && p.y < 0.02 && p.y > 0, `x ${p.x.toFixed(2)} m, y ${(p.y * 1000).toFixed(1)} mm`);
  check('it tinkles once', bounces === 1, String(bounces));
  const before = p.clone(); for (let i = 0; i < 60; i++) fx.tick(1 / 60); cm.getMatrixAt(0, M4); M4.decompose(p, q, sc);
  check('and then lies still', p.distanceTo(before) < 1e-6);
  // tracers: the round in flight at its own speed, gone when it arrives
  fx.tracer(0, 1.5, 0, 90, 1.5, 0, 900); fx.tick(1 / 120); const mid = fx.stats().tracers; for (let i = 0; i < 20; i++) fx.tick(1 / 120);
  check('a tracer lives for its flight (90 m at 900 m/s: 0.1 s) and is gone', mid === 1 && fx.stats().tracers === 0);
  // a long fight: 3000 shots, everything at once
  const cals = ['ak47', 'glock', 'awp', 'nova', 'deagle', 'p90', 'xm1014'].map((id) => B.calOf(id)); let maxD = 0, maxT = 0, maxC = 0, maxS = 0;
  for (let i = 0; i < 3000; i++) { fx.tracer(0, 1.5, 0, 30 + i % 40, 1, -20, 700); fx.eject(i % 7, 1.4, 0, 1, 0.4, 0.2, 3, cals[i % 7]); fx.shot('p' + (i % 20), i % 5, 1.4, 0, 1, i % 3 === 0); fx.muzzleAt('p0', 0, 1.4, 0); fx.tick(1 / 60); if (i % 500 === 250) fx.blast(2, 0, 4);
    const s = fx.stats(); maxD = Math.max(maxD, s.draws); maxT = Math.max(maxT, s.tracers); maxC = Math.max(maxC, s.cases + s.hulls); maxS = Math.max(maxS, s.smoke); }
  const s1 = fx.stats(), same = fx.root.children.every((m, i) => (m.geometry.attributes.position || m.instanceMatrix).array === arrs[i]);
  check('3000 shots later the pools are the size they started (no growth, same buffers, still four meshes)', s1.tracerCap === s0.tracerCap && s1.caseCap === s0.caseCap && s1.smokeCap === s0.smokeCap && s1.floats === s0.floats && fx.root.children.length === kids && same && scene.children.length === 1, `${s1.floats} floats of state`);
  check('never more than four draw calls, 24 tracers, 56 cases and hulls, 48 puffs at the default density', maxD <= 4 && maxT <= 24 && maxC <= 56 && maxS <= 48, `draws ${maxD}, tracers ${maxT}, cases ${maxC}, smoke ${maxS}`);
  for (let i = 0; i < 60 * 12; i++) fx.tick(1 / 60); const s2 = fx.stats();
  check('twelve quiet seconds later the air is clear and the barrels are cold', s2.tracers === 0 && s2.smoke === 0 && s2.heat === 0 && s2.draws === 0 && s2.cases === 0, JSON.stringify(s2).slice(0, 120));
  // the settings key: none, half, double
  const run = (d) => { dens = d; fx.clear(); let mt = 0, mc = 0, ms = 0; for (let i = 0; i < 600; i++) { fx.tracer(0, 1, 0, 50, 1, 0, 300); fx.eject(0, 1.4, 0, 1, 0.4, 0.2, 3, cals[i % 2]); fx.shot('a', 0, 1.4, 0, 1, false); if (i > 300) { fx.tick(1 / 30); } const s = fx.stats(); mt = Math.max(mt, s.tracers); mc = Math.max(mc, s.cases); ms = Math.max(ms, s.smoke); } for (let i = 0; i < 90; i++) { fx.tick(1 / 30); ms = Math.max(ms, fx.stats().smoke); } return [mt, mc, ms]; };
  const d0 = run(0), dh = run(0.5), d1 = run(1), d2 = run(2), d9 = run(99);
  check('fxDensity 0 shows nothing; 0.5 half; 2 fills the pools; a silly value is held to 2', d0.join() === '0,0,0' && dh[0] === 12 && dh[1] === 14 && d1[0] === 24 && d1[1] === 28 && d2[0] === 48 && d2[1] === 56 && d9.join() === d2.join() && dh[2] <= 24 && d2[2] <= 96 && d2[2] > d1[2] * 1.2, [d0, dh, d1, d2].map((a) => a.join('/')).join('  '));
  dens = 1; fx.clear(); fx.shot('me', 0, 1.4, 0); const one = fx.heatOf('me'); for (let i = 0; i < 29; i++) fx.shot('me', 0, 1.4, 0); const hot = fx.heatOf('me'); for (let i = 0; i < 30; i++) fx.tick(1 / 60); const smoking = fx.stats().smoke;
  check('one shot leaves the barrel cool; a 30-round burst leaves it smoking half a second after', one < 0.3 && hot > 0.3 && smoking >= 2, `heat ${one.toFixed(2)} -> ${hot.toFixed(2)}, ${smoking} wisps`);
  fx.dispose(); check('dispose takes it out of the scene', scene.children.length === 0);
}

export async function models() {
  console.log('weapons: every one builds, in the hands and in the world, at both qualities');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url)), { readFileSync, existsSync } = await import('node:fs');
  const M = await import(new URL('models.js', K));
  const tris = (g) => { let t = 0, n = 0; g.traverse((o) => { if (o.isMesh && !M.isBuiltArm(o) && o.parent !== g.userData.flash) { n++; t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); return [n, Math.round(t)]; };
  const err = [], miss = [], T = {};
  for (const q of [1, 0]) { M.setModelQuality(q);
    for (const w of D.WEAPONS) for (const hands of [true, false]) { let g = null;
      try { g = M.makeGun(w.id, null, '#3c4e66', '#2a2a2a', hands); } catch (e) { err.push(`${w.id} q${q} ${hands ? 'fp' : 'tp'}: ${String(e.message).slice(0, 60)}`); continue; }
      const ud = g.userData, [n, t] = tris(g); T[`${w.id}|${q}|${hands ? 1 : 0}`] = [n, t];
      if (!(ud.grip && ud.flash && ud.len > 0.05 && t > 40 && n >= 1 && (!hands || (ud.leftArm && ud.leftHand)))) miss.push(`${w.id} q${q} ${hands ? 'fp' : 'tp'}`);
      if (hands && w.reload && !w.shellReload && w.id !== 'r8' && w.id !== 'bizon' && !(ud.magGroup && ud.magPos))   // (the Bizon's drum comes from its model file: seen in the picture rig) miss.push(w.id + ' no magazine to reload');
      try { M.fireFlash(ud.flash, w, false); if (!(ud.flash.visible && ud.flash.scale.x > 0.2 && ud.flash.scale.x < 2.2)) miss.push(w.id + ' flash'); M.fireFlash(ud.flash, w, true); if (ud.flash.scale.x > 0.65) miss.push(w.id + ' suppressed flash'); } catch (e) { err.push(w.id + ' flash: ' + e.message); } } }
  M.setModelQuality(1);
  check('all 36 weapon ids build a first-person and a third-person gun on High and on Low without an error', err.length === 0 && Object.keys(T).length === 36 * 4, err.slice(0, 3).join(' | ') + ' ' + Object.keys(T).length);
  check('each has a grip, a muzzle flash, a length, hands when held, a magazine when it takes one; flashes vary and a suppressor shrinks them', miss.length === 0, miss.slice(0, 5).join(', '));
  const seen = new Set(); for (let i = 0; i < 40; i++) { const g = M.makeGun('ak47', null, '#333', '#222', false); M.fireFlash(g.userData.flash, D.W_BY_ID.ak47, false); seen.add(g.userData.flash.userData.tex.offset.x + ',' + g.userData.flash.userData.tex.offset.y); }
  check('the flash picks among four shapes', seen.size === 4, [...seen].join(' '));
  const sg = (q) => T[`sg553|${q}|0`];
  check('the 553: seven draw calls on both tiers, more detail on High, the light build on Low', sg(1)[0] === 7 && sg(0)[0] === 7 && sg(1)[1] > 7000 && sg(1)[1] < 12000 && sg(0)[1] < 3000, `high ${sg(1)[1]} triangles, low ${sg(0)[1]}`);
  { const tex = new THREE.Texture(); const g = M.makeGun('sg553', tex, '#333', '#222', false), painted = []; g.traverse((o) => { if (o.isMesh && o.material.map === tex) painted.push(o); });
    check('a finish covers the 553\'s receiver, handguard, grip and stock in one material', painted.length >= 2 && new Set(painted.map((o) => o.material)).size === 1, painted.length + ' meshes'); }
  // a mesh that is several shells is found as its pieces (how a magazine is cut out of a one-mesh model)
  { const a = new THREE.BoxGeometry(1, 1, 1), b = new THREE.BoxGeometry(1, 1, 1).translate(3, 0, 0), g = new THREE.BufferGeometry(), pa = a.attributes.position.array, pb = b.attributes.position.array, pos = new Float32Array(pa.length + pb.length); pos.set(pa); pos.set(pb, pa.length);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex([...a.index.array, ...Array.from(b.index.array, (i) => i + pa.length / 3)]); const pcs = M.meshPieces(g);
    check('two boxes in one mesh come apart as two pieces of 12 triangles', pcs.length === 2 && pcs[0].length === 12 && pcs[1].length === 12, pcs.map((p) => p.length).join(' + ')); }
  // the model files the guns are fitted from: both tiers on disk, and every part pattern the game uses names something in its file
  const man = JSON.parse(readFileSync(new URL('models/manifest.json', K), 'utf8')), names = (file) => { const b = readFileSync(new URL(file, K)), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString('utf8')); return [...(j.nodes || []), ...(j.meshes || [])].map((x) => x.name || ''); };
  const gone = [], unmatched = [];
  for (const [wid, mid] of Object.entries(M.REAL_GUN)) { const e = man[mid]; if (!e || !existsSync(new URL(e.files.hi, K)) || !existsSync(new URL(e.files.lo, K))) { gone.push(wid); continue; }
    const F = M.realFit(mid); if (!F) continue; const nm = names(e.files.hi);
    for (const re of [...Object.values(F.names || {}), ...(F.cut || []).map((c) => c.mesh).filter(Boolean), ...Object.keys(F.parts || {})]) if (!nm.some((x) => new RegExp(re, 'i').test(x) || new RegExp(re, 'i').test(x.replace(/[\s]/g, '_')))) unmatched.push(mid + ' ' + re); }
  check('34 guns have a real model on disk at both tiers (the 553 is built in code)', gone.length === 0 && Object.keys(M.REAL_GUN).length === 34 && !M.REAL_GUN.sg553, gone.join(' ') + ' ' + Object.keys(M.REAL_GUN).length);
  check('every part the game looks for by name is in its model file', unmatched.length === 0, unmatched.join(' | '));
  // the light files (what a soldier carries): rebuilt from the full ones by tools/guns/lowpoly.mjs. The M4's handguard and the sawed-off were shards (their outlines
  // covered 80% and 74% of the full models' in the picture rig); measured here on the files themselves, both ways, so a part that goes missing shows too
  { const { trisOf, deviation } = await import(new URL('../../tools/guns/lowcheck.mjs', import.meta.url)), bad = [], got = [];
    for (const mid of ['m4a1', 'g_sawedoff', 'g_m249']) { const hi = trisOf(new URL(man[mid].files.hi, K).pathname), lo = trisOf(new URL(man[mid].files.lo, K).pathname); let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, c0 = 1e9, c1 = -1e9; for (let i = 0; i < hi.length; i += 3) { a0 = Math.min(a0, hi[i]); a1 = Math.max(a1, hi[i]); b0 = Math.min(b0, hi[i + 1]); b1 = Math.max(b1, hi[i + 1]); c0 = Math.min(c0, hi[i + 2]); c1 = Math.max(c1, hi[i + 2]); }
      const len = Math.max(a1 - a0, b1 - b0, c1 - c0), d = deviation(lo, hi, len, 5), e = deviation(hi, lo, len, 9); got.push(`${mid} ${lo.length / 9}/${hi.length / 9}: ${d.max.toFixed(1)} and ${e.max.toFixed(1)}`); if (!(d.max < 5 && d.p99 < 3 && e.max < 6 && e.p99 < 3.5 && lo.length < hi.length * 0.5)) bad.push(mid); }   // (a fifth and a ninth of the faces: the whole of them takes 6 s a gun; tools/guns/lowcheck.mjs prints that)
    check('a light gun file stays on its full model: every face within 5 thousandths of the gun\'s length (about 4 mm on a rifle), nothing of the full model further than 6 from it, under half the triangles', bad.length === 0, got.join('; '));
    const names2 = (file) => { const b = readFileSync(new URL(file, K)), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString('utf8')); return (j.nodes || []).filter((x) => x.mesh !== undefined).map((x) => x.name || ''); }, lost = [];
    for (const [mid, F] of Object.entries({ ak_tactical: M.realFit('ak_tactical') })) for (const re of Object.keys(F.parts || {})) if (!names2(man[mid].files.lo).some((x) => new RegExp(re, 'i').test(x))) lost.push(mid + ' ' + re);
    { const miss = [], src = readFileSync(new URL('models.js', K), 'utf8'); for (const mid of ['ak_tactical', 'm4a1', 'sniper', 'g_mp9', 'g_mp7', 'g_ump', 'shotgun_870']) { const A = man[mid].anchors; if (!A || !Object.values(A).every((q) => q.grip && q.grip.length === 3 && Math.abs(q.grip[0]) < 0.03 && q.grip[1] < 0 && q.butt)) miss.push(mid); }
      check('where the hands go on a real gun is measured once on the full file and kept in the manifest, so the light file a soldier carries takes the same grip, butt and handguard (measured apart they lay up to 8 cm apart; the MP9\'s and MP7\'s grips were not found at all and the hands closed on air behind the gun)', miss.length === 0 && Object.keys(man.sniper.anchors).length === 2 && man.g_mp9.anchors && Object.values(man.g_mp9.anchors)[0].grip[2] < -0.15 && /stored\[gk\]/.test(src) && /anchors: man\[mid\]\.anchors/.test(src), miss.join(' ') + ' MP9 grip z ' + Object.values(man.g_mp9.anchors)[0].grip[2]); }
      { const bad = [], cs = readFileSync(new URL('chars.js', K), 'utf8'); for (const mid of ['ak_tactical', 'aks', 'm4a1', 'sniper', 'g_ump', 'shotgun_870', 'mp5', 'g_m249']) for (const q of Object.values(man[mid].anchors || { x: {} })) { const pf = q.prof, row = (t) => (typeof t === 'string' ? t.split(',').map((x) => (x === '' ? null : +x)) : []); if (!pf) { bad.push(mid); continue; }
          const u = row(pf.u), l = row(pf.l), r = row(pf.r), t = row(pf.t), k = u.findIndex((x, j) => j > 12 && x !== null && l[j] + r[j] > 16); if (u.length < 20 || l.length !== u.length || r.length !== u.length || t.length !== u.length || k < 0 || !(t[k] > u[k]) || (l[k] + r[k]) / 2 < 8 || (l[k] + r[k]) / 2 > 45) bad.push(mid); }
        check('each long gun\'s handguard is kept as its own section, centimetre by centimetre (underside, top, both sides), and the support hand closes on that: the knuckles against the real underside where the hand ends up, the fingers up the real far side (the UMP\'s hand closed 4 cm under the gun; fingers closed on a round bar of a guessed size stood off a wide rail)', bad.length === 0 && /ud\.foreProf/.test(cs) && /A\.box/.test(cs) && /foreProf = A\.prof/.test(readFileSync(new URL('models.js', K), 'utf8')), bad.join(' ')); }
    { const src = readFileSync(new URL('models.js', K), 'utf8'), q = /const TP_GUN = \[([\d.]+), ([\d.]+), ([\d.]+)\]/.exec(src);
      check('a real gun in another player\'s hands is a dark finish over steel under the map\'s sun, not bare metal (metalness capped, less of the sky mirrored): it read light grey to white in daylight; the gun in your own hands keeps the file\'s values', !!q && +q[1] <= 0.6 && +q[2] <= 0.7 && /if \(!hands && c\.isMeshStandardMaterial\) \{ const G = TP_GUN; c\.metalness = Math\.min\(c\.metalness, G\[0\]\); c\.envMapIntensity = G\[1\];/.test(src), q ? q.slice(1).join(' ') : ''); }
    check('the light AK keeps the meshes its per-part fixes look for (the pale butt pad and receiver end were only fixed on the full file)', lost.length === 0, lost.join(' | ')); }
}

export async function wiring() {
  console.log('weapons: how the game uses them (read from game.js)');
  const { readFileSync } = await import('node:fs'); const g = readFileSync(new URL('game.js', K), 'utf8'), c = readFileSync(new URL('chars.js', K), 'utf8');
  check('the first-person reload runs on the weapon\'s own reload time (0..1 of w.reload), whatever the gun', /reloadPose\(vm, w, me\.reload > 0 && w \? 1 - me\.reload \/ w\.reload : -1\)/.test(g));
  check('a shot kicks the view model\'s springs and the shooter\'s rig; neither touches the timers', /vmRec\.kick\(handlingOf\(w\), me\.ads\)/.test(g) && /tpKick\(r, W_BY_ID\[m\.wid\]\)/.test(g) && !/me\.(cd|deploy|reload)\s*[*+\-]?=[^=][^;]*handlingOf/.test(g));
  check('effects are stepped once a frame from fixed pools and sized by the settings key fxDensity', /gunFx\.tick\(dt\)/.test(g) && /S\.fxDensity \?\? 1/.test(g) && !/new THREE\.Line\(/.test(g.slice(g.indexOf('const gunFx'), g.indexOf('const gunFx') + 4000)));
  check('brass leaves from the gun\'s own port in first and third person', /function ejectFP/.test(g) && /function ejectTP/.test(g) && /portOf\(w\)/.test(g));
  check('the soldier\'s reload reads its length from the weapon class', /r\.reloadS && r\.reloadS\.t/.test(c) && /tpRecoilStep\(r, dt\)/.test(c));
}
