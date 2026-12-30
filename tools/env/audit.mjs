// usage: node tools/env/audit.mjs [tier ...]   what every original map draws, per graphics tier: drawn area per surface
// material (m2), which picture files that tier asks for and their download size, and an ESTIMATE of their GPU memory
// (RGBA8 with mipmaps: w*h*4*4/3; browsers do not compress JPEG/WebP on the GPU). Runs in node on the tests' browser
// stand-ins: no picture is decoded, so "missing" means the file is not in kysgo/.
import '../../tests/kysgo/env.mjs';
import { statSync, existsSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K)), { buildWorld, MAT_LIST } = await import(new URL('world.js', K)), G = await import(new URL('graphics.js', K));
export const COPIED = ['dust', 'spaghettown', 'bazaar', 'overpants', 'nuke', 'ship', 'crust', 'yacht', 'range', 'town'];
export const ORIGINALS = Object.keys(MAPS).filter((id) => !COPIED.includes(id) && id !== 'club');
const UA = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', hardwareConcurrency: 16, deviceMemory: 8 };
export const sizeOf = (f) => { const m = /_(\d+)n?\.(jpg|webp)$/.exec(f); return m ? +m[1] : 0; };
// one build: { area: {material: m2}, files: [{file, bytes, px, missing}], bytes, gpu }
export function auditMap(id, tier) {
  const gfx = new G.GraphicsSettingsManager(G.QSTEPS[G.TIERS.indexOf(tier)], { navigator: UA }), W = buildWorld({ tex: { canvas: () => null } }, MAPS[id], new THREE.Scene(), gfx.q, gfx.worldOpts());
  const area = {}, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const m of W.chunks) {
    const k = MAT_LIST.find((n) => m.material.uniforms && m.material.uniforms.map.value === W.matTex(n)) || (m.material.map ? 'glow' : 'other'), p = m.geometry.attributes.position, ix = m.geometry.index;
    let s = 0; const n = ix ? ix.count : p.count, at = (i) => (ix ? ix.getX(i) : i); for (let i = 0; i < n; i += 3) { a.fromBufferAttribute(p, at(i)); b.fromBufferAttribute(p, at(i + 1)); c.fromBufferAttribute(p, at(i + 2)); s += b.sub(a).cross(c.sub(a)).length() / 2; }
    area[k] = (area[k] || 0) + s;
  }
  const files = [...new Set([...W.txUsed].map((k) => k.split('|')[0]))].sort().map((file) => { const u = new URL(file, K), ok = existsSync(u), px = sizeOf(file); return { file, px, missing: !ok, bytes: ok ? statSync(u).size : 0, gpu: Math.round(px * px * 4 * 4 / 3) }; });
  // GPU: once streaming has finished only the planned sizes stay (the 256 px stand-ins are dropped): W.txPlan, plus the grit layer
  const gpu = W.txPlan ? Math.round((W.txPlan._gpuMB + (gfx.p.detail ? 4 / 3 : 0)) * 1048576) : files.reduce((s, f) => s + f.gpu, 0);
  const out = { id, tier, area, files, plan: W.txPlan, bytes: files.reduce((s, f) => s + f.bytes, 0), gpu, opts: gfx.worldOpts() };
  W.dispose(); return out;
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const tiers = process.argv.slice(2).length ? process.argv.slice(2) : G.TIERS, mb = (n) => (n / 1048576).toFixed(2);
  for (const tier of tiers) {
    console.log(`\n== ${tier} ==`); const all = new Map();
    for (const id of ORIGINALS) {
      const r = auditMap(id, tier); r.files.forEach((f) => all.set(f.file, f));
      console.log(`${id.padEnd(15)} files ${String(r.files.length).padStart(3)}  download ${mb(r.bytes)} MB (measured)  GPU ~${mb(r.gpu)} MB (estimate)  missing ${r.files.filter((f) => f.missing).map((f) => f.file).join(',') || 'none'}`);
      if (tier === tiers[tiers.length - 1]) console.log('   area m2: ' + Object.entries(r.area).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${Math.round(v)}`).join(', '));
    }
    const f = [...all.values()]; console.log(`all originals together: ${f.length} files, ${mb(f.reduce((s, x) => s + x.bytes, 0))} MB download (measured), ~${mb(f.reduce((s, x) => s + x.gpu, 0))} MB GPU (estimate)`);
  }
  process.exit(0);
}
