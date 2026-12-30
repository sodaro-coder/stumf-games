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
  check('every painted set ships colour and normal at 1024, 512 and 256', miss.length === 0, miss.join(' '));
  const old = []; for (const k of Wm.MAT_LIST.concat(['dustwall', 'dustsand'])) for (const n of [false, true]) if (!has(txFile(k, 256, n))) old.push(k);
  check('every older set has its 256 px stand-in (what a map shows first)', old.length === 0, old.join(' '));
  for (const id of ORIGINALS) for (const [k, v] of Object.entries(MAPS[id].build().photos || {})) if (!SETS.has(v[0]) || !(v[1] > 0)) { check(`${id}: ${k} names a known set and a tile size`, false, String(v)); }

  console.log('environments: every original map at every tier');
  const BUDGET = { potato: 12, low: 12, medium: 40, high: 40, ultra: 72 }, DL = { potato: 0.7, low: 0.7, medium: 2.5, high: 2.5, ultra: 4.5 };   // MB: GPU (estimated, RGBA8 + mipmaps), download per map (measured file sizes)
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
  { const W = build('hospital', 'high'), p = W.txPlan; check('hospital on High: walls, floor and ceiling get the full colour size; a scrap of grass gets 256', p.plaster2[0] === 1024 && p.ceiling[0] === 1024 && p.vinyl[0] === 1024 && p.grass[0] === 256 && p.grass[1] === 0, JSON.stringify({ plaster2: p.plaster2, vinyl: p.vinyl, ceiling: p.ceiling, grass: p.grass })); W.dispose(); }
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
