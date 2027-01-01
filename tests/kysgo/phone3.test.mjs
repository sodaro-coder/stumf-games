// phone3: draw calls on phones. A phone on Medium / High buckets the world in 128 m chunks and joins a material's set
// dressing to its surfaces, so a material is one draw for most of a map; what is drawn is the same geometry as desktop
// (the same triangles per material, the same dressing along the same walls). Desktop, Ultra and Xbox keep 32 m chunks.
import { check } from './env.mjs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K)), Wm = await import(new URL('world.js', K)), G = await import(new URL('graphics.js', K));
const UA = { iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  xbox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0' };
const gfxOf = (tier, ua) => new G.GraphicsSettingsManager(G.codeOf(tier), { navigator: { userAgent: UA[ua], hardwareConcurrency: 6, deviceMemory: 4, maxTouchPoints: ua === 'iphone' ? 5 : 0 } });
const build = (id, gfx) => Wm.buildWorld({ tex: { canvas: () => null } }, MAPS[id], new THREE.Scene(), gfx.q, { ...gfx.worldOpts(), bakeK: 2, probes: false, streamDelay: 1e9 });
const tally = (W) => { const by = new Map(); let n = 0, v = 0; for (const c of W.chunks) { const g = c.geometry; v += g.attributes.position.count; const t = (g.index ? g.index.count : g.attributes.position.count) / 3, k = c.material.uuid; by.set(k, (by.get(k) || 0) + t); n += t; } return { by, n, v, chunks: W.chunks.length }; };

export default async function () {
  console.log('phone3: world chunks on phones (fewer draws, same geometry)');
  { const ph = gfxOf('high', 'iphone').worldOpts(), pm = gfxOf('medium', 'iphone').worldOpts(), dk = gfxOf('high', 'desktop').worldOpts(), du = gfxOf('ultra', 'desktop').worldOpts(), xb = gfxOf('xbox', 'xbox').worldOpts();
    check('phone High and Medium: 128 m world chunks, dressing joined to its surfaces', ph.chunkTiles === 8 && ph.joinChunks && pm.chunkTiles === 8 && pm.joinChunks, JSON.stringify([ph.chunkTiles, ph.joinChunks, pm.chunkTiles, pm.joinChunks]));
    check('desktop High, Ultra and Xbox keep the 32 m chunks, nothing joined', [dk, du, xb].every((o) => !o.chunkTiles && !o.joinChunks), JSON.stringify([dk, du, xb].map((o) => [o.chunkTiles, o.joinChunks]))); }
  const rows = [];
  for (const id of ['barracks', 'outpost', 'mansion', 'dust']) {
    const a = tally(build(id, gfxOf('high', 'desktop'))), gp = gfxOf('high', 'iphone'), Wp = build(id, gp), b = tally(Wp);
    // a material is one chunk per 128 m square it reaches (most maps are smaller than that); the triangle totals are the desktop build's
    const mats = new Map(); for (const c of Wp.chunks) mats.set(c.material.uuid, (mats.get(c.material.uuid) || 0) + 1);
    const sq = Math.ceil(MAPS[id].build().w / 128) * Math.ceil(MAPS[id].build().d / 128);
    rows.push({ id, before: a.chunks, after: b.chunks, tris: [a.n, b.n], most: Math.max(...mats.values()), sq, verts: [a.v, b.v] });
  }
  check('phone builds: fewer than half the world chunks of desktop on every map checked', rows.every((r) => r.after * 2 < r.before), rows.map((r) => `${r.id} ${r.before}->${r.after}`).join(', '));
  check('phone builds: the same number of world triangles as desktop (same walls, same dressing)', rows.every((r) => r.tris[0] === r.tris[1]), rows.map((r) => `${r.id} ${r.tris.join('/')}`).join(', '));
  check('phone builds: no material in more chunks than the 128 m squares of its map', rows.every((r) => r.most <= r.sq), rows.map((r) => `${r.id} ${r.most}/${r.sq}`).join(', '));
  check('joined chunks keep their index: as many vertices as desktop (shared quad corners not unrolled)', rows.every((r) => r.verts[0] === r.verts[1]), rows.map((r) => `${r.id} ${r.verts.join('/')}`).join(', '));
}
