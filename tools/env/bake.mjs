// usage: node tools/env/bake.mjs [--check] [map ...]   the offline light bake (lightbake.js, full quality, 6 texels per
// metre) for the original maps, written as kysgo/bake_<map>.lmz (planar RGBA, each row delta-coded, gzipped: world.js
// undoes it) with its entry in bake_data.js. --check only compares what is shipped with a fresh bake.
// Runs on the tests' browser stand-ins so the skyline is raised exactly as in the game.
import '../../tests/kysgo/env.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K)), { buildWorld } = await import(new URL('world.js', K)), { BAKE } = await import(new URL('bake_data.js', K));
const COPIED = ['dust', 'spaghettown', 'bazaar', 'overpants', 'nuke', 'ship', 'crust', 'yacht', 'range', 'town'];
const args = process.argv.slice(2), check = args.includes('--check'), ids = args.filter((a) => a[0] !== '-');
const todo = ids.length ? ids : Object.keys(MAPS).filter((id) => !COPIED.includes(id) && id !== 'club');
export const encode = (data, TW, TD) => { const n = TW * TD, src = new Uint8Array(n * 4); for (let c = 0; c < 4; c++) for (let y = 0; y < TD; y++) { let p = 0; const o = c * n + y * TW; for (let x = 0; x < TW; x++) { const v = data[(y * TW + x) * 4 + c]; src[o + x] = (v - p) & 255; p = v; } } return gzipSync(src, { level: 9 }); };
export const decode = (buf, TW, TD) => { const src = gunzipSync(buf), n = TW * TD, out = new Uint8Array(n * 4); for (let c = 0; c < 4; c++) for (let y = 0; y < TD; y++) { let v = 0; const o = c * n + y * TW; for (let x = 0; x < TW; x++) { v = (v + src[o + x]) & 255; out[(y * TW + x) * 4 + c] = v; } } return out; };
let text = readFileSync(new URL('bake_data.js', K), 'utf8');
for (const id of (process.argv[1] && process.argv[1].endsWith("bake.mjs") ? todo : [])) {
  const t0 = performance.now(), W = buildWorld({ tex: { canvas: () => null } }, MAPS[id], new THREE.Scene(), 1, { bakeFull: true, bakeK: 6, probes: false, streamDelay: 1e9 }), b = W.bakeOut; W.dispose();
  const old = BAKE[id];
  if (check) {
    if (!old || old.key !== b.key || old.TW !== b.TW) { console.log(id, 'no shipped bake for this map and sun', old && old.key, b.key); continue; }
    const cur = decode(readFileSync(new URL(old.file, K)), old.TW, old.TD), diff = [0, 0, 0, 0], big = [0, 0, 0, 0];
    for (let i = 0; i < cur.length; i++) { const dv = Math.abs(cur[i] - b.data[i]); if (dv) diff[i & 3]++; if (dv > 8) big[i & 3]++; }
    console.log(id, `${b.TW}x${b.TD}`, 'texels differing per channel (any / by more than 8 of 255):', diff.map((v, c) => `${'RGBA'[c]} ${v}/${big[c]}`).join('  '), `of ${b.TW * b.TD}`);
    continue;
  }
  const gz = encode(b.data, b.TW, b.TD), file = `bake_${id}.lmz`, entry = { key: b.key, K: b.K, TW: b.TW, TD: b.TD, file, enc: 'pd1', kb: Math.round(gz.length / 1024) };
  writeFileSync(new URL(file, K), gz);
  const re = new RegExp(`"${id}":\\{[^}]*\\}`), js = `"${id}":${JSON.stringify(entry)}`;
  text = re.test(text) ? text.replace(re, js) : text.replace(/\};\s*$/, `,${js}};\n`);
  console.log(id, `${b.TW}x${b.TD}`, gz.length, 'bytes', (performance.now() - t0).toFixed(0), 'ms', b.key);
}
if (!check && process.argv[1] && process.argv[1].endsWith("bake.mjs")) writeFileSync(new URL("bake_data.js", K), text);
if (process.argv[1] && process.argv[1].endsWith("bake.mjs")) process.exit(0);
