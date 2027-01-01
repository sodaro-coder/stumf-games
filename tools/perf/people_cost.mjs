// usage (from the picture rig's folder, the one with lit_env.mjs): KYSGO_ROOT=<kysgo dir> xvfb-run -a node <repo>/tools/perf/people_cost.mjs <map> <tier> <out prefix> [nopic]
//   env: ROUND (who:gun@ahead,right,turn,pose;...) FORCE=0..3 (one level for all) SPOT=near|far PITCH LIST=1 NOCULL=1 FARX
// worker xcut: what the people cost in one frame of a real round, counted pass by pass from the game's own draw list.
// Ten players stand where they would mid-round (two teammates just ahead, one behind, enemies at 14-40 m, three out of
// view to the sides and behind); the camera looks from two spots: NEAR (among them) and FAR (from the other end).
// Each person takes the level of detail the game would give it: chars.js peopleFrame when the checkout has it, else the
// old rule (game.js: near level within people.at metres, far level beyond). Shadow pass and scene pass are counted
// separately, each with and without the people (the difference is what they cost). Software rig: draw calls and
// triangles are the game's own list; nothing here is a GPU time.
// One 1280x720 frame of a real map drawn the way game.js draws it at that tier: player sun-shadow pass (graphics.js
// DynamicShadows), HDR target, quarter-size bloom, the composite (SSAO, SSR, ACES, grade, FXAA as the tier defines them).
// The game's own code is used throughout: world, sky, lights, environment map, soldiers, guns; the composite, bloom, target
// and environment code are cut out of game.js as text at run time (they live inside its start function), not copied here.
// Rig-only (see lit_env.mjs): depth textures are colour targets holding packed depth, half float is stored as float,
// no MSAA, skinned bodies are posed then frozen on the CPU, no first-person gun layer, no HUD, no particles.
// env:  CAST="who:gun@x,z,yaw[,pose];..."   who = agent id (skins.js) | look:<STORY_LOOKS name> | story:<CHARACTERS name>; x,z,yaw absolute,
//         or @+f,r,turn = f metres ahead of the camera, r to its right, turned `turn` radians away from facing the camera; pose idle|aim|run|crouch
//       DEBUG=1 also writes <out>_shadow.png (the sun shadow map), _depth.png (scene depth), _hdr.png (before the composite), _bloom.png
//       PROBE="x,y;x,y" prints the HDR target's values at those picture pixels
//       ENVMAP=0 no reflection map, ENVMAP=painted the painted one only (no photo HDR)
//       SPHERES=1|ground four test balls ahead of the camera (matte white, grey, rough metal, chrome)
//       NODEF=SSAO,SSR,BLOOM,GRADE,FXAA,ULTRA_HQ leaves effects out of the composite (to see what each one does)
//       POST=0 no composite (as Performance tiers);  SHADOWS=0;  FOV=73.74;  W=1280 H=720;  NOBLOB=1;  LODM=<metres> force the soldiers' distance
import fs from 'node:fs';
import path from 'node:path'; import { pathToFileURL } from 'node:url';
const { THREE, makeLitRenderer, savePNG, E, ROOT, settle, IMG, LIT, PATCHED, targetPNG, unpackDepth } = await import(pathToFileURL(path.join(process.cwd(), 'lit_env.mjs')).href);   // (run from the picture rig's folder)
const [, , id = 'barracks', tier = 'xbox', pre = 'out/people_cost', nopic] = process.argv, EV = process.env;
const WD = +(EV.W || 1280), HT = +(EV.H || 720), T0 = Date.now(), log = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1) + 's', ...a);
const { MAPS } = await import(ROOT + '/maps.js'); const { buildWorld, LIGHT } = await import(ROOT + '/world.js'); const { skyDome } = await import(ROOT + '/fx.js'); const { BAKE } = await import(ROOT + '/bake_data.js');
const G = await import(ROOT + '/graphics.js'); const M = await import(ROOT + '/models.js'); const GLB = await import(ROOT + '/glb.js'); const C = await import(ROOT + '/chars.js'); const S = await import(ROOT + '/skins.js'); const ST = await import(ROOT + '/story.js');
let PP = null; try { PP = await import(ROOT + '/people.js'); } catch (e) { /* a checkout from before the people */ }

if (!MAPS[id]) throw new Error('no map ' + id); if (!G.PROFILE_IDS.includes(tier)) throw new Error('tier: ' + G.PROFILE_IDS.join('|'));
const gfx = new G.GraphicsSettingsManager(G.codeOf(tier), { navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', hardwareConcurrency: 16, deviceMemory: 8 } });
const renderer = makeLitRenderer(WD, HT); gfx.probe(renderer); if (PP && PP.setPeopleRenderer) PP.setPeopleRenderer(renderer);   // (the game does this as it starts)
if (PP && PP.setPeopleTier) PP.setPeopleTier(tier);   // game.js applyTier: the people's shading and texture sizes for this tier
gfx.floatRT = true; gfx.maxSamples = 0;   // RIG: float targets exist here through lit_env (probe() says no on WebGL 1); no MSAA
const P = gfx.p, Q = gfx.q;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08; renderer.autoClear = false;   // as game.js
// ---- pieces of game.js, cut out as text (they are local to its start function) ----
const GJS = fs.readFileSync(ROOT + '/game.js', 'utf8');
const cut = (a, b, incl = false) => { const i = GJS.indexOf(a); if (i < 0) throw new Error('game.js changed: cannot find ' + a.slice(0, 50)); const j = GJS.indexOf(b, i + a.length); if (j < 0) throw new Error('game.js changed: cannot find ' + b.slice(0, 50)); return GJS.slice(i, j + (incl ? b.length : 0)); };
const dressScene = new Function('THREE', 'skyDome', cut('function dressScene(', '\n}\n', true) + '\nreturn dressScene;')(THREE, skyDome);
const { post, postTarget } = new Function('THREE', 'gfx', 'renderer', cut('    const post = { rt: null, w: 0, h: 0 };', '    // the HDR pass needs float render targets') + cut('    const _dbs = new THREE.Vector2(), _cc = new THREE.Color();', '    const freePost') + '\nreturn { post, postTarget };')(THREE, gfx, renderer);
const { blobGeo, blobMat } = new Function('THREE', 'document', cut('    const blobGeo = new THREE.PlaneGeometry(1, 1), blobMat', '\n') + '\nreturn { blobGeo, blobMat };')(THREE, document);
const blobStep = new Function('r', 'p', 'W', 'dsh', cut('if (r.blob) { r.blob.visible = r.g.visible;', '\n'));   // the game's own line for the patch under a player
if (EV.NODEF) { for (const k of EV.NODEF.split(',')) delete post.mat.defines[k]; post.mat.needsUpdate = true; }   // diagnosis only: the composite without one of the tier's effects
const scene = new THREE.Scene(), vmScene = new THREE.Scene(); let W = null, sky = null;
const env = new Function('THREE', 'renderer', 'scene', 'vmScene', 'S', 'fetch', 'let envRT = null, envHdrOf = null; with (S) { ' + cut('    const envCache = new Map();', '    // a player model leaving the scene') + '\nreturn { setEnv, setEnvHDR, has: () => !!envRT, hdr: () => !!envHdrOf }; }')(THREE, renderer, scene, vmScene, { get W() { return W; }, get P() { return P; }, get sky() { return sky; }, lc: null }, fetch);
// ---- tier switches (game.js applyTier) ----
M.setModelQuality(P.hqModels ? 1 : 0.75, P.gunFar); GLB.setModelTexTier(tier === 'ultra' && !gfx.mobile);
if (P.chars) C.loadChars(P.hqModels ? true : undefined);
// the sun shadow map: the game's DynamicShadows, its depth textures swapped for colour targets that hold packed depth (RIG)
class RigShadows extends G.DynamicShadows {
  constructor(cfg, opt) { super(cfg, opt); this.rts = this.rts.map((rt, i) => { if (rt.depthTexture) rt.depthTexture.dispose(); rt.dispose(); const c = new THREE.WebGLRenderTarget(rt.width, rt.height, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); LIGHT['dsTex' + i].value = c.texture; return c; }); }
  update(r, sc, eye, sun) { const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(); r.setClearColor(0xffffff, 1); LIT.depth = 1; try { super.update(r, sc, eye, sun); } finally { LIT.depth = 0; r.setClearColor(cc, ca); } }
}
const dsh = P.shadows && EV.SHADOWS !== '0' ? new RigShadows(P.shadows, { lo: P.shadowLo }) : null;
// ---- the map (game.js buildMap) ----
W = buildWorld(E, MAPS[id], scene, Q, { ...gfx.worldOpts(), dynShadows: dsh ? P.shadows.cascades.length : 0, prebaked: BAKE[id] }); const B = W.B;
const lit = dressScene(scene, B, false, P.clouds, Q >= 1 ? 2048 : 1024); sky = lit.sky; const sunDir = lit.dir;
sky.userData.onPhoto = () => { if (env.has()) env.setEnv(B); };
if (P.env && EV.ENVMAP !== '0') { env.setEnv(B); if (EV.ENVMAP !== 'painted') env.setEnvHDR(B); }
const roomAbove = (Wx, p) => { const y = Wx.H(Math.floor(p.x), Math.floor(p.z)), r = Wx.roofAt ? Wx.roofAt(p.x, p.z) : -99; return r > y + 1 ? r - y : 0; };
for (const p of B.props) { try { const m = M.makeProp({ ...p, y: W.H(Math.floor(p.x), Math.floor(p.z)), fit: roomAbove(W, p) }); W.group.add(m); } catch (e) { log('prop failed', p.type, String(e).slice(0, 120)); } }
if (W.placements && W.placements.length) { W.models = GLB.placeModels(W.placements, { hq: P.hqModels && P.props.hq && !gfx.mobile, far: P.props.near, max: P.props.max }); W.group.add(W.models); }
log('map', id, 'tier', gfx.tier, 'post', gfx.postOn, JSON.stringify(gfx.postDefines()), 'shadows', dsh ? JSON.stringify(P.shadows) : 'off');
const cam = new THREE.PerspectiveCamera(+(EV.FOV || 73.74), WD / HT, 0.05, 400); cam.rotation.order = 'YXZ'; scene.add(cam);
const placeCam = (x, z, yaw, pitch = EV.PITCH ? +EV.PITCH : -0.04) => { cam.position.set(x, W.groundAt(x, z, 2) + 1.6, z); cam.rotation.set(pitch, yaw, 0); cam.updateMatrixWorld(true); };
const pick = (who) => { const a = S.AGENT_BY_ID[who]; return a ? { team: a.team, look: a.look } : null; };
// the round: camera NEAR at (10, 26) facing +x (yaw -pi/2: forward = (-sin, -cos)); positions are metres ahead (f) and to the right (r) of it
const NEAR = [10, 26, -Math.PI / 2], FAR = [EV.FARX ? +EV.FARX : 54, 26.5, Math.PI / 2];
const ROUND = (EV.ROUND || 'a_t_gamer:ak47@2.6,-0.9,0.4,aim;a_t_default:m4a4@4.6,1.3,-0.3,idle;a_t_default:ak47@-3,0.5,0,run;a_ct_default:m4a4@14,-3,0,aim;a_ct_swat:awp@22,4,0.3,idle;a_ct_karen:mp9@30,-2,0,run;a_ct_default:famas@40,1,0,aim;a_ct_chef:m4a1s@2,-12,1.2,run;a_t_grandma:deagle@-15,2,0,idle;a_ct_default:ump45@8,15,-1,crouch')
  .split(';').map((s) => { const [wg, at] = s.split('@'), [who, gun] = wg.split(':'), [f, r, turn, pose] = at.split(','); const yw = NEAR[2], fx = -Math.sin(yw), fz = -Math.cos(yw), rx = Math.cos(yw), rz = -Math.sin(yw);
    return { who, gun, x: NEAR[0] + fx * +f + rx * +r, z: NEAR[1] + fz * +f + rz * +r, yaw: Math.atan2(-(NEAR[0] - (NEAR[0] + fx * +f + rx * +r)), -(NEAR[1] - (NEAR[1] + fz * +f + rz * +r))) + +turn, pose }; });
if (P.chars) { let g0 = 0; while (!C.charsReady() && g0++ < 150) await settle(100); let v0 = -1, st = 0; while (st < 15) { await settle(150); const v = C.soldierModelsV(); if (v === v0) st++; else { st = 0; v0 = v; } } }
const pp = P.people, names = ROUND.map((c) => { const a = pick(c.who), pn = a && a.look.person; return pn && (pn.n || pn); }).filter(Boolean);
if (PP && pp) for (const l of new Set([pp.near, pp.far])) await PP.loadPeople(names, l);   // (the levels the game asks for on this tier: its near and far ones)
const rigs = [];
for (const c of ROUND) { const a = pick(c.who); const pn = a.look.person ? a.look.person.n || a.look.person : null; const look = pp && pn ? { ...a.look, lod: pp.far } : a.look;
  const r = C.makeSoldier(look, a.team, P.hqModels); r.pn = pn; G.markCaster(r.g);
  r.blob = new THREE.Mesh(blobGeo, blobMat); r.blob.rotation.x = -Math.PI / 2; r.blob.renderOrder = 1; scene.add(r.blob);
  r.t = 0; r.p = { x: c.x, y: W.groundAt(c.x, c.z, 2), z: c.z, yaw: c.yaw, wid: c.gun, pose: c.pose }; scene.add(r.g); rigs.push(r); }
const pose = (dt) => { for (const r of rigs) { const p = r.p; r.g.position.set(p.x, p.y, p.z); r.g.rotation.order = 'YXZ'; r.g.rotation.y = p.yaw; r.g.rotation.x = 0; M.setTpGun(r, p.wid || 'knife', null); r.t += dt;
  const dCam = Math.hypot(p.x - cam.position.x, p.z - cam.position.z), run = p.pose === 'run';
  const po = { dt, vx: run ? -Math.sin(p.yaw) * 4.6 : 0, vz: run ? -Math.cos(p.yaw) * 4.6 : 0, vy: 0, yaw: p.yaw, crouch: p.pose === 'crouch' ? 1 : 0, pitch: 0, dead: 0, emote: null, lean: 0, prone: 0, plant: 0, defuse: 0, near: dCam < 14, air: false };
  if (p.pose === 'aim') po.aim = 1; C.poseSoldier(r, po); if (r.model) C.soldierLOD(r, dCam, P.charLod, P.charFar); blobStep(r, p, W, dsh); const gf = r.tpGun && r.tpGun.children[0]; if (gf && gf.userData.flash) gf.userData.flash.visible = false; } };
// the level each person takes from where the camera is: the game's own per-frame code where it exists
const levels = () => { scene.updateMatrixWorld(true);
  if (EV.FORCE) { for (const r of rigs) if (r.person && r.personLod !== +EV.FORCE && C.personLevel(r, +EV.FORCE)) G.markCaster(r.g); return 'forced ' + EV.FORCE; }
  if (C.peopleFrame) { C.peopleFrame(rigs.map((r) => ({ r })), cam, pp, { pxH: 1080 }); for (const r of rigs) if (r.pChanged) { r.pChanged = false; G.markCaster(r.g); } return 'peopleFrame'; }
  for (const r of rigs) if (r.person && pp) { const d = Math.hypot(r.p.x - cam.position.x, r.p.z - cam.position.z); if (C.personLevel(r, d > pp.at ? pp.far : pp.near)) G.markCaster(r.g); } return 'old rule'; };
const _v = new THREE.Vector3();
function freeze(m, layers) { m.skeleton.update(); const src = m.geometry, geo = src.clone(), pos = geo.attributes.position; geo.deleteAttribute('skinIndex'); geo.deleteAttribute('skinWeight'); geo.setAttribute('restP', src.attributes.position.clone()); if (src.attributes.normal) geo.setAttribute('restN', src.attributes.normal.clone());
  const si = src.attributes.skinIndex, sw = src.attributes.skinWeight, nrm = geo.attributes.normal, bones = m.skeleton.bones, inv = m.skeleton.boneInverses, MM = new THREE.Matrix4(), BB = new THREE.Matrix4(), acc = new Float64Array(16), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { m.getVertexPosition(i, _v); pos.setXYZ(i, _v.x, _v.y, _v.z);
    if (nrm && si && sw) { acc.fill(0); for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (!w) continue; BB.multiplyMatrices(bones[si.getComponent(i, k)].matrixWorld, inv[si.getComponent(i, k)]); for (let e = 0; e < 16; e++) acc[e] += BB.elements[e] * w; }
      MM.fromArray(acc); MM.premultiply(m.bindMatrixInverse).multiply(m.bindMatrix); n.fromBufferAttribute(nrm, i).transformDirection(MM); nrm.setXYZ(i, n.x, n.y, n.z); } }
  pos.needsUpdate = true; if (nrm) nrm.needsUpdate = true; else geo.computeVertexNormals(); geo.computeBoundingSphere();
  const f = new THREE.Mesh(geo, m.material); f.frustumCulled = m.frustumCulled; if (m.boundingSphere) f.boundingSphere = m.boundingSphere; f.renderOrder = m.renderOrder; f.layers.mask = layers; f.name = m.name; m.parent.add(f); f.position.copy(m.position); f.quaternion.copy(m.quaternion); f.scale.copy(m.scale); return f; }
let frozenList = [];
const refreeze = () => { for (const f of frozenList) { f.parent.remove(f); f.geometry.dispose(); } frozenList = []; for (const r of rigs) r.g.traverse((o) => { if (o.isSkinnedMesh) o.visible = o.userData.wasVis ?? o.visible; });
  scene.updateMatrixWorld(true);
  for (const r of rigs) { const list = []; r.g.traverse((o) => { if (o.isSkinnedMesh && o.visible) list.push(o); });
    for (const m of list) { let mask = m.layers.mask; m.userData.wasVis = true;
      if (dsh && P.shadowLo && m === r.body && r.model && r.geoLo) { const g0 = m.geometry; m.geometry = r.geoSh || r.geoLo; frozenList.push(freeze(m, 1 << G.CASTER_LAYER)); m.geometry = g0; mask &= ~(1 << G.CASTER_LAYER); }
      frozenList.push(freeze(m, mask)); m.visible = false; } }
  scene.traverse((o) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) { m.extensions = m.extensions || {}; m.extensions.derivatives = true; m.extensions.shaderTextureLOD = true; } }); scene.updateMatrixWorld(true); };
renderer.info.autoReset = false;
const count = (fn) => { renderer.info.reset(); fn(); return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; };
const hdr = new THREE.WebGLRenderTarget(WD, HT, { type: THREE.FloatType });
const passes = () => { const sh = dsh ? count(() => dsh.update(renderer, scene, cam, LIGHT.sunDir.value)) : { calls: 0, tris: 0 }; const sc = count(() => { renderer.setRenderTarget(hdr); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null); }); return { sh, sc }; };
const RES = {}; let P0 = 0;
{ placeCam(NEAR[0], NEAR[1], NEAR[2]); rigs.forEach((r) => { r.g.visible = false; r.blob.visible = false; }); scene.traverse((o) => { const ms = o.material ? [].concat(o.material) : []; for (const m of ms) { m.extensions = m.extensions || {}; m.extensions.derivatives = true; m.extensions.shaderTextureLOD = true; } }); passes(); placeCam(FAR[0], FAR[1], FAR[2]); passes(); P0 = renderer.info.programs.length; rigs.forEach((r) => { r.g.visible = true; r.blob.visible = true; }); }
for (const [spot, at] of (EV.SPOT === 'near' ? [['near', NEAR]] : EV.SPOT === 'far' ? [['far', FAR]] : [['near', NEAR], ['far', FAR]])) {
  placeCam(at[0], at[1], at[2]);
  for (let k = 0; k < 3; k++) { scene.updateMatrixWorld(true); pose(1 / 60); levels(); }
  pose(1 / 60); await settle(1500); for (let k = 0; k < 60; k++) { scene.updateMatrixWorld(true); pose(1 / 60); levels(); } await settle(300); for (let k = 0; k < 45; k++) { scene.updateMatrixWorld(true); pose(1 / 60); levels(); } const rule = levels();
  refreeze(); if (W.sortChunks) W.sortChunks(cam); if (W.models) W.models.userData.update(cam.position.x, cam.position.z); if (sky) sky.position.set(cam.position.x, 0, cam.position.z);
  passes();   // (first draw compiles)
  const withP = passes();
  const hideBody = (h) => { for (const r of rigs) { r.g.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && /^person_|^body|^human/.test(o.name)) { if (h) { o.userData.xv = o.visible; o.visible = false; } else o.visible = o.userData.xv; } }); for (const k of ['head', 'chest']) if (r[k]) { if (h) { r[k].userData.xv = r[k].visible; r[k].visible = false; } else r[k].visible = r[k].userData.xv; } } };
  hideBody(true); const noBody = passes(); hideBody(false);
  const gv = rigs.map((r) => r.tpGun && r.tpGun.visible); rigs.forEach((r) => { if (r.tpGun) r.tpGun.visible = false; }); const noGun = passes(); rigs.forEach((r, i) => { if (r.tpGun) r.tpGun.visible = gv[i]; });   // (worker tone: what the guns in their hands cost)
  const vis = rigs.map((r) => r.g.visible), bv = rigs.map((r) => r.blob.visible); rigs.forEach((r) => { r.g.visible = false; r.blob.visible = false; }); const noP = passes(); rigs.forEach((r, i) => { r.g.visible = vis[i]; r.blob.visible = bv[i]; });
  // the person meshes alone (no gun, gear, blob): their parts as the game made them, with the culling the scene pass applied
  const lv = rigs.map((r) => (r.person ? r.personLod : r.model ? 'model' : 'built')), dist = rigs.map((r) => Math.hypot(r.p.x - cam.position.x, r.p.z - cam.position.z).toFixed(1));
  const persSkin = []; for (const r of rigs) { let n = 0, t = 0; r.g.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && /^person_/.test(o.name) && o.visible && o.layers.mask & 1) { n++; t += o.geometry.index ? o.geometry.index.count / 3 : 0; } }); persSkin.push(n + '/' + Math.round(t)); }
  if (EV.LIST) for (const r of rigs) { const cat = {}; r.g.traverse((o) => { if (!o.isMesh || o.isSkinnedMesh) return; let vis = true; for (let q = o; q; q = q.parent) if (!q.visible) vis = false; if (!vis) return; const k = /^person_/.test(o.name) ? 'person' : (o.name || o.type).slice(0, 18); const c = cat[k] || (cat[k] = [0, 0]); c[0]++; c[1] += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3; }); log('LIST', r.pn, JSON.stringify(cat)); }
  if (EV.NOCULL) { const L = {}; for (const r of rigs) r.g.traverse((o) => { if ((o.isMesh || o.isSprite) && !o.frustumCulled) { let v = true; for (let q = o; q; q = q.parent) if (!q.visible) v = false; if (v) { const k = (o.name || o.type) + (o.isSkinnedMesh ? '*' : ''); L[k] = (L[k] || 0) + 1; } } }); log('NOCULL', JSON.stringify(L)); }
  const df = (a, b) => ({ shadowCalls: a.sh.calls - b.sh.calls, shadowTris: a.sh.tris - b.sh.tris, sceneCalls: a.sc.calls - b.sc.calls, sceneTris: a.sc.tris - b.sc.tris }); const d = df(withP, noBody), all = df(withP, noP);
  const gd = df(withP, noGun), gunLv = rigs.map((r) => { let n = 0, f = 0; if (r.tpGun) r.tpGun.traverse((o) => { if (o.isLOD) { n++; if (o.getCurrentLevel() > 0) f++; } }); return n ? (f ? 'far' : 'near') : '-'; });
  RES[spot] = { guns: gd, gunsTotal: { calls: gd.shadowCalls + gd.sceneCalls, tris: gd.shadowTris + gd.sceneTris }, gunLevels: gunLv.join(' '), rule, levels: lv.join(' '), dist: dist.join(' '), parts: persSkin.join(' '), people: d, peopleTotal: { calls: d.shadowCalls + d.sceneCalls, tris: d.shadowTris + d.sceneTris }, players: all, playersTotal: { calls: all.shadowCalls + all.sceneCalls, tris: all.shadowTris + all.sceneTris }, frame: { shadow: withP.sh, scene: withP.sc }, programs: renderer.info.programs.length, programsWorld: P0 };
  log('MEAS', tier, spot, JSON.stringify(RES[spot]));
  if (!nopic) { const out = pre + '_' + spot + '.png', dbg = (n) => out.replace(/\.png$/, '_' + n + '.png'); renderer.info.autoReset = true; if (dsh) dsh.update(renderer, scene, cam, LIGHT.sunDir.value);
if (gfx.postOn && EV.POST !== '0') {
  const rt = postTarget();
  if (rt.depthTexture) {   // RIG: no depth textures. The scene is drawn once more into a colour target as packed depth (lit_env), and the composite reads that
    rt.depthTexture.dispose(); rt.depthTexture = null;
    post.dt = new THREE.WebGLRenderTarget(rt.width, rt.height, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); post.mat.uniforms.depthTex.value = post.dt.texture; }
  if (post.dt) { const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), bg = scene.background; scene.background = null; renderer.setClearColor(0xffffff, 1); LIT.depth = 1; renderer.setRenderTarget(post.dt); renderer.clear(); renderer.render(scene, cam); LIT.depth = 0; renderer.setClearColor(cc, ca); scene.background = bg; }
  renderer.setRenderTarget(rt);
  renderer.clear(); renderer.render(scene, cam);
  const info = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
  post.mat.uniforms.camNF.value.set(cam.near, cam.far, Math.tan(cam.fov * Math.PI / 360));
  post.mat.uniforms.exposure.value = 1.08 * +(EV.BRIGHT || 1);
  post.mat.uniforms.upV.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse); post.mat.uniforms.ssrK.value = W && W.B && W.B.wet != null ? W.B.wet : 2.2;
  renderer.setRenderTarget(post.vt); { const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.setClearColor(cc, ca); }   // the first-person gun layer: empty here
  if (post.bt) { post.bmat.uniforms.tex.value = rt.texture; post.bmat.uniforms.vmTex.value = post.vt.texture; renderer.setRenderTarget(post.bt); renderer.render(post.bscene, post.cam); }
  renderer.setRenderTarget(null); post.mat.uniforms.tex.value = rt.texture; post.mat.uniforms.vmTex.value = post.vt.texture; post.mat.uniforms.ads.value = 0; post.mat.uniforms.cine.value = +(EV.CINE || 0); post.mat.uniforms.focusZ.value = +(EV.FOCUS || 3); post.mat.uniforms.aperture.value = 1; post.mat.uniforms.time.value = 1.234;
  post.mat.extensions = { derivatives: true }; renderer.render(post.scene, post.cam);
  log('scene pass: calls', info.calls, 'tris', info.tris, '(software rig; counts are the game\'s own draw list for this frame, people as frozen meshes)');
  if (EV.PROBE) { const px = new Float32Array(4); log('HDR probes (linear, before the composite; a = 1 - gloss):', EV.PROBE.split(';').map((q) => { const [x, y] = q.split(',').map(Number); renderer.readRenderTargetPixels(rt, x, HT - 1 - y, 1, 1, px); return `${x},${y}=[${[...px].map((v) => v.toFixed(3)).join(' ')}]`; }).join('  ')); }
  if (EV.DEBUG) { const tm = (r, g, b) => { const f = (v) => { v = v * 1.08 / 0.6; v = v / (1 + v); return Math.pow(v, 1 / 2.2); }; return [f(r), f(g), f(b)]; };
    targetPNG(renderer, rt, dbg('hdr'), tm); if (post.bt) targetPNG(renderer, post.bt, dbg('bloom'), (r, g, b) => [Math.sqrt(r), Math.sqrt(g), Math.sqrt(b)]);
    if (post.dt) targetPNG(renderer, post.dt, dbg('depth'), (r, g, b, a) => { const z = unpackDepth(r, g, b, a) * 2 - 1, l = 2 * cam.near * cam.far / (cam.far + cam.near - z * (cam.far - cam.near)), v = 1 - Math.min(1, l / 40); return [v, v, v]; }); }
} else { renderer.setRenderTarget(null); renderer.toneMappingExposure = 1.08 * +(EV.BRIGHT || 1); renderer.clear(); renderer.render(scene, cam); log('direct draw (no composite on this tier): calls', renderer.info.render.calls, 'tris', renderer.info.render.triangles); }
if (EV.DEBUG && dsh) targetPNG(renderer, dsh.rts[0], dbg('shadow'), (r, g, b, a) => { const d = unpackDepth(r, g, b, a), v = d >= 0.9999 ? 0 : 0.25 + 0.75 * (1 - (d * 160 - 60) / 40); return [v, v, v]; });

    log('saved', savePNG(renderer, out)); renderer.info.autoReset = false; } }
log('MEASJSON', JSON.stringify({ tier, map: id, ...RES }));
renderer._restore(); if (renderer._errs.length) console.log('GL/shader errors', renderer._errs.length, renderer._errs.slice(0, 3).join('\n').slice(0, 800));
process.exit(0);
