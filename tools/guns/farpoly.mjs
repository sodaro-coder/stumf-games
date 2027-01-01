// The far level of a gun someone else holds (models/<id>_far.bin): one mesh, one draw, a few hundred to ~1500 triangles, the
// colour of each point baked from its material (base colour times the light file's own small picture at that point), so a
// gun that is a few dozen pixels long on screen costs one draw call instead of one per material and a tenth of the triangles.
// Built from the light file (<id>_lo.glb) in the file's own space, so models.js places it exactly where the light model sits.
// Points merged on a grid whose cell is searched to meet the triangle budget (see below). Materials a gun hides (REAL_FIT
// hideMat: the Deagle's loose cartridge) are left out here too.
// File: 'GFAR' u32 version 2, u32 points, u32 index count, f32 mean roughness, f32 mean metalness, then f32 xyz per point, i8 xyz
// normal per point (padded to 4), u8 rgba colour per point (sRGB), u8 roughness, metalness, 0, 0 per point (the light file's own maps
// at that point), u16 indices (u32 when over 65535 points).
// usage (from a folder that has @napi-rs/canvas, the picture rig's): node <repo>/tools/guns/farpoly.mjs --game <repo>/kysgo [--only m4a1,aks] [--ratio 0.1] [--min 500] [--max 1500] [--dry]
import { readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { createRequire } from 'node:module';
import { readGLB, floatsOf, mul, local } from './lowpoly.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, has = (k) => process.argv.includes('--' + k);
const GAME = arg('game', 'kysgo'), ONLY = arg('only', ''), RATIO = +arg('ratio', 0.1), TMIN = +arg('min', 500), TMAX = +arg('max', 1500);
const HIDE = { deagle: /^Bullet$/ };   // (models.js REAL_FIT hideMat)
export const MIN = { g_mp7: 1200, g_p90: 1120 };   // guns whose thin stock rods fold away at the usual budget (the MP7's stock plate hung in the air at 500; phone6: the P90's top rail and thumbhole folded into a grey wedge at 500: 1120 is its quarter of the light file)
export const PARTS = { ak_tactical: { '^stock_ak': { k: 0.32, metal: 0, rough: 0.75 }, '^magazine_ak': { k: 0.5, rough: 0.4, tp: 1 } } };   // (models.js REAL_FIT parts without `rear`, by node name: colour times k, metal and roughness set; tests check it matches)
const TP = [0.5, 0.55, 0.55];   // (models.js TP_GUN: metalness at most, reflection share, roughness at least)
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), srgb = (c) => Math.round(255 * Math.min(1, c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
async function pictures(G) {   // each image of the file as RGBA pixels
  const { createCanvas, loadImage } = createRequire(process.cwd() + '/')('@napi-rs/canvas'), out = [];
  for (const im of G.json.images || []) { const bv = G.json.bufferViews[im.bufferView], img = await loadImage(Buffer.from(G.bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength))), c = createCanvas(img.width, img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0); out.push({ w: img.width, h: img.height, d: x.getImageData(0, 0, img.width, img.height).data }); }
  return out;
}
export async function buildFar(id, loFile, outFile, dry = false, auto = null) {
  const G = readGLB(loFile), J = G.json, pics = await pictures(G);
  const world = new Map(), walk = (i, m) => { const n = J.nodes[i], w = mul(m, local(n)); world.set(i, w); for (const c of n.children || []) walk(c, w); }; for (const r of J.scenes[J.scene || 0].nodes) walk(r, Float64Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  const inst = []; J.nodes.forEach((n, i) => { if (n.mesh !== undefined && world.has(i)) inst.push([n.mesh, world.get(i), n.name || J.meshes[n.mesh].name || '']); });   // (every placement of a mesh: the light file draws each one)
  const P = [], N = [], C = [], MR = [], T = [], TC = [], TN = [], TA = []; let rs = 0, ms = 0, area = 0;
  for (const [mi, W, nm] of inst) for (const p of J.meshes[mi].primitives) { const pf = Object.entries(PARTS[id] || {}).find(([re]) => new RegExp(re).test(nm)), PF = pf ? pf[1] : null;
    const mat = J.materials && p.material !== undefined ? J.materials[p.material] : {}, pbr = mat.pbrMetallicRoughness || {}; if (HIDE[id] && HIDE[id].test(mat.name || '')) continue; if ((p.mode ?? 4) !== 4) continue;
    const bc = pbr.baseColorFactor || [1, 1, 1, 1], ti = pbr.baseColorTexture ? J.textures[pbr.baseColorTexture.index].source : -1, pic = ti >= 0 ? pics[ti] : null;
    const mi2 = pbr.metallicRoughnessTexture ? J.textures[pbr.metallicRoughnessTexture.index].source : -1, mpic = mi2 >= 0 ? pics[mi2] : null, rf = pbr.roughnessFactor ?? 1, mf = pbr.metallicFactor ?? 1;
    const pos = floatsOf(G, p.attributes.POSITION), n = pos.length / 3, nor = p.attributes.NORMAL !== undefined ? floatsOf(G, p.attributes.NORMAL) : null, uv = p.attributes.TEXCOORD_0 !== undefined ? floatsOf(G, p.attributes.TEXCOORD_0) : null;
    const idx = p.indices !== undefined ? floatsOf(G, p.indices) : Float64Array.from({ length: n }, (_, i) => i), base = P.length / 3;
    for (let i = 0; i < n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; P.push(W[0] * x + W[4] * y + W[8] * z + W[12], W[1] * x + W[5] * y + W[9] * z + W[13], W[2] * x + W[6] * y + W[10] * z + W[14]);
      if (nor) { const a = nor[i * 3], b = nor[i * 3 + 1], c = nor[i * 3 + 2], nx = W[0] * a + W[4] * b + W[8] * c, ny = W[1] * a + W[5] * b + W[9] * c, nz = W[2] * a + W[6] * b + W[10] * c, l = Math.hypot(nx, ny, nz) || 1; N.push(nx / l, ny / l, nz / l); } else N.push(0, 1, 0);
      let r = 1, g = 1, b = 1; if (pic && uv) { let u = uv[i * 2] % 1, v = uv[i * 2 + 1] % 1; if (u < 0) u += 1; if (v < 0) v += 1;   // (a 3x3 average round the point: the small picture's noise is not the finish)
        let sr = 0, sg = 0, sb = 0, k = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const px = Math.min(pic.w - 1, Math.max(0, Math.floor(u * pic.w) + dx)), py = Math.min(pic.h - 1, Math.max(0, Math.floor(v * pic.h) + dy)), o = (py * pic.w + px) * 4; sr += lin(pic.d[o] / 255); sg += lin(pic.d[o + 1] / 255); sb += lin(pic.d[o + 2] / 255); k++; }
        r = sr / k; g = sg / k; b = sb / k; }
      let ro = rf, me = mf; if (mpic && uv) { let u = uv[i * 2] % 1, v = uv[i * 2 + 1] % 1; if (u < 0) u += 1; if (v < 0) v += 1; const o = (Math.min(mpic.h - 1, Math.floor(v * mpic.h)) * mpic.w + Math.min(mpic.w - 1, Math.floor(u * mpic.w))) * 4; ro *= mpic.d[o + 1] / 255; me *= mpic.d[o + 2] / 255; }   // (glTF: green roughness, blue metal, not sRGB)
      ro *= Math.max(rf, TP[2]) / (rf || 1); me *= Math.min(mf, TP[0]) / (mf || 1); if (PF) { const k = PF.k ?? 1; r *= k; g *= k; b *= k; if (PF.metal !== undefined) me = PF.metal; if (PF.rough !== undefined) ro = PF.rough; }   // (a part's own roughness wins over the floor, as models.js sets it after realMat)   // as models.js realMat sets a third-person gun: the factors limited (metal at most 0.5, roughness at least 0.55), the maps times them
      C.push(srgb(r * bc[0]), srgb(g * bc[1]), srgb(b * bc[2]), 255); MR.push(ro, me); }
    const pk = PF ? PF.k ?? 1 : 1, texAt = (u, v) => { u %= 1; v %= 1; if (u < 0) u += 1; if (v < 0) v += 1; const o = (Math.min(pic.h - 1, Math.floor(v * pic.h)) * pic.w + Math.min(pic.w - 1, Math.floor(u * pic.w))) * 4; return o; };
    for (let t = 0; t < idx.length; t += 3) { const a = base + idx[t], b = base + idx[t + 1], c = base + idx[t + 2]; T.push(a, b, c);
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2], cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, ar = Math.hypot(cx, cy, cz) / 2;
      // phone6: the face's own colour, the picture averaged over its whole area (15 points), not only its three corners: corners sit on the edges of the picture's islands,
      // and faces that fold away in the merge took their colour with them (the P90's dark grip baked pale, the Deagle's slide bright, the AUG's stock dark)
      let tr = 0, tg = 0, tb = 0, tk = 0; if (pic && uv) { const ia = idx[t], ib = idx[t + 1], ic = idx[t + 2]; for (let i = 0; i <= 4; i++) for (let j = 0; i + j <= 4; j++) { const wa = (i + 1 / 3) / (4 + 1), wb = (j + 1 / 3) / (4 + 1), wc = 1 - wa - wb; if (wc < 0) continue;
          const o = texAt(uv[ia * 2] * wa + uv[ib * 2] * wb + uv[ic * 2] * wc, uv[ia * 2 + 1] * wa + uv[ib * 2 + 1] * wb + uv[ic * 2 + 1] * wc); tr += lin(pic.d[o] / 255); tg += lin(pic.d[o + 1] / 255); tb += lin(pic.d[o + 2] / 255); tk++; } }
      if (tk) { tr /= tk; tg /= tk; tb /= tk; } else tr = tg = tb = 1;
      const l2 = Math.hypot(cx, cy, cz) || 1e-12; TC.push(tr * bc[0] * pk, tg * bc[1] * pk, tb * bc[2] * pk); TN.push(cx / l2, cy / l2, cz / l2); TA.push(ar);
      rs += ar * (pbr.roughnessFactor ?? 1); ms += ar * (pbr.metallicFactor ?? 1); area += ar; } }
  const nw = P.length / 3, nt = T.length / 3, target = Math.round(Math.min(nt, Math.max(MIN[id] || TMIN, Math.min(Math.max(TMAX, MIN[id] || 0), nt * RATIO))));
  // points snapped to a grid and merged (the cell is searched so the faces left come near the budget); a face whose corners fall in fewer than three cells goes, so does a
  // second face on the same three cells facing the same way. Each corner then takes the average normal of the faces round its cell that face within 60 degrees of
  // its own (hard edges stay hard) and the colour of those faces' original corners. (The collapse in lowpoly.mjs keeps uv islands and shading exact and so refused
  // to go under ~60% here; at a few dozen pixels neither matters, the outline does.)
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < nw; i++) { x0 = Math.min(x0, P[i * 3]); x1 = Math.max(x1, P[i * 3]); y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); z0 = Math.min(z0, P[i * 3 + 2]); z1 = Math.max(z1, P[i * 3 + 2]); }
  const LA = auto ? auto.len : [x1 - x0, y1 - y0, z1 - z0].indexOf(Math.max(x1 - x0, y1 - y0, z1 - z0)), ck = [0, 1, 2].map((a) => (a === LA ? 2.5 : 1));   // cells 2.5 times longer down the barrel than across it: a thin barrel or rail keeps its faces where a cube cell would fold it to nothing
  const span = Math.max(x1 - x0, y1 - y0, z1 - z0) || 1, cluster = (cell) => { const cid = new Int32Array(nw), key = new Map(); for (let i = 0; i < nw; i++) { const k = Math.floor((P[i * 3] - x0) / (cell * ck[0])) + ',' + Math.floor((P[i * 3 + 1] - y0) / (cell * ck[1])) + ',' + Math.floor((P[i * 3 + 2] - z0) / (cell * ck[2])); let c = key.get(k); if (c === undefined) { c = key.size; key.set(k, c); } cid[i] = c; }
    const faces = [], seen = new Set(); for (let t = 0; t < nt; t++) { const a = cid[T[t * 3]], b = cid[T[t * 3 + 1]], c = cid[T[t * 3 + 2]]; if (a === b || b === c || a === c) continue; const m = Math.min(a, b, c), k = m === a ? [a, b, c] : m === b ? [b, c, a] : [c, a, b], ks = k.join(','); if (seen.has(ks)) continue; seen.add(ks); faces.push(t, k[0], k[1], k[2]); } return { cid, n: key.size, faces }; };
  let lo = span / 400, hi = span / 6, best = null; for (let it = 0; it < 22; it++) { const cell = Math.sqrt(lo * hi), r = cluster(cell); if (r.faces.length / 4 > target) lo = cell; else { hi = cell; best = r; } } if (!best) best = cluster(hi);
  const { cid, n: ncl, faces } = best, nf = faces.length / 4, cp = new Float64Array(ncl * 3), cn = new Float64Array(ncl);   // the cell's point: the mean of its points
  for (let i = 0; i < nw; i++) { const c = cid[i]; cp[c * 3] += P[i * 3]; cp[c * 3 + 1] += P[i * 3 + 1]; cp[c * 3 + 2] += P[i * 3 + 2]; cn[c]++; } for (let c = 0; c < ncl; c++) for (let k = 0; k < 3; k++) cp[c * 3 + k] /= cn[c] || 1;
  const fn = new Float64Array(nf * 3), fa = new Float64Array(nf), fc = new Float64Array(nf * 3), fm = new Float64Array(nf * 2), at = Array.from({ length: ncl }, () => []);
  for (let f = 0; f < nf; f++) { const t = faces[f * 4], a = faces[f * 4 + 1], b = faces[f * 4 + 2], c = faces[f * 4 + 3], ux = cp[b * 3] - cp[a * 3], uy = cp[b * 3 + 1] - cp[a * 3 + 1], uz = cp[b * 3 + 2] - cp[a * 3 + 2], vx = cp[c * 3] - cp[a * 3], vy = cp[c * 3 + 1] - cp[a * 3 + 1], vz = cp[c * 3 + 2] - cp[a * 3 + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1e-12; fn[f * 3] = nx / l; fn[f * 3 + 1] = ny / l; fn[f * 3 + 2] = nz / l; fa[f] = l / 2;
    for (let k = 0; k < 3; k++) { const w = T[t * 3 + k]; for (let q = 0; q < 3; q++) fc[f * 3 + q] += lin(C[w * 4 + q] / 255) / 3; fm[f * 2] += MR[w * 2] / 3; fm[f * 2 + 1] += MR[w * 2 + 1] / 3; } at[a].push(f); at[b].push(f); at[c].push(f); }
  const around = Array.from({ length: ncl }, () => []); for (let t = 0; t < nt; t++) { const a = cid[T[t * 3]], b = cid[T[t * 3 + 1]], c = cid[T[t * 3 + 2]]; around[a].push(t); if (b !== a) around[b].push(t); if (c !== a && c !== b) around[c].push(t); }   // every original face touching a cell, the folded ones too
  const keyOf = new Map(), OP = [], ON = [], OC = [], OM = [], I = [];
  for (let f = 0; f < nf; f++) for (let k = 1; k <= 3; k++) { const c = faces[f * 4 + k]; let nx = 0, ny = 0, nz = 0, r = 0, g = 0, b = 0, mr = 0, mm = 0, wsum = 0; const grp = [];
    for (const h of at[c]) if (fn[h * 3] * fn[f * 3] + fn[h * 3 + 1] * fn[f * 3 + 1] + fn[h * 3 + 2] * fn[f * 3 + 2] > 0.5) { const w = fa[h] + 1e-12; nx += fn[h * 3] * w; ny += fn[h * 3 + 1] * w; nz += fn[h * 3 + 2] * w; r += fc[h * 3] * w; g += fc[h * 3 + 1] * w; b += fc[h * 3 + 2] * w; mr += fm[h * 2] * w; mm += fm[h * 2 + 1] * w; wsum += w; grp.push(h); }
    const l = Math.hypot(nx, ny, nz) || 1, q = [Math.round(nx / l * 40), Math.round(ny / l * 40), Math.round(nz / l * 40)], ks = c + ':' + q.join(','); let o = keyOf.get(ks);
    if (o === undefined) { let cr = 0, cg = 0, cb = 0, cw = 0; for (const t of around[c]) if (TN[t * 3] * nx + TN[t * 3 + 1] * ny + TN[t * 3 + 2] * nz > 0.5 * l) { const w = TA[t] + 1e-12; cr += TC[t * 3] * w; cg += TC[t * 3 + 1] * w; cb += TC[t * 3 + 2] * w; cw += w; }
      if (cw > 0) { r = cr / cw * wsum; g = cg / cw * wsum; b = cb / cw * wsum; } }   // (the area-weighted colour of the original faces round this cell that face this way)
    if (o === undefined) { o = OP.length / 3; keyOf.set(ks, o); OP.push(cp[c * 3], cp[c * 3 + 1], cp[c * 3 + 2]); ON.push(nx / l, ny / l, nz / l); OC.push(srgb(r / wsum), srgb(g / wsum), srgb(b / wsum), 255); OM.push(Math.round(255 * Math.min(1, mr / wsum)), Math.round(255 * Math.min(1, mm / wsum)), 0, 0); } I.push(o); }
  const keep = { length: OP.length / 3 };
  const np = keep.length, big = np > 65535, pad = (x) => (x + 3) & ~3, sz = 24 + np * 12 + pad(np * 3) + np * 8 + pad(I.length * (big ? 4 : 2)), buf = Buffer.alloc(sz);
  buf.write('GFAR', 0, 'ascii'); buf.writeUInt32LE(2, 4); buf.writeUInt32LE(np, 8); buf.writeUInt32LE(I.length, 12); buf.writeFloatLE(area ? rs / area : 0.6, 16); buf.writeFloatLE(area ? ms / area : 0.5, 20);
  let o = 24; for (let w = 0; w < np; w++) { buf.writeFloatLE(OP[w * 3], o); buf.writeFloatLE(OP[w * 3 + 1], o + 4); buf.writeFloatLE(OP[w * 3 + 2], o + 8); o += 12; }
  for (let w = 0; w < np; w++) { for (let k = 0; k < 3; k++) buf.writeInt8(Math.max(-127, Math.min(127, Math.round(ON[w * 3 + k] * 127))), o + k); o += 3; } o = pad(o);
  for (let w = 0; w < np; w++) { for (let k = 0; k < 4; k++) buf.writeUInt8(OC[w * 4 + k], o + k); o += 4; }
  for (let w = 0; w < np; w++) { for (let k = 0; k < 4; k++) buf.writeUInt8(OM[w * 4 + k], o + k); o += 4; }
  for (const i of I) { if (big) { buf.writeUInt32LE(i, o); o += 4; } else { buf.writeUInt16LE(i, o); o += 2; } }
  if (!dry) writeFileSync(outFile, buf);
  console.log(`${id}: ${nt} -> ${I.length / 3} triangles, ${np} points, ${(buf.length / 1024).toFixed(1)} KB${dry ? ' (dry)' : ''}`);
  return { tris: I.length / 3, bytes: buf.length };
}
if (process.argv[1] && process.argv[1].endsWith('farpoly.mjs')) {
  const manF = join(GAME, 'models/manifest.json'), man = JSON.parse(readFileSync(manF, 'utf8')), ids = ONLY ? ONLY.split(',') : Object.keys(man).filter((k) => man[k].kind === 'gun' && man[k].files.lo); let ch = false;
  for (const id of ids) { const e = man[id]; if (!e || !e.files.lo) { console.log(id + ': no light file'); continue; } const far = e.files.lo.replace(/_lo\.glb$/, '_far.bin'), r = await buildFar(id, join(GAME, e.files.lo), join(GAME, far), has('dry'), e.auto);
    if (!has('dry')) { e.files.far = far; e.tris.far = r.tris; e.bytes.far = r.bytes; ch = true; } }
  if (ch) writeFileSync(manF, JSON.stringify(man, null, 1));
}
