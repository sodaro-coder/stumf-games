// Lighter versions of a built part for distance and weak tiers: edge collapse by quadric error (Garland-Heckbert), build
// time only. A collapse moves one end of an edge onto the other, so every point that is left is one of the original
// points with its own normal, uv and skin weights untouched: nothing has to be re-skinned or re-unwrapped, and uv seams
// hold (points that share a place are one point to the collapse, each side keeping its own uv). Open edges (cuffs, hems,
// collars, hair cards) are held in shape by a stiff extra plane through each of them; a collapse that would flip a face
// or pinch the surface is refused.
// part: { n, P, N, U, SI, SW, I }  ->  the same shape with about `target` triangles
// wt (optional, a number per point): what a collapse at that point costs is multiplied by it, so a face keeps its triangles while a thigh gives its own up; rim: how stiff an open edge is
export function decimate(g, target, wt = null, rim = 20) {
  const nt0 = g.I.length / 3; if (target >= nt0) return g;
  const P = g.P, nw = g.n, gid = new Int32Array(nw), gp = [], seen = new Map();
  for (let i = 0; i < nw; i++) { const k = Math.round(P[i * 3] * 500) + ',' + Math.round(P[i * 3 + 1] * 500) + ',' + Math.round(P[i * 3 + 2] * 500); let id = seen.get(k); if (id === undefined) { id = gp.length; seen.set(k, id); gp.push(i); } gid[i] = id; }
  const ng = gp.length, X = (v) => P[gp[v] * 3], Y = (v) => P[gp[v] * 3 + 1], Z = (v) => P[gp[v] * 3 + 2];
  const T = Int32Array.from(g.I), alive = new Uint8Array(nt0).fill(1), tri = Array.from({ length: ng }, () => []), Q = new Float64Array(ng * 10), ver = new Int32Array(ng), dead = new Uint8Array(ng);
  const addQ = (v, a, b, c, d, w) => { const o = v * 10; Q[o] += a * a * w; Q[o + 1] += a * b * w; Q[o + 2] += a * c * w; Q[o + 3] += a * d * w; Q[o + 4] += b * b * w; Q[o + 5] += b * c * w; Q[o + 6] += b * d * w; Q[o + 7] += c * c * w; Q[o + 8] += c * d * w; Q[o + 9] += d * d * w; };
  const nrmOf = (a, b, c, o) => { const ux = X(b) - X(a), uy = Y(b) - Y(a), uz = Z(b) - Z(a), vx = X(c) - X(a), vy = Y(c) - Y(a), vz = Z(c) - Z(a); o[0] = uy * vz - uz * vy; o[1] = uz * vx - ux * vz; o[2] = ux * vy - uy * vx; return Math.hypot(o[0], o[1], o[2]); };
  const n0 = [0, 0, 0], n1 = [0, 0, 0], ecount = new Map(), ek = (a, b) => (a < b ? a * ng + b : b * ng + a);
  let nt = 0;
  for (let t = 0; t < nt0; t++) { const a = gid[T[t * 3]], b = gid[T[t * 3 + 1]], c = gid[T[t * 3 + 2]]; if (a === b || b === c || a === c) { alive[t] = 0; continue; } nt++; tri[a].push(t); tri[b].push(t); tri[c].push(t);
    const l = nrmOf(a, b, c, n0); if (l > 1e-12) { const nx = n0[0] / l, ny = n0[1] / l, nz = n0[2] / l, d = -(nx * X(a) + ny * Y(a) + nz * Z(a)); for (const v of [a, b, c]) addQ(v, nx, ny, nz, d, l * 0.5); }
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = ek(p, q), e = ecount.get(k); if (e) e[0]++; else ecount.set(k, [1, p, q, t]); } }
  for (const [n, p, q, t] of ecount.values()) if (n === 1) {   // an open edge: a plane through it, square to its face, weighted well above the faces'
    const a = gid[T[t * 3]], b = gid[T[t * 3 + 1]], c = gid[T[t * 3 + 2]], l = nrmOf(a, b, c, n0); if (l < 1e-12) continue; const ex = X(q) - X(p), ey = Y(q) - Y(p), ez = Z(q) - Z(p), el = Math.hypot(ex, ey, ez) || 1;
    let nx = ey * n0[2] - ez * n0[1], ny = ez * n0[0] - ex * n0[2], nz = ex * n0[1] - ey * n0[0]; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl; const d = -(nx * X(p) + ny * Y(p) + nz * Z(p)), w = el * el * rim; addQ(p, nx, ny, nz, d, w); addQ(q, nx, ny, nz, d, w); }
  const cost = (u, v) => { const x = X(v), y = Y(v), z = Z(v); let s = 0; for (const o of [u * 10, v * 10]) s += Q[o] * x * x + 2 * Q[o + 1] * x * y + 2 * Q[o + 2] * x * z + 2 * Q[o + 3] * x + Q[o + 4] * y * y + 2 * Q[o + 5] * y * z + 2 * Q[o + 6] * y + Q[o + 7] * z * z + 2 * Q[o + 8] * z + Q[o + 9]; return (s + 1e-9 * ((X(u) - x) ** 2 + (Y(u) - y) ** 2 + (Z(u) - z) ** 2)) * (wt ? Math.max(wt[gp[u]], wt[gp[v]]) : 1); };
  // a binary heap of [cost, u, v, version of u, version of v]: an entry whose ends have changed since is thrown away when it comes up
  const H = []; const push = (e) => { let i = H.length; H.push(e); while (i > 0) { const p = (i - 1) >> 1; if (H[p][0] <= e[0]) break; H[i] = H[p]; i = p; } H[i] = e; };
  const pop = () => { const top = H[0], e = H.pop(); if (H.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= e[0]) break; H[i] = H[c]; i = c; } H[i] = e; } return top; };
  const around = (v) => { const s = new Set(); for (const t of tri[v]) if (alive[t]) for (let k = 0; k < 3; k++) { const w = gid[T[t * 3 + k]]; if (w !== v) s.add(w); } return s; };
  const offer = (u, v) => { push([cost(u, v), u, v, ver[u], ver[v]]); push([cost(v, u), v, u, ver[v], ver[u]]); };
  for (const [, p, q] of ecount.values()) offer(p, q);
  while (nt > target && H.length) { const [, u, v, vu, vv] = pop(); if (dead[u] || dead[v] || ver[u] !== vu || ver[v] !== vv) continue;
    const au = around(u), av = around(v); if (!au.has(v)) continue; let common = 0; for (const w of au) if (av.has(w)) common++; if (common > 2) continue;   // (more than two shared neighbours: the collapse would pinch the surface into a fin)
    let ok = true; const wmap = new Map(), gone = [], moved = [];
    for (const t of tri[u]) if (alive[t]) { const c = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]], gs = c.map((w) => gid[w]), iu = gs.indexOf(u), iv = gs.indexOf(v);
      if (iv >= 0) { gone.push(t); wmap.set(c[iu], c[iv]); continue; } moved.push(t);
      const l0 = nrmOf(gs[0], gs[1], gs[2], n0), g2 = gs.slice(); g2[iu] = v; const l1 = nrmOf(g2[0], g2[1], g2[2], n1); if (l1 < 1e-10 || (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2]) < 0.2 * l0 * l1) { ok = false; break; } }
    if (!ok) continue;
    const vw = new Set(); for (const t of tri[v]) if (alive[t]) for (let k = 0; k < 3; k++) if (gid[T[t * 3 + k]] === v) vw.add(T[t * 3 + k]);
    for (const t of gone) { alive[t] = 0; nt--; }
    for (const t of moved) for (let k = 0; k < 3; k++) { const w = T[t * 3 + k]; if (gid[w] !== u) continue; let to = wmap.get(w);
      if (to === undefined) { let bd = 1e9; for (const c of vw) { const d = (g.U[c * 2] - g.U[w * 2]) ** 2 + (g.U[c * 2 + 1] - g.U[w * 2 + 1]) ** 2; if (d < bd) { bd = d; to = c; } } wmap.set(w, to); }   // (this side of a seam has no face on the edge: the nearest uv of the point it lands on)
      T[t * 3 + k] = to; tri[v].push(t); }
    for (let k = 0; k < 10; k++) Q[v * 10 + k] += Q[u * 10 + k]; dead[u] = 1; tri[u] = []; tri[v] = tri[v].filter((t) => alive[t]); ver[v]++;
    for (const w of around(v)) offer(v, w); }
  // what is left, packed
  const map = new Int32Array(nw).fill(-1), keep = [], I = []; for (let t = 0; t < nt0; t++) if (alive[t]) for (let k = 0; k < 3; k++) { const w = T[t * 3 + k]; if (map[w] < 0) { map[w] = keep.length; keep.push(w); } I.push(map[w]); }
  const n = keep.length, take = (A, k) => { const o = new A.constructor(n * k); for (let i = 0; i < n; i++) for (let q = 0; q < k; q++) o[i * k + q] = A[keep[i] * k + q]; return o; };
  return { n, P: take(g.P, 3), N: take(g.N, 3), U: take(g.U, 2), SI: take(g.SI, 4), SW: take(g.SW, 4), ...(g.C ? { C: take(g.C, 1) } : {}), I: n > 65535 ? Uint32Array.from(I) : Uint16Array.from(I) };
}
