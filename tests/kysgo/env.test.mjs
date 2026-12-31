// Environments: the surface sets the original maps use, the size plan per graphics tier, and the weathering layer.
import { check } from './env.mjs';
import { existsSync, statSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K)), Wm = await import(new URL('world.js', K)), G = await import(new URL('graphics.js', K)), T = await import(new URL('textures.js', K));
const { buildWorld, SETS, txFile, txPlan } = Wm;
const COPIED = ['dust', 'spaghettown', 'bazaar', 'overpants', 'nuke', 'ship', 'crust', 'yacht', 'range', 'town'], ORIGINALS = Object.keys(MAPS).filter((id) => !COPIED.includes(id) && id !== 'club');
const has = (f) => existsSync(new URL(f, K)), bytes = (f) => (has(f) ? statSync(new URL(f, K)).size : 0), fileOf = (key) => key.split('|')[0];
const build = (id, tier, extra = {}) => { const gfx = new G.GraphicsSettingsManager(G.QSTEPS[G.TIERS.indexOf(tier)], { navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', hardwareConcurrency: 8 } }); return buildWorld({ tex: { canvas: () => null } }, MAPS[id], new THREE.Scene(), gfx.q, { ...gfx.worldOpts(), bakeK: 2, probes: false, streamDelay: 1e9, ...extra }); };

export default async function () {
  console.log('environments: surface sets and their files');
  check('the eight original maps are the ones this file covers', ORIGINALS.length === 8, ORIGINALS.join(','));
  const miss = []; for (const s of SETS) for (const px of [1024, 512, 256]) for (const n of [false, true]) if (!has(txFile(s, px, n))) miss.push(txFile(s, px, n));
  check('every scanned or painted set ships colour and normal at 1024, 512 and 256', miss.length === 0, miss.join(' '));
  { const { readFileSync } = await import('node:fs'); const cr = readFileSync(new URL('models/CREDITS.txt', K), 'utf8').split('\n'), bad = Wm.SCANS.filter((n) => !cr.some((l) => l.startsWith(n + ':') && /CC0/.test(l) && /https:\/\/polyhaven\.com\/a\//.test(l)));
    check('every scanned set is credited: name, author, CC0, its page', bad.length === 0 && Wm.SCANS.length === 15, bad.join(' '));
    const MAIN = ['concrete', 'plaster', 'brick', 'asphalt', 'metal', 'wood', 'dirt', 'snow', 'grass', 'rock'], painted = [];   // the surfaces a map is mostly made of
    for (const id of ORIGINALS) { const B = MAPS[id].build(), used = new Set(B.mat); for (const k of MAIN) if (used.has(Wm.MAT_LIST.indexOf(k))) { let n = 0; for (let i = 0; i < B.mat.length; i++) if (B.mat[i] === Wm.MAT_LIST.indexOf(k)) n++; if (n > 250 && !(B.photos[k] && Wm.SCANS.includes(B.photos[k][0]))) painted.push(id + ':' + k); } }
    check('the original maps\' main surfaces are scanned sets', painted.length === 0, painted.join(' ')); }
  const old = []; for (const k of Wm.MAT_LIST.concat(['dustwall', 'dustsand'])) for (const n of [false, true]) if (!has(txFile(k, 256, n))) old.push(k);
  check('every older set has its 256 px stand-in (what a map shows first)', old.length === 0, old.join(' '));
  for (const id of ORIGINALS) for (const [k, v] of Object.entries(MAPS[id].build().photos || {})) if (!SETS.has(v[0]) || !(v[1] > 0)) { check(`${id}: ${k} names a known set and a tile size`, false, String(v)); }

  console.log('environments: every original map at every tier');
  const BUDGET = { potato: 12, low: 12, medium: 40, high: 40, ultra: 72 }, DL = { potato: 0.9, low: 0.9, medium: 3.2, high: 3.0, ultra: 5.5 };   // MB: GPU (estimated, RGBA8 + mipmaps), download per map (measured file sizes)
  const worst = {}; let missing = [], over = [], big = [], n = 0;
  for (const tier of G.TIERS) for (const id of ORIGINALS) {
    const W = build(id, tier), files = [...W.txUsed].map(fileOf); n++;
    for (const f of files) if (!has(f)) missing.push(`${id}/${tier}: ${f}`);
    const gpu = W.txPlan._gpuMB + (/detail/.test(files.join()) ? 4 / 3 : 0), dl = files.reduce((a, f) => a + bytes(f), 0) / 1048576;
    worst[tier] = { gpu: Math.max(gpu, (worst[tier] || {}).gpu || 0), dl: Math.max(dl, (worst[tier] || {}).dl || 0) };
    if (gpu > BUDGET[tier]) over.push(`${id}/${tier} ${gpu.toFixed(1)}`); if (dl > DL[tier]) big.push(`${id}/${tier} ${dl.toFixed(2)}`);
    if (tier === 'ultra') { const m = W.chunks[0].material; if (!m.defines || m.defines.WEATHER === undefined) check(`${id}: Ultra draws the weathering`, false); }
    if (tier === 'low') { const m = W.chunks[0].material; if (m.defines && m.defines.WEATHER !== undefined) check(`${id}: Performance skips the weathering`, false); if (files.some((f) => /_1024n?\./.test(f))) check(`${id}: Performance never asks for a 1024 px file`, false, files.filter((f) => /_1024/.test(f)).join(' ')); }
    W.dispose();
  }
  check(`all ${n} builds ask only for files that exist`, missing.length === 0, missing.slice(0, 4).join(' '));
  check('world textures stay inside the GPU budget on every tier (estimate)', over.length === 0, over.join(' ') || G.TIERS.map((t) => `${t} ${worst[t].gpu.toFixed(1)}/${BUDGET[t]} MB`).join(', '));
  check('and inside the download budget per map (measured file sizes)', big.length === 0, big.join(' ') || G.TIERS.map((t) => `${t} ${worst[t].dl.toFixed(2)}/${DL[t]} MB`).join(', '));
  { const W = build('hospital', 'ultra', { phone: true }), f = [...W.txUsed].map(fileOf).filter((x) => /_1024n?\./.test(x)); check('a phone never downloads a 1024 px set, even on Ultra', f.length === 0, f.join(' ')); check('and stays under 24 MB', W.txPlan._gpuMB <= 24, W.txPlan._gpuMB.toFixed(1)); W.dispose(); }
  { const W = build('hospital', 'high'), p = W.txPlan; check('hospital on High: walls, floor and ceiling get the full colour size; a scrap of grass gets 256', p.sc_plaster[0] === 1024 && p.ceiling[0] === 1024 && p.sc_terrazzo[0] === 1024 && p.grass[0] === 256 && p.grass[1] === 0, JSON.stringify({ plaster: p.sc_plaster, floor: p.sc_terrazzo, ceiling: p.ceiling, grass: p.grass })); W.dispose(); }
  { const W = build('dust', 'high'), p = W.txPlan; check('a copied map keeps its own scanned walls and ground at full size', p.dustwall[0] === 1024 && p.dustsand[0] === 1024 && !Object.keys(p).some((k) => SETS.has(k)), JSON.stringify([p.dustwall, p.dustsand])); W.dispose(); }

  console.log('environments: the size plan and the weathering layer');
  const p = txPlan({ a: { area: 5000 }, b: { area: 900 }, c: { area: 80 }, d: { area: 3 } }, { texSize: 1024, nmSize: 512, normalMaps: true, budget: 40 });
  check('big surfaces full size, middling half, scraps 256', p.a[0] === 1024 && p.b[0] === 1024 && p.c[0] === 512 && p.d[0] === 256 && p.a[1] === 512 && p.d[1] === 0, JSON.stringify(p));
  const q = txPlan({ a: { area: 5000 }, b: { area: 900 }, c: { area: 800 }, d: { area: 700 }, e: { area: 600 } }, { texSize: 1024, nmSize: 1024, normalMaps: true, budget: 30 });
  check('over budget: the smallest surfaces give way first, normals before colours, until it fits', q._gpuMB <= 30 && q.a[0] === 1024 && q.a[1] >= q.e[1] && q.e[1] <= q.e[0] && q.e[0] <= q.a[0], JSON.stringify(q));
  check('no normal maps on tiers without them', txPlan({ a: { area: 10 } }, { texSize: 512, normalMaps: false }).a[1] === 0);
  const wd = T.weatherData(64); let lines = 0, wetv = 0; for (let i = 0; i < wd.length; i += 4) { if (wd[i + 2] > 128) lines++; wetv += wd[i + 3]; }
  check('weather layer: cracks are thin and sparse, the puddle mask is balanced', lines / (64 * 64) < 0.08 && wetv / (64 * 64 * 255) > 0.3 && wetv / (64 * 64 * 255) < 0.6, `${(lines / 4096).toFixed(3)} ${(wetv / 4096 / 255).toFixed(2)}`);
  { const B = MAPS.mansion.build(); const W = build('mansion', 'high'); W.useLight(); const g = Wm.LIGHT.wxG.value; check('a map sets its own weathering and damp (mansion: kept up, wet street)', Math.abs(g.x - B.weathering) < 1e-6 && Math.abs(g.y - 0.55) < 1e-6, [g.x, g.y, g.z].join(',')); W.dispose(); }
  { const { applyWeather } = await import(new URL('weather.js', K)); const W = buildWorld({ tex: { canvas: () => null } }, { ...MAPS.barracks, build: () => applyWeather(MAPS.barracks.build(), 'rain') }, new THREE.Scene(), 1, { bakeK: 2, probes: false, streamDelay: 1e9 }); W.useLight(); check('rain wets every map fully', Wm.LIGHT.wxG.value.y === 1); W.dispose(); }
}

// The surface shader as each profile compiles it: #ifdef blocks resolved by the material's own defines, then the texture
// reads in main() counted (the players' shadow filter is counted apart: 1, 4 or 9 taps as the profile says).
const resolve = (src, defs) => { const out = [], st = []; for (const line of src.split('\n')) { const m = /^\s*#(ifdef|ifndef|else|endif)\s*(\w*)/.exec(line);
  if (!m) { if (st.every((v) => v)) out.push(line); continue; }
  if (m[1] === 'ifdef') st.push(m[2] in defs); else if (m[1] === 'ifndef') st.push(!(m[2] in defs)); else if (m[1] === 'else') st[st.length - 1] = !st[st.length - 1]; else st.pop(); } return out.join('\n'); };
export async function layers() {
  console.log('environments: layered surfaces');
  const READS = { potato: 2, low: 3, battery: 3, medium: 10, high: 11, xbox: 11, ultra: 11 }, worst = {}, bad = [], open = [];   // the budget: texture reads per pixel in the surface shader
  const buildP = (id, tier) => { const gfx = new G.GraphicsSettingsManager(G.codeOf(tier), { navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', hardwareConcurrency: 8 } }); return buildWorld({ tex: { canvas: () => null } }, MAPS[id], new THREE.Scene(), gfx.q, { ...gfx.worldOpts(), bakeK: 2, probes: false, streamDelay: 1e9 }); };
  for (const tier of G.PROFILE_IDS) for (const id of ORIGINALS.concat(['dust'])) {
    const W = buildP(id, tier), seen = new Set();
    for (const c of W.chunks) { const m = c.material; if (!m.fragmentShader || seen.has(m)) continue; seen.add(m);
      const fs = resolve(m.fragmentShader, m.defines), vs = resolve(m.vertexShader, m.defines), main = fs.slice(fs.indexOf('void main()')), n = (main.match(/texture2D\(/g) || []).length;
      worst[tier] = Math.max(worst[tier] || 0, n); if (n > READS[tier]) bad.push(`${id}/${tier} ${n}`);
      if ((fs.match(/\{/g) || []).length !== (fs.match(/\}/g) || []).length || /#(ifdef|ifndef|else|endif)/.test(fs)) open.push(`${id}/${tier}`);
      if (/vEdge/.test(fs) !== /vEdge/.test(vs)) open.push(`${id}/${tier} edge`); }
    if (tier === 'ultra' && id === 'outpost') {
      const rock = W.chunks.find((c) => c.material.defines && c.material.defines.STOCH !== undefined), brick = buildP('mansion', 'ultra');
      check('poured and grown surfaces are drawn from two shifted copies; courses and boards are not', !!rock && brick.chunks.some((c) => c.material.defines && c.material.defines.WEATHER !== undefined && c.material.defines.STOCH === undefined)); brick.dispose();
      const wall = W.chunks.find((c) => c.geometry.attributes.edge && Array.from(c.geometry.attributes.edge.array).some((v) => v > 0)), e = wall && wall.geometry.attributes.edge.array; let ok = !!wall;
      if (wall) for (let i = 0; i < e.length; i += 8) if (e[i] || e[i + 1]) { if (e[i + 1] !== 4 || e[i + 3] !== 4 || e[i + 4] !== 4 || e[i + 6] !== 4 || !(e[i] < 4) || !(e[i + 5] < 4)) ok = false; }   // foot corners: at the foot, below the top; top corners the reverse
      check('walls carry how far each point is from their top edge and their foot', ok);
      W.useLight(); const L = Wm.LIGHT; check('a snow map lays snow on what looks up, only under open sky, and grows no moss', L.depG.value.x > 0.8 && L.depG.value.z === 1 && L.depG.value.y === 0 && L.depC.value.x > 0.7, JSON.stringify(L.depG.value.toArray()));
    }
    if (tier === 'high' && id === 'mansion') { W.useLight(); check('a damp map grows moss at the foot of its walls; a dry one gets dust', Wm.LIGHT.depG.value.y > 0.5 && Wm.LIGHT.depG.value.x < 0.3); }
    W.dispose();
  }
  { const LB = await import(new URL('lightbake.js', K)), flat = (x, z) => (x >= 10 && x < 11 && z >= 4 && z < 16 ? 3 : 0), ctx = { w: 20, d: 20, topR: flat, roofAt: () => -99 };   // a 3 m wall with a lamp on one side
    const lb = LB.bakeLamps(ctx, [[6, 3.8, 10, 2, 1.5, 1, 11]]), at = (x, z) => lb.data[(Math.floor(z * 2) * lb.LW + Math.floor(x * 2)) * 4];
    check('a lamp lights the ground round it, less with distance, and a wall casts its shadow', at(6, 10) > at(8, 10) && at(8, 10) > 20 && at(12.5, 10) === 0 && at(6, 16.5) > 4, [at(6, 10), at(8, 10), at(12.5, 10), at(6, 16.5)].join(' '));   // 6.5 m off behind the wall: nothing; 6.5 m off in the open: lit
    const room = { w: 20, d: 20, topR: () => 0, roofAt: (x, z) => (x >= 4 && x < 12 && z >= 4 && z < 12 ? 3.5 : -99) }, lr = LB.bakeLamps(room, [[8, 3.25, 8, 1, 1, 1, 8.5], [16, 3.8, 16, 2, 2, 2, 11]]), ar = (x, z, c = 0) => lr.data[(Math.floor(z * 2) * lr.LW + Math.floor(x * 2)) * 4 + c];
    check('a room\'s lamp is let reach its ceiling and no higher; a street lamp 7 m', Math.abs(ar(8, 8, 3) / 255 * 16 - 3.5) < 0.1 && Math.abs(ar(16, 16, 3) / 255 * 16 - 7) < 0.1 && ar(8, 8) > 30, [ar(8, 8), ar(8, 8, 3), ar(16, 16, 3)].join(' '));
    const N = buildP('mansion', 'high'), D = buildP('climb', 'high'), Lw = buildP('mansion', 'low'); N.useLight(); const on = Wm.LIGHT.lampInfo.value.x; D.useLight(); const off = Wm.LIGHT.lampInfo.value.x;   // (D: a day map with no lit rooms; the dawn barracks lights its huts since the armory was black)
    check('lamps are lit on a night map, not on a day map without lit rooms, and never as a texture on the Performance tiers', on === 1 && off === 0 && N.chunks[0].material.defines.LAMPS !== undefined && D.chunks[0].material.defines.LAMPS === undefined && !(Lw.chunks[0].material.defines && Lw.chunks[0].material.defines.LAMPS !== undefined));
    N.useLight(); const thrN = THREE.UniformsLib.kysPost.bloom.value.x; D.useLight(); const thrD = THREE.UniformsLib.kysPost.bloom.value.x;
    check('bloom starts lower at night than by day, and daylight can reach it', thrN < thrD && thrD <= 0.64 && thrN >= 0.42, `${thrN.toFixed(2)} ${thrD.toFixed(2)}`);
    const Bk = buildP('barracks', 'high'); Bk.useLight();   // (the dawn barracks: an original day map's own air)
    check('every map has aerial perspective; the original day maps set their own', Wm.LIGHT.fogX.value.w > 0.002 && (() => { const W2 = buildP('dust', 'high'); W2.useLight(); const v = Wm.LIGHT.fogX.value.w; W2.dispose(); return v > 0.0008 && v < 0.002; })(), String(Wm.LIGHT.fogX.value.w));
    { const U = buildP('mansion', 'ultra'), has = (W, k) => W.chunks.filter((c) => c.material.defines && c.material.defines[k] !== undefined), r = has(U, 'RELIEF');
      check('Ultra gives scanned brick its relief (one parallax step); High and Xbox Optimized do not; never together with the two-copy blend', r.length > 0 && r.every((c) => c.material.uniforms.relief.value > 0.001 && c.material.uniforms.relief.value < 0.02 && c.material.defines.STOCH === undefined) && has(N, 'RELIEF').length === 0 && has(buildP('mansion', 'xbox'), 'RELIEF').length === 0, r.length + ' chunks, ' + (r[0] ? r[0].material.uniforms.relief.value.toFixed(4) : ''));
      const D2 = buildP('dust', 'ultra'); check('a copied map\'s older sets carry no height: no relief there', has(D2, 'RELIEF').length === 0); D2.dispose(); U.dispose(); }
    { const off2 = []; for (const id of COPIED.concat(['club'])) { const W2 = buildP(id, 'high'); W2.useLight(); if (Wm.LIGHT.lampInfo.value.x !== 0 || W2.chunks.some((c) => c.material.defines && c.material.defines.LAMPS !== undefined)) off2.push(id); W2.dispose(); } check('the copied maps and the club get no lamp light and no fixtures', off2.length === 0, off2.join(' ')); }
    N.dispose(); D.dispose(); Lw.dispose(); Bk.dispose(); }
  check('texture reads per pixel stay inside each profile\'s budget', bad.length === 0, bad.slice(0, 6).join(' ') || G.PROFILE_IDS.map((t) => `${t} ${worst[t]}/${READS[t]}`).join(', '));
  check('every profile\'s shader resolves to balanced blocks, vertex and fragment agreeing', open.length === 0, open.slice(0, 6).join(' '));
  const wd = T.wearData(64); let chips = 0, tyres = 0, runs = 0; for (let i = 0; i < wd.length; i += 4) { if (wd[i] > 190) chips++; if (wd[i + 3] > 100) tyres++; runs += wd[i + 1]; }
  check('wear layer: flakes are a small share, tyre marks are thin lines, streaks are balanced', chips / 4096 < 0.2 && chips > 0 && tyres / 4096 < 0.15 && tyres > 0 && runs / 4096 / 255 > 0.25 && runs / 4096 / 255 < 0.75, `${(chips / 4096).toFixed(3)} ${(tyres / 4096).toFixed(3)} ${(runs / 4096 / 255).toFixed(2)}`);
}

export async function air() {
  console.log('environments: wind, dust and haze');
  const Wx = await import(new URL('weather.js', K)), M = await import(new URL('models.js', K));
  check('no dust on the Performance tiers; more with each tier above', Wx.moteCount('potato') === 0 && Wx.moteCount('low') === 0 && Wx.moteCount('medium') > 0 && Wx.moteCount('high') > Wx.moteCount('medium') && Wx.moteCount('ultra') > Wx.moteCount('high') && Wx.moteCount('ultra', 2.4) <= 2200, [Wx.moteCount('medium'), Wx.moteCount('high'), Wx.moteCount('ultra')].join('/'));
  check('rain and snow weather keep their own particles: no motes on top', Wx.motesFor(Wx.applyWeather(MAPS.barracks.build(), 'rain')) === null && Wx.motesFor(MAPS.outpost.build()).kind === 'snow' && Wx.motesFor(MAPS.dust.build()).kind === 'dust');
  const put = (id) => { const W = build(id, 'high'); for (const p of W.B.props) { const y = W.H(Math.floor(p.x), Math.floor(p.z)), rf = W.roofAt(p.x, p.z); W.group.add(M.makeProp({ ...p, y, fit: rf > y + 1 ? rf - y : 0 })); } return W; };
  const propAt = (W, type, potted) => { const ps = W.B.props.filter((p) => p.type === type); return W.group.children.find((g) => g.isGroup && !!g.userData.potted === potted && ps.some((p) => p.x === g.position.x && p.z === g.position.z)); };
  const Wb = put('barracks'), fx = new Wx.EnvFx(), sc = new THREE.Scene(); fx.update(Wb, new THREE.PerspectiveCamera(), 0.016, 'high', sc, Wm.LIGHT);
  const tree = propAt(Wb, 'tree', false), barrel = propAt(Wb, 'barrel', false), tm = tree.children[0].material, bm = barrel.children[0].material;
  check('an outdoor tree sways (its own copy of the material), the barrel beside it does not', tm !== bm && tm.customProgramCacheKey().endsWith('-sway') && !bm.customProgramCacheKey().endsWith('-sway'), tm.customProgramCacheKey());
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <bumpmap_pars_fragment>\n#include <map_fragment>\n#include <lights_fragment_end>' }; tm.onBeforeCompile(sh);
  check('the sway is added to the lit prop shader, not instead of it', sh.uniforms.windT === Wx.WIND.t && sh.uniforms.shTex === Wm.LIGHT.shTex && /windV\.x \* bend/.test(sh.vertexShader) && /vWP = /.test(sh.vertexShader));
  check('dust for the map: one draw call in the scene, sized by the tier', fx.motes && sc.children.length === 1 && fx.motes.n === Wx.moteCount('high', MAPS.barracks.build().motes.density), String(fx.motes && fx.motes.n));
  const t0 = Wx.WIND.t.value; fx.update(Wb, new THREE.PerspectiveCamera(), 0.5, 'high', sc, Wm.LIGHT); check('the wind clock runs with the frame time', Math.abs(Wx.WIND.t.value - t0 - 0.5) < 1e-9);
  const Wh = put('hospital'); fx.update(Wh, new THREE.PerspectiveCamera(), 0.016, 'low', sc, Wm.LIGHT);
  const potted = propAt(Wh, 'palm', true);
  check('a new map frees the old dust; Performance gets none; a potted palm indoors stays still', fx.motes === null && sc.children.length === 0 && potted && potted.children.every((c) => !c.material.customProgramCacheKey || !c.material.customProgramCacheKey().endsWith('-sway')));
  Wb.useLight(); const fg = Wm.LIGHT.fogX.value; check('a map sets its haze (barracks at dawn: ground mist the sun shines through); copied maps have none', fg.x > 0 && fg.y > 0 && (() => { const Wd = build('dust', 'low'); Wd.useLight(); const ok = Wm.LIGHT.fogX.value.x === 0 && Wm.LIGHT.fogX.value.y === 0; Wd.dispose(); return ok; })(), [fg.x, fg.y].join(','));
  Wb.dispose(); Wh.dispose();
}

export async function rooms() {
  console.log('environments: light through doors and windows');
  const LB = await import(new URL('lightbake.js', K)), { decode } = await import(new URL('../tools/env/bake.mjs', K)), { BAKE } = await import(new URL('bake_data.js', K)), { readFileSync } = await import('node:fs');
  // a 12 x 12 m yard with a 6 x 6 m room (walls 3 m, roof at 3 m) and a door in its south wall
  const room = (door) => { const h = (x, z) => (x < 0 || z < 0 || x >= 12 || z >= 12 ? 0 : x >= 3 && x < 9 && z >= 3 && z < 9 && (x < 4 || x >= 8 || z < 4 || z >= 8) && !(door && z >= 8 && x >= 5 && x < 7) ? 3 : 0), roof = (x, z) => (x >= 3 && x < 9 && z >= 3 && z < 9 ? (door && z >= 8 && x >= 5 && x < 7 ? 2.2 : 3) : -99);
    return { w: 12, d: 12, K: 4, topR: (x, z) => h(Math.floor(x), Math.floor(z)), roofAt: (x, z) => roof(Math.floor(x), Math.floor(z)), occAt: (x, z) => Math.max(h(Math.floor(x), Math.floor(z)), roof(Math.floor(x), Math.floor(z))), maxH: 3, sd: [0, 0.5, 0.86], albedo: () => [180, 170, 150], indoor: 0 }; };
  const shut = room(false), open = room(true);
  check('a sealed room sees no sky; a room with a door sees some, most by the door', LB.skyThrough(shut, 6, 6, 1.2) === 0 && LB.skyThrough(open, 6, 7.5, 1.2) > LB.skyThrough(open, 6, 4.5, 1.2) && LB.skyThrough(open, 6, 4.5, 1.2) > 0, [LB.skyThrough(open, 6, 7.5, 1.2), LB.skyThrough(open, 6, 4.5, 1.2)].map((v) => v.toFixed(3)).join(' '));
  const at = (b, x, z, c) => b.data[((Math.floor(z * b.K) * b.TW) + Math.floor(x * b.K)) * 4 + c], shH = (b, x, z) => at(b, x, z, 0) / 255 * 16 - 2;
  const bs = LB.bakeLight(shut, true), bo = LB.bakeLight(open, true);
  check('the sun (low, from the south) lays a patch on the floor inside the door, and nowhere in the sealed room', shH(bo, 6, 7.5) < 0 && shH(bo, 4.3, 4.3) > 2.5 && shH(bs, 6, 7.5) > 2.5, [shH(bo, 6, 7.5), shH(bo, 4.3, 4.3), shH(bs, 6, 7.5)].map((v) => v.toFixed(2)).join(' '));
  check('the room is brighter by the door than in its far corner, and brighter than the sealed one', at(bo, 6, 7.5, 3) > at(bo, 4.3, 4.3, 3) + 20 && at(bo, 4.3, 4.3, 3) > at(bs, 4.3, 4.3, 3), [at(bo, 6, 7.5, 3), at(bo, 4.3, 4.3, 3), at(bs, 4.3, 4.3, 3)].join(' '));
  check('outside nothing changes with the door (same sun shadow on the yard north of the room)', shH(bo, 6, 2.5) === shH(bs, 6, 2.5) && shH(bo, 6, 2.5) > 0);
  const q = LB.bakeLight(open, false);
  check('the quick bake (while the real one downloads) also dims the room and lights the doorway; open ground stays 128', at(q, 4.3, 4.3, 3) < 100 && at(q, 6, 7.5, 3) > at(q, 4.3, 4.3, 3) && at(q, 1, 10, 3) === 128 && shH(q, 6, 7.5) < 0, [at(q, 4.3, 4.3, 3), at(q, 6, 7.5, 3)].join(' '));
  check('lamps: a map with indoor light has brighter rooms', at(LB.bakeLight({ ...open, indoor: 0.5 }, false), 4.3, 4.3, 3) > at(q, 4.3, 4.3, 3) + 40);
  { const id = 'wiener_house', W = buildWorld({ tex: { canvas: () => null } }, MAPS[id], new THREE.Scene(), 1, { bakeFull: true, bakeK: 6, probes: false, streamDelay: 1e9 }), b = W.bakeOut, o = BAKE[id], cur = decode(readFileSync(new URL(o.file, K)), o.TW, o.TD); let diff = 0; for (let i = 0; i < cur.length; i++) if (cur[i] !== b.data[i]) diff++;
    check('the shipped bake of an original map is this code\'s bake (14 Mustard Street, texel for texel)', o.key === b.key && cur.length === b.data.length && diff === 0, `${diff} differ`);
    let lit = 0; for (let z = 0; z < b.TD; z++) for (let x = 0; x < b.TW; x++) { const px = (x + 0.5) / 6, pz = (z + 0.5) / 6, k = (z * b.TW + x) * 4, y0 = b.data[k + 2] / 255 * 16 - 2; if (W.roofAt(px, pz) > y0 + 0.1 && b.data[k] / 255 * 16 - 2 < y0) lit++; }
    check('and has sun on the floor inside its doors', lit > 40, `${lit} texels = ${(lit / 36).toFixed(1)} m2`); W.dispose(); }
  const keys = ORIGINALS.filter((id) => { const B = MAPS[id].build(), W = build(id, 'low'), ok = !!BAKE[id] && existsSync(new URL(BAKE[id].file, K)); W.dispose(); return !ok; });
  check('every original map has its bake file', keys.length === 0, keys.join(','));
}

export async function streaming() {
  console.log('environments: textures stream in, small first');
  const reqs = [], mk = (file) => ({ file, disposed: false, dispose() { this.disposed = true; } }), px = (f) => +(/_(\d+)n?\./.exec(f) || [0, 0])[1];
  Wm.txReset(); Wm.TX.loader = { load: (file, ok) => reqs.push({ file, ok: () => ok(mk(file)) }) };
  const tick = () => new Promise((r) => setTimeout(r, 0)), W = build('hospital', 'high'), plan = W.txPlan;
  const first = reqs.map((r) => r.file), want = Object.entries(plan).filter(([k]) => k[0] !== '_');
  check('a new map asks first for 256 px pictures only', first.length > 20 && first.every((f) => px(f) === 256), first.filter((f) => px(f) !== 256).join(' '));
  check('small enough to arrive at once', first.reduce((a, f) => a + bytes(f), 0) < 500 * 1024, (first.reduce((a, f) => a + bytes(f), 0) / 1024).toFixed(0) + ' kB');
  reqs.splice(0).forEach((r) => r.ok()); await tick();
  const mapOf = (set) => { for (const m of W.chunks) { const t = m.material.uniforms && m.material.uniforms.map.value; if (t && t.file && t.file.includes('/' + set + '_')) return t; } return null; };
  check('and the map is textured with them', mapOf('sc_plaster') && px(mapOf('sc_plaster').file) === 256 && mapOf('sc_terrazzo') && px(mapOf('sc_terrazzo').file) === 256);
  check('nothing bigger is asked for until the map is up', reqs.length === 0);
  W.streamFull(); await tick();
  const big = Object.entries(plan).filter(([k, v]) => k[0] !== '_').sort((a, b) => 0);
  check('then the planned sizes, two at a time', reqs.length === 2, reqs.map((r) => r.file).join(' '));
  check('the biggest surface first (the hospital\'s walls)', /sc_plaster_1024\.webp/.test(reqs[0].file) && /sc_plaster_/.test(reqs[1].file), reqs.map((r) => r.file).join(' '));
  let maxOpen = 0, n = 0; const order = [];
  while (reqs.length && n++ < 200) { maxOpen = Math.max(maxOpen, reqs.length); const r = reqs.shift(); order.push(r.file); r.ok(); await tick(); }
  check('never more than two downloads at once, until every planned size is in', maxOpen <= 2 && want.every(([k, v]) => v[0] === 256 || order.includes(Wm.txFile(k, v[0]))), `${order.length} files`);
  check('the walls now show the planned size', px(mapOf('sc_plaster').file) === plan.sc_plaster[0] && px(mapOf('sc_terrazzo').file) === plan.sc_terrazzo[0], [mapOf('sc_plaster').file, mapOf('sc_terrazzo').file].join(' '));
  const cached = Wm.txCached().map(fileOf), used = [...W.txUsed].map(fileOf), should = want.flatMap(([k, v]) => [Wm.txFile(k, v[0]), ...(v[1] ? [Wm.txFile(k, v[1], true)] : [])]);
  check('each stand-in left the cache as its full-size map landed; what stays is exactly the plan', should.every((f) => cached.includes(f)) && cached.filter((f) => !/detail/.test(f)).every((f) => should.includes(f)) && used.filter((f) => !/detail/.test(f)).sort().join() === [...should].sort().join(), cached.filter((f) => !should.includes(f)).join(' '));
  // the same map again (a new round, a rebuild after a settings change): everything is already there
  const W2 = build('hospital', 'high'); await tick();
  check('a rebuild on the same tier downloads nothing', reqs.length === 0, reqs.map((r) => r.file).join(' '));
  W2.streamFull(); await tick(); check('and has nothing left to stream', reqs.length === 0);
  // a step down frees the big ones
  const W3 = build('hospital', 'low'); Wm.pruneTx(W3.txUsed); await tick();
  check('stepping down to Performance: the 1024 px maps leave the cache', !Wm.txCached().some((k) => /_1024n?\./.test(k)), Wm.txCached().filter((k) => /_1024/.test(k)).join(' '));
  // leaving a map mid-stream stops the queue
  Wm.txReset(); reqs.length = 0; const W4 = build('barracks', 'high'); reqs.splice(0).forEach((r) => r.ok()); await tick(); W4.streamFull(); await tick(); const open = reqs.length; W4.dispose(); reqs.splice(0).forEach((r) => r.ok()); await tick();
  check('leaving the map stops the queue', open === 2 && reqs.length === 0, `${open} ${reqs.length}`);
  W.dispose(); W2.dispose(); W3.dispose(); Wm.TX.loader = null; Wm.txReset();
}
