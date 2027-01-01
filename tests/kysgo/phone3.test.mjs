// phone3: draw calls on phones. A phone on Medium / High buckets the world in 128 m chunks and joins a material's set
// dressing to its surfaces, so a material is one draw for most of a map; what is drawn is the same geometry as desktop
// (the same triangles per material, the same dressing along the same walls). Desktop, Ultra and Xbox keep 32 m chunks.
import { check } from './env.mjs';
import { readFileSync, existsSync } from 'node:fs';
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
  // sharpening on phones eased: 0.12, and none on a lone texel-sized speck (camouflage print, asphalt and brick grit); Ultra keeps its own
  { const d = gfxOf('high', 'iphone').postDefines(), dm = gfxOf('medium', 'iphone').postDefines(), du = gfxOf('ultra', 'desktop').postDefines(), GJ = readFileSync(new URL('game.js', K), 'utf8');
    check('phone sharpening: 0.12 with the speck cut-off between 1 and 2.5 (laplacian over local range)', d.SHARP_K === '0.120' && d.SHARP_LO === '1.00' && d.SHARP_HI === '2.50' && dm.SHARP_K === '0.120', JSON.stringify([d.SHARP_K, d.SHARP_LO, d.SHARP_HI]));
    check('Ultra: no phone sharpening defines (its own fixed amount)', !('SHARP_K' in du) && !('SHARP_LO' in du));
    check('game: the phone sharpening weight falls to nothing on specks', /wgt = -amp \* SHARP_K \* \(1\.0 - smoothstep\(SHARP_LO, SHARP_HI, busy\)\)/.test(GJ)); }
  // Android: strong GPUs (by the name the browser reports) start on the phone fit of High / Medium once; weak or unnamed stay on Performance 0.75x
  { const AUA = 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
    const fake = (name) => ({ capabilities: { isWebGL2: true, getMaxAnisotropy: () => 16, maxSamples: 4 }, extensions: { has: () => true }, getContext: () => ({ getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }), getParameter: () => name, RENDERER: 2 }) });
    const start = (name) => { for (const k of ['cs:autoq', 'cs:and1', 'cs:ios1', 'cs:boot', 'cs:bootk', 'cs:igpu']) localStorage.removeItem(k); const g = new G.GraphicsSettingsManager(0, { navigator: { userAgent: AUA, hardwareConcurrency: 8, deviceMemory: 8, maxTouchPoints: 5 } }); const t0 = g.tier; g.probe(fake(name)); return { t0, t: g.tier, fit: !!(g.p.pixel && g.p.pixel.phone), px: g.pixelBand(3, 412, 915).start, people: !!g.p.people, hq: !!g.p.hqModels }; };
    const res = Object.fromEntries([['Adreno (TM) 740', 'high'], ['ANGLE (Qualcomm, Adreno (TM) 750, OpenGL ES 3.2)', 'high'], ['Mali-G715-Immortalis MC11', 'high'], ['Samsung Xclipse 920', 'high'], ['Adreno (TM) 660', 'medium'], ['Mali-G78 MP20', 'medium'],
      ['Adreno (TM) 619', 'low'], ['Mali-G57 MC2', 'low'], ['PowerVR Rogue GE8320', 'low'], ['', 'low']].map(([n, want]) => [n || '(none)', { want, ...start(n) }]));
    check('Android strong GPUs start on the phone fit of High or Medium with real models and people; the rest stay on Performance', Object.values(res).every((r) => r.t0 === 'low' && r.t === r.want && (r.want === 'low' ? !r.fit : r.fit && r.people && r.hq)), Object.entries(res).map(([n, r]) => `${n}: ${r.t}`).join(', '));
    check('a weak Android phone still draws 0.75x (as live)', Math.abs(res['Adreno (TM) 619'].px - 0.75) < 0.01, res['Adreno (TM) 619'].px);
    const again = (() => { localStorage.setItem('cs:and1', '1'); localStorage.setItem('cs:autoq', '0.75'); const g = new G.GraphicsSettingsManager(0, { navigator: { userAgent: AUA, hardwareConcurrency: 8, deviceMemory: 8 } }); g.probe(fake('Adreno (TM) 740')); return g.tier; })();
    check('once only: a strong phone that Auto has stepped down keeps what it earned', again === 'low', again);
    for (const k of ['cs:autoq', 'cs:and1']) localStorage.removeItem(k); }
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
  // first load on a phone: the light soldiers and their far level are asked for first; the full files only when the game says
  // (game.js: 1.5 s after the loading card has gone); desktop keeps full-then-light
  { const C = await import(new URL('chars.js?phone3', K)), GLB = await import(new URL('glb.js', K)), asked = [], real = globalThis.fetch, cib = globalThis.createImageBitmap, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    globalThis.fetch = async (u) => { asked.push(String(u)); const f = new URL(String(u), K); if (!existsSync(f)) return { ok: false }; const b = readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString()), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
    globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
    GLB.forgetModels();   // (a fresh chars.js above: the earlier checks have its soldier files cached)
    try {
      check('chars.js offers the full soldiers on their own (loadSoldierFull)', typeof C.loadSoldierFull === 'function');
      C.loadChars(true, true); for (let k = 0; k < 300 && !asked.some((u) => /operator2?_far/.test(u)); k++) await sleep(10); await sleep(50);
      const full = (u) => /models\/operator2?\.glb$/.test(u), lo = asked.filter((u) => /operator2?_lo\.glb$/.test(u)), far = asked.filter((u) => /operator2?_far\.glb$/.test(u));
      check('phone start: both light soldiers and both far levels asked for, no full soldier file yet', lo.length === 2 && far.length === 2 && !asked.some(full), asked.filter((u) => /operator/.test(u)).join(' '));
      C.loadSoldierFull(); for (let k = 0; k < 100 && asked.filter(full).length < 2; k++) await sleep(10);
      check('loadSoldierFull then asks for both full soldier files', asked.filter(full).length === 2, asked.filter(full).join(' '));
    } finally { globalThis.fetch = real; globalThis.createImageBitmap = cib; GLB.forgetModels(); }
    const G2 = readFileSync(new URL('game.js', K), 'utf8');
    check('game.js: a phone starts light-first and asks for the full soldiers after the card has gone', /loadChars\(P\.hqModels \? true : undefined, gfx\.mobile\)/.test(G2) && /\(!lc \|\| !lc\.open\)[^\n]*loadSoldierFull\(\)/.test(G2)); }
}
