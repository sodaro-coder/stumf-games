// Builds the game's realistic people from MakeHuman's free (CC0) body, shapes, skins, hair and clothes.
//   node tools/people/build.mjs --mpfb <mpfb2/src/mpfb/data> --assets <folder of unpacked asset packs> --game kysgo --out kysgo/models/people [--only name]
// Each person keeps its own human proportions: the game's skeleton (kysgo/chars.json: the same bones, the same rest
// turns, so every clip and every procedural pose moves it as it is) takes THIS body's joint places, at one overall size
// (every person stands as tall as the game's soldier, soles on the ground). The rig's own bone lengths are not a
// person's (chest 0.61x, upper arm 0.84x, neck 0.73x of this body's, shoulders 5 cm too high: --measure prints them),
// and stretching the body onto them gave the thick neck and barrel chest. Helper bones (people.js drives them) carry
// the skin round the shoulders, hips, elbows and knees half-way and the forearm's twist in two steps. Needs @napi-rs/canvas (dev
// only, for resizing textures), resolved from the folder the tool is run in.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, statSync } from 'node:fs'; import { join, basename } from 'node:path'; import { createRequire } from 'node:module';
import { M, V, loadObj, loadTarget, applyTarget, loadMhmat, loadMhclo, fit } from './mh.mjs'; import { PEOPLE, SKINS } from './people.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const MPFB = arg('mpfb'), ASSETS = arg('assets'), GAME = arg('game', 'kysgo'), OUT = arg('out', join(GAME, 'models/people')), ONLY = arg('only', ''), MEASURE = process.argv.includes('--measure');
const { createCanvas, loadImage } = createRequire(process.cwd() + '/')('@napi-rs/canvas');
mkdirSync(OUT, { recursive: true });

// ---- the game's skeleton, in the space its human meshes are modelled in (cm, z up, +y forward, the body's left at -x) ----
const chars = JSON.parse(readFileSync(join(GAME, 'chars.json'), 'utf8')).characters[0], cbin = readFileSync(join(GAME, 'chars.bin')), cab = cbin.buffer.slice(cbin.byteOffset, cbin.byteOffset + cbin.byteLength);
const ref = chars.meshes.find((m) => m.name === 'human_shirt'), BONES = chars.bones.map((b) => b.n.replace('mixamorig', '')), PARENT = chars.bones.map((b) => b.p), NB = BONES.length;
const A = Float64Array.from(ref.bindMatrix), Ai = M.inv(A), INV = new Array(NB), GJ = new Array(NB);
{ const f = new Float32Array(cab, ref.inverses, ref.joints.length * 16); ref.joints.forEach((j, k) => { INV[j] = Float64Array.from(f.subarray(k * 16, k * 16 + 16)); const G = M.inv(INV[j]); GJ[j] = M.pt(Ai, [G[12], G[13], G[14]]); }); }
const bi = (n) => BONES.indexOf(n);
// the rig at rest, bone by bone (mesh space is the rig root's own space: the bind matrix is the identity)
const quatM = (q, t = [0, 0, 0]) => { const [x, y, z, w] = q; return new Float64Array([1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, t[0], t[1], t[2], 1]); };
const mQuat = (m) => { const m00 = m[0], m10 = m[1], m20 = m[2], m01 = m[4], m11 = m[5], m21 = m[6], m02 = m[8], m12 = m[9], m22 = m[10], tr = m00 + m11 + m22; let x, y, z, w;   // rotation part -> [x, y, z, w]
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); w = 0.25 / s; x = (m21 - m12) * s; y = (m02 - m20) * s; z = (m10 - m01) * s; } else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s; } else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s; }
  return [x, y, z, w]; };
const RQ = chars.bones.map((b) => b.q), WR = new Array(NB); for (let i = 0; i < NB; i++) { const L = quatM(RQ[i], chars.bones[i].t); WR[i] = PARENT[i] >= 0 ? M.mul(WR[PARENT[i]], L) : L; }
{ let worst = 0; for (let i = 0; i < NB; i++) { const G = M.inv(INV[i]); for (let k = 0; k < 16; k++) worst = Math.max(worst, Math.abs(G[k] - WR[i][k])); } if (worst > 0.05) throw new Error('the rig\'s rest pose is not its bind pose (' + worst.toFixed(3) + '): the fit below assumes it is'); }
const STATURE = (() => { let top = 0; for (const m of chars.meshes) if (/^human_(skin|shirt|pants|boot)/.test(m.name)) { const p = new Float32Array(cab, m.position, m.count * 3); for (let i = 2; i < p.length; i += 3) top = Math.max(top, p[i]); } return top; })();   // the game's own human, soles to the top of the head (cm): what the hitboxes and the camera were set for
// helper bones: [name, parent, the bone it follows, share]. 'half' turns half-way from the body's sculpted pose to where its bone is; 'tw' takes a share of the hand's twist about the forearm
const HELPERS = []; for (const s of ['Left', 'Right']) HELPERS.push({ n: s + 'ArmHalf', p: s + 'Shoulder', of: s + 'Arm', k: 0.5 }, { n: s + 'ForeArmHalf', p: s + 'Arm', of: s + 'ForeArm', k: 0.5 }, { n: s + 'ForeArmTwist1', p: s + 'ForeArm', of: s + 'Hand', tw: 0.5 }, { n: s + 'ForeArmTwist2', p: s + 'ForeArm', of: s + 'Hand', tw: 1 }, { n: s + 'UpLegHalf', p: 'Hips', of: s + 'UpLeg', k: 0.5 }, { n: s + 'LegHalf', p: s + 'UpLeg', of: s + 'Leg', k: 0.5 });
const NH = HELPERS.length, hi = (n) => NB + HELPERS.findIndex((h) => h.n === n), BN = [...BONES, ...HELPERS.map((h) => h.n)];
const below = (root) => { const out = new Set([bi(root)]); for (let i = 0; i < NB; i++) { let k = i; while (k >= 0 && !out.has(k)) k = PARENT[k]; if (k >= 0) out.add(i); } return out; };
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
async function texture(src, key, size, neutral = false) {   // neutral: the cloth's weave and folds in light grey, for the game to dye any colour
  if (neutral) key += '_n';   // -> [file name, has see-through parts]. WebP: small, and it keeps the cut-outs (hair, lashes, belt loops, frayed hems)
  if (texDone.has(key)) return texDone.get(key);
  const img = await loadImage(src), k = Math.min(1, size / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k), c = createCanvas(w, h), g = c.getContext('2d');
  g.drawImage(img, 0, 0, w, h); const id = g.getImageData(0, 0, w, h), d = id.data; let clear = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 128) clear++;
  if (neutral) { let sum = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) { sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; } const k2 = 200 / Math.max(20, sum / Math.max(1, n));
    for (let i = 0; i < d.length; i += 4) { const l = Math.min(255, (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * k2); d[i] = d[i + 1] = d[i + 2] = l; } g.putImageData(id, 0, 0); }
  const alpha = clear > w * h * 0.004, name = key + '.webp';
  if (!alpha) { const c2 = createCanvas(w, h), g2 = c2.getContext('2d'); g2.fillStyle = '#808080'; g2.fillRect(0, 0, w, h); g2.drawImage(c, 0, 0, w, h); writeFileSync(join(OUT, name), c2.toBuffer('image/webp', 84)); }
  else writeFileSync(join(OUT, name), c.toBuffer('image/webp', 88));
  const r = [name, alpha]; texDone.set(key, r); return r;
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
  for (const [t, w] of spec.shape) applyTarget(v, loadTarget(join(MPFB, 'targets', t + '.target.gz')), w);
  const gv = new Float64Array(v.length); for (let i = 0; i < NV; i++) toGame(v, gv, i);
  // 2. its joints, and for each game bone the matrix that carries this body's bone onto the game's bone at rest
  const J = {}; for (const [name, b] of Object.entries(rig)) { const n = name.replace('mixamorig:', ''), h = jointAt(b.head, v), t = jointAt(b.tail, v), o = new Float64Array(6); toGame(Float64Array.from([...h, ...t]), o, 0); toGame(Float64Array.from([...h, ...t]), o, 1); J[n] = { head: [o[0], o[1], o[2]], tail: [o[3], o[4], o[5]] }; }
  // each bone's turn from this body's sculpted pose to the rig's rest pose: its parent's turn, then the smallest turn that
  // lines the bone up with the rig's (an arm swings up from an A-pose to the rig's T-pose, a leg comes in under its hip, the
  // hand and fingers follow without twisting). The spine, the neck, the head and the collar bones are not turned at all:
  // the body keeps its own posture (the rig's chest leans 24 degrees further back than a person's, its shoulders shrug).
  // A foot takes the rig's heading and keeps its own slope, flat on its sole. Nothing is stretched.
  const arc = (a, b) => { const v = V.cross(a, b), c = V.dot(a, b), k = 1 / (1 + Math.max(-0.9999, c)), [x, y, z] = v;   // 3x3 rotation taking unit a onto unit b (rows)
    return [[c + k * x * x, k * x * y - z, k * x * z + y], [k * y * x + z, c + k * y * y, k * y * z - x], [k * z * x - y, k * z * y + x, c + k * z * z]]; };
  const m3 = (A2, B2) => A2.map((r) => [0, 1, 2].map((cI) => r[0] * B2[0][cI] + r[1] * B2[1][cI] + r[2] * B2[2][cI])), m3v = (A2, p) => A2.map((r) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2]), m3t = (A2) => [0, 1, 2].map((r) => [0, 1, 2].map((cI) => A2[cI][r]));
  const I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], OWN = new Set(['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'RightShoulder']);
  const order = BONES.map((_, i) => i).sort((a, b) => { const d = (i) => { let k = 0; while (PARENT[i] >= 0) { i = PARENT[i]; k++; } return k; }; return d(a) - d(b); });
  const Rb = new Array(NB); for (const i of order) { const n = BONES[i], c = CHILD[n], Rp = PARENT[i] >= 0 ? Rb[PARENT[i]] : I3; let R = Rp;
    if (c && !OWN.has(n)) { const d = V.norm(V.sub(J[c].head, J[n].head)); let dg = V.norm(V.sub(GJ[bi(c)], GJ[i]));
      if (/Foot$/.test(n)) { const h = Math.hypot(dg[0], dg[1]), dh = Math.hypot(d[0], d[1]); dg = V.norm([dg[0] / h * dh, dg[1] / h * dh, d[2]]); }
      R = m3(arc(V.norm(m3v(Rp, d)), dg), Rp); }
    Rb[i] = R; }
  // where the joints come to rest (cm), at size k with the hips at h: each joint rides on its parent
  const place = (k, h) => { const P = new Array(NB), Mb = new Array(NB); for (const i of order) { const n = BONES[i], p = PARENT[i]; P[i] = p >= 0 ? M.pt(Mb[p], J[n].head) : h; const R = Rb[i], o = M.id(), jh = J[n].head; for (let r = 0; r < 3; r++) for (let cI = 0; cI < 3; cI++) o[cI * 4 + r] = R[r][cI] * k; const q = m3v(R, jh); o[12] = P[i][0] - q[0] * k; o[13] = P[i][1] - q[1] * k; o[14] = P[i][2] - q[2] * k; Mb[i] = o; } return { P, Mb }; };
  // overall size: as tall as the game's human from the soles (of its shoes, if it wears any) to the top of the head
  const restZ = (Mb, pos, skin, lo) => { let z = lo ? 1e9 : -1e9; for (let i = 0; i < pos.length / 3; i++) { const m = skin(i); if (!m) continue; let acc = 0, t = 0; for (const [b, w] of m) if (b < NB) { acc += w * M.pt(Mb[b], [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]])[2]; t += w; } if (t > 0) z = lo ? Math.min(z, acc / t) : Math.max(z, acc / t); } return z; };
  const bodySkin = (i) => (groupVerts.body.has(i) ? SKIN[i] : null), footSkin = (i) => { if (!groupVerts.body.has(i)) return null; const m = SKIN[i]; for (const b of m.keys()) if (b < NB && /Foot|Toe/.test(BONES[b])) return m; return null; };
  const shoe = spec.wear.map((x) => (typeof x === 'string' ? { item: x } : x)).find((x) => x.as === 'shoes' && x.item), shoeFit = shoe ? (() => { const clo = loadMhclo(find(shoe.item)), p = fit(clo, v), gp = new Float64Array(p.length); for (let i = 0; i < p.length / 3; i++) toGame(p, gp, i); return { gp, skin: (vi) => { const r = clo.verts[vi], m = new Map(); for (let k = 0; k < 3; k++) for (const [b, w] of SKIN[r[k]]) m.set(b, (m.get(b) || 0) + w * Math.max(0, r[3 + k])); return m; } }; })() : null;
  const P1 = place(1, J.Hips.head), top1 = restZ(P1.Mb, gv, bodySkin, false), sole1 = shoeFit ? restZ(P1.Mb, shoeFit.gp, shoeFit.skin, true) : restZ(P1.Mb, gv, footSkin, true);
  const scale = STATURE * (spec.tall || 1) / (top1 - sole1), HIPS = [J.Hips.head[0] * scale, J.Hips.head[1] * scale, (J.Hips.head[2] - sole1) * scale], { P, Mb } = place(scale, HIPS);
  // the rig's rest with this body's joints: the same turns, its own offsets
  const REST = new Array(NB), WN = new Array(NB); for (const i of order) { const p = PARENT[i]; REST[i] = p >= 0 ? M.pt(M.inv(WN[p]), P[i]) : P[i]; const L = quatM(RQ[i], REST[i]); WN[i] = p >= 0 ? M.mul(WN[p], L) : L; }
  const inv = new Float32Array((NB + NH) * 16); for (let i = 0; i < NB; i++) inv.set(M.mul(M.inv(WN[i]), Mb[i]), i * 16);
  // helpers: where a bone is, in its parent, when the body is as it was sculpted (the helper's zero), and the helper's own bind
  const rot3 = (m) => [[m[0], m[4], m[8]], [m[1], m[5], m[9]], [m[2], m[6], m[10]]], sculptQ = (i) => { const p = PARENT[i], Wp = rot3(WN[p]), rel = m3(Rb[i], m3t(Rb[p])), S = m3(m3(m3(m3t(Wp), m3t(rel)), Wp), rot3(quatM(RQ[i]))), o = M.id(); for (let r = 0; r < 3; r++) for (let cI = 0; cI < 3; cI++) o[cI * 4 + r] = S[r][cI]; return mQuat(o); };
  const helpers = HELPERS.map((h, k) => { const p = bi(h.p), of = bi(h.of), q = sculptQ(of), r4 = (x) => +x.toFixed(5);
    if (h.tw) { inv.set(M.mul(M.inv(WN[p]), Mb[p]), (NB + k) * 16); const a = V.norm(REST[of]); return { n: 'mixamorig' + h.n, p, of, tw: h.tw, q: q.map(r4), a: a.map(r4) }; }
    inv.set(M.mul(M.inv(M.mul(WN[p], quatM(q, REST[of]))), Mb[p]), (NB + k) * 16); return { n: 'mixamorig' + h.n, p, of, k: h.k, q: q.map(r4) }; });
  if (MEASURE) { const row = []; for (const i of order) { const n = BONES[i], c = CHILD[n]; if (!c || /Hand(Thumb|Index|Middle|Ring|Pinky)/.test(n) || n.startsWith('Right')) continue; const lg = V.len(V.sub(GJ[bi(c)], GJ[i])), lm = V.len(V.sub(P[bi(c)], P[i])); row.push(n + ' ' + lm.toFixed(1) + ' (rig ' + lg.toFixed(1) + ', x' + (lg / lm).toFixed(2) + ')'); }
    const H = STATURE * (spec.tall || 1), W2 = (a2, b2, Q) => Math.abs(Q[bi(a2)][0] - Q[bi(b2)][0]), fr = (x) => x.toFixed(1) + ' cm = ' + (x / H).toFixed(3) + ' H', d = (a2, b2, Q) => V.len(V.sub(Q[bi(a2)], Q[bi(b2)]));
    console.log('MEASURE', spec.name, 'stature', H.toFixed(1), 'size x' + scale.toFixed(3), '\n bone lengths cm, this body (the rig\'s, and how far the old fit stretched it): ' + row.join('; '));
    for (const [what, f, norm] of [['shoulder joint height', (Q) => Q[bi('LeftArm')][2], 0.818], ['hip joint height', (Q) => Q[bi('LeftUpLeg')][2], 0.530], ['knee height', (Q) => Q[bi('LeftLeg')][2], 0.285], ['ankle height', (Q) => Q[bi('LeftFoot')][2], 0.039], ['between shoulder joints', (Q) => W2('LeftArm', 'RightArm', Q), 0], ['between hip joints', (Q) => W2('LeftUpLeg', 'RightUpLeg', Q), 0], ['upper arm', (Q) => d('LeftArm', 'LeftForeArm', Q), 0.186], ['forearm', (Q) => d('LeftForeArm', 'LeftHand', Q), 0.146], ['thigh', (Q) => d('LeftUpLeg', 'LeftLeg', Q), 0.245], ['shank', (Q) => d('LeftLeg', 'LeftFoot', Q), 0.246], ['hips to neck base', (Q) => Q[bi('Neck')][2] - Q[bi('Hips')][2], 0], ['skull base height', (Q) => Q[bi('Head')][2], 0]])
      console.log('  ' + what.padEnd(24), 'this body', fr(f(P)).padEnd(24), 'rig', fr(f(GJ)).padEnd(24), norm ? 'norm ' + norm.toFixed(3) + ' H' : ''); }
  // 3. the parts
  const parts = [], chunks = []; let off = 0; const put = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), o = off; chunks.push(b); off += b.length; const pad = (4 - off % 4) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } return o; };
  const invOff = put(inv), hide = new Set(), under = new Set(), covered = new Set();
  const worn = [];
  for (const item of spec.wear) { const it = typeof item === 'string' ? { item } : item; if (it.make) continue; const clo = loadMhclo(find(it.item)), obj = loadObj(clo.obj), p = fit(clo, v), gp = new Float64Array(p.length); for (let i = 0; i < p.length / 3; i++) toGame(p, gp, i);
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
    if (process.env.DEBUG_BONES === name) { const cnt = {}; for (let j = 0; j < g.n; j++) { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (g.SW[j * 4 + k] > w) { w = g.SW[j * 4 + k]; b = g.SI[j * 4 + k]; } cnt[BN[b]] = (cnt[BN[b]] || 0) + 1; } console.log('dominant bones', name, JSON.stringify(cnt)); }
    if (process.env.DEBUG_BONES === name) { let n = 0; for (let j = 0; j < g.n && n < 6; j++) { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (g.SW[j * 4 + k] > w) { w = g.SW[j * 4 + k]; b = g.SI[j * 4 + k]; } if (BN[b] === 'RightShoulder') { n++; console.log('odd vert', j, [g.P[j * 3], g.P[j * 3 + 1], g.P[j * 3 + 2]].map((x) => x.toFixed(1)).join(','), [0, 1, 2, 3].map((k) => BN[g.SI[j * 4 + k]] + ':' + g.SW[j * 4 + k]).join(' ')); } } }
    if (process.env.DEBUG_SPIKE === name) { let n = 0; for (let j = 0; j < g.n && n < 12; j++) { const v0 = [g.P[j * 3], g.P[j * 3 + 1], g.P[j * 3 + 2]], ps = []; for (let k = 0; k < 4; k++) if (g.SW[j * 4 + k]) ps.push([BONES[g.SI[j * 4 + k]], g.SW[j * 4 + k], M.pt(Mb[g.SI[j * 4 + k]], v0)]);
      let spread = 0; for (const a2 of ps) for (const b2 of ps) spread = Math.max(spread, V.len(V.sub(a2[2], b2[2]))); if (spread > 6) { n++; console.log('spike', j, v0.map((x) => x.toFixed(1)).join(','), ps.map((q) => q[0] + ':' + q[1] + '@' + q[2].map((x) => x.toFixed(0)).join(',')).join('  ')); } } }
    const [tex, cut] = mat.diffuse && existsSync(mat.diffuse) ? await texture(mat.diffuse, o.texKey || basename(mat.diffuse).replace(/\.\w+$/, ''), o.size || 1024, !!o.neutral) : [null, false], alpha = o.kind === 'skin' || o.kind === 'eye' ? false : cut || !!o.alpha;
    parts.push({ name, tex, alpha, two: !!o.two || alpha || (o.kind || 'cloth') === 'cloth',   // cloth from both sides: the skin under it is not drawn, so a collar or a cuff shows the cloth's inside
       color: tex ? null : (mat.color || [0.6, 0.6, 0.6]), kind: o.kind || 'cloth', n: g.n, tris: g.I.length / 3, i32: g.I.BYTES_PER_ELEMENT === 4, pos: put(g.P), nrm: put(g.N), uv: put(g.U), si: put(g.SI), sw: put(g.SW), idx: put(g.I) }); };
  await add('body', base, gv, (vi) => SKIN[vi], bodyFaces, skinMat, { size: spec.skinSize || 2048, kind: 'skin' });
  for (const it of spec.wear) if (it.make === 'briefs') {   // trunks: the body's own surface from the hips to the top of the thighs, lifted 4 mm off the skin (no pack has men's swimwear)
    const zh = J.LeftUpLeg.head[2], lo = zh - (it.leg ?? 9), hi = zh + (it.rise ?? 12), ok = (c) => { const z = gv[c[0] * 3 + 2]; return z > lo && z < hi && Math.abs(gv[c[0] * 3]) < 30; };
    // every face that reaches into the band is taken, and the points outside it are brought onto its two edges: straight hems
    const gh = new Float64Array(gv); for (let i = 0; i < gh.length / 3; i++) gh[i * 3 + 2] = Math.min(hi, Math.max(lo, gh[i * 3 + 2]));
    await add(it.as || 'legs', base, gh, (vi) => SKIN[vi], (f) => f.g === 'body' && f.c.some(ok) && f.c.every((c) => Math.abs(gv[c[0] * 3]) < 30), { color: [1, 1, 1] }, { puff: 0.4, kind: 'cloth' }); }
  const overTop = worn.find((w) => w.it.as === 'top' && !w.it.tucked); let hem = Infinity; if (overTop) { for (let i = 2; i < overTop.gp.length; i += 3) hem = Math.min(hem, overTop.gp[i]); }
  for (const w of worn) await add(w.it.as || w.clo.name || basename(w.clo.obj, '.obj'), w.obj, w.gp, w.skin, w.it.as === 'legs' && overTop ? (f) => !f.c.every((c) => w.gp[c[0] * 3 + 2] > hem + 2.5) : null, w.mat, { alpha: !!w.it.alpha, two: !!w.it.two || !!w.it.alpha, kind: w.it.kind || 'cloth', size: w.it.size, neutral: !!w.it.neutral, puff: w.it.puff ?? (w.it.kind ? 0 : 0.5) });   // cloth sits 5 mm off the fitted surface
  writeFileSync(join(OUT, spec.name + '.bin'), Buffer.concat(chunks));
  const meta = { v: 2, name: spec.name, bones: BONES, inv: invOff, scale: +scale.toFixed(4), rest: REST.flat().map((x) => +x.toFixed(4)), helpers, parts, credit: 'Body, skin, hair and clothes: MakeHuman community assets, CC0 (see models/CREDITS.txt)' };
  writeFileSync(join(OUT, spec.name + '.json'), JSON.stringify(meta));
  const tri = parts.reduce((s, p) => s + p.tris, 0); console.log(spec.name, parts.length, 'parts', parts.reduce((s, p) => s + p.n, 0), 'verts', tri, 'triangles', (off / 1e6).toFixed(2), 'MB', 'size x' + scale.toFixed(3), parts.map((p) => p.name + ':' + p.tris).join(' '));
}
for (const p of PEOPLE) if (!ONLY || p.name === ONLY) await build(p);
for (const sk of SKINS) { const m = loadMhmat(find(sk, true)); await texture(m.diffuse, basename(m.diffuse).replace(/\.\w+$/, ''), 2048); }   // skins any body can wear
writeFileSync(join(OUT, 'used.json'), JSON.stringify([...USED].sort(), null, 1));   // every pack item that went into the build (for models/CREDITS.txt)
