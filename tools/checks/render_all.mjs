// Draws everything the game can put on screen, through the game's own code, at the lowest tier (Potato) and at Ultra:
// every map in maps.js (whatever modes list it), every look (agents, story characters, story people, the boss) and every
// gun and knife. One small frame each. An item fails on a thrown error, a file that is not there, NaN in a matrix or a
// vertex, a mesh with no triangles, a frame of one colour (or, for a look or a weapon, nothing drawn on the backdrop),
// a texture that never got its picture, or an error from the renderer (shaders). Writes <out>/checks_summary.json and a
// contact sheet per group (checks_maps.png, checks_people.png, checks_guns.png; failed tiles framed red).
// Run from the picture rig's folder (it loads the game through the rig's stand-ins for a page):
//   cd <picture rig folder, the one with glenv.mjs> && KYSGO_ROOT=<game folder> timeout 1800 xvfb-run -a node <repo>/tools/checks/render_all.mjs [out dir]
//   env ONLY=maps,people,guns  TIERS=potato,ultra  PICK=dust,a_t_gamer,ak47 (only these ids)
// Each tier and group runs in its own process (a tier's model quality and the soldier files it loads stay its own); one
// renderer per process, drawn into small frames. Rig limits: WebGL 1, no post effects and no dynamic shadows (the
// drawing is the tier's materials and world options with three's forward lights), skinned bodies posed then frozen on
// the CPU. Not a frame-rate tool, and not a real browser or GPU.
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL, fileURLToPath } from 'node:url'; import { spawnSync } from 'node:child_process'; import { createRequire } from 'node:module';
const SELF = fileURLToPath(import.meta.url), EV = process.env, A = process.argv.slice(2);
const SIZE = { maps: [320, 180], people: [150, 240], guns: [240, 120] };

if (A[0] !== '--child') {   // ---- the parent: one process per tier and group, then the summary and the sheets ----
  const out = path.resolve(A[0] || 'out'), groups = (EV.ONLY || 'maps,people,guns').split(','), tiers = (EV.TIERS || 'potato,ultra').split(',');
  fs.mkdirSync(path.join(out, 'checks_tiles'), { recursive: true });
  const T0 = Date.now(), res = {};
  for (const g of groups) for (const t of tiers) {
    const t1 = Date.now(), r = spawnSync(process.execPath, [SELF, '--child', t, g, out], { cwd: process.cwd(), env: EV, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 1500e3 });
    const f = path.join(out, `checks_${g}_${t}.json`), j = r.status === 0 && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
    if (!j) { console.log(`${g}/${t}: the process failed (${r.status}) ${String(r.stderr || '').slice(-600)} ${String(r.stdout || '').slice(-300)}`); res[g + '/' + t] = { crashed: true, items: [] }; continue; }
    res[g + '/' + t] = j; const bad = j.items.filter((i) => !i.ok);
    console.log(`${g}/${t}: ${j.items.length - bad.length} of ${j.items.length} ok in ${((Date.now() - t1) / 1000).toFixed(0)} s${bad.length ? ' | FAIL ' + bad.map((i) => i.id + ': ' + i.problems.join(', ')).join(' | ') : ''}`.slice(0, 2400));
  }
  const all = Object.values(res).flatMap((r) => r.items), failed = all.filter((i) => !i.ok);
  const summary = { when: new Date().toISOString(), secs: Math.round((Date.now() - T0) / 1000), items: all.length, failed: failed.length, crashed: Object.keys(res).filter((k) => res[k].crashed), groups: Object.fromEntries(Object.entries(res).map(([k, r]) => [k, { items: r.items.length, failed: r.items.filter((i) => !i.ok).length, secs: r.secs }])), failures: failed.map((i) => ({ group: i.group, tier: i.tier, id: i.id, problems: i.problems })), results: all };
  fs.writeFileSync(path.join(out, 'checks_summary.json'), JSON.stringify(summary, null, 1));
  // contact sheets: each item's tiles side by side (one per tier), failed ones framed red with the first problem
  const req = createRequire(path.join(process.cwd(), 'glenv.mjs')), { createCanvas, loadImage } = req('@napi-rs/canvas');
  for (const g of groups) {
    const [tw, th] = SIZE[g], ids = [...new Set(all.filter((i) => i.group === g).map((i) => i.id))], per = tiers.length, cols = Math.max(per, Math.floor(1920 / (tw * per)) * per), rows = Math.ceil(ids.length * per / cols);
    if (!ids.length) continue;
    const c = createCanvas(cols * tw, rows * th), x2 = c.getContext('2d'); x2.fillStyle = '#111'; x2.fillRect(0, 0, c.width, c.height);
    let k = 0;
    for (const id of ids) for (const t of tiers) {
      const it = all.find((i) => i.group === g && i.id === id && i.tier === t), x = (k % cols) * tw, y = Math.floor(k / cols) * th; k++;
      if (it && it.tile && fs.existsSync(it.tile)) { try { x2.drawImage(await loadImage(it.tile), x, y, tw, th); } catch (e) { /* tile unreadable: left dark */ } }
      x2.fillStyle = 'rgba(0,0,0,.62)'; x2.fillRect(x, y, tw, 15); x2.fillStyle = '#fff'; x2.font = '11px sans-serif'; x2.fillText(`${id} · ${t}`, x + 3, y + 11);
      if (!it || !it.ok) { x2.strokeStyle = '#ff2a2a'; x2.lineWidth = 3; x2.strokeRect(x + 1.5, y + 1.5, tw - 3, th - 3); x2.fillStyle = 'rgba(160,0,0,.8)'; x2.fillRect(x, y + th - 15, tw, 15); x2.fillStyle = '#fff'; x2.fillText(it ? (it.problems[0] || 'failed').slice(0, 48) : 'not run', x + 3, y + th - 4); }
    }
    fs.writeFileSync(path.join(out, `checks_${g}.png`), c.toBuffer('image/png'));
  }
  console.log(`${all.length - failed.length} of ${all.length} ok, ${failed.length} failed, ${summary.secs} s; ${path.join(out, 'checks_summary.json')}`);
  process.exit(failed.length || summary.crashed.length ? 1 : 0);
}

// ---- a child: one tier, one group ----
const [, tier, group, out] = A, [TW, TH] = SIZE[group], PICK = EV.PICK ? new Set(EV.PICK.split(',')) : null;
const { THREE, makeRenderer, savePNG, E, ROOT, settle, IMG, freezeSkins } = await import(pathToFileURL(path.join(process.cwd(), 'glenv.mjs')).href);
const G = await import(ROOT + '/graphics.js'), M = await import(ROOT + '/models.js'), GLB = await import(ROOT + '/glb.js'), C = await import(ROOT + '/chars.js'), S = await import(ROOT + '/skins.js'), ST = await import(ROOT + '/story.js'), D = await import(ROOT + '/data.js');
const PP = await import(ROOT + '/people.js'), { MAPS } = await import(ROOT + '/maps.js'), { buildWorld } = await import(ROOT + '/world.js'), { skyDome } = await import(ROOT + '/fx.js'), { BAKE } = await import(ROOT + '/bake_data.js');
const gfx = new G.GraphicsSettingsManager(G.QSTEPS[G.TIERS.indexOf(tier)], { navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', hardwareConcurrency: 16, deviceMemory: 8 } }), P = gfx.p, Q = gfx.q;
// the game's own pieces that live inside game.js (local functions): cut out as text, not copied here
const GJS = fs.readFileSync(ROOT + '/game.js', 'utf8'), cut = (a, b) => { const i = GJS.indexOf(a), j = i < 0 ? -1 : GJS.indexOf(b, i + a.length); if (j < 0) throw new Error('game.js changed: cannot find ' + a.slice(0, 40)); return GJS.slice(i, j + b.length); };
const dressScene = new Function('THREE', 'skyDome', cut('function dressScene(', '\n}\n') + '\nreturn dressScene;')(THREE, skyDome);
const lookFor = new Function('P', 'STORY_LOOKS', 'BOSS_LOOK', 'CHARACTERS', 'AGENT_BY_ID', 'civLook', 'suitLook', cut('function lookFor(info, team, useS) {', '\n    }\n') + '\nreturn lookFor;')(P, ST.STORY_LOOKS, ST.BOSS_LOOK, ST.CHARACTERS, S.AGENT_BY_ID, C.civLook, C.suitLook);
const roomAbove = (Wx, p) => { const y = Wx.H(Math.floor(p.x), Math.floor(p.z)), r = Wx.roofAt ? Wx.roofAt(p.x, p.z) : -99; return r > y + 1 ? r - y : 0; };
// the tier's switches, as game.js sets them (applyTier)
M.setModelQuality(P.hqModels ? 1 : 0.75); GLB.setModelTexTier(tier === 'ultra' && !gfx.mobile); PP.setPeopleTier(tier);
const renderer = makeRenderer(TW, TH); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
// what went wrong while an item was built and drawn: files not found (fetch, pictures), renderer errors, warnings
const miss = [], warns = [], realFetch = globalThis.fetch, cw = console.warn;
globalThis.fetch = async (u, o) => { const r = await realFetch(u, o); if (!r.ok) miss.push(String(u).split('?')[0]); return r; };
console.warn = (...a) => { warns.push(a.map(String).join(' ').slice(0, 300)); };
const BAD_WARN = /no image data|shader error|program info|webglprogram|could not|failed|not found|404|undefined/i;
const texOK = (t) => !!t && (t.isRenderTargetTexture || t.isCubeTexture && t.image && t.image.length || (t.image && ((t.image.width > 0 && t.image.height > 0) || (t.image.data && t.image.data.length))));
function inspect(root) {
  const r = { tris: 0, meshes: 0, empty: [], nan: [], tex: [] }, seen = new Set();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o.matrixWorld.elements.some((v) => !Number.isFinite(v))) r.nan.push(o.name || o.type);
    if (!o.isMesh || !o.visible) return; let v = o; while (v) { if (!v.visible) return; v = v.parent; }
    const g = o.geometry, pos = g && g.attributes.position; r.meshes++;
    const n = !pos ? 0 : Math.min(g.index ? g.index.count : pos.count, g.drawRange.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    if (!(n >= 1)) { if (!(o.isInstancedMesh && pos && pos.count)) r.empty.push(o.name || o.type); return; }
    r.tris += n; if (!g.boundingSphere) g.computeBoundingSphere(); if (!Number.isFinite(g.boundingSphere.radius)) r.nan.push((o.name || o.type) + ' vertices');
    for (const m of [].concat(o.material)) { if (!m || seen.has(m)) continue; seen.add(m);
      const ts = Object.entries(m).filter(([, t]) => t && t.isTexture).concat(Object.entries(m.uniforms || {}).filter(([, u]) => u && u.value && u.value.isTexture).map(([k, u]) => [k, u.value]));
      for (const [k, t] of ts) if (!texOK(t)) r.tex.push(`${o.name || m.type}.${k}${t.image && t.image.src ? ' ' + String(t.image.src).split('/').pop() : ''}`); }
  });
  return r;
}
// the frame: one colour, or (on the plain backdrop of a look or a weapon) almost nothing drawn
const px = new Uint8Array(TW * TH * 4);
function frameStats(bg) {
  const gl = renderer._gl; gl.readPixels(0, 0, TW, TH, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const lo = [255, 255, 255], hi = [0, 0, 0]; let cover = 0; const b = bg ? [bg.r * 255, bg.g * 255, bg.b * 255] : null;
  for (let i = 0; i < px.length; i += 4) { for (let c = 0; c < 3; c++) { const v = px[i + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } if (b && (Math.abs(px[i] - b[0]) > 10 || Math.abs(px[i + 1] - b[1]) > 10 || Math.abs(px[i + 2] - b[2]) > 10)) cover++; }
  return { range: Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), cover: cover / (TW * TH) };
}
const items = [], T0 = Date.now(), tilePath = (id) => path.join(out, 'checks_tiles', `${group}_${tier}_${id.replace(/[^a-z0-9_]+/gi, '_')}.png`);
// one item: build, wait for its files, draw, look
async function item(id, build, opts = {}) {
  if (PICK && !PICK.has(id)) return;
  const t0 = Date.now(), m0 = miss.length, i0 = IMG.miss.length, w0 = warns.length, e0 = renderer._errs.length, problems = []; let ctx = null, st = null, ins = null;
  try {
    ctx = await build();
    await settle(opts.wait ?? 700);
    if (ctx.ready) for (let k = 0; k < 40 && !ctx.ready(); k++) await settle(100);
    if (ctx.before) await ctx.before();
    ins = inspect(ctx.scene);
    renderer.setClearColor(ctx.bg || 0x000000, 1); renderer.clear(); renderer.render(ctx.scene, ctx.cam);
    st = frameStats(ctx.bg ? new THREE.Color(ctx.bg) : null); savePNG(renderer, tilePath(id));
  } catch (e) { problems.push('threw: ' + String(e && e.stack || e).split('\n').slice(0, 2).join(' ').slice(0, 220)); }
  const fm = [...new Set(miss.slice(m0).concat(IMG.miss.slice(i0)))], ew = renderer._errs.slice(e0), bw = warns.slice(w0).filter((w) => BAD_WARN.test(w));
  if (fm.length) problems.push('missing file: ' + fm.slice(0, 4).join(' '));
  if (ins) { if (ins.nan.length) problems.push('NaN: ' + [...new Set(ins.nan)].slice(0, 3).join(' ')); if (ins.empty.length) problems.push('no triangles: ' + [...new Set(ins.empty)].slice(0, 3).join(' ')); if (!ins.tris) problems.push('nothing to draw'); if (ins.tex.length) problems.push('texture not loaded: ' + [...new Set(ins.tex)].slice(0, 3).join(' ')); }
  if (st) { if (st.range <= 3) problems.push('frame is one colour'); else if (ctx.bg != null && st.cover < (opts.cover ?? 0.004)) problems.push(`nothing drawn (${(st.cover * 100).toFixed(2)}% of the frame)`); }
  if (ew.length) problems.push('renderer error: ' + ew[0].slice(0, 160));
  if (bw.length) problems.push('warning: ' + bw[0].slice(0, 160));
  items.push({ group, tier, id, ok: !problems.length, problems, tris: ins ? Math.round(ins.tris) : 0, meshes: ins ? ins.meshes : 0, calls: renderer.info.render.calls, range: st ? st.range : null, cover: st && ctx.bg != null ? +st.cover.toFixed(4) : null, ms: Date.now() - t0, tile: st ? tilePath(id) : null, ...(ctx && ctx.info ? ctx.info : {}) });
  try { if (ctx && ctx.dispose) ctx.dispose(); } catch (e) { /* freed with the process */ }
  console.log(`${id}: ${problems.length ? 'FAIL ' + problems.join('; ') : 'ok'} (${Date.now() - t0} ms)`.slice(0, 400));
}
const free = (root) => root.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); });
const studio = (bg) => { const sc = new THREE.Scene(); sc.background = new THREE.Color(bg); sc.add(new THREE.HemisphereLight(0xe6edff, 0x58524a, 1.15)); const sun = new THREE.DirectionalLight(0xfff0dc, 2.6); sun.position.set(2.5, 4, 4.5); sc.add(sun); const fill = new THREE.DirectionalLight(0xbcd0ff, 0.7); fill.position.set(-4, 2, -3); sc.add(fill); return sc; };
const deriv = (sc) => sc.traverse((o) => { for (const m of o.material ? [].concat(o.material) : []) if (m.isShaderMaterial || m.onBeforeCompile) { m.extensions = m.extensions || {}; m.extensions.derivatives = true; } });   // (WebGL 1: the derivative functions are an extension)
const boxOf = (root) => { const b = new THREE.Box3(); root.updateMatrixWorld(true); root.traverse((o) => { if (!o.isMesh || !o.visible) return; let v = o; while (v) { if (!v.visible) return; v = v.parent; } if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); }); return b; };

if (group === 'maps') {
  for (const id of Object.keys(MAPS)) await item(id, async () => {
    const scene = new THREE.Scene(), W = buildWorld(E, MAPS[id], scene, Q, { ...gfx.worldOpts(), dynShadows: 0, prebaked: BAKE[id] }), B = W.B;   // game.js buildMap
    dressScene(scene, B, false, P.clouds, Q >= 1 ? 2048 : 1024);
    for (const p of B.props || []) W.group.add(M.makeProp({ ...p, y: W.H(Math.floor(p.x), Math.floor(p.z)), fit: roomAbove(W, p) }));
    if (W.placements && W.placements.length) { W.models = GLB.placeModels(W.placements, { hq: P.hqModels && P.props.hq && !gfx.mobile, far: P.props.near, max: P.props.max }); W.group.add(W.models); }
    if (W.useLight) W.useLight();
    // the camera: at a spawn, eye height (game.js: 74 degrees vertical), looking the way with the longest clear view
    let best = null; for (const sp of [B.spawns.T[0], B.spawns.CT[0]].filter(Boolean)) { const y = W.groundAt(sp[0], sp[1], 60) + 1.6;
      for (let a = 0; a < 16; a++) { const yaw = (sp[2] || 0) + a * Math.PI / 8; let d = 0; for (let s = 2; s <= 70; s += 2) { const x = sp[0] - Math.sin(yaw) * s, z = sp[1] - Math.cos(yaw) * s; if (!W.los({ x: sp[0], y, z: sp[1] }, { x, y, z })) break; d = s; } if (!best || d > best.d) best = { x: sp[0], y, z: sp[1], yaw, d }; } }
    const cam = new THREE.PerspectiveCamera(74, TW / TH, 0.05, 600); cam.rotation.order = 'YXZ'; cam.position.set(best.x, best.y, best.z); cam.rotation.set(-0.05, best.yaw, 0); cam.updateMatrixWorld(true);
    return { scene, cam, before: async () => { deriv(scene); if (W.sortChunks) W.sortChunks(cam); }, info: { chunks: W.chunks.length, props: (B.props || []).length, placed: (W.placements || []).length },
      dispose: () => { free(scene); if (W.dispose) W.dispose(); } };
  }, { wait: 1600 });
}

if (group === 'people') {
  if (P.chars) C.loadChars(P.hqModels ? true : undefined);
  { let g0 = 0; while (P.chars && !C.charsReady() && g0++ < 150) await settle(100); let v0 = -1, s0 = 0, g1 = 0; while (s0 < 12 && g1++ < 200) { await settle(150); const v = C.soldierModelsV(); if (v === v0) s0++; else { s0 = 0; v0 = v; } } }   // until the model files stop arriving
  const pp = P.people || null, useS = C.charsReady();   // game.js peo(): the person's level near the camera (a desktop)
  const list = [...S.AGENTS.map((a) => [a.id, { team: a.team, agent: { [a.team]: a.id } }, a.team]), ...Object.keys(ST.CHARACTERS).map((k) => ['story_' + k, { team: 'CT', char: k }, 'CT']), ...Object.keys(ST.STORY_LOOKS).map((k) => ['look_' + k, { team: 'T', look: k }, 'T']), ['boss', { team: 'T', boss: 'ballin' }, 'T']];
  const BG = 0x3a3f47;
  for (const [id, info, team] of list) await item(id, async () => {
    // game.js rigFor: the look, the person on tiers that have people (else the built body), the soldier or the simple rig
    let look = lookFor(info, team, useS); const pn = pp && look.person ? look.person.n || look.person : null;
    if (look.person && !pn) look = { ...look, person: undefined };
    else if (pn) { const ok = await PP.loadPerson(pn, pp.near); if (!ok) throw new Error('person ' + pn + ' did not load'); look = { ...look, lod: pp.near }; }
    const scene = studio(BG), r = useS ? C.makeSoldier(look, team, P.hqModels) : M.makePlayer(look, team), rs = info.scale || (info.boss ? ST.BOSS.model.scale : 1); if (rs !== 1) r.g.scale.setScalar(rs);
    r.g.rotation.y = Math.PI * 0.86; scene.add(r.g); M.setTpGun(r, 'ak47', null);
    const pose = () => { for (let k = 0; k < 50; k++) { scene.updateMatrixWorld(true); M.setTpGun(r, 'ak47', null); if (r.soldier) C.poseSoldier(r, { dt: 1 / 60, yaw: r.g.rotation.y, rest: 0, air: false }); else if (M.posePlayer) M.posePlayer(r, { dt: 1 / 60 }); } };
    pose();
    return { scene, bg: BG, cam: null, info: { person: pn || null, soldier: !!r.soldier }, async before() {
      pose(); scene.updateMatrixWorld(true); freezeSkins(r.g); deriv(scene);
      const b = boxOf(r.g), c = b.getCenter(new THREE.Vector3()), h = Math.max(0.5, b.max.y - b.min.y), cam = new THREE.PerspectiveCamera(30, TW / TH, 0.05, 80), d = h * 1.12 / (2 * Math.tan(15 * Math.PI / 180));
      cam.position.set(c.x, c.y + h * 0.02, c.z + d); cam.lookAt(c.x, c.y, c.z); cam.updateMatrixWorld(true); this.cam = cam; },
      dispose: () => { scene.remove(r.g); r.g.traverse((o) => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose(); }); } };
  }, { wait: 900, cover: 0.03 });
}

if (group === 'guns') {
  // each weapon drawn as it lies on the floor (the model a soldier holds); the first-person one, arms and all, is built
  // beside it out of view and checked the same way (it would be mostly sleeve in a frame this size)
  const BG = 0x2a2d33, list = [...D.WEAPONS.map((w) => [w.id, (h) => (w.id === 'knife' ? M.makeKnife(null, null, undefined, undefined, h) : M.makeGun(w.id, null, '#3c4e66', '#2a2a2a', h))]), ...S.KNIVES.map((k) => [k.id, (h) => M.makeKnife(k.id, null, undefined, undefined, h)])];
  for (const [id, mk] of list) await item(id, async () => {
    const scene = studio(BG), g = mk(false), fp = mk(true), piv = new THREE.Group(); piv.add(g); scene.add(piv); fp.position.set(0, -50, 0); scene.add(fp);
    return { scene, bg: BG, cam: null, ready: () => M.realReady(id), async before() {   // framed side on
      deriv(scene); const b = boxOf(g), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()); g.position.sub(c); piv.rotation.y = Math.PI / 2 + 0.3; piv.rotation.x = 0.1;
      const L = Math.max(s.x, s.y * 1.9, s.z, 0.05), cam = new THREE.PerspectiveCamera(26, TW / TH, 0.005, 50); cam.position.set(0, L * 0.06, L * 2.0); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true); this.cam = cam; },
      dispose: () => free(scene) };
  }, { wait: 300, cover: 0.01 });
}

renderer._restore(); console.warn = cw;
fs.writeFileSync(path.join(out, `checks_${group}_${tier}.json`), JSON.stringify({ group, tier, secs: Math.round((Date.now() - T0) / 1000), items }));
process.exit(0);
