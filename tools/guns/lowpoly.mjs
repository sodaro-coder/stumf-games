// The light version of a gun model (models/<id>_lo.glb: what a soldier carries and what lies on the ground), rebuilt
// from the full file. The old light files came from a clustering pass that tore thin, pierced parts to shards (the M4's
// handguard and foregrip, the sawed-off's barrel) and smeared texture across seams (the AK's magazine took the wood's
// red). Here: edge collapse by quadric error over the whole gun at once, in the gun's own space, so the triangle budget
// goes where the shape needs it. A collapse moves one end of an edge onto the other, so every point left is an original
// point with its own normal and uv; points that share a place move together, each mesh and each side of a seam keeping
// its own; a collapse is refused when it would flip or fold a face, slide a corner across a uv island or a hard edge,
// or pull an open edge out of shape. The file keeps the full model's nodes, names and materials (so the per-part
// fixes in models.js REAL_FIT find their meshes in the light file too) and the small pictures of the old light file.
// usage: node tools/guns/lowpoly.mjs --game kysgo [--only m4a1,g_sawedoff] [--ratio 0.25] [--min 4500] [--max 12000] [--cap 2e-9] [--strict] [--no-tangents] [--dry]   then: node tools/guns/lowcheck.mjs --game kysgo
//   (pictures are taken from the existing <id>_lo.glb; with none, the full file's are shrunk to --tex 256 and that needs
//   @napi-rs/canvas: run from a folder that has it)
import { readFileSync, writeFileSync, existsSync } from 'node:fs'; import { join } from 'node:path'; import { createRequire } from 'node:module';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, has = (k) => process.argv.includes('--' + k);
const GAME = arg('game', 'kysgo'), ONLY = arg('only', ''), RATIO = +arg('ratio', 0.25), TMIN = +arg('min', 4500), TMAX = +arg('max', 12000), TEX = +arg('tex', 256), CAP = +arg('cap', 2e-9);
const STRICT = /^(g_mag7)$/;   // files whose painted relief leans hard on the old normals: the first round only (more triangles, no dark wedges on the receiver)
export const readGLB = (f) => { const b = readFileSync(f), jl = b.readUInt32LE(12), json = JSON.parse(b.subarray(20, 20 + jl).toString('utf8')), o = 20 + jl; return { json, bin: b.subarray(o + 8, o + 8 + b.readUInt32LE(o)) }; };
export const CT = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
// an accessor's elements as raw bytes, tightly packed (whatever its type and stride)
export function rawOf(G, ai) { const a = G.json.accessors[ai], bv = G.json.bufferViews[a.bufferView], sz = CT[a.componentType][1] * NC[a.type], st = bv.byteStride || sz, o0 = (bv.byteOffset || 0) + (a.byteOffset || 0), out = Buffer.alloc(a.count * sz);
  if (a.sparse) throw new Error('sparse accessor'); for (let i = 0; i < a.count; i++) G.bin.copy(out, i * sz, o0 + i * st, o0 + i * st + sz); return { raw: out, sz, a }; }
export function floatsOf(G, ai) { const { raw, a } = rawOf(G, ai), [T] = CT[a.componentType], src = new T(raw.buffer, raw.byteOffset, raw.length / T.BYTES_PER_ELEMENT), out = new Float64Array(src.length);
  const k = a.normalized ? (T === Uint8Array ? 1 / 255 : T === Uint16Array ? 1 / 65535 : T === Int8Array ? 1 / 127 : T === Int16Array ? 1 / 32767 : 1) : 1; for (let i = 0; i < src.length; i++) out[i] = src[i] * k; return out; }
export const mul = (a, b) => { const o = new Float64Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
export const local = (n) => { if (n.matrix) return Float64Array.from(n.matrix); const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return Float64Array.from([(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0, 2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1]); };

// ---- the collapse. wedges: P (the gun's space, 3 each), N, U, prim (which primitive a wedge belongs to); T: triangles as wedge indices
export function lowpoly({ P, N, U, prim, T: T0 }, target, log = null, CAP = 2e-9, strict = false) {
  const nw = prim.length, nt0 = T0.length / 3; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < nw; i++) { x0 = Math.min(x0, P[i * 3]); x1 = Math.max(x1, P[i * 3]); y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); z0 = Math.min(z0, P[i * 3 + 2]); z1 = Math.max(z1, P[i * 3 + 2]); }
  const diag = Math.hypot(x1 - x0, y1 - y0, z1 - z0) || 1, q = 1 / (diag * 2e-5), gid = new Int32Array(nw), gp = [], seen = new Map();   // points within 1/50000 of the gun's size are one place
  for (let i = 0; i < nw; i++) { const k = Math.round(P[i * 3] * q) + ',' + Math.round(P[i * 3 + 1] * q) + ',' + Math.round(P[i * 3 + 2] * q); let id = seen.get(k); if (id === undefined) { id = gp.length; seen.set(k, id); gp.push(i); } gid[i] = id; }
  const ng = gp.length, X = (v) => P[gp[v] * 3], Y = (v) => P[gp[v] * 3 + 1], Z = (v) => P[gp[v] * 3 + 2];
  const T = Int32Array.from(T0), alive = new Uint8Array(nt0).fill(1), tri = Array.from({ length: ng }, () => []), Q = new Float64Array(ng * 10), ver = new Int32Array(ng), dead = new Uint8Array(ng), open = new Uint8Array(ng);
  const addQ = (v, a, b, c, d, w) => { const o = v * 10; Q[o] += a * a * w; Q[o + 1] += a * b * w; Q[o + 2] += a * c * w; Q[o + 3] += a * d * w; Q[o + 4] += b * b * w; Q[o + 5] += b * c * w; Q[o + 6] += b * d * w; Q[o + 7] += c * c * w; Q[o + 8] += c * d * w; Q[o + 9] += d * d * w; };
  const nrmOf = (a, b, c, o) => { const ux = X(b) - X(a), uy = Y(b) - Y(a), uz = Z(b) - Z(a), vx = X(c) - X(a), vy = Y(c) - Y(a), vz = Z(c) - Z(a); o[0] = uy * vz - uz * vy; o[1] = uz * vx - ux * vz; o[2] = ux * vy - uy * vx; return Math.hypot(o[0], o[1], o[2]); };
  const n0 = [0, 0, 0], n1 = [0, 0, 0], ecount = new Map(), ek = (a, b) => (a < b ? a * ng + b : b * ng + a);
  // what each face was at the start: its direction, how far its corners' normals leaned from it, and how far its picture has slid since (the checks below
  // measure against these, not against the face as the last collapse left it: small allowed steps added up to a smeared decal and a creased panel)
  const F0 = new Float32Array(nt0 * 3), lean0 = new Float32Array(nt0).fill(1), slid = new Float32Array(nt0), slidOn = new Float32Array(nt0);
  let nt = 0;
  for (let t = 0; t < nt0; t++) { const a = gid[T[t * 3]], b = gid[T[t * 3 + 1]], c = gid[T[t * 3 + 2]]; if (a === b || b === c || a === c) { alive[t] = 0; continue; } nt++; tri[a].push(t); tri[b].push(t); tri[c].push(t);
    const l = nrmOf(a, b, c, n0); if (l > 1e-14) { const nx = n0[0] / l, ny = n0[1] / l, nz = n0[2] / l, d = -(nx * X(a) + ny * Y(a) + nz * Z(a)); for (const v of [a, b, c]) addQ(v, nx, ny, nz, d, l * 0.5);
      F0[t * 3] = nx; F0[t * 3 + 1] = ny; F0[t * 3 + 2] = nz; for (let k = 0; k < 3; k++) { const w = T[t * 3 + k]; lean0[t] = Math.min(lean0[t], nx * N[w * 3] + ny * N[w * 3 + 1] + nz * N[w * 3 + 2]); } }
    for (const [p, r] of [[a, b], [b, c], [c, a]]) { const k = ek(p, r), e = ecount.get(k); if (e) e[0]++; else ecount.set(k, [1, p, r, t]); } }
  for (const [n, p, r, t] of ecount.values()) if (n === 1) {   // an open edge (a plate's rim, a pierced shroud's holes): a stiff plane through it, square to its face
    const a = gid[T[t * 3]], b = gid[T[t * 3 + 1]], c = gid[T[t * 3 + 2]], l = nrmOf(a, b, c, n0); if (l < 1e-14) continue; const ex = X(r) - X(p), ey = Y(r) - Y(p), ez = Z(r) - Z(p), el = Math.hypot(ex, ey, ez) || 1;
    let nx = ey * n0[2] - ez * n0[1], ny = ez * n0[0] - ex * n0[2], nz = ex * n0[1] - ey * n0[0]; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl; const d = -(nx * X(p) + ny * Y(p) + nz * Z(p)), w = el * el * 30; addQ(p, nx, ny, nz, d, w); addQ(r, nx, ny, nz, d, w); open[p] = open[r] = 1; }
  const cost = (u, v) => { const x = X(v), y = Y(v), z = Z(v); let s = 0; for (const o of [u * 10, v * 10]) s += Q[o] * x * x + 2 * Q[o + 1] * x * y + 2 * Q[o + 2] * x * z + 2 * Q[o + 3] * x + Q[o + 4] * y * y + 2 * Q[o + 5] * y * z + 2 * Q[o + 6] * y + Q[o + 7] * z * z + 2 * Q[o + 8] * z + Q[o + 9]; return Math.max(0, s) + 1e-9 * ((X(u) - x) ** 2 + (Y(u) - y) ** 2 + (Z(u) - z) ** 2); };
  const H = []; const push = (e) => { let i = H.length; H.push(e); while (i > 0) { const p = (i - 1) >> 1; if (H[p][0] <= e[0]) break; H[i] = H[p]; i = p; } H[i] = e; };
  const pop = () => { const top = H[0], e = H.pop(); if (H.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= e[0]) break; H[i] = H[c]; i = c; } H[i] = e; } return top; };
  const around = (v) => { const s = new Set(); for (const t of tri[v]) if (alive[t]) for (let k = 0; k < 3; k++) { const w = gid[T[t * 3 + k]]; if (w !== v) s.add(w); } return s; };
  const offer = (u, v) => { if (!(open[u] && !open[v])) push([cost(u, v), u, v, ver[u], ver[v]]); if (!(open[v] && !open[u])) push([cost(v, u), v, u, ver[v], ver[u]]); };   // a point on an open edge only ever slides along that edge
  for (const [, p, r] of ecount.values()) offer(p, r);
  const why = { stale: 0, pinch: 0, flip: 0, seam: 0, hard: 0, slide: 0, fold: 0 }, UVTOL = +(process.env.UVTOL || 0.006), SURF = +(process.env.SURF || 0.0015), cap = CAP * diag ** 4; let last = 0, NK = 0.92, NF = 0.965, ND = 0.05, FK = 0.6, UVT = UVTOL, SRF = SURF;
  // three rounds: first only what leaves the light on every face as it was; then, while the count is still over, with more give in the shading, and last a little in how far the picture may slide (never in shape or seams)
  for (const round of strict ? [0] : [0, 1, 2]) { if (round) { if (nt <= target) break; if (round === 1) { NK = 0.6; NF = 0.8; ND = 0.15; FK = 0.25; } else { NK = 0.45; NF = -1; ND = 0.25; FK = 0.1; UVT = UVTOL * 1.5; SRF = SURF * 2; } H.length = 0; const seen = new Set(); for (let t = 0; t < nt0; t++) if (alive[t]) for (let k = 0; k < 3; k++) { const p = gid[T[t * 3 + k]], r = gid[T[t * 3 + (k + 1) % 3]], e = ek(p, r); if (!seen.has(e)) { seen.add(e); offer(p, r); } } }
  while (nt > target && H.length) { const [co, u, v, vu, vv] = pop(); if (co > cap) break; if (dead[u] || dead[v] || ver[u] !== vu || ver[v] !== vv) { why.stale++; continue; }   // (past the cap what is left would cost shape that shows: stop short of the count instead)
    const au = around(u), av = around(v); if (!au.has(v)) continue; let common = 0; for (const w of au) if (av.has(w)) common++; if (common > 2) { why.pinch++; continue; }
    if (open[u]) { const k = ecount.get(ek(u, v)); if (!k || k[0] !== 1) continue; }   // (along the open edge itself, not across a plate from rim to rim)
    let ok = true; const wmap = new Map(), gone = [], moved = [], el = Math.hypot(X(u) - X(v), Y(u) - Y(v), Z(u) - Z(v));
    for (const t of tri[u]) if (alive[t]) { const c = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]], gs = c.map((w) => gid[w]), iu = gs.indexOf(u), iv = gs.indexOf(v);
      if (iv >= 0) { gone.push(t); wmap.set(c[iu], c[iv]); continue; } moved.push(t);
      { const x = gs[(iu + 1) % 3], y = gs[(iu + 2) % 3]; let dup = false; for (const t2 of tri[v]) if (alive[t2]) { const a2 = gid[T[t2 * 3]], b2 = gid[T[t2 * 3 + 1]], c2 = gid[T[t2 * 3 + 2]]; if ((a2 === x || b2 === x || c2 === x) && (a2 === y || b2 === y || c2 === y)) { dup = true; break; } } if (dup) { ok = false; why.pinch++; break; } }   // the face would land on one that is already there (a shell closing flat on itself: an ammunition box folded away to nothing)
      const l0 = nrmOf(gs[0], gs[1], gs[2], n0), g2 = gs.slice(); g2[iu] = v; const l1 = nrmOf(g2[0], g2[1], g2[2], n1); if (l1 < 1e-16 || (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2]) < 0.45 * l0 * l1 || (F0[t * 3] * n1[0] + F0[t * 3 + 1] * n1[1] + F0[t * 3 + 2] * n1[2]) < FK * l1) { ok = false; why.flip++; break; } }
    if (!ok) continue;
    const vw = []; { const s = new Set(); for (const t of tri[v]) if (alive[t]) for (let k = 0; k < 3; k++) { const w = T[t * 3 + k]; if (gid[w] === v && !s.has(w)) { s.add(w); vw.push(w); } } }
    for (const t of moved) { for (let k = 0; k < 3 && ok; k++) { const w = T[t * 3 + k]; if (gid[w] !== u || wmap.has(w)) continue;
      // this corner has no face on the edge (the far side of a seam, another mesh, the other face of a hard edge): it goes to the
      // corner at v that carries on its own surface: the same primitive, nearly the same normal, a uv no further than the edge is long there
      let dens = 0; for (let j = 0; j < 3; j++) { const a = T[t * 3 + j], b = T[t * 3 + (j + 1) % 3], d3 = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); if (d3 > 1e-12) dens = Math.max(dens, Math.hypot(U[a * 2] - U[b * 2], U[a * 2 + 1] - U[b * 2 + 1]) / d3); }
      let to = -1, bc = 1e9, bd = 0, bn = 0; for (const c of vw) { if (prim[c] !== prim[w]) continue; const d = Math.hypot(U[c * 2] - U[w * 2], U[c * 2 + 1] - U[w * 2 + 1]), nd = N[c * 3] * N[w * 3] + N[c * 3 + 1] * N[w * 3 + 1] + N[c * 3 + 2] * N[w * 3 + 2], s = d / (dens * el + 1e-4) + (1 - nd) * 2; if (s < bc) { bc = s; to = c; bd = d; bn = nd; } }
      if (to < 0 || bd > 2.5 * dens * el + 0.003) { ok = false; why.seam++; break; } if (bn < 0.55) { ok = false; why.hard++; break; } wmap.set(w, to); } if (!ok) break; }
    if (!ok) continue;
    for (const [w, to] of wmap) if (prim[w] !== prim[to]) { ok = false; break; } if (!ok) { why.seam++; continue; }
    // the picture must not slide: each face that moves carries its own flat mapping from place to uv; where that mapping puts v's place
    // has to be the uv the corner gets there (a flat panel costs no shape wherever its points go, but its decals smeared: the P90's side)
    const slips = [];
    for (const t of moved) { let ku = -1; for (let k = 0; k < 3; k++) if (gid[T[t * 3 + k]] === u) ku = k; const a = T[t * 3 + ku], b = T[t * 3 + (ku + 1) % 3], c = T[t * 3 + (ku + 2) % 3], to = wmap.get(a);
      { // and the light must not fold: a corner's own normal has to stay near its face's (bevelled steel carries normals that lean far from the faces: a long new face between two of them shaded as a crease)
        const gb = gid[b], gc = gid[c], l1 = nrmOf(v, gb, gc, n1); if (l1 > 1e-16) { const d = (w) => (n1[0] * N[w * 3] + n1[1] * N[w * 3 + 1] + n1[2] * N[w * 3 + 2]) / l1, lim = Math.min(NK, lean0[t] - ND);
          if (d(to) < lim || d(b) < lim || d(c) < lim) { ok = false; why.fold++; break; } } }
      const e1x = P[b * 3] - P[a * 3], e1y = P[b * 3 + 1] - P[a * 3 + 1], e1z = P[b * 3 + 2] - P[a * 3 + 2], e2x = P[c * 3] - P[a * 3], e2y = P[c * 3 + 1] - P[a * 3 + 1], e2z = P[c * 3 + 2] - P[a * 3 + 2], dx = P[to * 3] - P[a * 3], dy = P[to * 3 + 1] - P[a * 3 + 1], dz = P[to * 3 + 2] - P[a * 3 + 2];
      const d11 = e1x * e1x + e1y * e1y + e1z * e1z, d12 = e1x * e2x + e1y * e2y + e1z * e2z, d22 = e2x * e2x + e2y * e2y + e2z * e2z, p1 = dx * e1x + dy * e1y + dz * e1z, p2 = dx * e2x + dy * e2y + dz * e2z, det = d11 * d22 - d12 * d12; if (det < 1e-9 * d11 * d22 || det <= 0) continue;   // (a sliver says nothing)
      const s1 = (p1 * d22 - p2 * d12) / det, s2 = (p2 * d11 - p1 * d12) / det, pu = U[a * 2] + s1 * (U[b * 2] - U[a * 2]) + s2 * (U[c * 2] - U[a * 2]), pv = U[a * 2 + 1] + s1 * (U[b * 2 + 1] - U[a * 2 + 1]) + s2 * (U[c * 2 + 1] - U[a * 2 + 1]);
      { // the light's own field: the files' pictures of small relief are painted against the normals as they ran between the old points; where u was, the new face's
        // blend of its corners' normals has to be near the normal u had (a flat receiver side with leaning corners shaded as a dark wedge once its inner points went)
        const fx = P[b * 3] - P[to * 3], fy = P[b * 3 + 1] - P[to * 3 + 1], fz = P[b * 3 + 2] - P[to * 3 + 2], gx = P[c * 3] - P[to * 3], gy = P[c * 3 + 1] - P[to * 3 + 1], gz = P[c * 3 + 2] - P[to * 3 + 2], hx = -dx, hy = -dy, hz = -dz;
        const f11 = fx * fx + fy * fy + fz * fz, f12 = fx * gx + fy * gy + fz * gz, f22 = gx * gx + gy * gy + gz * gz, q1 = hx * fx + hy * fy + hz * fz, q2 = hx * gx + hy * gy + hz * gz, dd = f11 * f22 - f12 * f12;
        if (dd > 1e-9 * f11 * f22) { const wb = (q1 * f22 - q2 * f12) / dd, wc = (q2 * f11 - q1 * f12) / dd, wa = 1 - wb - wc; if (wa > -0.02 && wb > -0.02 && wc > -0.02) { let nx = wa * N[to * 3] + wb * N[b * 3] + wc * N[c * 3], ny = wa * N[to * 3 + 1] + wb * N[b * 3 + 1] + wc * N[c * 3 + 1], nz = wa * N[to * 3 + 2] + wb * N[b * 3 + 2] + wc * N[c * 3 + 2]; const nl = Math.hypot(nx, ny, nz) || 1;
            if ((nx * N[a * 3] + ny * N[a * 3 + 1] + nz * N[a * 3 + 2]) / nl < NF) { ok = false; why.fold++; break; } } } }
      const sl = Math.hypot(pu - U[to * 2], pv - U[to * 2 + 1]), au = Math.abs((U[b * 2] - U[a * 2]) * (U[c * 2 + 1] - U[a * 2 + 1]) - (U[b * 2 + 1] - U[a * 2 + 1]) * (U[c * 2] - U[a * 2])), on = sl * Math.sqrt(Math.sqrt(det) / Math.max(au, 1e-30));   // the slide in uv, and as a distance along the surface (a part mapped onto a small patch of the picture shows a small uv slide as a large one)
      if (slid[t] + sl > UVT || slidOn[t] + on > SRF * diag) { ok = false; why.slide++; break; } slips.push(t, sl, on); }
    if (!ok) continue;
    for (let i = 0; i < slips.length; i += 3) { slid[slips[i]] += slips[i + 1]; slidOn[slips[i]] += slips[i + 2]; }
    for (const t of gone) { alive[t] = 0; nt--; } last = co;
    for (const t of moved) { for (let k = 0; k < 3; k++) { const w = T[t * 3 + k]; if (gid[w] === u) T[t * 3 + k] = wmap.get(w); } tri[v].push(t); }
    for (let k = 0; k < 10; k++) Q[v * 10 + k] += Q[u * 10 + k]; dead[u] = 1; tri[u] = []; tri[v] = tri[v].filter((t) => alive[t]); ver[v]++; if (open[u]) open[v] = 1;
    // the open-edge count of v's edges changes with the faces that went: count them again
    for (const w of around(v)) { let n = 0, tt = -1; for (const t of tri[v]) if (alive[t]) { const a = gid[T[t * 3]], b = gid[T[t * 3 + 1]], c = gid[T[t * 3 + 2]]; if (a === w || b === w || c === w) { n++; tt = t; } } ecount.set(ek(v, w), [n, v, w, tt]); offer(v, w); } }
  }
  if (log) log(`    ${nt0} -> ${nt} triangles (wanted ${target}), last cost ${(last / diag ** 4).toExponential(1)} of the size^4; refused: ${JSON.stringify(why)}`);
  return { T, alive, nt };
}

// ---- one file
async function build(id, files) {
  const hiF = join(GAME, files.hi), loF = join(GAME, files.lo), G = readGLB(hiF), J = G.json, old = existsSync(loF) ? readGLB(loF) : null;
  if ((J.extensionsUsed || []).length) throw new Error('extensions: ' + J.extensionsUsed);
  const world = new Map(), walk = (i, m) => { const n = J.nodes[i], w = mul(m, local(n)); world.set(i, w); for (const c of n.children || []) walk(c, w); }; for (const r of J.scenes[J.scene || 0].nodes) walk(r, Float64Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  const meshW = new Map(); J.nodes.forEach((n, i) => { if (n.mesh !== undefined && world.has(i) && !meshW.has(n.mesh)) meshW.set(n.mesh, world.get(i)); if (n.skin !== undefined) throw new Error('skinned'); });
  // every primitive's corners into one list, in the gun's own space
  const prims = []; let nw = 0, nt = 0;
  J.meshes.forEach((m, mi) => { const W = meshW.get(mi); if (!W) return; for (const p of m.primitives) { if ((p.mode ?? 4) !== 4 || p.targets) throw new Error('not plain triangles: ' + m.name);
    const pos = floatsOf(G, p.attributes.POSITION), n = pos.length / 3, nor = p.attributes.NORMAL !== undefined ? floatsOf(G, p.attributes.NORMAL) : null, uv = p.attributes.TEXCOORD_0 !== undefined ? floatsOf(G, p.attributes.TEXCOORD_0) : new Float64Array(n * 2);
    const idx = p.indices !== undefined ? floatsOf(G, p.indices) : Float64Array.from({ length: n }, (_, i) => i); prims.push({ p, W, pos, nor, uv, idx, n, base: nw }); nw += n; nt += idx.length / 3; } });
  const P = new Float64Array(nw * 3), N = new Float64Array(nw * 3), U = new Float64Array(nw * 2), prim = new Int32Array(nw), T = new Int32Array(nt * 3); let to = 0;
  prims.forEach((q, pi) => { const W = q.W; for (let i = 0; i < q.n; i++) { const x = q.pos[i * 3], y = q.pos[i * 3 + 1], z = q.pos[i * 3 + 2], o = (q.base + i) * 3; P[o] = W[0] * x + W[4] * y + W[8] * z + W[12]; P[o + 1] = W[1] * x + W[5] * y + W[9] * z + W[13]; P[o + 2] = W[2] * x + W[6] * y + W[10] * z + W[14];
      if (q.nor) { const a = q.nor[i * 3], b = q.nor[i * 3 + 1], c = q.nor[i * 3 + 2]; let nx = W[0] * a + W[4] * b + W[8] * c, ny = W[1] * a + W[5] * b + W[9] * c, nz = W[2] * a + W[6] * b + W[10] * c; const l = Math.hypot(nx, ny, nz) || 1; N[o] = nx / l; N[o + 1] = ny / l; N[o + 2] = nz / l; } else N[o + 1] = 1;   // (the files' nodes are turned and scaled evenly: no inverse transpose needed)
      U[(q.base + i) * 2] = q.uv[i * 2]; U[(q.base + i) * 2 + 1] = q.uv[i * 2 + 1]; prim[q.base + i] = pi; }
    for (let i = 0; i < q.idx.length; i++) T[to++] = q.base + q.idx[i]; });
  const target = Math.round(Math.min(nt, Math.max(TMIN, Math.min(TMAX, nt * RATIO))));
  console.log(`${id}: ${nt} triangles in ${prims.length} primitives, ${J.nodes.length} nodes`);
  const R = lowpoly({ P, N, U, prim, T }, target, console.log, CAP, STRICT.test(id) || has('strict'));
  if (has('dry')) return { tris: R.nt };
  // ---- write: the full file's JSON with each primitive's data replaced by the corners that are left (raw bytes, so every attribute keeps its type), no tangents, the small pictures
  const chunks = []; let off = 0; const views = [], accs = [], view = (buf, target) => { const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } views.push({ buffer: 0, byteOffset: off, byteLength: buf.length, ...(target ? { target } : {}) }); chunks.push(buf); off += buf.length; return views.length - 1; };
  const remap = new Map(), keepAcc = (ai) => { if (!remap.has(ai)) { const { raw, a } = rawOf(G, ai), o = { ...a, bufferView: view(raw) }; delete o.byteOffset; accs.push(o); remap.set(ai, accs.length - 1); } return remap.get(ai); };
  for (const an of J.animations || []) for (const s of an.samplers) { s.input = keepAcc(s.input); s.output = keepAcc(s.output); }   // (a file's own part animations stay as they are)
  let outT = 0;
  prims.forEach((q, pi) => { const map = new Int32Array(q.n).fill(-1), keep = [], I = [], t0 = prims.slice(0, pi).reduce((s, x) => s + x.idx.length / 3, 0), t1 = t0 + q.idx.length / 3;
    for (let t = t0; t < t1; t++) if (R.alive[t]) for (let k = 0; k < 3; k++) { const w = R.T[t * 3 + k] - q.base; if (w < 0 || w >= q.n) throw new Error('a corner left its primitive'); if (map[w] < 0) { map[w] = keep.length; keep.push(w); } I.push(map[w]); }
    outT += I.length / 3; const attrs = {}; if (has('verbose')) console.log('      primitive', pi, 'of', q.idx.length / 3, 'keeps', I.length / 3);
    for (const [name, ai] of Object.entries(q.p.attributes)) { if (name === 'TANGENT' && has('no-tangents')) continue; const { raw, sz, a } = rawOf(G, ai), buf = Buffer.alloc(keep.length * sz); for (let i = 0; i < keep.length; i++) raw.copy(buf, i * sz, keep[i] * sz, keep[i] * sz + sz);
      const o = { bufferView: view(buf, 34962), componentType: a.componentType, count: keep.length, type: a.type, ...(a.normalized ? { normalized: true } : {}) };
      if (name === 'POSITION') { const mn = [1e30, 1e30, 1e30], mx = [-1e30, -1e30, -1e30]; for (const w of keep) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], q.pos[w * 3 + k]); mx[k] = Math.max(mx[k], q.pos[w * 3 + k]); } if (!keep.length) { mn.fill(0); mx.fill(0); } o.min = mn.map(Math.fround); o.max = mx.map(Math.fround); }
      accs.push(o); attrs[name] = accs.length - 1; }
    const big = keep.length > 65535, ib = Buffer.from((big ? Uint32Array.from(I) : Uint16Array.from(I)).buffer); accs.push({ bufferView: view(ib, 34963), componentType: big ? 5125 : 5123, count: I.length, type: 'SCALAR' });
    q.p.attributes = attrs; q.p.indices = accs.length - 1; });
  for (const m of J.meshes) m.primitives = m.primitives.filter((p) => accs[p.indices] && accs[p.indices].count > 0);
  J.nodes.forEach((n) => { if (n.mesh !== undefined && !J.meshes[n.mesh].primitives.length) delete n.mesh; });   // (a mesh with nothing left would not load; the node stays for its name)
  { const used = new Map(), list = []; J.nodes.forEach((n) => { if (n.mesh === undefined) return; if (!used.has(n.mesh)) { used.set(n.mesh, list.length); list.push(J.meshes[n.mesh]); } n.mesh = used.get(n.mesh); }); J.meshes = list; }
  if ((J.images || []).length) {
    if (old && (old.json.images || []).length === J.images.length) J.images.forEach((im, i) => { const o = old.json.images[i], bv = old.json.bufferViews[o.bufferView]; im.bufferView = view(Buffer.from(old.bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength))); im.mimeType = o.mimeType; delete im.uri; });
    else { const { createCanvas, loadImage } = createRequire(process.cwd() + '/')('@napi-rs/canvas');
      for (const im of J.images) { const bv = J.bufferViews[im.bufferView], img = await loadImage(Buffer.from(G.bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength))), k = Math.min(1, TEX / Math.max(img.width, img.height)), c = createCanvas(Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k)));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); const png = im.mimeType === 'image/png'; im.bufferView = view(png ? c.toBuffer('image/png') : c.toBuffer('image/jpeg', 82)); } } }
  J.accessors = accs; J.bufferViews = views; { const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } } J.buffers = [{ byteLength: off }];
  let js = Buffer.from(JSON.stringify(J), 'utf8'); if (js.length % 4) js = Buffer.concat([js, Buffer.alloc(4 - (js.length % 4), 0x20)]);
  const head = Buffer.alloc(12), h1 = Buffer.alloc(8), h2 = Buffer.alloc(8); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + off, 8); h1.writeUInt32LE(js.length, 0); h1.writeUInt32LE(0x4e4f534a, 4); h2.writeUInt32LE(off, 0); h2.writeUInt32LE(0x004e4942, 4);
  const file = Buffer.concat([head, h1, js, h2, ...chunks]); writeFileSync(loF, file); console.log(`    wrote ${files.lo}: ${outT} triangles, ${(file.length / 1024).toFixed(0)} KB`);
  return { tris: outT, bytes: file.length };
}
if (process.argv[1] && process.argv[1].endsWith('lowpoly.mjs')) {
  const manF = join(GAME, 'models/manifest.json'), man = JSON.parse(readFileSync(manF, 'utf8')), KEEP = /^(kabar|frag|g_(smoke|flash|molotov|incendiary|decoy|c4))$/, ids = ONLY ? ONLY.split(',') : Object.keys(man).filter((k) => man[k].kind === 'gun' && !KEEP.test(k)); let ch = false;   // (the knife, the grenades and the charge keep their light files: those were sound) let ch = false;
  for (const id of ids) { const e = man[id]; if (!e || !e.files.lo) { console.log(id + ': no light file listed'); continue; } const r = await build(id, e.files); if (r.bytes) { e.tris.lo = r.tris; e.bytes.lo = r.bytes; ch = true; } }
  if (ch) writeFileSync(manF, JSON.stringify(man, null, 1));
}
