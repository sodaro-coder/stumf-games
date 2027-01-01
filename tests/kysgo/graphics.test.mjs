import { check } from './env.mjs';
const { GraphicsSettingsManager, TIERS } = await import(new URL('../../kysgo/graphics.js', import.meta.url));

export default async function () {
  console.log('graphics: Auto remembers a step up it earned');
  const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1', hardwareConcurrency: 6, maxTouchPoints: 5 };
  localStorage._d.clear();
  const a = new GraphicsSettingsManager(0, { navigator: iphone });
  check('an iPhone on iOS 17 starts Auto on High', a.tier === 'high', a.tier);
  a.rememberHeadroom();
  const b = new GraphicsSettingsManager(0, { navigator: iphone });
  check('after holding 60 fps there, the next match starts one tier up (was: dropped to Performance)', b.tier === 'ultra', b.tier);
  check('and it still steps down from there if it cannot hold it', b.stepDown() && b.tier === 'high' && new GraphicsSettingsManager(0, { navigator: iphone }).tier === 'high');
  localStorage._d.clear(); localStorage.setItem('cs:autoq', '2');
  const pc = new GraphicsSettingsManager(0, { navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130', hardwareConcurrency: 12, deviceMemory: 8 } });
  check('a desktop never starts Auto on Ultra by itself', pc.tier !== 'ultra', pc.tier);
  localStorage._d.clear();
  for (const [q, want] of [[0.5, 'potato'], [0.75, 'low'], [1, 'medium'], [1.5, 'high'], [2, 'ultra']]) { const g = new GraphicsSettingsManager(q, { navigator: { userAgent: 'x', hardwareConcurrency: 8 } }); if (g.tier !== want || g.auto) { check(`a fixed setting of ${q} is ${want}`, false, g.tier); return; } }
  check('all five tiers can be picked as a fixed setting, Compatibility included', TIERS.length === 5);
  localStorage._d.clear();
}

export async function cleanup() {
  const { readFileSync } = await import('node:fs');
  const G = await import(new URL('../../kysgo/graphics.js', import.meta.url));
  console.log('cleanup: a finished match leaves nothing behind, and a crash keeps a quality the player chose');
  const a = G.afterCrash(0, 'ultra'), b = G.afterCrash(0, 'medium'), c = G.afterCrash(2, 'ultra'), d = G.afterCrash(1, 'medium'), e = G.afterCrash(0.5, 'potato');
  check('Auto restarts light after a crash, as before', a.quality === 0 && a.autoq === 0.75 && b.quality === 0 && b.autoq === 0.5);
  check('a fixed quality stays fixed and drops one step', c.quality === 1.5 && c.autoq === null && d.quality === 0.75 && e.quality === 0.5, JSON.stringify([c, d, e]));
  const g = readFileSync(new URL('../../kysgo/game.js', import.meta.url), 'utf8');
  const body = g.slice(g.indexOf('const offs = [], on = '), g.indexOf('window.__cs = {')), quit = body.slice(body.indexOf('function quit(next)'));
  const bare = [...body.matchAll(/(?<![.\w])(document\.|renderer\.domElement\.)?addEventListener\('(\w+)', (\w+)/g)].map((m) => ({ on: m[1] || '', type: m[2], fn: m[3] }));
  const left = bare.filter((l) => !(l.on === 'renderer.domElement.' || quit.includes(`${l.on}removeEventListener('${l.type}', ${l.fn}`) || (l.type === 'devicemotion' && quit.includes("removeEventListener('devicemotion'"))));
  check('every page listener a match adds is taken off again at quit', left.length === 0, left.map((l) => l.on + l.type).join(', '));
  check('quit runs the clean-up list before it frees the 3D context', quit.indexOf('offs.splice(0)') > 0 && quit.indexOf('offs.splice(0)') < quit.indexOf('renderer.forceContextLoss()') && /lobbyPanel\.remove\(\); lobbyPanel = null;/.test(quit));
  check('the crash handler ignores a context freed on purpose', /'webglcontextlost', \(e\) => \{ e\.preventDefault\(\); if \(smoke \|\| ended\) return;/.test(g));
  check('no online seat is left behind when 3D cannot start', /if \(!renderer\) \{ ended = true; try \{ if \(session\) session\.leave\(\);/.test(g));
  check('V online: hold to talk, tap for the radio menu; X with a burst gun only switches fire mode', /setTimeout\(\(\) => \{ if \(!ended && keys\.has\('KeyV'\)\) talk\(true\); \}, V_HOLD\)/.test(g) && /k === 'v' && session \? vTap : kp\(/.test(g) && /!\(k === 'x' && me\.alive && \(curWeapon\(\) \|\| \{\}\)\.burst\)/.test(g));
}

export async function leaks() {
  const { readFileSync } = await import('node:fs');
  const { world } = await import('./sim.test.mjs');
  console.log('leaks: changing map, sky or quality tier gives the old GPU memory back');
  const W = world('barracks');
  const n = W.dispose();
  check('a map frees its light bake, probe grid and own materials when it is left', n >= 3, n + ' things freed');
  check('freeing twice is harmless', W.dispose() === 0);
  const g = readFileSync(new URL('../../kysgo/game.js', import.meta.url), 'utf8'), f = readFileSync(new URL('../../kysgo/fx.js', import.meta.url), 'utf8'), w = readFileSync(new URL('../../kysgo/world.js', import.meta.url), 'utf8');
  check('the game frees the old map on every rebuild and after a menu map picture', /if \(W\) \{ scene\.remove\(W\.group\); if \(W\.dispose\) W\.dispose\(\);/.test(g) && /if \(Wd\.dispose\) Wd\.dispose\(\);/.test(g));
  check('a late light-bake download for a map already left is dropped', /if \(gone \|\| !buf/.test(w));
  check('the old sky is freed and can no longer overwrite the new map\'s reflections', /sky\.userData\.dispose\(\); sky = null;/.test(g) && /if \(!t \|\| g\.userData\.gone\) return;/.test(f) && /g\.userData\.onPhoto = null; geo\.dispose\(\); mat\.dispose\(\)/.test(f));
  check('a player model that leaves or is rebuilt frees its name tag and bone texture', (g.match(/dropRig\(r0?\)/g) || []).length === 5 && (g.match(/scene\.remove\(r0?\.g\)/g) || []).length === 1 && /r\.tag\.material\.map\.dispose\(\)/.test(g) && /o\.skeleton\.dispose\(\)/.test(g));
  check('a tier without post effects or reflections frees their buffers', /if \(!P\.post\) freePost\(\);/.test(g) && /if \(!P\.env && envRT\) \{ envRT\.dispose\(\); envRT = null;/.test(g));
}

// Set dressing: street furniture stays outdoors, and tall plants fit the room they stand in.
export async function indoors() {
  console.log('set dressing: no awnings, drain pipes or sand drifts inside roofed rooms; plants under a roof are potted to fit');
  const { dressWorld } = await import(new URL('dress.js', new URL('../../kysgo/', import.meta.url)));
  const w = 40, d = 220, mk = (roofs) => { const B = { w, d, wallH: 3.2, flag: new Uint8Array(w * d), h: new Float32Array(w * d), mat: new Uint8Array(w * d), roofs }, faces = [], got = {};
    for (let s0 = 2; s0 + 5 < d; s0 += 6) faces.push({ dirx: 1, dirz: 0, a: 5, s0, s1: s0 + 5, bot: 0, top: 4.2, m: 0 });
    dressWorld({ B, hr: new Float32Array(w * d), mat: B.mat, flag: B.flag, faces, matName: () => 'plaster', ts: () => 1, detail: 1, add: (k) => { got[k] = (got[k] || 0) + 1; } }); return got; };
  const out = mk([]), ins = mk([[6, 0, 12, d, 4.2]]), canvas = (g) => (g.cred || 0) + (g.cblue || 0) + (g.cgreen || 0) + (g.corange || 0);
  check('outdoors the walls still get awnings and roof beams', canvas(out) > 0 && (out.darkwood || 0) > 0, JSON.stringify(out));
  check('the same walls inside a roofed room get neither', canvas(ins) === 0 && !(ins.darkwood > 0), JSON.stringify(ins));
  check('indoors keeps what belongs on an inside wall (lamps, conduit, pilasters)', (ins.metal || 0) > 0 && (ins.trim || 0) > 0 && (ins.metal || 0) < (out.metal || 0), `metal ${ins.metal} of ${out.metal}`);
  { const B = { w, d, wallH: 3.2, flag: new Uint8Array(w * d), h: new Float32Array(w * d), mat: new Uint8Array(w * d), roofs: [[6, 0, 12, d, 4.2]] }, faces = [], got = {};
    for (let s0 = 2; s0 + 5 < d; s0 += 6) faces.push({ dirx: 1, dirz: 0, a: 5, s0, s1: s0 + 5, bot: 0, top: 4.2, m: 0 });
    dressWorld({ B, hr: new Float32Array(w * d), mat: B.mat, flag: B.flag, faces, matName: () => 'plaster', ts: () => 1, detail: 1, keepIndoor: true, add: (k) => { got[k] = (got[k] || 0) + 1; } });
    const wsrc = (await import('node:fs')).readFileSync(new URL('../../kysgo/world.js', import.meta.url), 'utf8');
    check('phone7: keepIndoor dresses a roofed wall as live did (awnings, beams), and world.js asks for it on the club and the ten copied maps only', canvas(got) === canvas(out) && got.darkwood === out.darkwood && /AS_LIVE = new Set\(\['club'\]\)/.test(wsrc) && /keepIndoor: opt\.keepIndoor \?\? \(AS_LIVE\.has\(def\.id\) \|\| COPIED\.has\(def\.id\)\)/.test(wsrc), JSON.stringify(got)); }
  { const { world } = await import('./sim.test.mjs'); const W = world('club'); let log = null, ceil = false; W.group.traverse((o) => { if (o.isMesh && o.name === 'roofs') { if (o.userData.roofs) log = o.userData.roofs; if (o.userData.ceiling) ceil = true; } });
    check('phone7: the club keeps live\'s ceiling: roof tiles from below (no plaster ceiling), one copy of the texture over each roof', !ceil && log && log.length > 0 && log.every((r) => r.uvMax <= 1.01), log && log.map((r) => r.uvMax && r.uvMax.toFixed(2)).join(' ')); }
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const M = await import(new URL('models.js', new URL('../../kysgo/', import.meta.url)));
  const tall = (p) => new THREE.Box3().setFromObject(M.makeProp({ x: 0, z: 0, ...p })).max.y;
  check('a palm in the open is its full height', tall({ type: 'palm' }) > 5 && tall({ type: 'palm', fit: 0 }) > 5, tall({ type: 'palm' }).toFixed(2));
  check('under a 3.6 m ceiling the palm and the tree stand in a pot and end below it', tall({ type: 'palm', fit: 3.6 }) < 3.3 && tall({ type: 'tree', fit: 3.6 }) < 3.3 && tall({ type: 'palm', fit: 3.6 }) > 2.4, tall({ type: 'palm', fit: 3.6 }).toFixed(2) + ' ' + tall({ type: 'tree', fit: 3.6 }).toFixed(2));
  check('a high hall leaves them alone', tall({ type: 'tree', fit: 9 }) > 4.4);
  const src = (await import('node:fs')).readFileSync(new URL('../../kysgo/game.js', import.meta.url), 'utf8');
  { const { world } = await import('./sim.test.mjs'); const W = world('hospital'); let roofs = 0, tiled = 0;
    let log = null; W.group.traverse((o) => { if (o.isMesh && o.name === 'roofs' && o.userData.roofs) log = o.userData.roofs; });   // (the roofs are joined into one mesh a material: world.js keeps what each one was)
    for (const r of log || []) { if (r.w < 8) continue; roofs++; if (r.uvMax >= r.w / 4) tiled++; }
    check('a ceiling repeats its texture at real size instead of stretching one copy over the whole roof', roofs > 0 && tiled === roofs, `${tiled} of ${roofs} roofs`); }
  { const { world } = await import('./sim.test.mjs'); const W = world('wiener_house'); let plain = 0, two = 0;
    let log = null, ceilMesh = false; W.group.traverse((o) => { if (o.isMesh && o.name === 'roofs') { log = o.userData.roofs; if (o.userData.ceiling && o.geometry.attributes.position.count >= 12) ceilMesh = true; } });
    for (const r of log || []) { if (r.w < 8) continue; plain++; if (r.ceil && ceilMesh) two++; }
    check('the house at 14 Mustard Street has a plaster ceiling under its tiled roof (both overlapping roofs, so they match from below)', plain === 2 && two === 2, `${two} of ${plain}`);
    const src = (await import('node:fs')).readFileSync(new URL('../../kysgo/world.js', import.meta.url), 'utf8');
    check('a wall that meets a ceiling gets no capstone ledge (the club keeps live\'s)', /\(AS_LIVE\.has\(def\.id\) \|\| !underCeiling\(dirx, dirz, a, s0, s1, top\)\)\) coping\(/.test(src)); }
  check('both places that put props in a map pass the room above them', (src.match(/fit: roomAbove\(/g) || []).length === 2);
}

// bodies, guns and props under the same light as the ground: the players' sun-shadow map read on them, the sun cut in
// three's own light loop, sky light balanced against the surface shader's
export async function lit() {
  const { readFileSync } = await import('node:fs');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const { LIGHT, litPatch } = await import(new URL('../../kysgo/world.js', import.meta.url)); const G = await import(new URL('../../kysgo/graphics.js', import.meta.url));
  const { MAPS } = await import(new URL('../../kysgo/maps.js', import.meta.url)); const { world } = await import('./sim.test.mjs');
  console.log('lit: players, guns and props are lit like the ground they stand on');
  const lum = (h) => { const c = new THREE.Color(h); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; }; let worst = 0, bad = '', kMin = 9, kMax = 0;
  for (const id of Object.keys(MAPS)) { const W = world(id), B = W.B, hemi = lum(B.amb[0]) * (B.ambI || 1.1) / Math.PI, env = Math.max(0.03, lum(B.sky || 0x88aadd) * 1.4), k = LIGHT.ambK.value;
    const got = k.x * hemi + k.y * env, e = Math.abs(got / (1.45 * hemi) - 1); if (e > worst) { worst = e; bad = id; } kMin = Math.min(kMin, k.y); kMax = Math.max(kMax, k.y);
    if (!(k.y > 0 && k.y <= 1 && k.x >= 0.999 && k.x <= 1.45 && k.z === 1.45)) { check('ambient gains are in range on ' + id, false, [k.x, k.y, k.z].join(' ')); return; } W.dispose(); }
  check('on every map an upward face of a body gets the sky light the ground gets (hemisphere + the reflection map\'s share = 1.45 x hemisphere)', worst < 1e-6, bad + ' off by ' + worst.toExponential(1));
  check('the reflection map never adds more than its own light, and in daylight under a third of it (it added all of it: 1.8 to 2.9 x the ground\'s sky light)', kMax <= 1 && kMin > 0.1 && kMin < 0.34, kMin.toFixed(2) + ' .. ' + kMax.toFixed(2));
  const compile = (mat, kind) => { litPatch(mat, kind); const lib = THREE.ShaderLib[mat.isMeshStandardMaterial ? 'standard' : 'lambert'], sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }; mat.onBeforeCompile(sh); return sh; };
  for (const [name, mat, kind] of [['a soldier (standard)', new THREE.MeshStandardMaterial(), 'dyn'], ['a hat (lambert)', new THREE.MeshLambertMaterial(), 'dyn'], ['a placed crate', new THREE.MeshStandardMaterial(), 'prop']]) {
    const sh = compile(mat, kind), f = sh.fragmentShader;
    check(name + ': reads the players\' shadow map, only where the sun reaches and a map is drawn', /if \(dsInfo\.x > 0\.5 && bakeOn > 0\.5 && litVis > 0\.01\) litVis \*= mix\(dsDyn\.z, 1\.0, dynShadowD\(\)\);/.test(f) && sh.uniforms.dsTex0 === LIGHT.dsTex0 && sh.uniforms.dsMat0 === LIGHT.dsMat0 && sh.uniforms.dsDyn === LIGHT.dsDyn && sh.uniforms.dsSun === LIGHT.sunDir);
    check(name + ': shade and shadows cut the sun inside the light loop (a flash still lights a body in the shade; no sun glint there)', f.includes('getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= litSun;') && !f.includes('#include <lights_fragment_begin>') && !/reflectedLight\.directDiffuse \*= /.test(f));
    check(name + ': sky light is balanced before three adds it up, and the sky in steel dims indoors', f.indexOf('irradiance *= mix(1.0, ambK.') > 0 && f.indexOf('irradiance *= mix(1.0, ambK.') < f.indexOf('#include <lights_fragment_end>') && /reflectedLight\.indirectSpecular \*= litOpen/.test(f) && sh.uniforms.ambK === LIGHT.ambK);
    check(name + ': the bake is looked up ' + (kind === 'prop' ? 'just outside the surface' : 'at its own position'), f.includes(kind === 'prop' ? '(vWP.xz + vWN.xz * 0.3) * shInfo.xy' : '(vWP.xz + vec2(0.0)) * shInfo.xy'));
  }
  const taps = (compile(new THREE.MeshStandardMaterial(), 'dyn').fragmentShader.match(/dsTapD\(dsTex0/g) || []).length;
  const dynF = compile(new THREE.MeshStandardMaterial(), 'dyn').fragmentShader;
  check('the filter follows the tier: one hard tap, a 2-texel box (3x3 texels) or a 4-texel box (5x5) read in loops (3 tap calls in the source)', taps === 3 && /for \(int i = -2; i <= 2; i\+\+\)/.test(dynF) && /for \(int i = -1; i <= 1; i\+\+\)/.test(dynF), String(taps));
  check('the box weights its edge texels by the fraction it covers and divides by its area (16 and 4): a shadow edge fades without steps', /i == -2 \? 1\.0 - f\.x : i == 2 \? f\.x : 1\.0/.test(dynF) && /s \/= 16\.0;/.test(dynF) && /s \/= 4\.0;/.test(dynF));
  const P = G.PROFILES, near = (a, b) => Math.abs(a - b) < 1e-9;
  new G.DynamicShadows(P.ultra.shadows, { lo: P.ultra.shadowLo }); const u = LIGHT.dsDyn.value.clone();
  new G.DynamicShadows(P.high.shadows, { lo: P.high.shadowLo }); const h = LIGHT.dsDyn.value.clone();
  check('on a body the lookup is pushed out two shadow texels plus a margin, and the margins are wider where the light mesh casts', near(u.x, 2 * 28 / 4096 + 0.003) && near(h.x, 2 * 20 / 2048 + 0.012) && near(u.y, 0.015 / 159.5) && near(h.y, 0.06 / 159.5) && u.z === 0.1 && h.z === 0.1 && (new G.DynamicShadows(P.medium.shadows, { lo: true }), LIGHT.dsDyn.value.z) === 0.25, [u.x, h.x, u.y, h.y].map((v) => v.toFixed(5)).join(' '));
  LIGHT.dsInfo.value.x = 0; LIGHT.dsTex0.value = LIGHT.dsTex1.value = null;
  const g = readFileSync(new URL('../../kysgo/game.js', import.meta.url), 'utf8'), m = readFileSync(new URL('../../kysgo/models.js', import.meta.url), 'utf8');
  check('guns other players hold take the map\'s light; the gun in your own hands is drawn with it switched off, in both draw paths', !/realCache\.set\(k, [^\n]*lit: false/.test(m) && /const drawVm = \(\) => \{ const b = LIGHT\.bake\.value; LIGHT\.bake\.value = 0; renderer\.render\(vmScene, vmCam\); LIGHT\.bake\.value = b; \};/.test(g) && (g.match(/drawVm\(\);/g) || []).length === 2 && (g.match(/renderer\.render\(vmScene, vmCam\)/g) || []).length === 1);
  { const w = readFileSync(new URL('../../kysgo/world.js', import.meta.url), 'utf8'); check('a player\'s shadow on the ground is as deep as on a body (one number for both, set per tier)', /if \(vis > 0\.01\) vis \*= mix\(dsDyn\.z, 1\.0, dynShadow\(\)\);/.test(w) && /dsInfo: LIGHT\.dsInfo, dsDyn: LIGHT\.dsDyn[,} ]/.test(w)); }
  check('the shadow pass is told when soldiers cast with the light mesh', /new DynamicShadows\([^\n]*, \{ lo: P\.shadowLo \}\);/.test(g));
  check('where the sun throws a real shadow the round patch under a player shrinks to a contact patch', /r\.blob\.scale\.setScalar\(0\.95 \* k \* \(dsh \? 1 - 0\.42 \* W\.sunAt\(p\.x, gy \+ 0\.3, p\.z\) : 1\)\)/.test(g));
  { // the composite's ambient occlusion measures a tap against this pixel's own plane. The same sums in JS on a flat floor seen from eye level (1.6 m up, 74 degree view, 720 rows): the old raw-depth test against the new one
    const H = 720, tan = Math.tan(74 * Math.PI / 360), lin = (y) => { const dy = (2 * (y + 0.5) / H - 1) * tan; return dy < 0 ? 1.6 / -dy : 400; }, occ = (d, lo, a, b) => (d > lo ? 1 : 0) * (1 - Math.min(1, Math.max(0, (d - a) / (b - a))) ** 2 * (3 - 2 * Math.min(1, Math.max(0, (d - a) / (b - a)))));
    let oldSum = 0, newSum = 0, n = 0;
    for (const y of [40, 120, 200, 280]) { const z = lin(y), w = 1 / z, wd = 1 / lin(y - 1), wu = 1 / lin(y + 1), gw = Math.abs(wu - w) < Math.abs(w - wd) ? wu - w : w - wd, rad = Math.min(40, Math.max(2, 0.45 * H / (2 * tan * z)));
      for (let k = 0; k < 8; k++) { const a = k * 0.7854 + 0.3, r = rad * (0.35 + 0.65 * ((k * 0.618 + 0.3) % 1)), qy = Math.sin(a) * r, zs = lin(y + qy); oldSum += occ(z - zs, 0.04, 0.35, 1.2); newSum += occ(1 / Math.max(w + gw * qy, 0.0025) - zs, 0.04, 0.35, 1.2); n++; } }
    check('ambient occlusion: a flat floor seen at eye level no longer shades itself (the raw-depth test counted over a quarter of its taps as cover)', newSum === 0 && oldSum / n > 0.25, `old ${(oldSum / n).toFixed(2)} of taps, new ${(newSum / n).toFixed(2)}`);
    check('and the composite ships that test: taps measured against the pixel\'s own plane from its one-pixel 1/depth steps', /vec2 gw = vec2\(abs\(wr - w\) < abs\(w - wl\) \? wr - w : w - wl, abs\(wu - w\) < abs\(w - wd\) \? wu - w : w - wd\);/.test(g) && (g.match(/float d = 1\.0 \/ max\(w \+ dot\(gw, q\), 0\.0025\) - lin\(vUv \+ q \/ res\);/g) || []).length === 2 && !/float d = z - lin\(vUv \+ vec2\(cos\(a\), sin\(a\)\) \* r \/ res\)/.test(g)); }
  check('the reflection map shows this map\'s ground below the horizon, not the photo\'s', /if \(y < h \/ 2\) \{ const t = Math\.min\(1, \(h \/ 2 - y\) \/ \(h \/ 30\)\); r \+= \(gc\.r \* gk - r\) \* t;/.test(g));
}
