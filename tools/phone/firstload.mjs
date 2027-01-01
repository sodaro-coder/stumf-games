// phone3: what a phone downloads before its first playable frame, and when that frame comes on a mobile line (an ESTIMATE:
// a simulated link, not a phone). The checkout's own loaders run in node (chars.js, people.js, models.js, fparms.js, world.js,
// glb.js) in game.js's order for a match start; fetch and the texture loader are served from the checkout's files over a
// virtual link that shares its bandwidth between the downloads in flight (HTTP/2 on one connection) and adds one round trip
// to each. Chains the code makes (the full soldier, then the light one) happen as they do in the game.
//   node tools/phone/firstload.mjs <kysgo folder> [map=barracks] [Mbit/s=10] [rtt ms=70]
// "First playable": the map built with its surfaces at their quick size, the sky light, the first-person arms, and every
// player and gun on screen at the level the phone draws first (a real soldier, not the built stand-in; a person's far level;
// the gun's light and far files). Prints one JSON line. JS modules: the static import graph of the page, fetched first.
import fs from 'node:fs'; import path from 'node:path';
const [, , ROOT0 = 'kysgo', MAP = 'barracks', MBIT = '10', RTT = '70'] = process.argv;
const ROOT = path.resolve(ROOT0), BW = +MBIT * 1e6 / 8, LAT = +RTT / 1000;
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
await import('../../tests/kysgo/env.mjs');   // the checks' browser stand-ins (document, storage, frames)
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: UA, hardwareConcurrency: 6, deviceMemory: 4, maxTouchPoints: 5, getGamepads: () => [] }, configurable: true });
// ---- the virtual link ----
let now = 0; const act = [], log = [];
const sizeOf = (u) => { try { return fs.statSync(path.join(ROOT, String(u).split('?')[0])).size; } catch (e) { return -1; } };
function get(u, tag = '') { const n = sizeOf(u); return new Promise((res) => { if (n < 0) { res(null); return; } const r = { u: String(u), n, left: n, t0: now, wait: LAT, tag, res }; act.push(r); log.push(r); }); }
async function settle() { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); }
async function run(until = () => false) {   // processor sharing: every download in flight gets an equal share of the link
  await settle();
  while (act.length && !until()) {
    const flow = act.filter((r) => r.wait <= 0), share = flow.length ? BW / flow.length : 0;
    let dt = Infinity; for (const r of act) dt = Math.min(dt, r.wait > 0 ? r.wait : r.left / share);
    now += dt; for (const r of act) { if (r.wait > 0) r.wait -= dt; else r.left -= share * dt; }
    for (const r of act.filter((x) => x.wait <= 1e-9 && x.left <= 1e-3)) { act.splice(act.indexOf(r), 1); r.t1 = now; r.res(fs.readFileSync(path.join(ROOT, r.u.split('?')[0]))); }
    await settle();
  }
}
globalThis.fetch = async (u) => { const b = await get(u); return b ? { ok: true, status: 200, json: async () => JSON.parse(b.toString()), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), text: async () => b.toString() } : { ok: false, status: 404 }; };
globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
// ---- JS: the page's static import graph (index.html's module, the sdk's engine and net, game.js and what it imports) ----
const jsSeen = new Set(); let jsBytes = 0;
const walk = (f) => { if (jsSeen.has(f) || !fs.existsSync(f)) return; jsSeen.add(f); const s = fs.readFileSync(f, 'utf8'); jsBytes += Buffer.byteLength(s);
  for (const m of s.matchAll(/(?:^|[;\n}])\s*import\s+(?:[^'"]*?from\s*)?['"](\.{1,2}\/[^'"]+)['"]/g)) walk(path.resolve(path.dirname(f), m[1])); };
for (const f of ['../sdk/engine.js', '../sdk/net.js', 'game.js']) walk(path.resolve(ROOT, f));
const K = (f) => import(path.join(ROOT, f));
const THREE = await import(path.join(ROOT, '../sdk/three.module.min.js'));
const G = await K('graphics.js'), C = await K('chars.js'), M = await K('models.js'), W = await K('world.js'), GLB = await K('glb.js'), S = await K('skins.js'), { MAPS } = await K('maps.js');
let PP = null; try { PP = await K('people.js'); } catch (e) { /* a checkout from before the people */ }
let FP = null; try { FP = await K('fparms.js'); } catch (e) { /* none */ }
const gfx = new G.GraphicsSettingsManager(G.codeOf ? G.codeOf('high') : G.QSTEPS[G.TIERS.indexOf('high')], { navigator: globalThis.navigator }), P = gfx.p;
// the page's code first (one transfer: the browser asks for modules as it finds them, a few round trips deep)
log.push({ u: '(JS modules)', n: jsBytes, t0: 0, t1: jsBytes / BW + 4 * LAT, tag: 'js' }); now = jsBytes / BW + 4 * LAT;
// ---- match start, in game.js's order ----
const need = [];   // what the first playable frame waits for
const CAST = ['a_t_default:ak47', 'a_ct_default:m4a4', 'a_t_gamer:ak47'];
M.setModelQuality && M.setModelQuality(P.hqModels ? 1 : 0.75, P.gunFar); GLB.setModelTexTier && GLB.setModelTexTier(false); PP && PP.setPeopleTier && PP.setPeopleTier('high');
if (P.hqModels && FP && FP.loadArms) need.push(FP.loadArms('hi'));
let pplLv = null; if (PP && P.people) pplLv = P.people.far || 2;   // game.js: a person's far level first, the smallest file
const soldierReal = () => new Promise((res) => { const t = setInterval(() => { if (C.soldierModelsV() >= 2) { clearInterval(t); res(true); } }, 0); });   // both teams' real soldier files in (the game rebuilds its rigs on this count)
need.push(C.loadChars(P.hqModels ? true : undefined, gfx.mobile));
// the map (world.js): the quick surfaces now, the full ones after the first frame (streamFull)
const loads = []; THREE.TextureLoader.prototype.load = function (file, ok) { loads.push(file); const t = new THREE.Texture(); t.name = file; get(file, 'tex').then((b) => { if (b && ok) ok(t); }); return t; };   // every picture three.js loads (the live build has no TX hook)
globalThis.Image = class { constructor() { this.width = 4; this.height = 4; } set src(u) { this._s = u; get(u, 'tex').then((b) => (b ? this.onload && this.onload() : this.onerror && this.onerror())); } get src() { return this._s; } };
let Wd = null; try { Wd = W.buildWorld({ tex: { canvas: () => null } }, MAPS[MAP], new THREE.Scene(), gfx.q, { ...gfx.worldOpts(), bakeK: 2, probes: false, streamDelay: 1e9 }); } catch (e) { console.error('world', String(e).slice(0, 200)); }
const B = Wd && Wd.B; const sky = B && (B.photo || (new THREE.Color(B.sky || 0x88aadd).toArray().reduce((a, b) => a + b, 0) < 0.15 ? 'night' : 'sunrise'));
if (P.env && sky) need.push(get(`env_${sky}.rgbe`, 'env'));
if (Wd && Wd.placements && Wd.placements.length && GLB.placeModels) try { Wd.group.add(GLB.placeModels(Wd.placements, { hq: P.hqModels && P.props.hq && !gfx.mobile, far: P.props.near, max: P.props.max })); } catch (e) { /* props skipped */ }
const OWN = process.env.OWN || 'ak47', ownMid = M.REAL_GUN[OWN]; if (M.setFpLightFirst) M.setFpLightFirst(gfx.mobile);   // phone5: a phone builds your own gun from its light file first (models.js fpFileTier), the full one after the first frame
const ownTier = M.fpFileTier ? M.fpFileTier(ownMid) : 'hi';
if (P.hqModels && M.realGunFile) need.push(M.realGunFile(ownMid, ownTier));   // your own gun in first person (OWN=, the T's AK by default): the full file where the profile has real models
// the players: the guns they hold (light + far files), a person's far level
const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/manifest.json'), 'utf8'));   // (the game fetches it once at the start: in flight above)
for (const c of CAST) { const [who, gun] = c.split(':'), a = S.AGENT_BY_ID[who], mid = M.REAL_GUN[gun];
  if (mid && M.realGunFile) { need.push(M.realGunFile(mid, 'lo')); if (man[mid] && man[mid].files && man[mid].files.far && P.gunFar) need.push(get(man[mid].files.far, 'gunfar')); }
  const pn = a && a.look.person; if (pn && PP && pplLv) need.push(PP.loadPerson(pn.n || pn, pplLv)); }
if (P.hqModels) need.push(soldierReal());   // (the live phone build draws the built soldiers only: no files to wait for)
let firstT = null; Promise.all(need).then(() => { firstT = now; }); const pend = need.map(() => true); need.forEach((p, i) => Promise.resolve(p).then(() => { pend[i] = false; }, () => { pend[i] = false; }));
await run(() => firstT !== null); if (firstT === null) { console.log('NOT READY', pend.map((x, i) => x ? i : -1).filter((i) => i >= 0).join(','), need.length, 'MV', C.soldierModelsV(), log.map((r) => r.u + ':' + r.n).join(' ').slice(0, 900)); process.exit(1); }
const firstBytes = log.filter((r) => r.t0 < firstT).reduce((a, r) => a + (r.t1 != null && r.t1 <= firstT ? r.n : r.n - (r.left ?? 0)), 0);
const soldierFirst = log.find((r) => /models\/operator/.test(r.u)); const soldierAt = firstT;
// after the first frame: the full surfaces, and on a phone the full soldiers 1.5 s after the card (game.js)
if (Wd && Wd.streamFull) Wd.streamFull();
if (P.hqModels && ownTier === 'lo') M.realGunFile(ownMid, 'hi');   // (models.js asks for the full gun once the light one is up)
if (gfx.mobile && P.hqModels && C.loadSoldierFull) { const t = now; await run(() => now > t + 1.5); C.loadSoldierFull(); }
await run();
const byTag = {}; for (const r of log) { const k = r.tag || (/operator/.test(r.u) ? 'soldiers' : /models\/people\//.test(r.u) ? 'people' : /models\//.test(r.u) ? 'models' : /chars\./.test(r.u) ? 'chars' : 'other'); byTag[k] = +(((byTag[k] || 0) + r.n / 1048576)).toFixed(2); }
console.log('FIRSTLOAD', JSON.stringify({ root: ROOT0, map: MAP, link: `${MBIT} Mbit/s, ${RTT} ms`, profile: gfx.name, jsMB: +(jsBytes / 1048576).toFixed(2),
  firstMB: +(firstBytes / 1048576).toFixed(2), firstS: +firstT.toFixed(1), allMB: +(log.reduce((a, r) => a + r.n, 0) / 1048576).toFixed(2), allS: +now.toFixed(1), byKind: byTag,
  order: log.filter((r) => r.n > 200000).map((r) => `${r.u.replace(/^models\//, '')}@${r.t0.toFixed(1)}-${(r.t1 ?? 0).toFixed(1)}s`).join(' ') }));
process.exit(0);
