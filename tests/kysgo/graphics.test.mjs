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
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const M = await import(new URL('models.js', new URL('../../kysgo/', import.meta.url)));
  const tall = (p) => new THREE.Box3().setFromObject(M.makeProp({ x: 0, z: 0, ...p })).max.y;
  check('a palm in the open is its full height', tall({ type: 'palm' }) > 5 && tall({ type: 'palm', fit: 0 }) > 5, tall({ type: 'palm' }).toFixed(2));
  check('under a 3.6 m ceiling the palm and the tree stand in a pot and end below it', tall({ type: 'palm', fit: 3.6 }) < 3.3 && tall({ type: 'tree', fit: 3.6 }) < 3.3 && tall({ type: 'palm', fit: 3.6 }) > 2.4, tall({ type: 'palm', fit: 3.6 }).toFixed(2) + ' ' + tall({ type: 'tree', fit: 3.6 }).toFixed(2));
  check('a high hall leaves them alone', tall({ type: 'tree', fit: 9 }) > 4.4);
  const src = (await import('node:fs')).readFileSync(new URL('../../kysgo/game.js', import.meta.url), 'utf8');
  { const { world } = await import('./sim.test.mjs'); const W = world('hospital'); let roofs = 0, tiled = 0;
    W.group.traverse((o) => { const g = o.geometry; if (!o.isMesh || !g || g.type !== 'BoxGeometry' || Math.abs(g.parameters.height - 0.3) > 1e-6 || g.parameters.width < 8) return; roofs++; let mx = 0; for (let i = 0; i < g.attributes.uv.count; i++) mx = Math.max(mx, g.attributes.uv.getX(i)); if (mx >= g.parameters.width / 4) tiled++; });
    check('a ceiling repeats its texture at real size instead of stretching one copy over the whole roof', roofs > 0 && tiled === roofs, `${tiled} of ${roofs} roofs`); }
  { const { world } = await import('./sim.test.mjs'); const W = world('wiener_house'); let plain = 0, two = 0;
    W.group.traverse((o) => { const g = o.geometry; if (!o.isMesh || !g || g.type !== 'BoxGeometry' || Math.abs(g.parameters.height - 0.3) > 1e-6 || g.parameters.width < 8) return; plain++; if (Array.isArray(o.material) && o.material.length === 2 && g.groups.length === 3 && g.groups[1].count === 6) two++; });
    check('the house at 14 Mustard Street has a plaster ceiling under its tiled roof (both overlapping roofs, so they match from below)', plain === 2 && two === 2, `${two} of ${plain}`);
    const src = (await import('node:fs')).readFileSync(new URL('../../kysgo/world.js', import.meta.url), 'utf8');
    check('a wall that meets a ceiling gets no capstone ledge', /!underCeiling\(dirx, dirz, a, s0, s1, top\)\) coping\(/.test(src)); }
  check('both places that put props in a map pass the room above them', (src.match(/fit: roomAbove\(/g) || []).length === 2);
}
