// Builds the game's realistic people from MakeHuman's free (CC0) body, shapes, skins, hair and clothes.
//   node tools/people/build.mjs --mpfb <mpfb2/src/mpfb/data> --assets <folder of unpacked asset packs> --game kysgo --out kysgo/models/people [--only name]
// Each person is fitted to the game's own skeleton (kysgo/chars.json): the body keeps its sculpted pose and gets its
// own bind matrices, so the game's animations move it with no retargeting at run time. Needs @napi-rs/canvas (dev
// only, for resizing textures), resolved from the folder the tool is run in.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, statSync } from 'node:fs'; import { join, basename } from 'node:path'; import { createRequire } from 'node:module';
import { M, V, loadObj, loadTarget, applyTarget, loadMhmat, loadMhclo, fit } from './mh.mjs'; import { PEOPLE as PEOPLE0, SKINS, FACES, HAIR, OPAQUE, FABRIC } from './people.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const MPFB = arg('mpfb'), ASSETS = arg('assets'), GAME = arg('game', 'kysgo'), OUT = arg('out', join(GAME, 'models/people')), ONLY = arg('only', '');
const { createCanvas, loadImage } = createRequire(process.cwd() + '/')('@napi-rs/canvas');
mkdirSync(OUT, { recursive: true });

// each body's hair comes from the HAIR table (people.mjs): one or more pieces in place of the spec's own.  --try-hair a,b,c: man_tee with each of those styles as try_<style> (to choose by eye; not for the game)
const hairOf = (p, list) => ({ ...p, wear: [...p.wear.filter((w) => !(w.as === 'hair' || w.as === 'hair_back')), ...list] });
const TRY = arg('try-hair', ''), PEOPLE = TRY ? TRY.split(',').map((h) => ({ ...hairOf(PEOPLE0[0], [{ item: h, alpha: true, kind: 'hair', as: 'hair', neutral: true }]), name: 'try_' + h })) : PEOPLE0.map((p) => (HAIR[p.name] ? hairOf(p, HAIR[p.name]) : p));
// ---- the game's skeleton, in the space its human meshes are modelled in (cm, z up, +y forward, the body's left at -x) ----
const chars = JSON.parse(readFileSync(join(GAME, 'chars.json'), 'utf8')).characters[0], cbin = readFileSync(join(GAME, 'chars.bin')), cab = cbin.buffer.slice(cbin.byteOffset, cbin.byteOffset + cbin.byteLength);
const ref = chars.meshes.find((m) => m.name === 'human_shirt'), BONES = chars.bones.map((b) => b.n.replace('mixamorig', '')), PARENT = chars.bones.map((b) => b.p), NB = BONES.length;
const A = Float64Array.from(ref.bindMatrix), Ai = M.inv(A), INV = new Array(NB), GJ = new Array(NB);
{ const f = new Float32Array(cab, ref.inverses, ref.joints.length * 16); ref.joints.forEach((j, k) => { INV[j] = Float64Array.from(f.subarray(k * 16, k * 16 + 16)); const G = M.inv(INV[j]); GJ[j] = M.pt(Ai, [G[12], G[13], G[14]]); }); }
const bi = (n) => BONES.indexOf(n);
// the bone each bone points along (its main child)
const CHILD = {}; for (const [a, b] of [['Hips', 'Spine'], ['Spine', 'Spine1'], ['Spine1', 'Spine2'], ['Spine2', 'Neck'], ['Neck', 'Head']]) CHILD[a] = b;
for (const s of ['Left', 'Right']) { for (const [a, b] of [['Shoulder', 'Arm'], ['Arm', 'ForeArm'], ['ForeArm', 'Hand'], ['Hand', 'HandMiddle1'], ['UpLeg', 'Leg'], ['Leg', 'Foot'], ['Foot', 'ToeBase']]) CHILD[s + a] = s + b;
  for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) for (let k = 1; k < 3; k++) if (bi(`${s}Hand${f}${k + 1}`) >= 0) CHILD[`${s}Hand${f}${k}`] = `${s}Hand${f}${k + 1}`; }

// ---- MakeHuman's body, rig and skin weights ----
const base = loadObj(join(MPFB, '3dobjs/base.obj')), rig = JSON.parse(readFileSync(join(MPFB, 'rigs/standard/rig.mixamo.json'), 'utf8')).bones, wts = JSON.parse(readFileSync(join(MPFB, 'rigs/standard/weights.mixamo.json'), 'utf8')).weights;
const NV = base.v.length / 3, groupVerts = {}; for (const f of base.faces) { const s = groupVerts[f.g] || (groupVerts[f.g] = new Set()); for (const c of f.c) s.add(c[0]); }
const GROUND = (() => { let y = 0, n = 0; for (const i of groupVerts['joint-ground']) { y += base.v[i * 3 + 1]; n++; } return y / n; })();
// MakeHuman's space (dm, y up, +z forward, left at +x) -> the game's mesh space (cm, z up, +y forward, left at -x)
const toGame = (v, o, i) => { o[i * 3] = -v[i * 3] * 10; o[i * 3 + 1] = v[i * 3 + 2] * 10; o[i * 3 + 2] = (v[i * 3 + 1] - GROUND) * 10; };
const mean = (v, idx) => { const o = [0, 0, 0]; let n = 0; for (const i of idx) { o[0] += v[i * 3]; o[1] += v[i * 3 + 1]; o[2] += v[i * 3 + 2]; n++; } return o.map((x) => x / n); };
const jointAt = (def, v) => (def.strategy === 'CUBE' ? mean(v, groupVerts[def.cube_name]) : def.strategy === 'MEAN' ? mean(v, def.vertex_indices) : mean(v, [def.vertex_index]));
// per vertex: up to four game bones and their weights (MakeHuman bones the game's rig lacks go to their nearest parent it has)
const SKIN = (() => { const per = Array.from({ length: NV }, () => new Map()), up = (n) => { let k = n; while (k && bi(k) < 0) k = (rig['mixamorig:' + k].parent || '').replace('mixamorig:', ''); return bi(k); };
  // (the rig's weight table ties a few right-hand points to the right collar bone, 60 cm away: a pull from a bone that
  // is nowhere near the point is dropped)
  const seg = (name) => { const r = rig[name]; return [jointAt(r.head, base.v), jointAt(r.tail, base.v)]; }, far = (vi, [h, t]) => { const p = [base.v[vi * 3], base.v[vi * 3 + 1], base.v[vi * 3 + 2]], d = V.sub(t, h), l2 = V.dot(d, d) || 1, u = Math.max(0, Math.min(1, V.dot(V.sub(p, h), d) / l2)); return V.len(V.sub(p, V.add(h, V.mul(d, u)))) > 3.5; };
  let dropped = 0;
  for (const [name, list] of Object.entries(wts)) { const b = up(name.replace('mixamorig:', '')); if (b < 0) continue; const sg = seg(name); for (const [vi, w] of list) { if (far(vi, sg)) { dropped++; continue; } per[vi].set(b, (per[vi].get(b) || 0) + w); } }
  if (dropped) console.log('weights dropped for being far from their bone:', dropped);
  // helper points (the invisible shells clothes hang from: gloves, tights, skirts) that the rig gives no weights: they take the nearest body point's
  const cell = 0.4, grid = new Map(), ck = (i, dx = 0, dy = 0, dz = 0) => (Math.floor(base.v[i * 3] / cell) + dx) + '|' + (Math.floor(base.v[i * 3 + 1] / cell) + dy) + '|' + (Math.floor(base.v[i * 3 + 2] / cell) + dz);
  for (let i = 0; i < NV; i++) if (per[i].size) { const k = ck(i); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
  let bare = 0; for (let i = 0; i < NV; i++) if (!per[i].size) { bare++; let best = -1, bd = 1e9; for (let r = 1; r <= 6 && best < 0; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) { const l = grid.get(ck(i, dx, dy, dz)); if (l) for (const j of l) { const d = (base.v[j * 3] - base.v[i * 3]) ** 2 + (base.v[j * 3 + 1] - base.v[i * 3 + 1]) ** 2 + (base.v[j * 3 + 2] - base.v[i * 3 + 2]) ** 2; if (d < bd) { bd = d; best = j; } } }
    if (best >= 0) per[i] = per[best]; }
  console.log('points with no weights of their own:', bare, 'of', NV);
  return per; })();
const top4 = (m) => { let a = [...m].sort((x, y) => y[1] - x[1]).slice(0, 4); const t0 = a.reduce((t, x) => t + x[1], 0) || 1; a = a.filter((x, k) => k === 0 || x[1] / t0 >= 0.05); const s = a.reduce((t, x) => t + x[1], 0) || 1; /* a stray 1-4% pull from a far bone makes spikes */ while (a.length < 4) a.push([a[0] ? a[0][0] : 0, 0]); return a.map(([b, w]) => [b, w / s]); };

// ---- finding things in the unpacked packs ----
const index = new Map(); (function walk(d, depth) { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) { if (depth < 6) walk(p, depth + 1); } else if (/\.(mhclo|mhmat)$/.test(n)) { const k = n.replace(/\.(mhclo|mhmat)$/, '') + (n.endsWith('.mhmat') ? '.mat' : ''); if (!index.has(k)) index.set(k, p); index.set(basename(d) + '/' + k, p); } } })(ASSETS, 0);
// items that must not be used (not CC0 by their own files, an unsettled licence line, or another owner's character or slogan)
const EXCLUDED = JSON.parse(readFileSync(new URL('./excluded.json', import.meta.url), 'utf8')), BAD = new Set(), BADPACK = new Set(); for (const [pack, list] of Object.entries(EXCLUDED)) for (const n of list) { if (n.startsWith('*')) BADPACK.add(pack); else BAD.add(n.split(' ')[0]); }
const USED = new Set();
const find = (name, mat) => { const p = index.get(name + (mat ? '.mat' : '')); if (!p) throw new Error('not in the packs: ' + name); const seg = p.split('/'); if (seg.some((x) => BAD.has(x) || BADPACK.has(x) || /hero/i.test(x))) throw new Error('excluded item: ' + p); USED.add(seg.slice(seg.indexOf(basename(ASSETS)) + 1, -1).join('/')); return p; };

// ---- textures: resized and written once ----
const texDone = new Map();
async function texture(src, key, size, neutral = false, strand = false) {   // strand: hair. Its light and dark strands are pulled apart, so a dark dye still shows them   // neutral: the cloth's weave and folds in light grey, for the game to dye any colour
  if (neutral) key += '_n';   // -> [file name, has see-through parts]. WebP: small, and it keeps the cut-outs (hair, lashes, belt loops, frayed hems)
  if (texDone.has(key)) return texDone.get(key);
  const img = await loadImage(src), k = Math.min(1, size / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k), c = createCanvas(w, h), g = c.getContext('2d');
  g.drawImage(img, 0, 0, w, h); const id = g.getImageData(0, 0, w, h), d = id.data; let clear = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 128) clear++;
  if (neutral) { let sum = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) { sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; } let k2 = 200 / Math.max(20, sum / Math.max(1, n));
    if (strand) { const hist = new Uint32Array(256); let tot = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) { const l = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]); if (l > 24) { hist[l]++; tot++; } } let acc = 0, p70 = 128; for (let l = 0; l < 256; l++) { acc += hist[l]; if (acc >= tot * 0.7) { p70 = l; break; } } k2 = 185 / Math.max(20, p70); }   // hair: levelled by its lit strands (a texture that is half black background must not turn its strands to flat white)
    for (let i = 0; i < d.length; i += 4) { let l = Math.min(255, (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * k2); if (strand) l = 255 * Math.min(1, Math.max(0.3, Math.pow(l / 200, 1.4) * 0.8)); d[i] = d[i + 1] = d[i + 2] = l; } g.putImageData(id, 0, 0); }
  const alpha = clear > w * h * 0.004, name = key + '.webp', big = Math.max(w, h);
  // cut-outs: the colour of the solid texels is spread into the clear ones around them, so a filtered or blended edge
  // (a lash, a brow hair, a strand's tip) takes its own colour and not the white or black the painter left behind it
  if (alpha) { let solid = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) solid[i] = d[i * 4 + 3] >= 24 ? 1 : 0;
    for (let pass = 0; pass < 12; pass++) { const nx = Uint8Array.from(solid); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (solid[i]) continue; let n = 0, r0 = 0, g0 = 0, b0 = 0;
      if (x > 0 && solid[i - 1]) { n++; r0 += d[i * 4 - 4]; g0 += d[i * 4 - 3]; b0 += d[i * 4 - 2]; } if (x < w - 1 && solid[i + 1]) { n++; r0 += d[i * 4 + 4]; g0 += d[i * 4 + 5]; b0 += d[i * 4 + 6]; } if (y > 0 && solid[i - w]) { n++; r0 += d[(i - w) * 4]; g0 += d[(i - w) * 4 + 1]; b0 += d[(i - w) * 4 + 2]; } if (y < h - 1 && solid[i + w]) { n++; r0 += d[(i + w) * 4]; g0 += d[(i + w) * 4 + 1]; b0 += d[(i + w) * 4 + 2]; }
      if (n) { d[i * 4] = r0 / n; d[i * 4 + 1] = g0 / n; d[i * 4 + 2] = b0 / n; nx[i] = 1; } } solid = nx; }
    g.putImageData(id, 0, 0); }
  // the full size, and each smaller power of two down to 512 for the tiers that load less (people.js texFile)
  const save = (file, k2) => { const W2 = Math.round(w * k2), H2 = Math.round(h * k2), c2 = createCanvas(W2, H2), g2 = c2.getContext('2d'); if (!alpha) { g2.fillStyle = '#808080'; g2.fillRect(0, 0, W2, H2); } g2.drawImage(c, 0, 0, W2, H2); writeFileSync(join(OUT, file), c2.toBuffer('image/webp', alpha ? 88 : 84)); };
  save(name, 1); for (let sz = 1024; sz >= 512; sz /= 2) if (sz < big) save(key + '.s' + sz + '.webp', sz / big);
  const r = [name, alpha, big]; texDone.set(key, r); return r;
}

// ---- the skin's zones, one small texture every skin shares (they share the body's uv layout): red = where skin is
// oilier (forehead, nose, chin, a little on the cheeks), green = where it is thin enough for light to come through (ears,
// nostril wings), blue = the lips. Found from the body's own landmarks (eye and mouth joints, the nose tip), so nothing is painted by hand
function zones(size = 512) {
  const v = base.v, gs = (dx, dy, dz, sx, sy, sz) => Math.exp(-0.5 * ((dx / sx) ** 2 + (dy / sy) ** 2 + (dz / sz) ** 2)), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const E = mean(v, groupVerts['joint-l-eye']), ey = E[1], ez = E[2]; let nt = [0, 0, -9]; for (const i of groupVerts.body) { const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2]; if (Math.abs(x) < 0.03 && y > ey - 0.6 && y < ey && z > nt[2]) nt = [x, y, z]; }
  const my = nt[1] - 0.245, neck = mean(v, groupVerts['joint-neck'])[1];   // the line between the lips, below the nose tip
  const val = new Float32Array(NV * 3);
  for (const i of groupVerts.body) { const x = v[i * 3], ax = Math.abs(x), y = v[i * 3 + 1], z = v[i * 3 + 2]; if (y < neck) continue; const front = sm(ez - 0.75, ez - 0.25, z);
    const oil = Math.max(gs(x, y - (ey + 0.6), 0, 0.5, 0.28, 1) * front, gs(x, y - (nt[1] + 0.12), z - nt[2] + 0.1, 0.17, 0.3, 0.3), 0.8 * gs(x, y - (my - 0.32), z - (nt[2] - 0.22), 0.22, 0.17, 0.3), 0.4 * gs(ax - 0.45, y - (nt[1] + 0.05), z - (ez + 0.05), 0.24, 0.22, 0.3));
    const thin = Math.max(sm(0.74, 0.82, ax) * sm(ey - 0.6, ey - 0.45, y) * sm(ey + 0.45, ey + 0.3, y), 0.7 * gs(ax - 0.14, y - nt[1], z - (nt[2] - 0.13), 0.07, 0.07, 0.1));
    const lip = sm(0.32, 0.22, ax) * sm(0.115, 0.07, Math.abs(y - my) * (1 + ax * 1.2)) * sm(nt[2] - 0.42, nt[2] - 0.3, z + ax * 0.7);
    val[i * 3] = oil; val[i * 3 + 1] = thin; val[i * 3 + 2] = lip; }
  const px = new Float32Array(size * size * 3), hit = new Uint8Array(size * size);
  for (const f of base.faces) { if (f.g !== 'body') continue; for (let k = 1; k + 1 < f.c.length; k++) { const T = [f.c[0], f.c[k], f.c[k + 1]]; if (T.some((c) => c[1] < 0)) continue;
    const P = T.map((c) => [base.vt[c[1] * 2] * size, (1 - base.vt[c[1] * 2 + 1]) * size]), x0 = Math.max(0, Math.floor(Math.min(P[0][0], P[1][0], P[2][0]))), x1 = Math.min(size - 1, Math.ceil(Math.max(P[0][0], P[1][0], P[2][0]))), y0 = Math.max(0, Math.floor(Math.min(P[0][1], P[1][1], P[2][1]))), y1 = Math.min(size - 1, Math.ceil(Math.max(P[0][1], P[1][1], P[2][1])));
    const den = (P[1][1] - P[2][1]) * (P[0][0] - P[2][0]) + (P[2][0] - P[1][0]) * (P[0][1] - P[2][1]); if (Math.abs(den) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const a = ((P[1][1] - P[2][1]) * (x + 0.5 - P[2][0]) + (P[2][0] - P[1][0]) * (y + 0.5 - P[2][1])) / den, b = ((P[2][1] - P[0][1]) * (x + 0.5 - P[2][0]) + (P[0][0] - P[2][0]) * (y + 0.5 - P[2][1])) / den, c = 1 - a - b; if (a < -0.02 || b < -0.02 || c < -0.02) continue;
      const o = (y * size + x) * 3; for (let q = 0; q < 3; q++) px[o + q] = a * val[T[0][0] * 3 + q] + b * val[T[1][0] * 3 + q] + c * val[T[2][0] * 3 + q]; hit[y * size + x] = 1; } } }
  for (let pass = 0; pass < 6; pass++) { const h2 = Uint8Array.from(hit); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { if (hit[y * size + x]) continue; let n = 0, s = [0, 0, 0]; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= size || Y >= size || !hit[Y * size + X]) continue; n++; for (let q = 0; q < 3; q++) s[q] += px[(Y * size + X) * 3 + q]; } if (n) { for (let q = 0; q < 3; q++) px[(y * size + x) * 3 + q] = s[q] / n; h2[y * size + x] = 1; } } hit.set(h2); }   // spread past the uv islands' edges: no seam when filtered
  const c = createCanvas(size, size), g = c.getContext('2d'), id = g.createImageData(size, size); for (let i = 0; i < size * size; i++) { for (let q = 0; q < 3; q++) id.data[i * 4 + q] = Math.round(255 * Math.max(0, Math.min(1, px[i * 3 + q]))); id.data[i * 4 + 3] = 255; } g.putImageData(id, 0, 0);
  writeFileSync(join(OUT, 'skin_zones.webp'), c.toBuffer('image/webp', 90));
}

// ---- a mesh part: split at uv seams, triangulated, smooth normals, skin weights ----
function part(obj, pos, skin, keep, puff = 0) {
  const nv = pos.length / 3, nrm = new Float64Array(nv * 3), key = new Map(), outV = [], tris = [];
  const faces = obj.faces.filter(keep || (() => true));
  for (const f of faces) for (let k = 1; k + 1 < f.c.length; k++) { const a = f.c[0][0], b = f.c[k][0], c = f.c[k + 1][0];
    const e1 = [pos[b * 3] - pos[a * 3], pos[b * 3 + 1] - pos[a * 3 + 1], pos[b * 3 + 2] - pos[a * 3 + 2]], e2 = [pos[c * 3] - pos[a * 3], pos[c * 3 + 1] - pos[a * 3 + 1], pos[c * 3 + 2] - pos[a * 3 + 2]], n = V.cross(e1, e2);
    for (const i of [a, b, c]) { nrm[i * 3] += n[0]; nrm[i * 3 + 1] += n[1]; nrm[i * 3 + 2] += n[2]; }
    for (const cn of [f.c[0], f.c[k], f.c[k + 1]]) { const id = cn[0] + '/' + cn[1]; let j = key.get(id); if (j === undefined) { j = outV.length; key.set(id, j); outV.push(cn); } tris.push(j); } }
  if (puff) { const q = Float64Array.from(pos); for (let i = 0; i < nv; i++) { const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) q[i * 3 + k] += nrm[i * 3 + k] / l * puff; } pos = q; }
  const n = outV.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), SI = new Uint8Array(n * 4), SW = new Uint8Array(n * 4);
  outV.forEach(([vi, ti], j) => { P[j * 3] = pos[vi * 3]; P[j * 3 + 1] = pos[vi * 3 + 1]; P[j * 3 + 2] = pos[vi * 3 + 2]; const l = Math.hypot(nrm[vi * 3], nrm[vi * 3 + 1], nrm[vi * 3 + 2]) || 1; N[j * 3] = nrm[vi * 3] / l; N[j * 3 + 1] = nrm[vi * 3 + 1] / l; N[j * 3 + 2] = nrm[vi * 3 + 2] / l;
    if (ti >= 0) { U[j * 2] = obj.vt[ti * 2]; U[j * 2 + 1] = obj.vt[ti * 2 + 1]; }
    const t = top4(skin(vi)); let acc = 0; t.forEach(([b, w], k) => { SI[j * 4 + k] = b; SW[j * 4 + k] = Math.floor(w * 255); acc += SW[j * 4 + k]; });
    // the four bytes must add up to exactly 255: three.js does not renormalise, so a missing 1/255 pulls the point that
    // fraction of the way to the map's origin (23 cm of spike at 58 m). The remainder goes to the largest fractions.
    { const fr = t.map(([, w], k) => [w * 255 - Math.floor(w * 255), k]).sort((x, y) => y[0] - x[0]); for (let q = 0; acc < 255; q = (q + 1) % 4) { SW[j * 4 + fr[q][1]]++; acc++; } } });
  return { n, P, N, U, SI, SW, I: n > 65535 ? Uint32Array.from(tris) : Uint16Array.from(tris) };
}

async function build(spec) {
  // 1. the body's shape
  const v = Float64Array.from(base.v);
  for (const [t, w] of [...spec.shape, ...(FACES[spec.name] || [])]) applyTarget(v, loadTarget(join(MPFB, 'targets', t + '.target.gz')), w);
  const gv = new Float64Array(v.length); for (let i = 0; i < NV; i++) toGame(v, gv, i);
  // 2. its joints, and for each game bone the matrix that carries this body's bone onto the game's bone at rest
  const J = {}; for (const [name, b] of Object.entries(rig)) { const n = name.replace('mixamorig:', ''), h = jointAt(b.head, v), t = jointAt(b.tail, v), o = new Float64Array(6); toGame(Float64Array.from([...h, ...t]), o, 0); toGame(Float64Array.from([...h, ...t]), o, 1); J[n] = { head: [o[0], o[1], o[2]], tail: [o[3], o[4], o[5]] }; }
  const scale = GJ[bi('Hips')][2] / J.Hips.head[2];   // overall size: the hips at the game rig's hip height
  // the game's rig stands in thick-soled boots: its ankle is higher off the ground than a bare foot's. The foot keeps its
  // own shape flat on the ground (its ankle that much lower, the shin reaching down to it) rather than being tipped onto its toes
  const GT = GJ.map((p) => [...p]); for (const s of ['Left', 'Right']) { const f = bi(s + 'Foot'), t = bi(s + 'ToeBase'); GT[f][2] = J[s + 'Foot'].head[2] * scale; GT[t][2] = J[s + 'ToeBase'].head[2] * scale; }
  // each bone's turn from this body's pose to the game rig's rest pose: its parent's turn, then the smallest turn that
  // lines the bone up (so an arm swings up from an A-pose to the rig's T-pose and the hand and fingers follow without
  // twisting); its length is stretched to the rig's bone, its thickness only by the overall size
  const arc = (a, b) => { const v = V.cross(a, b), c = V.dot(a, b), k = 1 / (1 + Math.max(-0.9999, c)), [x, y, z] = v;   // 3x3 rotation taking unit a onto unit b (rows)
    return [[c + k * x * x, k * x * y - z, k * x * z + y], [k * y * x + z, c + k * y * y, k * y * z - x], [k * z * x - y, k * z * y + x, c + k * z * z]]; };
  const m3 = (A2, B2) => A2.map((r) => [0, 1, 2].map((cI) => r[0] * B2[0][cI] + r[1] * B2[1][cI] + r[2] * B2[2][cI])), m3v = (A2, p) => A2.map((r) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2]);
  const Mb = new Array(NB), Rb = new Array(NB), I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const order = BONES.map((_, i) => i).sort((a, b) => { const d = (i) => { let k = 0; while (PARENT[i] >= 0) { i = PARENT[i]; k++; } return k; }; return d(a) - d(b); });
  for (const i of order) { const n = BONES[i], c = CHILD[n], Rp = PARENT[i] >= 0 ? Rb[PARENT[i]] : I3; let R = Rp, L3 = [[scale, 0, 0], [0, scale, 0], [0, 0, scale]];
    if (c) { const d = V.norm(V.sub(J[c].head, J[n].head)), dg = V.norm(V.sub(GT[bi(c)], GT[i])), lg = V.len(V.sub(GT[bi(c)], GT[i])), lm = V.len(V.sub(J[c].head, J[n].head));
      R = m3(arc(V.norm(m3v(Rp, d)), dg), Rp); const e = lg / lm - scale; L3 = [0, 1, 2].map((r) => [0, 1, 2].map((cI) => (r === cI ? scale : 0) + e * d[r] * d[cI])); }
    const RL = m3(R, L3), h = m3v(RL, J[n].head), o = M.id(); for (let r = 0; r < 3; r++) for (let cI = 0; cI < 3; cI++) o[cI * 4 + r] = RL[r][cI]; o[12] = GT[i][0] - h[0]; o[13] = GT[i][1] - h[1]; o[14] = GT[i][2] - h[2];
    Mb[i] = o; Rb[i] = R; }
  const inv = new Float32Array(NB * 16); for (let i = 0; i < NB; i++) inv.set(M.mul(M.mul(M.mul(INV[i], A), Mb[i]), Ai), i * 16);
  // 3. the parts
  const parts = [], chunks = []; let off = 0; const put = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), o = off; chunks.push(b); off += b.length; const pad = (4 - off % 4) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } return o; };
  const invOff = put(inv), hide = new Set(), under = new Set(), covered = new Set();
  const worn = [];
  for (const item of spec.wear) { const it = typeof item === 'string' ? { item } : item; if (it.make) continue; const clo = loadMhclo(find(it.item)), obj = loadObj(clo.obj), p = fit(clo, v), gp = new Float64Array(p.length); for (let i = 0; i < p.length / 3; i++) toGame(p, gp, i);
    if (it.cut === 'back') { const yc = J.Head.head[1] - 1.5, nw = it.narrow || 99; it.keep = (f) => f.c.some((c) => gp[c[0] * 3 + 1] < yc - 0.3 && Math.abs(gp[c[0] * 3]) < nw - 0.3); for (let i = 0; i < gp.length; i += 3) { gp[i + 1] = Math.min(yc, gp[i + 1]); gp[i] = Math.max(-nw, Math.min(nw, gp[i])); } }   // only what hangs behind the ears, its points beyond that brought onto the edge: straight sides, no stair-steps
    if (it.trim) { let lo = 1e9, hi = -1e9; for (let i = 2; i < gp.length; i += 3) { lo = Math.min(lo, gp[i]); hi = Math.max(hi, gp[i]); } const zt = lo + (hi - lo) * it.trim, k0 = it.keep; it.keep = (f) => (!k0 || k0(f)) && f.c.every((c) => gp[c[0] * 3 + 2] > zt); }   // the lowest part left off (this style's texture ends in a black band)
    if (it.squash) { let top = -1e9; for (let i = 2; i < gp.length; i += 3) top = Math.max(top, gp[i]); const z0 = J.Head.head[2] + 4; for (let i = 2; i < gp.length; i += 3) if (gp[i] < z0) gp[i] = z0 - (z0 - gp[i]) * it.squash; }   // long hair shortened from the ears down: its tips keep their feathered ends
    if (!it.keepBody) { for (const d of clo.del) hide.add(d); if (!it.kind) for (const r of clo.verts) for (let k = 0; k < 3; k++) under.add(r[k]); }   // skin the item says it covers, and skin its cloth hangs from
    const skin = (vi) => { const r = clo.verts[vi], m = new Map(); for (let k = 0; k < 3; k++) for (const [b, w] of SKIN[r[k]]) m.set(b, (m.get(b) || 0) + w * Math.max(0, r[3 + k])); return m.size ? m : new Map([[bi('Hips'), 1]]); };
    // skin that lies under the cloth: within 3 cm of a point of it that is not at an opening (a cuff, a collar or a hem)
    if (!it.keepBody && !it.kind) { const nc = p.length / 3, edges = new Map(), nb = Array.from({ length: nc }, () => []);
      for (const f of obj.faces) for (let k = 0; k < f.c.length; k++) { const a = f.c[k][0], b = f.c[(k + 1) % f.c.length][0], key = a < b ? a + '_' + b : b + '_' + a; edges.set(key, (edges.get(key) || 0) + 1); nb[a].push(b); nb[b].push(a); }
      const rim = new Set(); for (const [key, n] of edges) if (n === 1) for (const x of key.split('_')) rim.add(+x); let ring = new Set(rim); for (let pass = 0; pass < 2; pass++) { const nx = new Set(ring); for (const x of ring) for (const y of nb[x]) nx.add(y); ring = nx; }
      const cell = 0.3, grid = new Map(), ck = (x, y, z) => Math.floor(x / cell) + '|' + Math.floor(y / cell) + '|' + Math.floor(z / cell);
      for (let i = 0; i < nc; i++) if (!ring.has(i)) { const k = ck(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
      for (const bvI of groupVerts.body) { const x = v[bvI * 3], y = v[bvI * 3 + 1], z = v[bvI * 3 + 2]; let hit = false;
        for (let dx = -1; dx <= 1 && !hit; dx++) for (let dy = -1; dy <= 1 && !hit; dy++) for (let dz = -1; dz <= 1 && !hit; dz++) { const l = grid.get(ck(x + dx * cell, y + dy * cell, z + dz * cell)); if (l) for (const i of l) if ((p[i * 3] - x) ** 2 + (p[i * 3 + 1] - y) ** 2 + (p[i * 3 + 2] - z) ** 2 < cell * cell) { hit = true; break; } }
        if (hit) covered.add(bvI); } }
    const mat = loadMhmat(it.material ? find(it.material, true) : clo.material); worn.push({ it, clo, obj, gp, skin, mat }); }
  // (the outer ring of what a cloth hangs from stays: skin shows right up to a collar or a cuff)
  { const edge = new Set(); for (const f of base.faces) if (f.g === 'body' && f.c.some((c) => !under.has(c[0]) && !hide.has(c[0]))) for (const c of f.c) edge.add(c[0]); for (const e of edge) under.delete(e); }
  const bodyFaces = (f) => f.g === 'body' && !f.c.every((c) => under.has(c[0]) || hide.has(c[0]) || covered.has(c[0]));   // skin under clothes is not drawn (any corner covered: the stretched body must never show through a seam)
  const skinMat = loadMhmat(find(spec.skin, true));
  const add = async (name, obj, pos, skin, keep, mat, o = {}) => { const g = part(obj, pos, skin, keep, o.puff || 0); if (!g.n) return;
    if (process.env.DEBUG_BONES === name) { const cnt = {}; for (let j = 0; j < g.n; j++) { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (g.SW[j * 4 + k] > w) { w = g.SW[j * 4 + k]; b = g.SI[j * 4 + k]; } cnt[BONES[b]] = (cnt[BONES[b]] || 0) + 1; } console.log('dominant bones', name, JSON.stringify(cnt)); }
    if (process.env.DEBUG_BONES === name) { let n = 0; for (let j = 0; j < g.n && n < 6; j++) { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (g.SW[j * 4 + k] > w) { w = g.SW[j * 4 + k]; b = g.SI[j * 4 + k]; } if (BONES[b] === 'RightShoulder') { n++; console.log('odd vert', j, [g.P[j * 3], g.P[j * 3 + 1], g.P[j * 3 + 2]].map((x) => x.toFixed(1)).join(','), [0, 1, 2, 3].map((k) => BONES[g.SI[j * 4 + k]] + ':' + g.SW[j * 4 + k]).join(' ')); } } }
    if (process.env.DEBUG_SPIKE === name) { let n = 0; for (let j = 0; j < g.n && n < 12; j++) { const v0 = [g.P[j * 3], g.P[j * 3 + 1], g.P[j * 3 + 2]], ps = []; for (let k = 0; k < 4; k++) if (g.SW[j * 4 + k]) ps.push([BONES[g.SI[j * 4 + k]], g.SW[j * 4 + k], M.pt(Mb[g.SI[j * 4 + k]], v0)]);
      let spread = 0; for (const a2 of ps) for (const b2 of ps) spread = Math.max(spread, V.len(V.sub(a2[2], b2[2]))); if (spread > 6) { n++; console.log('spike', j, v0.map((x) => x.toFixed(1)).join(','), ps.map((q) => q[0] + ':' + q[1] + '@' + q[2].map((x) => x.toFixed(0)).join(',')).join('  ')); } } }
    const [tex, cut, tw] = mat.diffuse && existsSync(mat.diffuse) ? await texture(mat.diffuse, o.texKey || basename(mat.diffuse).replace(/\.\w+$/, ''), o.size || 1024, !!o.neutral, o.kind === 'hair' && !o.soft) : [null, false, 0], alpha = o.kind === 'skin' || o.kind === 'eye' || o.kind === 'teeth' || o.opaque ? false : cut || !!o.alpha;   // opaque: a garment whose texture is clear only between its uv islands (cut out, the seams show as specks)
    let iris; if (o.kind === 'eye') { const fr = [-1e9, -1e9], acc = [[0, 0, 0], [0, 0, 0]], ov = obj.v; for (let i = 0; i < ov.length; i += 3) { const k = ov[i] < 0 ? 0 : 1; fr[k] = Math.max(fr[k], ov[i + 2]); }   // (the mesh as modelled: z forward)
      for (const f of obj.faces) for (const [vi, ti] of f.c) { const k = ov[vi * 3] < 0 ? 0 : 1; if (ti >= 0 && ov[vi * 3 + 2] > fr[k] - 0.003) { acc[k][0] += obj.vt[ti * 2]; acc[k][1] += obj.vt[ti * 2 + 1]; acc[k][2]++; } }
      iris = [acc[0][0] / acc[0][2], acc[0][1] / acc[0][2], acc[1][0] / acc[1][2], acc[1][1] / acc[1][2]].map((x) => +x.toFixed(4)); }   // where each pupil is in the eye texture (the middle of each ball's front ring)
    parts.push({ name, tex, tw, alpha, ...(iris ? { iris } : {}), ...(o.dye ? { dye: o.dye } : {}), ...(o.fab ? { fab: o.fab } : {}), ...(o.soft ? { soft: true } : {}), two: !!o.two || alpha || (o.kind || 'cloth') === 'cloth',   // cloth from both sides: the skin under it is not drawn, so a collar or a cuff shows the cloth's inside
       color: tex ? null : (mat.color || [0.6, 0.6, 0.6]), kind: o.kind || 'cloth', n: g.n, tris: g.I.length / 3, i32: g.I.BYTES_PER_ELEMENT === 4, pos: put(g.P), nrm: put(g.N), uv: put(g.U), si: put(g.SI), sw: put(g.SW), idx: put(g.I) }); };
  await add('body', base, gv, (vi) => SKIN[vi], bodyFaces, skinMat, { size: spec.skinSize || 2048, kind: 'skin' });
  for (const it of spec.wear) if (it.make === 'briefs') {   // trunks: the body's own surface from the hips to the top of the thighs, lifted 4 mm off the skin (no pack has men's swimwear)
    const zh = J.LeftUpLeg.head[2], lo = zh - (it.leg ?? 9), hi = zh + (it.rise ?? 12), ok = (c) => { const z = gv[c[0] * 3 + 2]; return z > lo && z < hi && Math.abs(gv[c[0] * 3]) < 30; };
    // every face that reaches into the band is taken, and the points outside it are brought onto its two edges: straight hems
    const gh = new Float64Array(gv); for (let i = 0; i < gh.length / 3; i++) gh[i * 3 + 2] = Math.min(hi, Math.max(lo, gh[i * 3 + 2]));
    await add(it.as || 'legs', base, gh, (vi) => SKIN[vi], (f) => f.g === 'body' && f.c.some(ok) && f.c.every((c) => Math.abs(gv[c[0] * 3]) < 30), { color: [1, 1, 1] }, { puff: 0.4, kind: 'cloth', fab: 'lycra' }); }
  const overTop = worn.find((w) => w.it.as === 'top' && !w.it.tucked); let hem = Infinity; if (overTop) { for (let i = 2; i < overTop.gp.length; i += 3) hem = Math.min(hem, overTop.gp[i]); }
  for (const w of worn) await add(w.it.as || w.clo.name || basename(w.clo.obj, '.obj'), w.obj, w.gp, w.skin, w.it.as === 'legs' && overTop ? (f) => !f.c.every((c) => w.gp[c[0] * 3 + 2] > hem + 2.5) : w.it.keep ? w.it.keep : null, w.mat, { dye: w.it.dye, fab: w.it.kind ? null : FABRIC[w.it.item] || 'cotton', opaque: OPAQUE.has(w.it.item), alpha: !!w.it.alpha, soft: !!w.it.soft, two: !!w.it.two || !!w.it.alpha, kind: w.it.kind || 'cloth', size: w.it.size, neutral: !!w.it.neutral, puff: w.it.puff ?? (w.it.kind ? 0 : 0.5) });   // cloth sits 5 mm off the fitted surface
  writeFileSync(join(OUT, spec.name + '.bin'), Buffer.concat(chunks));
  const meta = { v: 1, name: spec.name, bones: BONES, inv: invOff, scale: +scale.toFixed(4), parts, credit: 'Body, skin, hair and clothes: MakeHuman community assets, CC0 (see models/CREDITS.txt)' };
  writeFileSync(join(OUT, spec.name + '.json'), JSON.stringify(meta));
  const tri = parts.reduce((s, p) => s + p.tris, 0); console.log(spec.name, parts.length, 'parts', parts.reduce((s, p) => s + p.n, 0), 'verts', tri, 'triangles', (off / 1e6).toFixed(2), 'MB', 'size x' + scale.toFixed(3), parts.map((p) => p.name + ':' + p.tris).join(' '));
}
for (const p of PEOPLE) if (!ONLY || p.name === ONLY) await build(p);
if (!TRY) for (const sk of SKINS) { const m = loadMhmat(find(sk, true)); await texture(m.diffuse, basename(m.diffuse).replace(/\.\w+$/, ''), 2048); }   // skins any body can wear
if ((!ONLY && !TRY) || process.env.ZONES) zones();
if (!TRY) writeFileSync(join(OUT, 'used.json'), JSON.stringify([...USED].sort(), null, 1));   // every pack item that went into the build (for models/CREDITS.txt)
