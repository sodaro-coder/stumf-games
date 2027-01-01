// Where the hands go on each real gun, measured on the FULL model file's own side view and written into models/manifest.json
// (hands, keyed like anchors by the built gun's grip). The stored grip points sat off the part on a third of the guns (the MP5's on
// its stock, the MAC-10's, MAG-7's and sawed-off's in the air, the P90's under the gun): hands closed on nothing.
//   the firing hand: the trigger guard is found as a hole in the side view with a thin bow under it and air below; the grip (or the
//   wrist of a stock) starts at the hole's rear lower corner: its front edge is traced down 5 cm (the line the fingers wrap), its
//   thickness and half width measured there. The middle finger goes directly under the guard, the index along the frame beside it.
//   the other hand: the stretch of the underside in front of the guard that a palm can lie under (nothing hanging 4 cm below the
//   guard: a magazine, a vertical grip), nearest to 27 cm in front of the grip.
// Run (no screen needed), then tools/guns/anchors.mjs to re-measure the handguard sections from the new points:
//   node tools/guns/holds.mjs [--draw out.png] [--only id,id] [--dry]
import { readFileSync, writeFileSync, existsSync } from 'node:fs'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url';
const K = new URL('../../kysgo/', import.meta.url), arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] || '1' : null; };
await import(new URL('../../tests/kysgo/env.mjs', import.meta.url));
globalThis.fetch = async (u) => { try { const f = new URL(String(u), K); if (!existsSync(f)) return { ok: false }; const b = readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });   // pictures are not needed to measure
globalThis.__NO_STORED_HANDS = true;
const THREE = await import(new URL('../sdk/three.module.min.js', K)), M = await import(new URL('models.js', K)), D = await import(new URL('data.js', K)); M.setModelQuality(1);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), only = arg('--only') ? arg('--only').split(',') : null, CELL = 0.002, sc = new THREE.Scene(), res = [];
// per gun, by hand where the side view cannot say (see the sheet this tool draws): hole = which found hole is the trigger guard (index by distance order printed), or fixed numbers
export const HAND_FIX = {   // points here are millimetres from the left and the top of the gun's picture on the sheet (--grid)
  aug: { big: 1, bar: 1, drop: 0.034, vert: 1 },            // the guard takes the whole hand: the fingers wrap its rear edge
  p90: { hole: 0, bar: 1, drop: 0.02, a: [0.12, -0.99], fore: [198, 171] },   // the grip is the bar between the two holes; the other hand cups the horn under the front one
  zeus: { C: [163, 62], a: [0.2, -0.98], T: 0.045, trig: [152, 56] },   // no guard on the file: the grip's front edge read off the sheet
  m4a1s: { a: [0.42, -0.91] },                     // (the trace ran down the receiver's corner, not the grip's raked front)
  mp9: { vert: 1 }, mp7: { vert: 1 }, scar20: { vert: 1 }, m4a4: { vert: 1 }, famas: { vert: 1 },   // (the SCAR carries a vertical grip under its rail too; the M4's is 31 cm out, past this body's reach: its hand takes the rail behind it)              // a folding grip under the muzzle is all there is to hold in front
};
for (const w of D.WEAPONS) { const mid = M.REAL_GUN[w.id]; if (!mid || (only && !only.includes(w.id))) continue;
  const g = M.makeGun(w.id, null, '#333', '#222', false, null, { full: true }); sc.add(g); for (let k = 0; k < 200 && !g.userData.real; k++) await sleep(30); sc.updateMatrixWorld(true);
  if (!g.userData.real) { console.log(w.id, 'no model'); continue; }
  const ud = g.userData, s = g.scale.x, inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), Mx = new THREE.Matrix4(), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], tris = [];
  g.traverse((o) => { if (!o.isMesh || !o.visible || o === ud.flash) return; for (let q = o.parent; q && q !== g; q = q.parent) if (!q.visible) return; if (/sling|strap/i.test(o.name || '')) return; Mx.multiplyMatrices(inv, o.matrixWorld); const P = o.geometry.attributes.position, ix = o.geometry.index, n = (ix ? ix.count : P.count) / 3;
    for (let t = 0; t < n; t++) { for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(P, ix ? ix.getX(t * 3 + k) : t * 3 + k).applyMatrix4(Mx).multiplyScalar(s); tris.push(v[0].x, v[0].y, v[0].z, v[1].x, v[1].y, v[1].z, v[2].x, v[2].y, v[2].z); } });
  const old = { R: ud.grip0 ? ud.grip0.clone().multiplyScalar(s) : ud.grip.clone().multiplyScalar(s), L: ud.fore ? ud.fore.clone().multiplyScalar(s) : null, B: ud.butt ? ud.butt.clone().multiplyScalar(s) : null };
  const A = analyse(tris, old, w, HAND_FIX[w.id] || {}); A.id = w.id; A.cat = w.cat; A.mid = mid; A.s = s; A.gk = (M.holdKey ? M.holdKey(w.id) : ''); A.old = old; res.push(A); sc.remove(g);
  console.log(w.id.padEnd(9), A.err ? 'FAILED: ' + A.err : `guard hole ${A.holes.length} cand, grip rake ${(Math.atan2(A.a[0], -A.a[1]) * 57.3).toFixed(0)} deg, T ${(A.T * 1000).toFixed(0)} mm, half width ${(A.hx * 1000).toFixed(0)} mm` + (A.fore ? `, other hand ${((A.C[0] - A.fore[1]) * 100).toFixed(0)} cm ahead, zone ${(A.zone[0] * 100).toFixed(0)} cm` : ', no forend') + (A.vfore ? `, vertical grip ${((A.C[0] - A.vfore[1]) * 100).toFixed(0)} cm ahead` : ''));
}
function analyse(tris, old, w, fix) {
  let z0 = 9, z1 = -9, y0 = 9, y1 = -9; for (let i = 0; i < tris.length; i += 3) { z0 = Math.min(z0, tris[i + 2]); z1 = Math.max(z1, tris[i + 2]); y0 = Math.min(y0, tris[i + 1]); y1 = Math.max(y1, tris[i + 1]); }
  z0 -= 0.01; y0 -= 0.01; const nz = Math.ceil((z1 - z0 + 0.01) / CELL), ny = Math.ceil((y1 - y0 + 0.01) / CELL), S = new Uint8Array(nz * ny), at = (z, y) => (z < 0 || y < 0 || z >= nz || y >= ny ? 0 : S[y * nz + z]);
  for (let i = 0; i < tris.length; i += 9) { const az = (tris[i + 2] - z0) / CELL, ay = (tris[i + 1] - y0) / CELL, bz = (tris[i + 5] - z0) / CELL, by = (tris[i + 4] - y0) / CELL, cz = (tris[i + 8] - z0) / CELL, cy = (tris[i + 7] - y0) / CELL, den = (by - cy) * (az - cz) + (cz - bz) * (ay - cy); if (Math.abs(den) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(ny - 1, Math.ceil(Math.max(ay, by, cy))); y++) for (let z = Math.max(0, Math.floor(Math.min(az, bz, cz))); z <= Math.min(nz - 1, Math.ceil(Math.max(az, bz, cz))); z++) { const pz = z + 0.5, py = y + 0.5, l1 = ((by - cy) * (pz - cz) + (cz - bz) * (py - cy)) / den, l2 = ((cy - ay) * (pz - cz) + (az - cz) * (py - cy)) / den; if (l1 >= -0.02 && l2 >= -0.02 && l1 + l2 <= 1.02) S[y * nz + z] = 1; } }
  const at0 = at, out = { S, nz, ny, z0, y0, holes: [] }, Zm = (z) => z0 + (z + 0.5) * CELL, Ym = (y) => y0 + (y + 0.5) * CELL;
  // enclosed holes: free cells the outside cannot reach. A guard drawn as a thin wire, or open by a few millimetres, closes when the picture is thickened by 2 or 4 cells
  const S0 = S; let lab = null, H = null, grow = 0;
  for (grow of fix.grow !== undefined ? [fix.grow] : [0, 2, 4]) { let Sg = S0; for (let k = 0; k < grow; k++) { const T2 = new Uint8Array(Sg); for (let y = 1; y < ny - 1; y++) for (let z = 1; z < nz - 1; z++) if (!Sg[y * nz + z] && (Sg[y * nz + z - 1] || Sg[y * nz + z + 1] || Sg[(y - 1) * nz + z] || Sg[(y + 1) * nz + z])) T2[y * nz + z] = 1; Sg = T2; }
    lab = new Int32Array(nz * ny); const st = []; for (let z = 0; z < nz; z++) { st.push(z, 0, z, ny - 1); } for (let y = 0; y < ny; y++) { st.push(0, y, nz - 1, y); }
    const flood = (L) => { let n = 0, a = nz, b = -1, c = ny, d = -1; while (st.length) { const y = st.pop(), z = st.pop(); if (z < 0 || y < 0 || z >= nz || y >= ny || Sg[y * nz + z] || lab[y * nz + z]) continue; lab[y * nz + z] = L; n++; a = Math.min(a, z); b = Math.max(b, z); c = Math.min(c, y); d = Math.max(d, y); st.push(z + 1, y, z - 1, y, z, y + 1, z, y - 1); } return { n, a, b, c, d, L }; };
    flood(-1); let comps = []; for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) if (!Sg[y * nz + z] && !lab[y * nz + z]) { st.push(z, y); const c = flood(comps.length + 1); if (c.n > 12) comps.push(c); }
    for (let i = 0; i < comps.length; i++) for (let j = i + 1; j < comps.length; j++) { const p = comps[i], q = comps[j]; if (!p || !q) continue; if (Math.max(p.a, q.a) - Math.min(p.b, q.b) <= 4 && Math.max(p.c, q.c) - Math.min(p.d, q.d) <= 2) { for (let k = 0; k < lab.length; k++) if (lab[k] === q.L) lab[k] = p.L; p.n += q.n; p.a = Math.min(p.a, q.a); p.b = Math.max(p.b, q.b); p.c = Math.min(p.c, q.c); p.d = Math.max(p.d, q.d); comps[j] = null; j = i; } }   // (a trigger blade splits its guard in two)
    comps = comps.filter(Boolean); out.holes = [];
    for (const c of comps) { c.a -= grow; c.b += grow; c.c -= grow; c.d += grow; const area = (c.b - c.a + 1) * (c.d - c.c + 1) * 0.8 * CELL * CELL * 1e4, len = (c.b - c.a + 1) * CELL, hgt = (c.d - c.c + 1) * CELL; if (area < 1.5 || area > (fix.big ? 110 : 30) || hgt < 0.01 || hgt > (fix.big ? 0.13 : 0.06) || len < 0.015 || len > (fix.big ? 0.13 : 0.1)) continue;
      const bows = [], airs = []; for (let z = c.a + 1; z < c.b; z++) { let y = c.c + 1; let t = 0; y--; while (y >= 0 && !S0[y * nz + z] && t < 4) { y--; t++; } t = 0; while (y >= 0 && S0[y * nz + z]) { t++; y--; } let air = 0; while (y >= 0 && !S0[y * nz + z] && air < 20) { air++; y--; } bows.push(t * CELL); airs.push(air * CELL); }
      bows.sort((p, q) => p - q); airs.sort((p, q) => p - q); const bow = bows[bows.length >> 1] || 0, air = airs[airs.length >> 1] || 0;
      out.holes.push({ ...c, area, len, hgt, bow, air, zc: Zm((c.a + c.b) / 2), yc: Ym((c.c + c.d) / 2), guard: bow > 0 && bow <= 0.011 && air >= 0.02 }); }
    out.holes.sort((p, q) => p.zc - q.zc); if (arg('--dbg')) console.log('   grow', grow, 'comps', comps.length, comps.map((c) => `[${c.a * 2},${(ny - c.d) * 2} ${(c.b - c.a) * 2}x${(c.d - c.c) * 2} n${c.n}]`).join(' '), '| kept', out.holes.map((h) => `${h.a * 2},${(ny - h.d) * 2} bow ${h.bow} air ${h.air}`).join(' ; '));
    const cand = out.holes.filter((h) => h.guard).sort((p, q) => Math.abs(p.zc - old.R.z) - Math.abs(q.zc - old.R.z)); H = fix.hole !== undefined ? out.holes[fix.hole] : cand[0]; if (H) break; }
  const PX = (q) => [z0 + q[0] / 1000, y0 + ny * CELL - q[1] / 1000];
  if (fix.C) { H = { a: 0, b: 0, c: 0, d: 0, zc: PX(fix.trig)[0], yc: PX(fix.trig)[1], L: -9 }; }
  out.grow = grow; if (!H) { out.err = 'no trigger guard found among ' + out.holes.length + ' holes: ' + out.holes.map((h) => `[${(h.zc * 100).toFixed(0)},${(h.yc * 100).toFixed(0)} ${h.area.toFixed(0)}cm2 bow ${(h.bow * 1000).toFixed(0)}]`).join(' '); return out; } out.H = H;
  const inH = (z, y) => z >= H.a && z <= H.b && y >= H.c && y <= H.d && !S0[y * nz + z];
  // the corner where the guard's bow meets the grip, and the grip's front edge from there down
  let zr = H.a; for (let y = H.c; y <= H.c + Math.max(1, Math.round((H.d - H.c) * 0.35)); y++) for (let z = H.b; z >= H.a; z--) if (inH(z, y)) { zr = Math.max(zr, z); break; }
  let yb = H.c; while (yb >= 0 && !S0[yb * nz + zr - 2] && yb > H.c - 5) yb--; while (yb >= 0 && S0[yb * nz + zr - 2]) yb--;   // the bow's underside just in front of the grip
  let F = [];
  if (fix.bar) { for (let y = H.d - Math.round((fix.barTop || 0.004) / CELL); y >= 0 && F.length < 40; y--) { let z = Math.max(H.a, zr - 12), hit = -1; for (; z <= zr + 25; z++) if (S0[y * nz + z]) { hit = z; break; } if (hit < 0) break; if (y < H.c && hit < zr - 10) break; F.push([hit, y]); } }   // a guard the whole hand goes into (AUG), a grip between two holes (P90): the fingers wrap the hole's rear edge
  else { for (let y = yb - 1; y >= 0 && F.length < 46; y--) { let z = zr - 7, hit = -1; if (S0[y * nz + z]) { if (F.length > 3) break; continue; } for (; z <= zr + 40; z++) if (S0[y * nz + z]) { hit = z; break; } if (hit < 0) break; if (F.length && hit > F[F.length - 1][0] + 6) { if (F.length > 8) break; } F.push([hit, y]); }
    if (F.length < 12) { F = []; out.wrist = true; for (let z = zr + 2; z <= zr + 45 && z < nz; z++) { let y = Math.max(0, H.c - 30); while (y < ny && !S0[y * nz + z]) y++; if (y < ny && y <= H.d + 15) F.push([z, y]); } } }   // no grip hangs under the guard: the wrist of a stock runs back from it, and its underside is what the fingers wrap
  if (fix.C) { const c0 = PX(fix.C); F = []; for (let k = 0; k < 30; k++) F.push([Math.floor((c0[0] + fix.a[0] * k * CELL - z0) / CELL), Math.floor((c0[1] + fix.a[1] * k * CELL - y0) / CELL)]); yb = F[0][1]; }
  if (F.length < 6) { out.err = 'no grip under the guard (' + F.length + ' rows)'; return out; }
  const Fm = F.map(([z, y]) => [Zm(z) - CELL / 2, Ym(y)]), C = [Fm[0][0], Fm[0][1] + CELL];
  { const P = Fm.filter((p) => Math.hypot(p[0] - C[0], p[1] - C[1]) > 0.006 && Math.hypot(p[0] - C[0], p[1] - C[1]) < 0.055); let mz = 0, my = 0; for (const p of P) { mz += p[0]; my += p[1]; } mz /= P.length; my /= P.length; let szz = 0, szy = 0, syy = 0; for (const p of P) { szz += (p[0] - mz) ** 2; szy += (p[0] - mz) * (p[1] - my); syy += (p[1] - my) ** 2; }
    const th = 0.5 * Math.atan2(2 * szy, szz - syy); let a = [Math.cos(th), Math.sin(th)]; if (a[1] > 0 || (Math.abs(a[1]) < 0.2 && a[0] < 0)) a = [-a[0], -a[1]]; if (out.wrist && a[0] < 0) a = [-a[0], -a[1]]; out.a = fix.a || a; out.F0 = [mz, my]; }
  const a = out.a; let nrm = [-a[1], a[0]]; if (nrm[0] < 0) nrm = [a[1], -a[0]]; if (Math.abs(nrm[0]) < 0.35 && nrm[1] < 0) nrm = [-nrm[0], -nrm[1]]; out.nrm = nrm;   // into the grip: back, or up through the wrist of a stock
  // the front edge as a line (through the traced points' middle), its thickness square to it, its half width from the corners there
  const base = [out.F0[0] + a[0] * ((C[0] - out.F0[0]) * a[0] + (C[1] - out.F0[1]) * a[1]), out.F0[1] + a[1] * ((C[0] - out.F0[0]) * a[0] + (C[1] - out.F0[1]) * a[1])]; out.base = base; out.C = C;
  const Ts = []; for (let sA = 0.012; sA <= 0.05; sA += 0.004) { let t = 0.004, inM = false, t0 = 0; for (; t < 0.075; t += 0.001) { const m = at0(Math.floor((base[0] + a[0] * sA + nrm[0] * t - z0) / CELL), Math.floor((base[1] + a[1] * sA + nrm[1] * t - y0) / CELL)); if (m && !inM) { inM = true; t0 = Math.min(t0 || t, t); } if (!m && inM) break; } Ts.push(t); }
  Ts.sort((p, q) => p - q); out.Traw = Ts[Ts.length >> 1]; out.T = fix.T || Math.max(0.03, Math.min(0.058, out.Traw));
  { const xs = []; for (let i = 0; i < tris.length; i += 3) { const dz = tris[i + 2] - base[0], dy = tris[i + 1] - base[1], sA = dz * a[0] + dy * a[1], t = dz * nrm[0] + dy * nrm[1]; if (sA > 0.01 && sA < 0.05 && t > 0.006 && t < Math.min(out.T, 0.04)) xs.push(Math.abs(tris[i])); } xs.sort((p, q) => p - q); out.hxRaw = xs.length ? xs[Math.floor(xs.length * 0.9)] : 0.015; out.hx = Math.max(0.011, Math.min(0.024, out.hxRaw)); }
  out.trig = fix.bar ? [C[0] - 0.014, C[1] - 0.006] : [H.zc, H.yc]; out.stockLike = out.Traw > 0.07;   // (a hole the hand goes into: its trigger stands at the top of the edge the fingers wrap)
  // the other hand's stretch of underside
  if (old.L || fix.fore) { const u = new Float32Array(nz).fill(NaN), tp = new Float32Array(nz).fill(NaN); for (let z = 0; z < nz; z++) { let y = 0; while (y < ny && !S[y * nz + z]) y++; if (y >= ny) continue; u[z] = Ym(y) - CELL / 2; let y2 = ny - 1; while (!S[y2 * nz + z]) y2--; tp[z] = Ym(y2) + CELL / 2; }
    const ybm0 = Ym(yb), zEnd = Math.floor((Zm(H.a) - 0.02 - z0) / CELL), usA = []; for (let z = 0; z <= zEnd; z++) if (u[z] === u[z] && tp[z] - u[z] >= 0.03) usA.push(u[z]); usA.sort((p, q) => p - q);
    const ybm = Math.max(ybm0, usA.length ? usA[Math.floor(usA.length * 0.7)] : ybm0) /* the lower of the guard's bow and the body's own underside in front of it is the line things hang from */, ok = (z) => u[z] === u[z] && u[z] > ybm - 0.04 && tp[z] - u[z] >= 0.03, runs = []; let r0 = -1;
    for (let z = 0; z <= zEnd + 1; z++) { const o = z <= zEnd && ok(z); if (o && r0 < 0) r0 = z; if (!o && r0 >= 0) { if ((z - r0) * CELL >= 0.085) runs.push([Zm(r0), Zm(z - 1)]); r0 = -1; } }
    let best = null; const want = C[0] - (fix.ahead || 0.27); for (const [ra, rb] of runs) { const zc = rb - ra < 0.11 ? (ra + rb) / 2 + 0.012 : Math.max(ra + 0.065, Math.min(rb - 0.05, want)), sc2 = Math.abs(zc - want); if (!best || sc2 < best.sc) best = { sc: sc2, zc, ra, rb }; }
    if (fix.fore) { const f0 = PX(fix.fore); best = { zc: f0[0], ra: f0[0] - 0.05, rb: f0[0] + 0.05, y: f0[1] }; }
    if (fix.vert) { let za = -1, zb = -1; const us2 = []; for (let z = 0; z <= zEnd; z++) if (u[z] === u[z] && tp[z] - u[z] >= 0.03) us2.push(u[z]); us2.sort((p, q) => p - q); const ref = us2.length ? us2[Math.floor(us2.length * 0.7)] : ybm; /* the body's underside in front of the guard: what hangs 4 cm under it is a grip (or a magazine) */
      for (let z = 0; z <= zEnd; z++) { const hang = u[z] === u[z] && u[z] < ref - 0.04; if (hang && za < 0) za = z; if (!hang && za >= 0) { zb = z - 1; if ((zb - za) * CELL > 0.018) break; za = -1; } }
      if (za >= 0 && zb > za) { let top = -9; for (let z = zb + 3; z < zb + 12; z++) if (u[z] === u[z]) top = Math.max(top, u[z]); for (let z = za - 12; z < za - 2; z++) if (z >= 0 && u[z] === u[z]) top = Math.max(top, u[z]); /* the body's underside beside it, whichever side shows it: behind the AUG's grip hangs its guard */ const yv = top - 0.032; let zf = za; for (let z = za - 3; z <= zb; z++) if (at(z, Math.floor((yv - y0) / CELL))) { zf = z; break; }
        out.vert = { front: Zm(zf) - CELL / 2, back: Zm(zb), top, T: Math.max(0.025, Math.min(0.045, (zb - zf) * CELL)) }; out.vfore = [yv, Zm(zf) - CELL / 2 - 0.004]; /* the first finger joints beside the grip's front edge, as on the firing grip */ if (!best) out.zone = [0, Zm(za), Zm(zb)]; } }
    if (best) { const us = []; for (let z = Math.floor((best.zc - 0.03 - z0) / CELL); z <= Math.floor((best.zc + 0.03 - z0) / CELL); z++) if (u[z] === u[z]) us.push(u[z]); us.sort((p, q) => p - q); out.fore = [best.y !== undefined ? best.y : us[Math.floor(us.length * 0.6)], best.zc]; out.zone = [best.rb - best.ra, best.ra, best.rb]; out.runs = runs; }
    else if (!out.vfore) out.noFore = 'no stretch of underside to hold (' + runs.length + ')'; }
  // where the middle finger's first joint goes (the rig's first finger joint lies 2 cm past the knuckle): beside the grip's front edge, a finger under the guard, so the finger can fold across the front of the grip
  const drop = (fix.drop !== undefined ? fix.drop : out.wrist ? 0.02 : 0.012) + ((C[0] - out.F0[0]) * a[0] + (C[1] - out.F0[1]) * a[1] > 0 ? 0 : 0); const off = out.wrist ? 0.014 : 0.004; out.mk = [base[0] + a[0] * drop - nrm[0] * off, base[1] + a[1] * drop - nrm[1] * off];   // (under the wrist of a stock the fingers fold right under it: their bones run 2 cm outside their pads)
  out.gmid = [base[0] + a[0] * 0.035 + nrm[0] * out.T / 2, base[1] + a[1] * 0.035 + nrm[1] * out.T / 2];   // the grip's middle (the socket)
  return out;
}
if (arg('--draw')) { const { createCanvas } = await import(arg('--canvas') || process.env.KYSGO_CANVAS || pathToFileURL(join(process.cwd(), 'node_modules/@napi-rs/canvas/index.js')).href); const GR = !!arg('--grid'), SC = GR ? 3 : 2, pad = 26, cols = GR ? 1 : 2, cw = GR ? 2400 : 980, rowsH = []; let x = 0, yy = 0, rh = 0; const pos = [];
  res.forEach((o, i) => { const h = o.ny * SC + pad; pos.push([(i % cols) * cw, yy]); rh = Math.max(rh, h); if (i % cols === cols - 1 || i === res.length - 1) { yy += rh; rh = 0; } });
  const cv = createCanvas(cols * cw, yy), c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cols * cw, yy);
  res.forEach((o, i) => { const [ox, oy0] = pos[i], oy = oy0 + pad, px = (z) => ox + (z - o.z0) / CELL * SC, py = (y) => oy + (o.ny - (y - o.y0) / CELL) * SC; c.fillStyle = '#000'; c.font = '15px sans-serif'; c.fillText(o.id + ' (' + o.cat + ') ' + (o.err || '') + (o.noFore || ''), ox + 6, oy0 + 17);
    c.fillStyle = '#9aa'; for (let y = 0; y < o.ny; y++) for (let z = 0; z < o.nz; z++) if (o.S[y * o.nz + z]) c.fillRect(ox + z * SC, oy + (o.ny - 1 - y) * SC, SC, SC);
    if (GR) { c.font = '10px sans-serif'; for (let k = 0; k * 20 < o.nz * 2; k++) { c.strokeStyle = k % 5 ? '#dde' : '#99c'; c.lineWidth = 1; c.beginPath(); c.moveTo(ox + k * 10 * SC, oy); c.lineTo(ox + k * 10 * SC, oy + o.ny * SC); c.stroke(); c.fillStyle = '#226'; c.fillText(String(k * 20), ox + k * 10 * SC + 1, oy + 9); } for (let k = 0; k * 20 < o.ny * 2; k++) { c.strokeStyle = k % 5 ? '#dde' : '#99c'; c.beginPath(); c.moveTo(ox, oy + k * 10 * SC); c.lineTo(ox + o.nz * SC, oy + k * 10 * SC); c.stroke(); c.fillStyle = '#226'; c.fillText(String(k * 20), ox + 1, oy + k * 10 * SC + 9); } }
    const dot = (P, col, r = 3) => { c.fillStyle = col; c.fillRect(px(P[0]) - r, py(P[1]) - r, 2 * r + 1, 2 * r + 1); };
    for (const h of o.holes) { c.strokeStyle = h.guard ? '#0a0' : '#f90'; c.lineWidth = h === o.H ? 3 : 1; c.strokeRect(ox + h.a * SC, oy + (o.ny - 1 - h.d) * SC, (h.b - h.a + 1) * SC, (h.d - h.c + 1) * SC); }
    dot([o.old.R.z, o.old.R.y], '#f9a', 2); if (o.old.L) dot([o.old.L.z, o.old.L.y], '#9af', 2);
    if (!o.err) { c.strokeStyle = '#e00'; c.lineWidth = 2; c.beginPath(); c.moveTo(px(o.base[0]), py(o.base[1])); c.lineTo(px(o.base[0] + o.a[0] * 0.07), py(o.base[1] + o.a[1] * 0.07)); c.stroke(); c.strokeStyle = '#a0a'; c.beginPath(); c.moveTo(px(o.base[0] + o.a[0] * 0.03), py(o.base[1] + o.a[1] * 0.03)); c.lineTo(px(o.base[0] + o.a[0] * 0.03 + o.nrm[0] * o.T), py(o.base[1] + o.a[1] * 0.03 + o.nrm[1] * o.T)); c.stroke(); dot(o.mk, '#e00'); dot(o.gmid, '#000', 2); dot(o.trig, '#0a0', 2);
      if (o.vfore) dot([o.vfore[1], o.vfore[0]], '#08f'); if (o.fore) { dot([o.fore[1], o.fore[0]], '#00c'); c.strokeStyle = '#00c'; c.beginPath(); c.moveTo(px(o.zone[1]), py(o.fore[0]) + 6); c.lineTo(px(o.zone[2]), py(o.fore[0]) + 6); c.stroke(); } } });
  writeFileSync(arg('--draw'), cv.toBuffer('image/png')); console.log('drew', arg('--draw')); }
globalThis.__HOLDS = res;
if (!arg('--dry') && !process.env.HOLDS_LIB) { const manF = new URL('models/manifest.json', K), man = JSON.parse(readFileSync(manF, 'utf8')), r4 = (x) => +x.toFixed(4); let n = 0;
  if (!only) for (const e of Object.values(man)) delete e.hands;
  for (const A of res) { if (A.err || !man[A.mid]) continue; const k = 1 / A.s, P = (q) => [r4(q[1] * k), r4(q[0] * k)];   // [y, z] in the built gun's own units (x is the gun's middle)
    (man[A.mid].hands || (man[A.mid].hands = {}))[A.id] = { mk: P(A.mk), mid: P(A.gmid), a: [r4(A.a[1]), r4(A.a[0])], n: [r4(A.nrm[1]), r4(A.nrm[0])], T: r4(A.T * k), trig: P(A.trig), ...(A.wrist ? { wrist: 1 } : {}), ...(A.fore ? { fore: [r4(A.fore[0] * k), r4(A.fore[1] * k)] } : {}), ...(A.vert ? { vert: r4(A.vert.T * k), vfore: [r4(A.vfore[0] * k), r4(A.vfore[1] * k)] } : {}) }; n++; }
  writeFileSync(manF, JSON.stringify(man, null, 1)); console.log('hands written for', n, 'guns'); }
if (!process.env.HOLDS_LIB) process.exit(0);
