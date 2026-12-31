// How far a gun's light file strays from its full file: points on every light triangle (corners pulled in, middle) against the
// nearest full triangle, and the other way round (a part that went missing shows there). Distances as thousandths of the gun's
// length (1 = about 0.9 mm on a rifle). usage: node tools/guns/lowcheck.mjs --game kysgo [--only m4a1,...] [--worst 3]
import { readFileSync } from 'node:fs'; import { join } from 'node:path';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const GAME = arg('game', 'kysgo'), ONLY = arg('only', ''), WORST = +arg('worst', 0);
const CT = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const mul = (a, b) => { const o = new Float64Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const local = (n) => { if (n.matrix) return Float64Array.from(n.matrix); const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return Float64Array.from([(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0, 2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1]); };
// a file's triangles in its own space: Float64Array of 9 per triangle
export function trisOf(file) { const b = readFileSync(file), jl = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + jl).toString('utf8')), o = 20 + jl, bin = b.subarray(o + 8, o + 8 + b.readUInt32LE(o));
  const read = (ai) => { const a = J.accessors[ai], bv = J.bufferViews[a.bufferView], [T, bs] = CT[a.componentType], n = NC[a.type], st = bv.byteStride || bs * n, o0 = (bv.byteOffset || 0) + (a.byteOffset || 0), out = new Float64Array(a.count * n), dv = new DataView(bin.buffer, bin.byteOffset, bin.length);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) { const p = o0 + i * st + k * bs; out[i * n + k] = T === Float32Array ? dv.getFloat32(p, true) : T === Uint16Array ? dv.getUint16(p, true) : T === Uint32Array ? dv.getUint32(p, true) : T === Int16Array ? dv.getInt16(p, true) : T === Uint8Array ? dv.getUint8(p) : dv.getInt8(p); } return out; };
  const out = [], walk = (i, m) => { const n = J.nodes[i], w = mul(m, local(n)); if (n.mesh !== undefined) for (const p of J.meshes[n.mesh].primitives) { const P = read(p.attributes.POSITION), I = p.indices !== undefined ? read(p.indices) : Float64Array.from({ length: P.length / 3 }, (_, k) => k);
      for (let k = 0; k < I.length; k++) { const x = P[I[k] * 3], y = P[I[k] * 3 + 1], z = P[I[k] * 3 + 2]; out.push(w[0] * x + w[4] * y + w[8] * z + w[12], w[1] * x + w[5] * y + w[9] * z + w[13], w[2] * x + w[6] * y + w[10] * z + w[14]); } } for (const c of n.children || []) walk(c, w); };
  for (const r of J.scenes[J.scene || 0].nodes) walk(r, Float64Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])); return Float64Array.from(out); }
function ptTri(px, py, pz, T, o) {   // squared distance from a point to triangle o of T (Ericson)
  const ax = T[o], ay = T[o + 1], az = T[o + 2], abx = T[o + 3] - ax, aby = T[o + 4] - ay, abz = T[o + 5] - az, acx = T[o + 6] - ax, acy = T[o + 7] - ay, acz = T[o + 8] - az, apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz; let u, v;
  if (d1 <= 0 && d2 <= 0) { u = 0; v = 0; } else { const bpx = apx - abx, bpy = apy - aby, bpz = apz - abz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) { u = 1; v = 0; } else { const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { u = d1 / (d1 - d3); v = 0; } else { const cpx = apx - acx, cpy = apy - acy, cpz = apz - acz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) { u = 0; v = 1; } else { const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { u = 0; v = d2 / (d2 - d6); } else { const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { v = (d4 - d3) / (d4 - d3 + d5 - d6); u = 1 - v; } else { const dn = 1 / (va + vb + vc); u = vb * dn; v = vc * dn; } } } } } }
  const qx = ax + abx * u + acx * v - px, qy = ay + aby * u + acy * v - py, qz = az + abz * u + acz * v - pz; return qx * qx + qy * qy + qz * qz; }
// distances from sample points of A's triangles to the surface B (a grid over B's triangles)
// (every: only each n-th triangle of A, for a quick check)
export function deviation(A, B, len, every = 1) { const cell = len / 60, grid = new Map(), key = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512), nb = B.length / 9;
  for (let t = 0; t < nb; t++) { const o = t * 9, lo = [0, 1, 2].map((k) => Math.floor(Math.min(B[o + k], B[o + 3 + k], B[o + 6 + k]) / cell)), hi = [0, 1, 2].map((k) => Math.floor(Math.max(B[o + k], B[o + 3 + k], B[o + 6 + k]) / cell));
    for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) { const q = key(i, j, k); let l = grid.get(q); if (!l) grid.set(q, l = []); l.push(o); } }
  const near = (x, y, z) => { const ci = Math.floor(x / cell), cj = Math.floor(y / cell), ck = Math.floor(z / cell); let best = Infinity; for (let r = 0; r < 40; r++) { if (best < ((r - 1) * cell) ** 2 && r > 0) break;
      for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) for (let k = ck - r; k <= ck + r; k++) { if (Math.max(Math.abs(i - ci), Math.abs(j - cj), Math.abs(k - ck)) !== r) continue; const l = grid.get(key(i, j, k)); if (l) for (const o of l) { const d = ptTri(x, y, z, B, o); if (d < best) best = d; } } } return Math.sqrt(best); };
  const ds = [], na = A.length / 9; for (let t = 0; t < na; t += every) { const o = t * 9, cx = (A[o] + A[o + 3] + A[o + 6]) / 3, cy = (A[o + 1] + A[o + 4] + A[o + 7]) / 3, cz = (A[o + 2] + A[o + 5] + A[o + 8]) / 3; let m = near(cx, cy, cz);
    for (let k = 0; k < 3; k++) for (const f of [0.5, 0.15]) m = Math.max(m, near(cx + (A[o + k * 3] - cx) * (1 - f) , cy + (A[o + k * 3 + 1] - cy) * (1 - f), cz + (A[o + k * 3 + 2] - cz) * (1 - f))); ds.push(m); }
  const s = Float64Array.from(ds).sort(); return { max: s[s.length - 1] / len * 1000, p99: s[Math.floor(s.length * 0.99)] / len * 1000, over: ds.filter((d) => d / len * 1000 > 2).length, ds }; }
if (process.argv[1] && process.argv[1].endsWith('lowcheck.mjs')) {
  const man = JSON.parse(readFileSync(join(GAME, 'models/manifest.json'), 'utf8'));
  for (const id of ONLY ? ONLY.split(',') : Object.keys(man).filter((k) => man[k].kind === 'gun')) { const e = man[id], hi = trisOf(join(GAME, e.files.hi)), lo = trisOf(join(GAME, e.files.lo)); let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < hi.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], hi[i + k]); mx[k] = Math.max(mx[k], hi[i + k]); }
    const len = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]), a = deviation(lo, hi, len), b = deviation(hi, lo, len);
    console.log(`${id}: light ${lo.length / 9} of ${hi.length / 9} triangles; light off the full: worst ${a.max.toFixed(2)}, 99% within ${a.p99.toFixed(2)}, ${a.over} faces over 2; full off the light: worst ${b.max.toFixed(2)}, 99% within ${b.p99.toFixed(2)}, ${b.over} faces over 2 (thousandths of the length)`);
    if (WORST) { const idx = a.ds.map((d, i) => [d, i]).sort((x, y) => y[0] - x[0]).slice(0, WORST); for (const [d, i] of idx) console.log('   light face', i, (d / len * 1000).toFixed(2), Array.from(lo.subarray(i * 9, i * 9 + 9), (x) => ((x - mn[0]) / len).toFixed(3)).join(' ')); } }
}
