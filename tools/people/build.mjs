// Builds the game's realistic people from MakeHuman's free (CC0) body, shapes, skins, hair and clothes.
//   node tools/people/build.mjs --mpfb <mpfb2/src/mpfb/data> --assets <folder of unpacked asset packs> --game kysgo --out kysgo/models/people [--only name]
// Each person keeps its own human proportions: the game's skeleton (kysgo/chars.json: the same bones, the same rest
// turns, so every clip and every procedural pose moves it as it is) takes THIS body's joint places, at one overall size
// (every person stands as tall as the game's soldier, soles on the ground). The rig's own bone lengths are not a
// person's (chest 0.61x, upper arm 0.84x, neck 0.73x of this body's, shoulders 5 cm too high: --measure prints them),
// and stretching the body onto them gave the thick neck and barrel chest. Helper bones (people.js drives them) carry
// the skin round the shoulders, hips, elbows and knees half-way and the forearm's twist in two steps. Needs @napi-rs/canvas (dev
// only, for resizing textures), resolved from the folder the tool is run in.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, statSync } from 'node:fs'; import { join, basename } from 'node:path'; import { tmpdir } from 'node:os'; import { createRequire } from 'node:module';
import { M, V, loadObj, loadTarget, applyTarget, loadMhmat, loadMhclo, fit } from './mh.mjs'; import { decimate } from './decimate.mjs'; import { PEOPLE as PEOPLE0, SKINS, FACES, HAIR, OPAQUE, FABRIC } from './people.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const MPFB = arg('mpfb'), ASSETS = arg('assets'), GAME = arg('game', 'kysgo'), OUT = arg('out', join(GAME, 'models/people')), ONLY = arg('only', ''), MEASURE = process.argv.includes('--measure');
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
// the rig at rest, bone by bone (mesh space is the rig root's own space: the bind matrix is the identity)
const quatM = (q, t = [0, 0, 0]) => { const [x, y, z, w] = q; return new Float64Array([1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, t[0], t[1], t[2], 1]); };
const mQuat = (m) => { const m00 = m[0], m10 = m[1], m20 = m[2], m01 = m[4], m11 = m[5], m21 = m[6], m02 = m[8], m12 = m[9], m22 = m[10], tr = m00 + m11 + m22; let x, y, z, w;   // rotation part -> [x, y, z, w]
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); w = 0.25 / s; x = (m21 - m12) * s; y = (m02 - m20) * s; z = (m10 - m01) * s; } else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s; } else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s; }
  return [x, y, z, w]; };
const RQ = chars.bones.map((b) => b.q), WR = new Array(NB); for (let i = 0; i < NB; i++) { const L = quatM(RQ[i], chars.bones[i].t); WR[i] = PARENT[i] >= 0 ? M.mul(WR[PARENT[i]], L) : L; }
{ let worst = 0; for (let i = 0; i < NB; i++) { const G = M.inv(INV[i]); for (let k = 0; k < 16; k++) worst = Math.max(worst, Math.abs(G[k] - WR[i][k])); } if (worst > 0.05) throw new Error('the rig\'s rest pose is not its bind pose (' + worst.toFixed(3) + '): the fit below assumes it is'); }
const STATURE = (() => { let top = 0; for (const m of chars.meshes) if (/^human_(skin|shirt|pants|boot)/.test(m.name)) { const p = new Float32Array(cab, m.position, m.count * 3); for (let i = 2; i < p.length; i += 3) top = Math.max(top, p[i]); } return top; })();   // the game's own human, soles to the top of the head (cm): what the hitboxes and the camera were set for
// helper bones (people.js drives them): 'k' turns half-way from the body's sculpted pose to where its limb points, with
// none of the limb's twist; 'lt' is the limb with only a share of its twist about its own length (a pose may twist an
// upper arm 160 degrees, measured in the crouch: spread from the shoulder to the elbow it is a turned sleeve, all at the
// shoulder it tore the cloth); 'tw' takes a share of the hand's twist about the forearm
const HELPERS = []; for (const s of ['Left', 'Right']) { for (const [limb, par, low] of [['Arm', s + 'Shoulder', 'ForeArm'], ['UpLeg', 'Hips', 'Leg']]) { HELPERS.push({ n: s + limb + 'Half', p: par, of: s + limb, k: 0.5 }); for (let q = 0; q < 3; q++) HELPERS.push({ n: s + limb + 'Tw' + q, p: par, of: s + limb, lt: q / 3 }); HELPERS.push({ n: s + low + 'Half', p: s + limb, of: s + low, k: 0.5 }); }
  HELPERS.push({ n: s + 'ForeArmTwist1', p: s + 'ForeArm', of: s + 'Hand', tw: 0.5 }, { n: s + 'ForeArmTwist2', p: s + 'ForeArm', of: s + 'Hand', tw: 1 }); }
const SMOOTH = +(process.env.SMOOTH ?? 3);
// lighter levels: per part name or kind, [share of the triangles kept, cap]. Lashes go at the mid level, brows at the low one (under 12 triangles: left out).
// Teeth and tongue (behind closed lips: seen close up through a parted mouth, never at a distance) are only in the full level, the teeth's 7,120 triangles cut to FULL's cap there
// (third round: the far face was dark and coarse, the eyes bare and staring, cuffs and hems jagged, the scalp showed through thinned hair. The face now keeps most of
// its triangles at both levels (HEADW: what a collapse on the head costs against one elsewhere), eyes are whole, brows stay at the low level and lashes at the mid
// one, cloth keeps more and its open edges are held ten times as stiff, hair keeps more cards.)
const LEVELS = [null, { skin: [0.42, 7600], hair: [0.6, 2300], cloth: [0.75, 2400], shoes: [0.25, 1000], gloves: [0.35, 700], eye: [1, 400], brows: [1, 200], lashes: [1, 400], teeth: [0, 0], beard: [0.38, 700], hood: [0.5, 1400] },
  { skin: [0.14, 2400], hair: [0.28, 1000], cloth: [0.35, 700], shoes: [0.07, 280], gloves: [0.1, 200], eye: [1, 400], brows: [1, 200], lashes: [0, 0], teeth: [0, 0], beard: [0.16, 320], hood: [0.2, 520] }], HEADW = [1, 6, 16], HANDW = [1, 0.6, 0.35], FULL = { teeth: 2400 };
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
// ---- smoother weights round the big joints, then the helper bones' shares --------------------------------------------
{ for (let i = 0; i < NV; i++) { const m = new Map(SKIN[i]); let t = 0; for (const w of m.values()) t += w; if (t > 0) for (const [b, w] of m) m.set(b, w / t); SKIN[i] = m; }
  const nbr = Array.from({ length: NV }, () => new Set()); for (const f of base.faces) for (let k = 0; k < f.c.length; k++) { const a = f.c[k][0], b = f.c[(k + 1) % f.c.length][0]; nbr[a].add(b); nbr[b].add(a); }
  const J0 = (n) => jointAt(rig['mixamorig:' + n].head, base.v), near = new Uint8Array(NV), d2 = (i, c) => (base.v[i * 3] - c[0]) ** 2 + (base.v[i * 3 + 1] - c[1]) ** 2 + (base.v[i * 3 + 2] - c[2]) ** 2;
  // (the rig's own weights change over 2-3 cm at the shoulder and the hip: a crease when the limb turns far. Spread over the neighbours, a few passes, within reach of the joint: dm)
  for (const s of ['Left', 'Right']) for (const [n, r] of [['Arm', 1.5], ['ForeArm', 0.9], ['UpLeg', 1.7], ['Leg', 1.0]]) { const c = J0(s + n); for (let i = 0; i < NV; i++) if (d2(i, c) < r * r) near[i] = 1; }
  for (let pass = 0; pass < SMOOTH; pass++) { const next = new Map(); for (let i = 0; i < NV; i++) if (near[i] && nbr[i].size) { const m = new Map(); for (const [b, w] of SKIN[i]) m.set(b, w * 0.5); const k = 0.5 / nbr[i].size; for (const j of nbr[i]) for (const [b, w] of SKIN[j]) m.set(b, (m.get(b) || 0) + w * k); next.set(i, m); } for (const [i, m] of next) SKIN[i] = m; }
  // a point shared by a limb and what it hangs from: the shared part (t from each side) goes to the helper, which turns half-way, so the joint keeps its thickness instead of folding flat
  const split = (helper, child, parent) => { for (let i = 0; i < NV; i++) { const m = SKIN[i]; let a = 0, b = 0; for (const [bn, w] of m) { if (child.has(bn)) a += w; else if (parent.has(bn)) b += w; } const t = Math.min(a, b); if (t < 1e-4) continue;
    const ka = (a - t) / a, kb = (b - t) / b; for (const [bn, w] of m) { if (child.has(bn)) m.set(bn, w * ka); else if (parent.has(bn)) m.set(bn, w * kb); } m.set(helper, (m.get(helper) || 0) + 2 * t); } };
  const trunk = new Set(['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'RightShoulder'].map(bi));
  if (!process.env.NO_HELPERS) {
  for (const s of ['Left', 'Right']) { split(hi(s + 'ArmHalf'), below(s + 'Arm'), trunk); split(hi(s + 'UpLegHalf'), below(s + 'UpLeg'), trunk); }
  for (const s of ['Left', 'Right']) { split(hi(s + 'ForeArmHalf'), below(s + 'ForeArm'), new Set([bi(s + 'Arm')])); split(hi(s + 'LegHalf'), below(s + 'Leg'), new Set([bi(s + 'UpLeg')])); }
  // an upper arm's or a thigh's own points take the limb's twist by how far along it they are: none at the shoulder or hip, all of it at the elbow or knee
  for (const s of ['Left', 'Right']) for (const [limb, low] of [['Arm', 'ForeArm'], ['UpLeg', 'Leg']]) { const f = bi(s + limb), h = J0(s + limb), ax = V.sub(J0(s + low), h), l2 = V.dot(ax, ax), tb = [0, 1, 2].map((q) => hi(s + limb + 'Tw' + q)).concat(f);
    for (let i = 0; i < NV; i++) { const m = SKIN[i], w = m.get(f); if (!w) continue; const u = Math.max(0, Math.min(2.999, (V.dot(V.sub([base.v[i * 3], base.v[i * 3 + 1], base.v[i * 3 + 2]], h), ax) / l2 - 0.1) / 0.8 * 3)), k = Math.floor(u), fr = u - k;
      m.delete(f); for (const [b, x] of [[tb[k], w * (1 - fr)], [tb[k + 1], w * fr]]) if (x > 0) m.set(b, (m.get(b) || 0) + x); } }
  // the forearm turns with the hand a little at the elbow and wholly at the wrist: its points go to the two twist helpers by how far along it they are
  for (const s of ['Left', 'Right']) { const f = bi(s + 'ForeArm'), e = J0(s + 'ForeArm'), wst = J0(s + 'Hand'), ax = V.sub(wst, e), l2 = V.dot(ax, ax), t1 = hi(s + 'ForeArmTwist1'), t2 = hi(s + 'ForeArmTwist2');
    for (let i = 0; i < NV; i++) { const m = SKIN[i], w = m.get(f); if (!w) continue; const u0 = V.dot(V.sub([base.v[i * 3], base.v[i * 3 + 1], base.v[i * 3 + 2]], e), ax) / l2, u = Math.max(0, Math.min(1, (u0 - 0.12) / 0.8));
      const a = u < 0.5 ? 1 - 2 * u : 0, c = u < 0.5 ? 0 : 2 * u - 1, b = 1 - a - c; m.set(f, w * a); if (b > 0) m.set(t1, (m.get(t1) || 0) + w * b); if (c > 0) m.set(t2, (m.get(t2) || 0) + w * c); } }
  }
  for (let i = 0; i < NV; i++) for (const [b, w] of SKIN[i]) if (w < 1e-5) SKIN[i].delete(b);
}
const top4 = (m) => { let a = [...m].sort((x, y) => y[1] - x[1]).slice(0, 4); const t0 = a.reduce((t, x) => t + x[1], 0) || 1; a = a.filter((x, k) => k === 0 || x[1] / t0 >= 0.05); const s = a.reduce((t, x) => t + x[1], 0) || 1; /* a stray 1-4% pull from a far bone makes spikes */ while (a.length < 4) a.push([a[0] ? a[0][0] : 0, 0]); return a.map(([b, w]) => [b, w / s]); };

// ---- finding things in the unpacked packs ----
const index = new Map(); (function walk(d, depth) { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) { if (depth < 6) walk(p, depth + 1); } else if (/\.(mhclo|mhmat)$/.test(n)) { const k = n.replace(/\.(mhclo|mhmat)$/, '') + (n.endsWith('.mhmat') ? '.mat' : ''); if (!index.has(k)) index.set(k, p); index.set(basename(d) + '/' + k, p); } } })(ASSETS, 0);
// items that must not be used (not CC0 by their own files, an unsettled licence line, or another owner's character or slogan)
const EXCLUDED = JSON.parse(readFileSync(new URL('./excluded.json', import.meta.url), 'utf8')), BAD = new Set(), BADPACK = new Set(); for (const [pack, list] of Object.entries(EXCLUDED)) for (const n of list) { if (n.startsWith('*')) BADPACK.add(pack); else BAD.add(n.split(' ')[0]); }
const USED = new Set();
const find = (name, mat) => { const p = index.get(name + (mat ? '.mat' : '')); if (!p) throw new Error('not in the packs: ' + name); const seg = p.split('/'); if (seg.some((x) => BAD.has(x) || BADPACK.has(x) || /hero/i.test(x))) throw new Error('excluded item: ' + p); USED.add(seg.slice(seg.indexOf(basename(ASSETS)) + 1, -1).join('/')); return p; };

// ---- textures: resized and written once ----
const texDone = new Map();
async function texture(src, key, size, neutral = false, patch = null, opaque = false, strand = false, cover = null) {   // patch: [[u0, v0, u1, v1], ...] of the picture (from its top left) painted over with the cloth around them: a maker's logo is not this game's. strand: hair. Its light and dark strands are pulled apart, so a dark dye still shows them
  if (patch) key += '_p';   // neutral: the cloth's weave and folds in light grey, for the game to dye any colour
  if (neutral) key += '_n';   // -> [file name, has see-through parts]. WebP: small, and it keeps the cut-outs (hair, lashes, belt loops, frayed hems)
  if (texDone.has(key)) return texDone.get(key);
  const img = await loadImage(src), k = Math.min(1, size / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k), c = createCanvas(w, h), g = c.getContext('2d');
  g.drawImage(img, 0, 0, w, h); const id = g.getImageData(0, 0, w, h), d = id.data; let clear = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 128) clear++;
  // cloth that is not meant to have cut-outs is opaque: the picture's empty parts take the colour of the cloth next to them, so a uv seam never samples black or see-through (the specks on the polo)
  if (opaque && clear) { const solid = new Uint8Array(w * h); let sum = [0, 0, 0], n = 0; for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] >= 128) { solid[i] = 1; sum[0] += d[i * 4]; sum[1] += d[i * 4 + 1]; sum[2] += d[i * 4 + 2]; n++; }
    for (let pass = 0; pass < 24; pass++) { const got = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (solid[i]) continue; let c = [0, 0, 0], k = 0; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && solid[j]) { c[0] += d[j * 4]; c[1] += d[j * 4 + 1]; c[2] += d[j * 4 + 2]; k++; } if (k) got.push(i, c[0] / k, c[1] / k, c[2] / k); }
      for (let q = 0; q < got.length; q += 4) { const i = got[q]; d[i * 4] = got[q + 1]; d[i * 4 + 1] = got[q + 2]; d[i * 4 + 2] = got[q + 3]; solid[i] = 1; } if (!got.length) break; }
    for (let i = 0; i < w * h; i++) { if (!solid[i]) { d[i * 4] = sum[0] / (n || 1); d[i * 4 + 1] = sum[1] / (n || 1); d[i * 4 + 2] = sum[2] / (n || 1); } d[i * 4 + 3] = 255; } g.putImageData(id, 0, 0); clear = 0; }
  if (neutral) { let sum = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) { sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; } let k2 = 200 / Math.max(20, sum / Math.max(1, n));
    if (strand) { const hist = new Uint32Array(256); let tot = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) { const l = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]); if (l > 24) { hist[l]++; tot++; } } let acc = 0, p70 = 128; for (let l = 0; l < 256; l++) { acc += hist[l]; if (acc >= tot * 0.7) { p70 = l; break; } } k2 = 185 / Math.max(20, p70); }   // hair: levelled by its lit strands (a texture that is half black background must not turn its strands to flat white)
    for (let i = 0; i < d.length; i += 4) { let l = Math.min(255, (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * k2); if (strand) l = 255 * Math.min(1, Math.max(0.3, Math.pow(l / 200, 1.4) * 0.8)); d[i] = d[i + 1] = d[i + 2] = l; } g.putImageData(id, 0, 0); }
  if (patch) { for (const [u0, v0, u1, v1] of patch) { const x0 = Math.round(u0 * w), y0 = Math.round(v0 * h), x1 = Math.round(u1 * w), y1 = Math.round(v1 * h), px = (x, y, k) => d[(y * w + x) * 4 + k];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const fx = (x - x0) / (x1 - x0), fy = (y - y0) / (y1 - y0); for (let k = 0; k < 3; k++) d[(y * w + x) * 4 + k] = px(x0, y, k) * (1 - fx) + px(x1, y, k) * fx; } } /* (filled from the cloth to its left and right: above it is the collar) */ g.putImageData(id, 0, 0); }
  // cover: the garment's own mesh. Where none of its triangles lies in the picture (the painter's black between the pieces), the cloth next to it is spread in: a far level's
  // few large triangles reach across those gaps, and what they drew there was black shapes on the chest
  if (cover && clear <= w * h * 0.004) { const on = new Uint8Array(w * h); for (const f of cover.faces) for (let k = 1; k + 1 < f.c.length; k++) { const T = [f.c[0], f.c[k], f.c[k + 1]]; if (T.some((q) => q[1] < 0)) continue;
      const P = T.map((q) => [cover.vt[q[1] * 2] * w, (1 - cover.vt[q[1] * 2 + 1]) * h]), x0 = Math.max(0, Math.floor(Math.min(P[0][0], P[1][0], P[2][0])) - 2), x1 = Math.min(w - 1, Math.ceil(Math.max(P[0][0], P[1][0], P[2][0])) + 2), y0 = Math.max(0, Math.floor(Math.min(P[0][1], P[1][1], P[2][1])) - 2), y1 = Math.min(h - 1, Math.ceil(Math.max(P[0][1], P[1][1], P[2][1])) + 2);
      const den = (P[1][1] - P[2][1]) * (P[0][0] - P[2][0]) + (P[2][0] - P[1][0]) * (P[0][1] - P[2][1]); if (Math.abs(den) < 1e-9 || (x1 - x0) * (y1 - y0) > w * h * 0.25) continue; const m = 2 / Math.sqrt(Math.abs(den));   // (two texels past each edge count as the piece)
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const a = ((P[1][1] - P[2][1]) * (x + 0.5 - P[2][0]) + (P[2][0] - P[1][0]) * (y + 0.5 - P[2][1])) / den, b = ((P[2][1] - P[0][1]) * (x + 0.5 - P[2][0]) + (P[0][0] - P[2][0]) * (y + 0.5 - P[2][1])) / den; if (a >= -m && b >= -m && 1 - a - b >= -m) on[y * w + x] = 1; } }
    let sum = [0, 0, 0], n = 0; for (let i = 0; i < w * h; i++) if (on[i]) { sum[0] += d[i * 4]; sum[1] += d[i * 4 + 1]; sum[2] += d[i * 4 + 2]; n++; }
    if (n > w * h * 0.02 && n < w * h) { for (let pass = 0; pass < 96; pass++) { const got = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (on[i]) continue; let c0 = 0, c1 = 0, c2 = 0, k = 0; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && on[j]) { c0 += d[j * 4]; c1 += d[j * 4 + 1]; c2 += d[j * 4 + 2]; k++; } if (k) got.push(i, c0 / k, c1 / k, c2 / k); }
        for (let q = 0; q < got.length; q += 4) { const i = got[q]; d[i * 4] = got[q + 1]; d[i * 4 + 1] = got[q + 2]; d[i * 4 + 2] = got[q + 3]; on[i] = 1; } if (!got.length) break; }
      for (let i = 0; i < w * h; i++) if (!on[i]) { d[i * 4] = sum[0] / n; d[i * 4 + 1] = sum[1] / n; d[i * 4 + 2] = sum[2] / n; } g.putImageData(id, 0, 0); } }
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
  { const L = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) L[i] = d[i * 4 + 1]; texLum.set(name, { w, h, L }); }   // (kept for the parts' own grey level: medOf)
  const r = [name, alpha, big]; texDone.set(key, r); return r;
}
// a dyed garment's own middle grey (linear, 0..1): the median of its texture where its triangles' corners lie. The game shades the dye by the
// texture relative to this, so a pale seam or a faded knee is a little lighter than the cloth and not three times as bright (people.js)
const texLum = new Map();
function medOf(tex, U) { const T = texLum.get(tex); if (!T || !U.length) return 0; const v = []; for (let i = 0; i < U.length; i += 2) { const x = Math.min(T.w - 1, Math.max(0, Math.floor(U[i] * T.w))), y = Math.min(T.h - 1, Math.max(0, Math.floor((1 - U[i + 1]) * T.h))), c = T.L[y * T.w + x] / 255; v.push(c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); } v.sort((a, b) => a - b); return +v[v.length >> 1].toFixed(4); }

// ---- the skin's zones, one small texture every skin shares (they share the body's uv layout): red = where skin is
// oilier (forehead, nose, chin, a little on the cheeks), green = where it is thin enough for light to come through (ears,
// nostril wings), blue = the lips. Found from the body's own landmarks (eye and mouth joints, the nose tip), so nothing is painted by hand
function zones(size = 512) {
  const v = base.v, gs = (dx, dy, dz, sx, sy, sz) => Math.exp(-0.5 * ((dx / sx) ** 2 + (dy / sy) ** 2 + (dz / sz) ** 2)), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const E = mean(v, groupVerts['joint-l-eye']), ey = E[1], ez = E[2]; let nt = [0, 0, -9]; for (const i of groupVerts.body) { const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2]; if (Math.abs(x) < 0.03 && y > ey - 0.6 && y < ey && z > nt[2]) nt = [x, y, z]; }
  const my = nt[1] - 0.245, neck = mean(v, groupVerts['joint-neck'])[1];   // the line between the lips, below the nose tip
  const NC = 5, val = new Float32Array(NV * NC), bv = new Float32Array(NV);   // (channels 3 and 4: where skin is redder, and where it is paler: see skin_tone below)
  const redAt = []; for (const sd of 'lr') { for (let f = 2; f <= 5; f++) for (const k of [2, 3]) { const g = groupVerts['joint-' + sd + '-finger-' + f + '-' + k]; if (g) redAt.push([mean(v, g), 0.085, 0.75]); } for (const [nm, r, w] of [['elbow', 0.3, 0.5], ['knee', 0.4, 0.35]]) { const g = groupVerts['joint-' + sd + '-' + nm]; if (g) redAt.push([mean(v, g), r, w]); } }
  for (const i of groupVerts.body) { const x = v[i * 3], ax = Math.abs(x), y = v[i * 3 + 1], z = v[i * 3 + 2]; { let red = 0; for (const [c, r, w] of redAt) { const d2 = (x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2; if (d2 < r * r * 9) red = Math.max(red, w * Math.exp(-0.5 * d2 / (r * r))); } val[i * NC + 3] = red; }   // knuckles, elbows, knees: blood nearer the surface
    if (y < neck) continue; const front = sm(ez - 0.75, ez - 0.25, z);
    const oil = Math.max(gs(x, y - (ey + 0.6), 0, 0.5, 0.28, 1) * front, gs(x, y - (nt[1] + 0.12), z - nt[2] + 0.1, 0.17, 0.3, 0.3), 0.8 * gs(x, y - (my - 0.32), z - (nt[2] - 0.22), 0.22, 0.17, 0.3), 0.4 * gs(ax - 0.45, y - (nt[1] + 0.05), z - (ez + 0.05), 0.24, 0.22, 0.3));
    const thin = Math.max(sm(0.74, 0.82, ax) * sm(ey - 0.6, ey - 0.45, y) * sm(ey + 0.45, ey + 0.3, y), 0.7 * gs(ax - 0.14, y - nt[1], z - (nt[2] - 0.13), 0.07, 0.07, 0.1));
    const lip = sm(0.32, 0.22, ax) * sm(0.115, 0.07, Math.abs(y - my) * (1 + ax * 1.2)) * sm(nt[2] - 0.42, nt[2] - 0.3, z + ax * 0.7);
    val[i * NC] = oil; val[i * NC + 1] = thin; val[i * NC + 2] = lip;
    val[i * NC + 3] = Math.max(0.9 * gs(ax - 0.5, y - (nt[1] + 0.0), z - (ez - 0.05), 0.22, 0.2, 0.35) * front, 0.7 * gs(x, y - (nt[1] + 0.04), z - (nt[2] - 0.03), 0.13, 0.13, 0.14), 0.85 * sm(0.74, 0.82, ax) * sm(ey - 0.62, ey - 0.45, y) * sm(ey + 0.47, ey + 0.3, y), 0.3 * gs(x, y - (my - 0.38), z - (nt[2] - 0.25), 0.2, 0.15, 0.3));   // cheeks, the end of the nose, the ears, a little on the chin
    val[i * NC + 4] = gs(x, y - (ey + 0.62), 0, 0.6, 0.3, 1) * front;   // the forehead: thin skin over bone
    const yTop = ax < 0.3 ? my + 0.17 : my + 0.1 + Math.min(1, (ax - 0.3) / 0.45) * (ey - 0.55 - my - 0.1);   // under the nose, then rising across the cheek to the ear
    bv[i] = sm(yTop + 0.1, yTop - 0.22, y) * sm(my - 0.98, my - 0.62, y) * sm(ez - 1.3, ez - 0.95, z) * (1 - lip) * (1 - 0.5 * sm(0.5, 0.25, ax) * sm(0.2, 0.08, Math.abs(y - my + 0.2))); }   // (thinner just under the lower lip)
  const px = new Float32Array(size * size * NC), hit = new Uint8Array(size * size), bd = new Float32Array(size * size);
  for (const f of base.faces) { if (f.g !== 'body') continue; for (let k = 1; k + 1 < f.c.length; k++) { const T = [f.c[0], f.c[k], f.c[k + 1]]; if (T.some((c) => c[1] < 0)) continue;
    const P = T.map((c) => [base.vt[c[1] * 2] * size, (1 - base.vt[c[1] * 2 + 1]) * size]), x0 = Math.max(0, Math.floor(Math.min(P[0][0], P[1][0], P[2][0]))), x1 = Math.min(size - 1, Math.ceil(Math.max(P[0][0], P[1][0], P[2][0]))), y0 = Math.max(0, Math.floor(Math.min(P[0][1], P[1][1], P[2][1]))), y1 = Math.min(size - 1, Math.ceil(Math.max(P[0][1], P[1][1], P[2][1])));
    const den = (P[1][1] - P[2][1]) * (P[0][0] - P[2][0]) + (P[2][0] - P[1][0]) * (P[0][1] - P[2][1]); if (Math.abs(den) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const a = ((P[1][1] - P[2][1]) * (x + 0.5 - P[2][0]) + (P[2][0] - P[1][0]) * (y + 0.5 - P[2][1])) / den, b = ((P[2][1] - P[0][1]) * (x + 0.5 - P[2][0]) + (P[0][0] - P[2][0]) * (y + 0.5 - P[2][1])) / den, c = 1 - a - b; if (a < -0.02 || b < -0.02 || c < -0.02) continue;
      const o = (y * size + x) * NC; for (let q = 0; q < NC; q++) px[o + q] = a * val[T[0][0] * NC + q] + b * val[T[1][0] * NC + q] + c * val[T[2][0] * NC + q]; bd[y * size + x] = a * bv[T[0][0]] + b * bv[T[1][0]] + c * bv[T[2][0]]; hit[y * size + x] = 1; } } }
  for (let pass = 0; pass < 6; pass++) { const h2 = Uint8Array.from(hit); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { if (hit[y * size + x]) continue; let n = 0, s = [0, 0, 0, 0, 0]; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= size || Y >= size || !hit[Y * size + X]) continue; n++; for (let q = 0; q < NC; q++) s[q] += px[(Y * size + X) * NC + q]; } if (n) { for (let q = 0; q < NC; q++) px[(y * size + x) * NC + q] = s[q] / n; h2[y * size + x] = 1; } } hit.set(h2); }   // spread past the uv islands' edges: no seam when filtered
  const c = createCanvas(size, size), g = c.getContext('2d'), id = g.createImageData(size, size); for (let i = 0; i < size * size; i++) { for (let q = 0; q < 3; q++) id.data[i * 4 + q] = Math.round(255 * Math.max(0, Math.min(1, px[i * NC + q]))); id.data[i * 4 + 3] = 255; } g.putImageData(id, 0, 0);
  writeFileSync(join(OUT, 'skin_zones.webp'), c.toBuffer('image/webp', 90));
  // skin is not one colour: red = where blood shows (cheeks, nose, ears, knuckles, elbows, knees), green = where it is paler (the forehead). people.js tints by it
  { const c3 = createCanvas(size, size), g3 = c3.getContext('2d'), id3 = g3.createImageData(size, size); for (let i = 0; i < size * size; i++) { id3.data[i * 4] = Math.round(255 * Math.max(0, Math.min(1, px[i * NC + 3]))); id3.data[i * 4 + 1] = Math.round(255 * Math.max(0, Math.min(1, px[i * NC + 4]))); id3.data[i * 4 + 2] = 0; id3.data[i * 4 + 3] = 255; } g3.putImageData(id3, 0, 0); writeFileSync(join(OUT, 'skin_tone.webp'), c3.toBuffer('image/webp', 90)); }
  // where a man's beard grows (its own small grey picture: people.js draws a day's stubble there on a look that asks for it): the upper lip, the chin,
  // the jaw up to the ears and a little way under it, not the lips
  { const c2 = createCanvas(size, size), g2 = c2.getContext('2d'), id2 = g2.createImageData(size, size); for (let i = 0; i < size * size; i++) { id2.data[i * 4] = id2.data[i * 4 + 1] = id2.data[i * 4 + 2] = Math.round(255 * Math.max(0, Math.min(1, bd[i]))); id2.data[i * 4 + 3] = 255; } g2.putImageData(id2, 0, 0); writeFileSync(join(OUT, 'skin_stubble.webp'), c2.toBuffer('image/webp', 90)); }
}

// ---- a beard's strands: one small picture every beard shares, four bands (one per kind of shell: the lowest band for the shell on the skin, thick; the top one a scatter of
// single hairs). Across a band: round the face. Up a band: from the beard's edge (nothing, then a few hairs) into its middle, and there on up the face, so a stroke is a short hair
// a centimetre or so long wherever it lies. Greys, for the game to dye
let strandPath = null;
function strandFile() { if (strandPath) return strandPath; const W = 1024, H = 512, c = createCanvas(W, H), g = c.getContext('2d'); let s = 12345; const R = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909), (s ^= s >>> 16) >>> 0) / 4294967296);
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  g.clearRect(0, 0, W, H); for (let b = 0; b < 4; b++) { const y1 = H - b * 128, cover = [1, 0.85, 0.7, 0.55][b];   // (band b holds uv v from b/4 to (b+1)/4: the picture's rows from the bottom up)
    g.save(); g.beginPath(); g.rect(0, y1 - 128, W, 128); g.clip();
    if (b === 0) { const gr = g.createLinearGradient(0, y1, 0, y1 - 128); gr.addColorStop(0, 'rgba(112,112,112,0)'); gr.addColorStop(0.2, 'rgba(112,112,112,0)'); gr.addColorStop(0.5, 'rgba(104,104,104,0.75)'); gr.addColorStop(1, 'rgba(100,100,100,0.92)'); g.fillStyle = gr; g.fillRect(0, y1 - 128, W, 128); }   // under the thick of it, no skin shows
    for (let n = 0; n < [22000, 12000, 5200, 2000][b]; n++) { const vl = R(), x = R() * W, y = y1 - vl * 128, L = (3 + R() * 6.5) * (0.6 + 0.4 * sm(0.05, 0.5, vl)), lean = (R() - 0.5) * 3.2, sh = Math.round(80 + R() * 175); if (R() > cover * sm(0.02, 0.55, vl) ** 1.4) continue;   // (fewer and shorter hairs towards the edge: it thins out, no hard line and no streaks)
      g.strokeStyle = 'rgb(' + sh + ',' + sh + ',' + sh + ')'; g.lineWidth = 0.7 + R() * 0.9; g.beginPath(); g.moveTo(x, y - L * 0.5); g.quadraticCurveTo(x + lean, y, x + lean * 0.5 + (R() - 0.5) * 1.6, y + L * 0.5); g.stroke(); }
    g.restore(); }
  strandPath = join(tmpdir(), 'kysgo_beard_strands_src.png'); writeFileSync(strandPath, c.toBuffer('image/png')); return strandPath; }

// ---- a bald head's skin: the painted hair taken off the scalp of a pack skin. Where the head is not the face (an oval from the brows' height to under the chin, in front) and the
// picture is darker than the forehead's skin, it becomes the forehead's own colour, keeping a little of the picture's light and dark. -> the new picture's path (a temporary file)
async function baldSkin(src, v) {
  const img = await loadImage(src), W = img.width, H = img.height, c = createCanvas(W, H), g = c.getContext('2d'); g.drawImage(img, 0, 0); const id = g.getImageData(0, 0, W, H), d = id.data;
  const sm = (a2, b2, x) => { const t = Math.max(0, Math.min(1, (x - a2) / (b2 - a2))); return t * t * (3 - 2 * t); }, E = mean(v, groupVerts['joint-l-eye']), ey = E[1], ez = E[2], neckY = mean(v, groupVerts['joint-neck'])[1];
  const val = new Float32Array(NV), fh = new Float32Array(NV); for (const i of groupVerts.body) { const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2]; if (y < neckY - 0.1 || Math.abs(x) > 1.3) continue;
    const face = z > ez - 0.7 ? Math.hypot(x / 0.6, (y - (ey - 0.42)) / 1.08) : 9, ear = sm(0.7, 0.8, Math.abs(x)) * sm(ey - 0.7, ey - 0.5, y) * sm(ey + 0.5, ey + 0.3, y) * sm(ez - 1.5, ez - 1.2, z);
    val[i] = sm(0.92, 1.12, face) * (1 - ear) * sm(neckY - 0.1, neckY + 0.25, y); fh[i] = Math.exp(-0.5 * ((x / 0.3) ** 2 + ((y - (ey + 0.45)) / 0.12) ** 2)) * sm(ez - 0.3, ez - 0.1, z); }
  const S = 512, px = new Float32Array(S * S), pf = new Float32Array(S * S);   // the two maps drawn into the skin's own uv layout (as zones() does), then read at the picture's size
  for (const f of base.faces) { if (f.g !== 'body') continue; for (let k = 1; k + 1 < f.c.length; k++) { const T = [f.c[0], f.c[k], f.c[k + 1]]; if (T.some((q) => q[1] < 0) || !T.some((q) => val[q[0]] > 0 || fh[q[0]] > 0)) continue;
    const P = T.map((q) => [base.vt[q[1] * 2] * S, (1 - base.vt[q[1] * 2 + 1]) * S]), x0 = Math.max(0, Math.floor(Math.min(P[0][0], P[1][0], P[2][0])) - 1), x1 = Math.min(S - 1, Math.ceil(Math.max(P[0][0], P[1][0], P[2][0])) + 1), y0 = Math.max(0, Math.floor(Math.min(P[0][1], P[1][1], P[2][1])) - 1), y1 = Math.min(S - 1, Math.ceil(Math.max(P[0][1], P[1][1], P[2][1])) + 1);
    const den = (P[1][1] - P[2][1]) * (P[0][0] - P[2][0]) + (P[2][0] - P[1][0]) * (P[0][1] - P[2][1]); if (Math.abs(den) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const a = ((P[1][1] - P[2][1]) * (x + 0.5 - P[2][0]) + (P[2][0] - P[1][0]) * (y + 0.5 - P[2][1])) / den, b = ((P[2][1] - P[0][1]) * (x + 0.5 - P[2][0]) + (P[0][0] - P[2][0]) * (y + 0.5 - P[2][1])) / den, cc = 1 - a - b; if (a < -0.25 || b < -0.25 || cc < -0.25) continue;   // (a texel's width past each island's edge too: no dark line at a seam)
      const ca = Math.max(0, a), cb = Math.max(0, b), cq = Math.max(0, cc), t = ca + cb + cq; px[y * S + x] = Math.max(px[y * S + x], (ca * val[T[0][0]] + cb * val[T[1][0]] + cq * val[T[2][0]]) / t); pf[y * S + x] = Math.max(pf[y * S + x], (ca * fh[T[0][0]] + cb * fh[T[1][0]] + cq * fh[T[2][0]]) / t); } } }
  const at = (m, X, Y) => { const fx = Math.min(S - 1.001, Math.max(0, X / W * S - 0.5)), fy = Math.min(S - 1.001, Math.max(0, Y / H * S - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, w = fy - y0; return (m[y0 * S + x0] * (1 - u) + m[y0 * S + x0 + 1] * u) * (1 - w) + (m[(y0 + 1) * S + x0] * (1 - u) + m[(y0 + 1) * S + x0 + 1] * u) * w; };
  let fr = 0, fg = 0, fb = 0, fn = 0; for (let Y = 0; Y < H; Y += 2) for (let X = 0; X < W; X += 2) { const w = at(pf, X, Y); if (w > 0.5) { const o = (Y * W + X) * 4; fr += d[o] * w; fg += d[o + 1] * w; fb += d[o + 2] * w; fn += w; } } fr /= fn || 1; fg /= fn || 1; fb /= fn || 1;
  const fl = 0.299 * fr + 0.587 * fg + 0.114 * fb; for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) { const m = at(px, X, Y); if (m < 0.01) continue; const o = (Y * W + X) * 4, l = 0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2], k = m * sm(0.97, 0.8, l / fl), sh = 0.94 + 0.12 * Math.min(1, l / fl);   // (only what is darker than skin: the hair)
    d[o] += (fr * sh - d[o]) * k; d[o + 1] += (fg * sh - d[o + 1]) * k; d[o + 2] += (fb * sh - d[o + 2]) * k; }
  g.putImageData(id, 0, 0); const out = join(tmpdir(), 'kysgo_bald_' + basename(src).replace(/\.\w+$/, '') + '.png'); writeFileSync(out, c.toBuffer('image/png')); return out;
}

// ---- a mesh part: split at uv seams, triangulated, smooth normals, skin weights ----
function part(obj, pos, skin, keep, puff = 0) {
  const nv = pos.length / 3, nrm = new Float64Array(nv * 3), key = new Map(), outV = [], tris = [];
  const faces = obj.faces.filter(keep || (() => true));
  for (const f of faces) for (let k = 1; k + 1 < f.c.length; k++) { const a = f.c[0][0], b = f.c[k][0], c = f.c[k + 1][0];
    const e1 = [pos[b * 3] - pos[a * 3], pos[b * 3 + 1] - pos[a * 3 + 1], pos[b * 3 + 2] - pos[a * 3 + 2]], e2 = [pos[c * 3] - pos[a * 3], pos[c * 3 + 1] - pos[a * 3 + 1], pos[c * 3 + 2] - pos[a * 3 + 2]], n = V.cross(e1, e2);
    for (const i of [a, b, c]) { nrm[i * 3] += n[0]; nrm[i * 3 + 1] += n[1]; nrm[i * 3 + 2] += n[2]; }
    for (const cn of [f.c[0], f.c[k], f.c[k + 1]]) { const id = cn[0] + '/' + cn[1]; let j = key.get(id); if (j === undefined) { j = outV.length; key.set(id, j); outV.push(cn); } tris.push(j); } }
  if (puff) { const q = Float64Array.from(pos), pf = typeof puff === 'function' ? puff : () => puff; for (let i = 0; i < nv; i++) { const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1, e = pf(i); for (let k = 0; k < 3; k++) q[i * 3 + k] += nrm[i * 3 + k] / l * e; } pos = q; }
  const n = outV.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), SI = new Uint8Array(n * 4), SW = new Uint8Array(n * 4);
  outV.forEach(([vi, ti], j) => { P[j * 3] = pos[vi * 3]; P[j * 3 + 1] = pos[vi * 3 + 1]; P[j * 3 + 2] = pos[vi * 3 + 2]; const l = Math.hypot(nrm[vi * 3], nrm[vi * 3 + 1], nrm[vi * 3 + 2]) || 1; N[j * 3] = nrm[vi * 3] / l; N[j * 3 + 1] = nrm[vi * 3 + 1] / l; N[j * 3 + 2] = nrm[vi * 3 + 2] / l;
    if (ti >= 0) { U[j * 2] = obj.vt[ti * 2]; U[j * 2 + 1] = obj.vt[ti * 2 + 1]; }
    const t = top4(skin(vi)); let acc = 0; t.forEach(([b, w], k) => { SI[j * 4 + k] = b; SW[j * 4 + k] = Math.floor(w * 255); acc += SW[j * 4 + k]; });
    // the four bytes must add up to exactly 255: three.js does not renormalise, so a missing 1/255 pulls the point that
    // fraction of the way to the map's origin (23 cm of spike at 58 m). The remainder goes to the largest fractions.
    { const fr = t.map(([, w], k) => [w * 255 - Math.floor(w * 255), k]).sort((x, y) => y[0] - x[0]); for (let q = 0; acc < 255; q = (q + 1) % 4) { SW[j * 4 + fr[q][1]]++; acc++; } } });
  return { n, P, N, U, SI, SW, VI: Int32Array.from(outV, (c) => c[0]), I: n > 65535 ? Uint32Array.from(tris) : Uint16Array.from(tris) };
}

async function build(spec) {
  // 1. the body's shape
  const v = Float64Array.from(base.v);
  for (const [t, w] of [...spec.shape, ...(FACES[spec.name] || [])]) applyTarget(v, loadTarget(join(MPFB, 'targets', t + '.target.gz')), w);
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
    inv.set(M.mul(M.inv(M.mul(WN[p], quatM(q, REST[of]))), Mb[p]), (NB + k) * 16); const a = V.norm(REST[bi(CHILD[h.of])]).map(r4);   // (a: the limb's own length, in its own frame)
    return h.lt !== undefined ? { n: 'mixamorig' + h.n, p, of, lt: +h.lt.toFixed(4), q: q.map(r4), a } : { n: 'mixamorig' + h.n, p, of, k: h.k, q: q.map(r4), a }; });
  if (MEASURE) { const row = []; for (const i of order) { const n = BONES[i], c = CHILD[n]; if (!c || /Hand(Thumb|Index|Middle|Ring|Pinky)/.test(n) || n.startsWith('Right')) continue; const lg = V.len(V.sub(GJ[bi(c)], GJ[i])), lm = V.len(V.sub(P[bi(c)], P[i])); row.push(n + ' ' + lm.toFixed(1) + ' (rig ' + lg.toFixed(1) + ', x' + (lg / lm).toFixed(2) + ')'); }
    const H = STATURE * (spec.tall || 1), W2 = (a2, b2, Q) => Math.abs(Q[bi(a2)][0] - Q[bi(b2)][0]), fr = (x) => x.toFixed(1) + ' cm = ' + (x / H).toFixed(3) + ' H', d = (a2, b2, Q) => V.len(V.sub(Q[bi(a2)], Q[bi(b2)]));
    console.log('MEASURE', spec.name, 'stature', H.toFixed(1), 'size x' + scale.toFixed(3), '\n bone lengths cm, this body (the rig\'s, and how far the old fit stretched it): ' + row.join('; '));
    for (const [what, f, norm] of [['shoulder joint height', (Q) => Q[bi('LeftArm')][2], 0.818], ['hip joint height', (Q) => Q[bi('LeftUpLeg')][2], 0.530], ['knee height', (Q) => Q[bi('LeftLeg')][2], 0.285], ['ankle height', (Q) => Q[bi('LeftFoot')][2], 0.039], ['between shoulder joints', (Q) => W2('LeftArm', 'RightArm', Q), 0], ['between hip joints', (Q) => W2('LeftUpLeg', 'RightUpLeg', Q), 0], ['upper arm', (Q) => d('LeftArm', 'LeftForeArm', Q), 0.186], ['forearm', (Q) => d('LeftForeArm', 'LeftHand', Q), 0.146], ['thigh', (Q) => d('LeftUpLeg', 'LeftLeg', Q), 0.245], ['shank', (Q) => d('LeftLeg', 'LeftFoot', Q), 0.246], ['hips to neck base', (Q) => Q[bi('Neck')][2] - Q[bi('Hips')][2], 0], ['skull base height', (Q) => Q[bi('Head')][2], 0]])
      console.log('  ' + what.padEnd(24), 'this body', fr(f(P)).padEnd(24), 'rig', fr(f(GJ)).padEnd(24), norm ? 'norm ' + norm.toFixed(3) + ' H' : ''); }
  // 3. the parts
  // three levels of detail, each a file of its own (a weak tier or a far soldier never downloads the full one): the
  // full mesh, a mid one and a low one, by edge collapse (decimate.mjs). Triangles kept: a share of the part, under a cap.
  const bin = () => { const chunks = []; let off = 0; const put = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), o = off; chunks.push(b); off += b.length; const pad = (4 - off % 4) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } return o; }; return { put, chunks, parts: [], inv: put(inv) }; };
  const LV = [bin(), bin(), bin()], parts = LV[0].parts, hide = new Set();
  const budget = (name, kind, lv) => { const [share, cap] = (LEVELS[lv][name] || LEVELS[lv][kind] || LEVELS[lv].cloth); return (tris) => Math.min(Math.round(tris * share), cap); };
  const worn = [], tuck = new Float32Array(NV), scalp = new Float32Array(NV); let vN = null;   // scalp: how thickly hair stands over each point of the skin (0..1): the skin there is drawn in the hair's colour, so thinned hair at a distance or a gap between strands shows hair, not a pale streak
  for (const item of spec.wear) { const it = typeof item === 'string' ? { item } : item.crop || item.hemTo ? { ...item } : item; if (it.make) continue; let clo = loadMhclo(find(it.item)), obj = loadObj(clo.obj), p = fit(clo, v), gp = new Float64Array(p.length); for (let i = 0; i < p.length / 3; i++) toGame(p, gp, i);
    let p0 = fit({ ...clo, verts: clo.verts.map((r) => [r[0], r[1], r[2], r[3], r[4], r[5], 0, 0, 0]) }, v), gp0 = new Float64Array(p0.length); for (let i = 0; i < p0.length / 3; i++) toGame(p0, gp0, i);   // (the same points with no offset: on the skin itself)
    if (it.cut === 'back') { const yc = J.Head.head[1] - 1.5, nw = it.narrow || 99; it.faces = (f) => f.c.some((c) => gp[c[0] * 3 + 1] < yc - 0.3 && Math.abs(gp[c[0] * 3]) < nw - 0.3); for (let i = 0; i < gp.length; i += 3) { gp[i + 1] = Math.min(yc, gp[i + 1]); gp[i] = Math.max(-nw, Math.min(nw, gp[i])); } }   // only what hangs behind the ears, its points beyond that brought onto the edge: straight sides, no stair-steps
    if (it.hug) { const yc = J.Head.head[1] - 1.5, z1 = J.Head.head[2] + 8, z0 = J.Head.head[2] - 3; for (let i = 0; i < gp.length; i += 3) { const k = Math.max(0, Math.min(1, (gp[i + 2] - z0) / (z1 - z0))); if (gp[i + 1] < yc) gp[i + 1] = yc - (yc - gp[i + 1]) * (1 - (1 - it.hug) * k); } }   // long hair at the back of a short cut lies on the neck: brought in toward the skull at the top (it hung a hand's width off the head, with a lit shelf on top), left as it is at the tips
    if (it.below) { const zb = J.Head.head[2] + it.below, k0 = it.faces; it.faces = (f) => (!k0 || k0(f)) && f.c.every((c) => gp[c[0] * 3 + 2] < zb); }   // a back piece that starts at the back of the skull: none of it stands over the crown like a sail
    if (it.trim) { let lo = 1e9, hi = -1e9; for (let i = 2; i < gp.length; i += 3) { lo = Math.min(lo, gp[i]); hi = Math.max(hi, gp[i]); } const zt = lo + (hi - lo) * it.trim, k0 = it.faces; it.faces = (f) => (!k0 || k0(f)) && f.c.every((c) => gp[c[0] * 3 + 2] > zt); }   // the lowest part left off (this style's texture ends in a black band)
    if (it.squash) { let top = -1e9; for (let i = 2; i < gp.length; i += 3) top = Math.max(top, gp[i]); const z0 = J.Head.head[2] + 4; for (let i = 2; i < gp.length; i += 3) if (gp[i] < z0) gp[i] = z0 - (z0 - gp[i]) * it.squash; }   // long hair shortened from the ears down: its tips keep their feathered ends
    let skin = (vi) => { const r = clo.verts[vi], m = new Map(); for (let k = 0; k < 3; k++) for (const [b, w] of SKIN[r[k]]) m.set(b, (m.get(b) || 0) + w * Math.max(0, r[3 + k])); return m.size ? m : new Map([[bi('Hips'), 1]]); };
    if (it.kind === 'hair' && !it.soft) {   // (hair within 1.5 cm and outside the skin counts in full, none beyond 3.5 cm: a hairline thins out, an ear under side hair stays an ear)
      if (!vN) { vN = new Float64Array(NV * 3); for (const f of base.faces) if (f.g === 'body') for (let k = 1; k + 1 < f.c.length; k++) { const a = f.c[0][0], b = f.c[k][0], c = f.c[k + 1][0], n = V.cross([v[b * 3] - v[a * 3], v[b * 3 + 1] - v[a * 3 + 1], v[b * 3 + 2] - v[a * 3 + 2]], [v[c * 3] - v[a * 3], v[c * 3 + 1] - v[a * 3 + 1], v[c * 3 + 2] - v[a * 3 + 2]]); for (const i of [a, b, c]) { vN[i * 3] += n[0]; vN[i * 3 + 1] += n[1]; vN[i * 3 + 2] += n[2]; } } }
      const cell = 0.36, grid = new Map(), ck = (x, y, z) => Math.floor(x / cell) + '|' + Math.floor(y / cell) + '|' + Math.floor(z / cell), usedV = new Set(); for (const f of obj.faces) if (!it.faces || it.faces(f)) for (const c of f.c) usedV.add(c[0]);
      for (const i of usedV) { const k = ck(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
      for (const bv of groupVerts.body) { const x = v[bv * 3], y = v[bv * 3 + 1], z = v[bv * 3 + 2], nl = Math.hypot(vN[bv * 3], vN[bv * 3 + 1], vN[bv * 3 + 2]) || 1; let best = 0;
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) { const l = grid.get(ck(x + dx * cell, y + dy * cell, z + dz * cell)); if (l) for (const i of l) { const ex = p[i * 3] - x, ey = p[i * 3 + 1] - y, ez = p[i * 3 + 2] - z, d = Math.hypot(ex, ey, ez); if (d > 0.35) continue; if (d > 0.03 && (ex * vN[bv * 3] + ey * vN[bv * 3 + 1] + ez * vN[bv * 3 + 2]) / (d * nl) < 0.25) continue; const t = Math.min(1, (0.35 - d) / 0.2); best = Math.max(best, t * t * (3 - 2 * t)); } }
        scalp[bv] = Math.max(scalp[bv], best); } }
    // Skin this item hides: what its own file says it covers, what its cloth hangs from, and what lies within 3 cm of it.
    // But only where the cloth cannot come away from the skin: within `keep` cm of an opening (a cuff, a collar, a hem)
    // the skin stays, because a sleeve gapes when the arm comes forward and a hem lifts, and what showed through was a
    // hole. Skin that stays under cloth is drawn in (up to 15 mm, 3 cm in from the opening) so the cloth never dips below it.
    // (a one-piece outfit worn in part, the tee without the jeans: only that piece hides anything)
    let pieceOf = null; if (it.split) { const par = Array.from({ length: p.length / 3 }, (_, i) => i), root = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }; for (const f of obj.faces) for (let k = 1; k < f.c.length; k++) par[root(f.c[k][0])] = root(f.c[0][0]);
      const zs = new Map(); for (let i = 0; i < p.length / 3; i++) { const r = root(i), e = zs.get(r) || zs.set(r, [0, 0]).get(r); e[0] += gp[i * 3 + 2]; e[1]++; } const mid = J.Hips.head[2] * 1.02; pieceOf = (vi) => { const e = zs.get(root(vi)); return e[0] / e[1] > mid ? 'top' : 'legs'; }; }
    // crop: only the cloth a rule keeps, by where each point lies on this body (a jersey is a tee without its sleeves, long shorts are jeans cut at the knee)
    let cropV = null; if (it.crop) { cropV = it.crop({ gp, J }); const k0 = it.faces, kv = cropV; it.faces = (f) => (!k0 || k0(f)) && f.c.every((c) => kv(c[0])); }
    const used = (vi) => (!pieceOf || !it.only || pieceOf(vi) === it.only) && (!cropV || cropV(vi));
    // hemTo: a top's hem brought down (a hospital gown is a tee that reaches the knee). Rings of new cloth under its lowest open edge, widening a
    // little; each new point hangs from what the hem hangs from and, further down, more and more from the legs it passes. Its picture is the cloth above the hem, mirrored
    let nOwn = p.length / 3; if (it.hemTo) { const n0 = nOwn, useF = (f) => f.c.every((c) => used(c[0])), ec = new Map(), up = new Map();
      for (const f of obj.faces) if (useF(f)) for (let k = 0; k < f.c.length; k++) { const a = f.c[k], b = f.c[(k + 1) % f.c.length], key = a[0] < b[0] ? a[0] + '_' + b[0] : b[0] + '_' + a[0], e = ec.get(key); if (e) e.n++; else ec.set(key, { n: 1, a, b, g: f.g, f }); }
      const rimE = [...ec.values()].filter((e) => e.n === 1), par2 = new Map(), root2 = (i) => { let r = i; while (par2.get(r) !== r) r = par2.get(r); return r; }; for (const e of rimE) for (const c of [e.a, e.b]) if (!par2.has(c[0])) par2.set(c[0], c[0]); for (const e of rimE) par2.set(root2(e.a[0]), root2(e.b[0]));
      const loops = new Map(); for (const i of par2.keys()) { const r = root2(i), L = loops.get(r) || loops.set(r, { z: 0, n: 0 }).get(r); L.z += gp[i * 3 + 2]; L.n++; } let hemR = -1, hz = 1e9; for (const [r, L] of loops) if (L.n > 8 && L.z / L.n < hz) { hz = L.z / L.n; hemR = r; }
      const hemE = rimE.filter((e) => root2(e.a[0]) === hemR), col = new Map(), N = it.hemTo.rings || 7, zT = J.LeftLeg.head[2] + (it.hemTo.knee ?? 4), flare = it.hemTo.flare ?? 0.1;
      let cx = 0, cy = 0, nh = 0, uvK = 0, uvN = 0; for (const e of hemE) for (const c of [e.a, e.b]) { const id = c[0] + '/' + c[1]; if (col.has(id)) continue; col.set(id, { vi: c[0], ti: c[1], k: col.size, du: 0, dv: 0 }); cx += gp[c[0] * 3]; cy += gp[c[0] * 3 + 1]; nh++; } cx /= nh; cy /= nh;
      if (it.hemTo.boxy) {   // cut straight: below the chest the cloth stands out as far as its widest place at each side, front and back (a fitted tee's waist made the gown a dress)
        const NB2 = 36, far = new Float64Array(NB2), zc = J.LeftArm.head[2] - 9, ax = Math.abs(J.LeftArm.head[0]) - 1, torso = []; for (let i = 0; i < n0; i++) if (used(i) && Math.abs(gp[i * 3]) < ax && gp[i * 3 + 2] < zc + 4) torso.push(i);
        const bin = (i) => ((Math.round(Math.atan2(gp[i * 3 + 1] - cy, gp[i * 3] - cx) / (2 * Math.PI) * NB2) % NB2) + NB2) % NB2; for (const i of torso) far[bin(i)] = Math.max(far[bin(i)], Math.hypot(gp[i * 3] - cx, gp[i * 3 + 1] - cy));
        for (let pass = 0; pass < 2; pass++) { const f2 = Float64Array.from(far); for (let b = 0; b < NB2; b++) far[b] = Math.max(f2[b], (f2[(b + NB2 - 1) % NB2] + f2[b] + f2[(b + 1) % NB2]) / 3); }
        for (const i of torso) { const r = Math.hypot(gp[i * 3] - cx, gp[i * 3 + 1] - cy) || 1, t = Math.max(0, Math.min(1, (zc - gp[i * 3 + 2]) / 9)), k2 = 1 + (far[bin(i)] * it.hemTo.boxy / r - 1) * t * t * (3 - 2 * t); if (k2 > 1) { gp[i * 3] = cx + (gp[i * 3] - cx) * k2; gp[i * 3 + 1] = cy + (gp[i * 3 + 1] - cy) * k2; } } }
      // which way is up the cloth in its picture, at each hem point (from the faces that meet there), and how much picture a centimetre of cloth takes
      for (const e of hemE) for (const c of [e.a, e.b]) { const C = col.get(c[0] + '/' + c[1]); for (const o of e.f.c) { if (o[1] < 0 || c[1] < 0 || (o[0] === e.a[0] || o[0] === e.b[0])) continue; const du = obj.vt[o[1] * 2] - obj.vt[c[1] * 2], dv = obj.vt[o[1] * 2 + 1] - obj.vt[c[1] * 2 + 1], dl = Math.hypot(gp[o[0] * 3] - gp[c[0] * 3], gp[o[0] * 3 + 1] - gp[c[0] * 3 + 1], gp[o[0] * 3 + 2] - gp[c[0] * 3 + 2]); C.du += du; C.dv += dv; if (dl > 0.2) { uvK += Math.hypot(du, dv) / dl; uvN++; } } }
      uvK = uvN ? uvK / uvN : 0.004; const nNew = col.size * N, GP = new Float64Array((n0 + nNew) * 3), GP0 = new Float64Array((n0 + nNew) * 3), PP = new Float64Array((n0 + nNew) * 3), VT = new Float64Array(obj.vt.length + nNew * 2), vt0 = obj.vt.length / 2, rows = clo.verts.slice(), extra = new Array(nNew), faces = obj.faces.slice(); GP.set(gp); GP0.set(gp0); PP.set(p); VT.set(obj.vt);
      const legs = []; for (const j of groupVerts.body) { let leg = 0, all = 0; for (const [b, w] of SKIN[j]) { all += w; if (/UpLeg|^(Left|Right)Leg/.test(BN[b] || '')) leg += w; } if (leg > 0.6 * all && gv[j * 3 + 2] < hz + 6 && gv[j * 3 + 2] > zT - 12) legs.push(j); }
      // the new cloth is one closed tube whatever the hem was (a tee's side vents would run on down as slits and let a walking leg out): by a third of the way down every point lies on one smooth outline round the hips
      const NA = 48, rad = new Float64Array(NA), ang = (i) => Math.atan2(gp[i * 3 + 1] - cy, gp[i * 3] - cx); for (const C of col.values()) { const a = ang(C.vi), b = ((Math.round(a / (2 * Math.PI) * NA) % NA) + NA) % NA; rad[b] = Math.max(rad[b], Math.hypot(gp[C.vi * 3] - cx, gp[C.vi * 3 + 1] - cy)); }
      for (let b = 0; b < NA; b++) if (!rad[b]) { let l = b, r = b, n = 0; while (!rad[l] && n++ < NA) l = (l + NA - 1) % NA; n = 0; while (!rad[r] && n++ < NA) r = (r + 1) % NA; rad[b] = -(rad[l] + rad[r]) / 2; } for (let b = 0; b < NA; b++) rad[b] = Math.abs(rad[b]);
      for (let pass = 0; pass < 3; pass++) { const r2 = Float64Array.from(rad); for (let b = 0; b < NA; b++) rad[b] = Math.max(r2[b] * 0.97, (r2[(b + NA - 1) % NA] + 2 * r2[b] + r2[(b + 1) % NA]) / 4); }
      const radAt = (a) => { const f = ((a / (2 * Math.PI) * NA) % NA + NA) % NA, b0 = Math.floor(f) % NA, fr = f - Math.floor(f); return rad[b0] * (1 - fr) + rad[(b0 + 1) % NA] * fr; };
      for (const C of col.values()) { const i = C.vi, own = skin(i), dl = Math.hypot(C.du, C.dv) || 1, a = ang(i), ro = radAt(a); for (let k = 1; k <= N; k++) { const t = k / N, q = n0 + C.k * N + k - 1, on = Math.min(1, t * 3), x = cx + ((gp[i * 3] - cx) * (1 - on) + Math.cos(a) * ro * on) * (1 + flare * t), y = cy + ((gp[i * 3 + 1] - cy) * (1 - on) + Math.sin(a) * ro * on) * (1 + flare * t), z = gp[i * 3 + 2] + (zT - gp[i * 3 + 2]) * t, d = gp[i * 3 + 2] - z;
          GP[q * 3] = GP0[q * 3] = x; GP[q * 3 + 1] = GP0[q * 3 + 1] = y; GP[q * 3 + 2] = GP0[q * 3 + 2] = z; PP[q * 3] = -x / 10; PP[q * 3 + 1] = z / 10 + GROUND; PP[q * 3 + 2] = y / 10; rows.push(clo.verts[i]);
          VT[(vt0 + q - n0) * 2] = obj.vt[C.ti * 2] + C.du / dl * d * uvK; VT[(vt0 + q - n0) * 2 + 1] = obj.vt[C.ti * 2 + 1] + C.dv / dl * d * uvK;
          // (each leg's share by which side of the body the point hangs on, changing smoothly across 24 cm of the middle: cloth between the legs goes half-way with each and never tears along a line)
          const m = new Map(), near = new Map(), sl = Math.max(0, Math.min(1, (x - cx) / (it.hemTo.cross ?? 24) + 0.5)), sR = sl * sl * (3 - 2 * sl); let tot = 0; for (const side of [0, 1]) { const acc = new Map(); let ta = 0; for (const j of legs) { if ((gv[j * 3] > cx) !== !!side) continue; const dz = gv[j * 3 + 2] - z; if (dz * dz > 144) continue; const w = Math.exp(-dz * dz / 30); ta += w; for (const [b, bw] of SKIN[j]) acc.set(b, (acc.get(b) || 0) + w * bw); }
            const sh = side ? sR : 1 - sR; if (ta > 0) { tot += sh; for (const [b, w] of acc) near.set(b, (near.get(b) || 0) + w / ta * sh); } }
          const kl = tot > 0 ? Math.min(it.hemTo.legs ?? 0.9, 2.2 * t) : 0; /* (cloth over a thigh goes where the thigh goes, or the knee comes through it) */ let ot = 0; for (const w of own.values()) ot += w; for (const [b, w] of own) m.set(b, w / (ot || 1) * (1 - kl)); for (const [b, w] of near) m.set(b, (m.get(b) || 0) + w / tot * kl); extra[q - n0] = m; } }
      for (const e of hemE) { const A = col.get(e.a[0] + '/' + e.a[1]), B = col.get(e.b[0] + '/' + e.b[1]); let a = e.a, b = e.b; for (let k = 0; k < N; k++) { const a1 = [n0 + A.k * N + k, vt0 + A.k * N + k], b1 = [n0 + B.k * N + k, vt0 + B.k * N + k]; faces.push({ g: e.g, c: [b, a, a1, b1] }); a = a1; b = b1; } }
      const skin0 = skin, piece0 = pieceOf, crop0 = cropV, as0 = it.only || 'top'; skin = (vi) => (vi >= n0 ? extra[vi - n0] : skin0(vi)); if (piece0) pieceOf = (vi) => (vi >= n0 ? as0 : piece0(vi)); if (crop0) cropV = (vi) => vi >= n0 || crop0(vi);
      clo = { ...clo, verts: rows }; obj = { v: obj.v, vt: VT, faces }; gp = GP; gp0 = GP0; p = PP; console.log(spec.name, 'hem brought down', (hz - zT).toFixed(1), 'cm:', col.size, 'x', N, 'new points'); }
    if (!it.keepBody) { const hid = new Set(it.only || it.crop ? [] : clo.del);   // (a piece or a cropped garment hides only what its own cloth covers)
      if (!it.kind) { clo.verts.forEach((r, vi) => { if (used(vi)) for (let k = 0; k < 3; k++) hid.add(r[k]); });
        const nc = p.length / 3, edges = new Map(); for (const f of obj.faces) if (!cropV || f.c.every((c) => cropV(c[0]))) for (let k = 0; k < f.c.length; k++) { const a = f.c[k][0], b = f.c[(k + 1) % f.c.length][0], key = a < b ? a + '_' + b : b + '_' + a; edges.set(key, (edges.get(key) || 0) + 1); }
        const rim = new Set(); for (const [key, n] of edges) if (n === 1) for (const x of key.split('_')) rim.add(+x);
        const cell = 0.3, grid = new Map(), ck = (x, y, z) => Math.floor(x / cell) + '|' + Math.floor(y / cell) + '|' + Math.floor(z / cell); for (let i = 0; i < Math.min(nc, nOwn); i++) if (used(i)) { const k = ck(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
        // an opening is a free edge with nothing of the same garment beyond it. A skirt's tier, a pocket, a belt or a lapel ends on more cloth: 2.5 cm past such an edge there is cloth within 3.5 cm, and the skin under it stays hidden
        { const nbC = Array.from({ length: nc }, () => new Set()); for (const key of edges.keys()) { const [a, b] = key.split('_').map(Number); nbC[a].add(b); nbC[b].add(a); }
          for (const i of [...rim]) { let c = [0, 0, 0], n = 0; for (const j of nbC[i]) if (!rim.has(j)) { c[0] += p[j * 3]; c[1] += p[j * 3 + 1]; c[2] += p[j * 3 + 2]; n++; } if (!n) continue; const dir = V.norm([p[i * 3] - c[0] / n, p[i * 3 + 1] - c[1] / n, p[i * 3 + 2] - c[2] / n]), q = [p[i * 3] + dir[0] * 0.25, p[i * 3 + 1] + dir[1] * 0.25, p[i * 3 + 2] + dir[2] * 0.25];
            const nearI = new Set([i]); for (let ring = 0; ring < 3; ring++) for (const a of [...nearI]) for (const b of nbC[a]) nearI.add(b);
            let over = false; for (let dx = -2; dx <= 2 && !over; dx++) for (let dy = -2; dy <= 2 && !over; dy++) for (let dz = -2; dz <= 2 && !over; dz++) { const l = grid.get(ck(q[0] + dx * cell, q[1] + dy * cell, q[2] + dz * cell)); if (l) for (const k of l) if (!nearI.has(k) && (p[k * 3] - q[0]) ** 2 + (p[k * 3 + 1] - q[1]) ** 2 + (p[k * 3 + 2] - q[2]) ** 2 < 0.35 * 0.35) { over = true; break; } }
            if (over) rim.delete(i); } }
        const keep = (it.keep ?? 6) / 10, kr = Math.ceil(keep / cell);
        for (const bvI of groupVerts.body) { const x = v[bvI * 3], y = v[bvI * 3 + 1], z = v[bvI * 3 + 2]; let hit = false, dr = 1e9;
          for (let dx = -kr; dx <= kr; dx++) for (let dy = -kr; dy <= kr; dy++) for (let dz = -kr; dz <= kr; dz++) { const l = grid.get(ck(x + dx * cell, y + dy * cell, z + dz * cell)); if (l) for (const i of l) { const d = (p[i * 3] - x) ** 2 + (p[i * 3 + 1] - y) ** 2 + (p[i * 3 + 2] - z) ** 2; if (d < cell * cell) hit = true; if (rim.has(i) && d < dr) dr = d; } }
          if (hit) hid.add(bvI); dr = Math.sqrt(dr); if (dr < keep && hid.has(bvI)) { hid.delete(bvI); tuck[bvI] = Math.max(tuck[bvI], Math.min(1.5, Math.max(0, dr * 10 - 0.6) * 0.62)); } } }
      for (const h of hid) hide.add(h); }
    const mat = loadMhmat(it.material ? find(it.material, true) : clo.material);
    if (it.split) {   // a one-piece outfit (a tee and jeans in one file): its separate pieces are worn as a top and as trousers, each dyed by itself
      for (const as of ['top', 'legs']) if (!it.only || it.only === as) worn.push({ it: { ...it, as, puff: it.puff ?? (as === 'top' ? 0.5 : 0.4) }, clo, obj, gp, gp0, skin, mat, only: (f) => pieceOf(f.c[0][0]) === as }); }
    else worn.push({ it, clo, obj, gp, gp0, skin, mat }); }
  for (const h of hide) tuck[h] = 0;
  const bodyFaces = (f) => f.g === 'body' && !f.c.every((c) => hide.has(c[0]));   // skin under clothes is not drawn
  // (skin kept under cloth near an opening sits a little inside its own surface)
  { const nrm = new Float64Array(NV * 3); for (const f of base.faces) if (f.g === 'body') for (let k = 1; k + 1 < f.c.length; k++) { const a = f.c[0][0], b = f.c[k][0], c = f.c[k + 1][0], n = V.cross([gv[b * 3] - gv[a * 3], gv[b * 3 + 1] - gv[a * 3 + 1], gv[b * 3 + 2] - gv[a * 3 + 2]], [gv[c * 3] - gv[a * 3], gv[c * 3 + 1] - gv[a * 3 + 1], gv[c * 3 + 2] - gv[a * 3 + 2]]); for (const i of [a, b, c]) { nrm[i * 3] += n[0]; nrm[i * 3 + 1] += n[1]; nrm[i * 3 + 2] += n[2]; } }
    for (let i = 0; i < NV; i++) if (tuck[i] > 0) { const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) gv[i * 3 + k] -= nrm[i * 3 + k] / l * tuck[i]; } }
  let skinMat = loadMhmat(find(spec.skin, true)), skinKey;
  if (spec.bald) { const b = await baldSkin(skinMat.diffuse, v); skinMat = { ...skinMat, diffuse: b }; skinKey = basename(loadMhmat(find(spec.skin, true)).diffuse).replace(/\.\w+$/, '') + '_bald'; }   // a shaved head is skin: the packs' skins have cropped hair painted on the scalp
  const add = async (name, obj, pos, skin, keep, mat, o = {}) => { const g = part(obj, pos, skin, keep, o.puff || 0); if (!g.n) return; const pf0 = o.puff || 0, more = (o.kind || 'cloth') === 'cloth' ? +(process.env.LOWPUFF ?? 1) : 0, gLow = o.low || more ? part(obj, pos, skin, o.low || keep, more ? (i) => (typeof pf0 === 'function' ? pf0(i) : pf0) + more : pf0) : g;   // the low level's cloth stands 5 mm further off the body: with a tenth of its triangles it would cut through the skin it covers
    if (process.env.DEBUG_BONES === name) { const cnt = {}; for (let j = 0; j < g.n; j++) { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (g.SW[j * 4 + k] > w) { w = g.SW[j * 4 + k]; b = g.SI[j * 4 + k]; } cnt[BN[b]] = (cnt[BN[b]] || 0) + 1; } console.log('dominant bones', name, JSON.stringify(cnt)); }
    if (process.env.DEBUG_BONES === name) { let n = 0; for (let j = 0; j < g.n && n < 6; j++) { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (g.SW[j * 4 + k] > w) { w = g.SW[j * 4 + k]; b = g.SI[j * 4 + k]; } if (BN[b] === 'RightShoulder') { n++; console.log('odd vert', j, [g.P[j * 3], g.P[j * 3 + 1], g.P[j * 3 + 2]].map((x) => x.toFixed(1)).join(','), [0, 1, 2, 3].map((k) => BN[g.SI[j * 4 + k]] + ':' + g.SW[j * 4 + k]).join(' ')); } } }
    if (process.env.DEBUG_SPIKE === name) { let n = 0; for (let j = 0; j < g.n && n < 12; j++) { const v0 = [g.P[j * 3], g.P[j * 3 + 1], g.P[j * 3 + 2]], ps = []; for (let k = 0; k < 4; k++) if (g.SW[j * 4 + k]) ps.push([BONES[g.SI[j * 4 + k]], g.SW[j * 4 + k], M.pt(Mb[g.SI[j * 4 + k]], v0)]);
      let spread = 0; for (const a2 of ps) for (const b2 of ps) spread = Math.max(spread, V.len(V.sub(a2[2], b2[2]))); if (spread > 6) { n++; console.log('spike', j, v0.map((x) => x.toFixed(1)).join(','), ps.map((q) => q[0] + ':' + q[1] + '@' + q[2].map((x) => x.toFixed(0)).join(',')).join('  ')); } } }
    const [tex, cut, tw] = mat.diffuse && existsSync(mat.diffuse) ? await texture(mat.diffuse, o.texKey || basename(mat.diffuse).replace(/\.\w+$/, ''), o.size || 1024, !!o.neutral, o.patch, ((o.kind || 'cloth') === 'cloth' && !o.alpha) || !!o.opaque, o.kind === 'hair' && !o.soft, (o.kind || 'cloth') === 'cloth' && !o.alpha && obj.vt && obj.vt.length ? obj : null) : [null, false, 0], alpha = o.kind === 'skin' || o.kind === 'eye' || o.kind === 'teeth' || o.opaque ? false : cut || !!o.alpha;   // opaque: a garment whose texture is clear only between its uv islands (cut out, the seams show as specks)
    let iris; if (o.kind === 'eye') { const fr = [-1e9, -1e9], acc = [[0, 0, 0], [0, 0, 0]], ov = obj.v; for (let i = 0; i < ov.length; i += 3) { const k = ov[i] < 0 ? 0 : 1; fr[k] = Math.max(fr[k], ov[i + 2]); }   // (the mesh as modelled: z forward)
      for (const f of obj.faces) for (const [vi, ti] of f.c) { const k = ov[vi * 3] < 0 ? 0 : 1; if (ti >= 0 && ov[vi * 3 + 2] > fr[k] - 0.003) { acc[k][0] += obj.vt[ti * 2]; acc[k][1] += obj.vt[ti * 2 + 1]; acc[k][2]++; } }
      iris = [acc[0][0] / acc[0][2], acc[0][1] / acc[0][2], acc[1][0] / acc[1][2], acc[1][1] / acc[1][2]].map((x) => +x.toFixed(4)); }   // where each pupil is in the eye texture (the middle of each ball's front ring)
    const med = tex && o.neutral && (o.kind || 'cloth') === 'cloth' ? medOf(tex, g.U) : 0;
    if (o.kind === 'skin') for (const q of new Set([g, gLow])) { q.C = new Uint8Array(q.n); for (let j = 0; j < q.n; j++) q.C[j] = Math.round(255 * scalp[q.VI[j]]); }
    for (let lv = 0; lv < 3; lv++) { const all = g.I.length / 3, want = lv ? budget(name, o.kind || 'cloth', lv)(all) : Math.min(all, (process.env.FULLTEETH ? 0 : (spec.full && spec.full[name]) || FULL[name]) || all); if (want < 12) continue; const src = lv === 2 ? gLow : g; let wt = null; if (lv && o.kind === 'skin') { const hb = bi('Head'), nk = bi('Neck'); wt = new Float32Array(src.n); for (let i = 0; i < src.n; i++) { let h = 0, f = 0, tot = 0; for (let k = 0; k < 4; k++) { const w = src.SW[i * 4 + k], b = src.SI[i * 4 + k]; tot += w; if (b === hb) h += w; else if (b === nk) h += w * 0.3; else if (/Hand/.test(BN[b] || '')) f += w; } tot = tot || 1; wt[i] = 1 + (HEADW[lv] - 1) * (h / tot) + (HANDW[lv] - 1) * (f / tot); } }
      const d = lv || want < all ? decimate(src, want, wt, (o.kind || 'cloth') === 'cloth' ? 200 : 20) : g, { put } = LV[lv];
      LV[lv].parts.push({ name, tex, tw, alpha, ...(iris ? { iris } : {}), ...(o.dye ? { dye: o.dye } : {}), ...(o.fab ? { fab: o.fab } : {}), ...(o.soft ? { soft: true } : {}), ...(med ? { med } : {}), two: !!o.two || alpha || (o.kind || 'cloth') === 'cloth',   // cloth from both sides: the skin under it is not drawn, so a collar or a cuff shows the cloth's inside
        color: tex ? null : (mat.color || [0.6, 0.6, 0.6]), kind: o.kind || 'cloth', n: d.n, tris: d.I.length / 3, i32: d.I.BYTES_PER_ELEMENT === 4, pos: put(d.P), nrm: put(d.N), uv: put(d.U), si: put(d.SI), sw: put(d.SW), ...(d.C && d.C.some((x) => x > 0) ? { sc: put(d.C) } : {}), idx: put(d.I) }); } };
  await add('body', base, gv, (vi) => SKIN[vi], bodyFaces, skinMat, { size: spec.skinSize || 2048, kind: 'skin', ...(skinKey ? { texKey: skinKey } : {}), low: (f) => bodyFaces(f) && !f.c.every((c) => tuck[c[0]] >= (+process.env.LOWTUCK || 0.8)) });   // (the low level keeps only the first centimetre of skin inside an opening: its coarse cloth would let deeper skin through)
  for (const it of spec.wear) if (it.make === 'briefs') {   // trunks: the body's own surface from the hips to the top of the thighs, lifted 4 mm off the skin (no pack has men's swimwear)
    const zh = J.LeftUpLeg.head[2], lo = zh - (it.leg ?? 9), hi = zh + (it.rise ?? 12), ok = (c) => { const z = gv[c[0] * 3 + 2]; return z > lo && z < hi && Math.abs(gv[c[0] * 3]) < 30; };
    // every face that reaches into the band is taken, and the points outside it are brought onto its two edges: straight hems
    const gh = new Float64Array(gv); for (let i = 0; i < gh.length / 3; i++) gh[i * 3 + 2] = Math.min(hi, Math.max(lo, gh[i * 3 + 2]));
    await add(it.as || 'legs', base, gh, (vi) => SKIN[vi], (f) => f.g === 'body' && f.c.some(ok) && f.c.every((c) => Math.abs(gv[c[0] * 3]) < 30), { color: [1, 1, 1] }, { puff: 0.4, kind: 'cloth', fab: 'lycra' }); }
  // ---- a beard and a hood, made from the face's own surface (no pack has either for this body) -------------------------
  const madeFace = spec.wear.some((x) => x.make === 'beard' || x.make === 'hood');
  if (madeFace) {
    // this face's landmarks (MakeHuman's space, dm): the eye joints, the end of the nose, the line between the lips, the neck joint
    const sm = (a2, b2, x) => { const t = Math.max(0, Math.min(1, (x - a2) / (b2 - a2))); return t * t * (3 - 2 * t); }, gs = (dx, dy, sx, sy) => Math.exp(-0.5 * ((dx / sx) ** 2 + (dy / sy) ** 2));
    const E = mean(v, groupVerts['joint-l-eye']), ey = E[1], ez = E[2]; let nt = [0, 0, -9]; for (const i of groupVerts.body) { const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2]; if (Math.abs(x) < 0.03 && y > ey - 0.6 && y < ey && z > nt[2]) nt = [x, y, z]; }
    const my = nt[1] - 0.245, neckY = mean(v, groupVerts['joint-neck'])[1], bodyN = (pos) => { const n = new Float64Array(NV * 3); for (const f of base.faces) if (f.g === 'body') for (let k = 1; k + 1 < f.c.length; k++) { const a2 = f.c[0][0], b2 = f.c[k][0], c2 = f.c[k + 1][0], q = V.cross([pos[b2 * 3] - pos[a2 * 3], pos[b2 * 3 + 1] - pos[a2 * 3 + 1], pos[b2 * 3 + 2] - pos[a2 * 3 + 2]], [pos[c2 * 3] - pos[a2 * 3], pos[c2 * 3 + 1] - pos[a2 * 3 + 1], pos[c2 * 3 + 2] - pos[a2 * 3 + 2]]); for (const i of [a2, b2, c2]) { n[i * 3] += q[0]; n[i * 3 + 1] += q[1]; n[i * 3 + 2] += q[2]; } } for (let i = 0; i < NV; i++) { const l = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) || 1; n[i * 3] /= l; n[i * 3 + 1] /= l; n[i * 3 + 2] /= l; } return n; }, gN = bodyN(gv);
    const lipOf = (ax, y, z) => sm(0.32, 0.22, ax) * sm(0.115, 0.07, Math.abs(y - my) * (1 + ax * 1.2)) * sm(nt[2] - 0.42, nt[2] - 0.3, z + ax * 0.7);
    // where each cut of beard grows, 0..1 at every point of the skin. full: under the nose, the cheeks up to the ears, the chin, a little way under the jaw; mustache: the upper lip and
    // down past the corners of the mouth; goatee: that, and the chin under it
    const ZONE = { full: (ax, y, z) => { const yTop = ax < 0.3 ? my + 0.17 : my + 0.1 + Math.min(1, (ax - 0.3) / 0.45) * (ey - 0.55 - my - 0.1); return sm(yTop + 0.1, yTop - 0.22, y) * sm(my - 1.02, my - 0.66, y) * sm(ez - 1.3, ez - 0.95, z); },
      mustache: (ax, y, z, ends = 0.35) => Math.max(sm(0.44, 0.32, ax) * sm(my + 0.03, my + 0.075, y + ax * 0.1) * sm(nt[1] + 0.03, nt[1] - 0.05, y + ax * 0.22), ends * gs(ax - 0.35, y - (my - 0.0), 0.055, 0.11)) * sm(nt[2] - 0.8, nt[2] - 0.5, z),
      goatee: (ax, y, z) => Math.max(ZONE.mustache(ax, y, z, 0.9), sm(0.4, 0.27, ax) * sm(my - 0.86, my - 0.6, y) * sm(my - 0.1, my - 0.2, y) * sm(nt[2] - 1.0, nt[2] - 0.75, z), 0.9 * gs(ax - 0.33, y - (my - 0.2), 0.06, 0.16) * sm(nt[2] - 0.8, nt[2] - 0.55, z)) };
    for (const it of spec.wear) if (it.make === 'beard') {   // shells of the skin's own surface, each a little further out and a little smaller, drawn with strands that thin out towards the edge (people.js draws it as hair)
      const zone = ZONE[it.zone || 'full'], S = it.shells || 4, bands = it.bands || [0, 1, 2, 3], len = it.len ?? 1.2, droop = it.droop ?? 0.5, mask = new Float32Array(NV), chin = new Float32Array(NV); for (const i of groupVerts.body) { const x = v[i * 3], ax = Math.abs(x), y = v[i * 3 + 1], z = v[i * 3 + 2]; if (y < neckY - 0.2 || y > ey) continue; mask[i] = zone(ax, y, z, it.ends) * (1 - (it.zone === 'mustache' ? 0.5 : 1) * lipOf(ax, y, z)) * (1 - sm(my - 0.4, my - 0.62, y) * sm(nt[2] - 0.95, nt[2] - 1.3, z) * (it.throat ?? 1)); /* (not down the throat: under the jaw only as far back as a hand's breadth from the chin) */ chin[i] = gs(ax, y - (my - 0.62), 0.42, 0.3) * sm(nt[2] - 1.15, nt[2] - 0.7, z); }
      const pos = new Float64Array(NV * S * 3), vt = new Float64Array(NV * S * 2), faces = [];
      for (let k = 0; k < S; k++) { const fr = (k + 1) / S, thr = 0.5 * (k / S); for (let i = 0; i < NV; i++) { const o = (k * NV + i) * 3, m = mask[i], vl = Math.max(0, Math.min(1, (m - thr) / (1 - thr))), dz = -droop * chin[i] * fr; let nx = gN[i * 3], ny = gN[i * 3 + 1], nz = gN[i * 3 + 2] + dz; const l = Math.hypot(nx, ny, nz) || 1, off = 0.06 + len * fr * Math.pow(vl, 0.8) * ((it.side ?? 0.55) + (1 - (it.side ?? 0.55)) * chin[i] + (it.chin || 0) * chin[i]);
          pos[o] = gv[i * 3] + nx / l * off; pos[o + 1] = gv[i * 3 + 1] + ny / l * off; pos[o + 2] = gv[i * 3 + 2] + nz / l * off;
          vt[(k * NV + i) * 2] = Math.max(0.01, Math.min(0.99, 0.5 + Math.atan2(v[i * 3], v[i * 3 + 2] - (ez - 0.9)) / 4.2 + (v[i * 3 + 1] - my) * 0.03)); vt[(k * NV + i) * 2 + 1] = ((bands[k] ?? 3) + 0.04 + 0.92 * vl * (0.55 + 0.45 * sm(my - 1.0, my + 0.3, v[i * 3 + 1]))) / 4; }
        for (const f of base.faces) if (f.g === 'body' && f.c.some((c) => mask[c[0]] > thr + 0.02) && f.c.every((c) => mask[c[0]] > thr * 0.5)) faces.push({ g: 'body', c: f.c.map((c) => [k * NV + c[0], k * NV + c[0]]) }); }
      await add(it.as || 'beard', { vt, faces }, pos, (vi) => SKIN[vi % NV], null, { diffuse: strandFile() }, { kind: 'hair', alpha: true, two: true, texKey: 'beard_strands', size: 1024, dye: it.dye }); }
    for (const it of spec.wear) if (it.make === 'hood') {   // a fleece hood, up: the head's own surface carried out to a smooth round (ears and hair under it), open over the face, down the neck into the collar
      const top = ey + (it.brow ?? 0.5), bot = my - (it.jaw ?? 0.62), yc = (top + bot) / 2, ry = (top - bot) / 2, rx = it.wide ?? 0.66, C = [0, ey + 0.12, ez - 0.92], R = [0.94, 1.22, 1.14], puff = (it.puff ?? 0.9) / 10, sel = new Uint8Array(NV), open = new Float32Array(NV), P2 = Float64Array.from(v);
      for (const i of groupVerts.body) { const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2]; if (y < neckY - (it.neck ?? 0.45) || Math.abs(x) > 1.25) continue; const e = Math.hypot(x / rx, (y - yc) / ry), face = z > ez - 0.6 ? e : 9; open[i] = face; if (face < 1) continue; sel[i] = 1;
        const d = [x - C[0], y - C[1], z - C[2]], l = Math.hypot(d[0], d[1], d[2]) || 1, u = [d[0] / l, d[1] / l, d[2] / l], ell = 1 / Math.hypot(u[0] / R[0], u[1] / R[1], u[2] / R[2]), head = sm(C[1] - 1.0, C[1] - 0.55, y), near = sm(1.0, 1.35, face), r = Math.max(l + puff, head * near * ell + (1 - head * near) * (l + puff * (0.45 + 0.55 * near)));
        P2[i * 3] = C[0] + u[0] * r; P2[i * 3 + 1] = C[1] + u[1] * r; P2[i * 3 + 2] = C[2] + u[2] * r; }
      { const edge = new Set(); for (const f of base.faces) if (f.g === 'body' && f.c.some((c) => !sel[c[0]] && open[c[0]] < 1 && open[c[0]] > 0)) for (const c of f.c) if (sel[c[0]]) edge.add(c[0]);   // the points round the opening are brought onto its outline: a clean oval edge, not the skin mesh's steps
        for (const i of edge) { const e = open[i], x = v[i * 3] / e, y = yc + (v[i * 3 + 1] - yc) / e; P2[i * 3] += x - v[i * 3]; P2[i * 3 + 1] += y - v[i * 3 + 1]; open[i] = 1.0; } }
      const hf = base.faces.filter((f) => f.g === 'body' && f.c.every((c) => sel[c[0]])), nb = new Map(); for (const f of hf) for (let k = 0; k < f.c.length; k++) { const a2 = f.c[k][0], b2 = f.c[(k + 1) % f.c.length][0]; (nb.get(a2) || nb.set(a2, new Set()).get(a2)).add(b2); (nb.get(b2) || nb.set(b2, new Set()).get(b2)).add(a2); }
      for (let pass = 0; pass < (it.smooth ?? 4); pass++) { const nx = new Map(); for (const [i, set] of nb) { if (open[i] < 1.12) continue; const c = [0, 0, 0]; for (const j of set) { c[0] += P2[j * 3]; c[1] += P2[j * 3 + 1]; c[2] += P2[j * 3 + 2]; } const q = [0.5 * P2[i * 3] + 0.5 * c[0] / set.size, 0.5 * P2[i * 3 + 1] + 0.5 * c[1] / set.size, 0.5 * P2[i * 3 + 2] + 0.5 * c[2] / set.size];
          const d0 = Math.hypot(v[i * 3] - C[0], v[i * 3 + 1] - C[1], v[i * 3 + 2] - C[2]), d1 = Math.hypot(q[0] - C[0], q[1] - C[1], q[2] - C[2]); if (d1 < d0 + puff * 0.5) { const k2 = (d0 + puff * 0.5) / (d1 || 1); for (let a2 = 0; a2 < 3; a2++) q[a2] = C[a2] + (q[a2] - C[a2]) * k2; } nx.set(i, q); } for (const [i, q] of nx) { P2[i * 3] = q[0]; P2[i * 3 + 1] = q[1]; P2[i * 3 + 2] = q[2]; } }
      const gh = new Float64Array(NV * 3); for (let i = 0; i < NV; i++) toGame(P2, gh, i);
      await add(it.as || 'hood', base, gh, (vi) => SKIN[vi], (f) => f.g === 'body' && f.c.every((c) => sel[c[0]]), { color: [1, 1, 1] }, { kind: 'cloth', fab: it.fab || 'wool', dye: it.dye || 'top', two: true }); }
  }
  const overTop = worn.find((w) => w.it.as === 'top' && !w.it.tucked); let hem = Infinity; if (overTop) for (const f of overTop.obj.faces) if ((!overTop.only || overTop.only(f)) && (!overTop.it.faces || overTop.it.faces(f))) for (const c of f.c) hem = Math.min(hem, overTop.gp[c[0] * 3 + 2]);
  // trousers under a top that hangs over them lie on the skin there (from 0.5 cm above the top's hem, wholly by 3 cm), inside the top: a waistband never shows through the cloth, and when the hem lifts there are trousers under it, not a hole
  for (const w of worn) { const under = w.it.as === 'legs' && overTop, tk = under ? (vi) => Math.max(0, Math.min(1, (w.gp[vi * 3 + 2] - hem - 0.5) / 2.5)) : null, pf = w.it.puff ?? (w.it.kind ? 0 : 0.5); let pos = w.gp;
    if (under) { pos = Float64Array.from(w.gp); for (let vi = 0; vi < pos.length / 3; vi++) { const t = tk(vi); for (let k = 0; k < 3; k++) pos[vi * 3 + k] += (w.gp0[vi * 3 + k] - w.gp[vi * 3 + k]) * t; } }
    // a top's collar lies on the neck: its rim stood a centimetre off all round (the garment's own ease plus the 5 mm every top stands off the body), and the gap showed the cloth's dark inside as a ring.
    // Within 5 cm of the neck opening the cloth comes 55% of the way back to the skin and stands off no further
    let ck = null; if (w.it.as === 'top' && !w.it.kind && !under) { const use = (f) => (!w.only || w.only(f)) && (!w.it.faces || w.it.faces(f)), ec = new Map(); for (const f of w.obj.faces) if (use(f)) for (let k = 0; k < f.c.length; k++) { const a = f.c[k][0], b = f.c[(k + 1) % f.c.length][0], key = a < b ? a + '_' + b : b + '_' + a; ec.set(key, (ec.get(key) || 0) + 1); }
      const rim = new Set(); for (const [key, n] of ec) if (n === 1) for (const x of key.split('_')) rim.add(+x); let zt = -1e9; for (const i of rim) zt = Math.max(zt, w.gp[i * 3 + 2]); const col = [...rim].filter((i) => w.gp[i * 3 + 2] > zt - 9 && Math.abs(w.gp[i * 3]) < 13);
      if (col.length > 6) { const near = new Float32Array(w.gp.length / 3); for (let vi = 0; vi < near.length; vi++) { let d2 = 1e9; for (const i of col) { const q = (w.gp[i * 3] - w.gp[vi * 3]) ** 2 + (w.gp[i * 3 + 1] - w.gp[vi * 3 + 1]) ** 2 + (w.gp[i * 3 + 2] - w.gp[vi * 3 + 2]) ** 2; if (q < d2) d2 = q; } const t = Math.min(1, Math.sqrt(d2) / 5); near[vi] = t * t * (3 - 2 * t); }
        ck = (vi) => near[vi]; pos = Float64Array.from(w.gp); for (let vi = 0; vi < near.length; vi++) { const t = (1 - near[vi]) * 0.55; for (let k = 0; k < 3; k++) pos[vi * 3 + k] += (w.gp0[vi * 3 + k] - w.gp[vi * 3 + k]) * t; } } }
    await add(w.it.as || w.clo.name || basename(w.clo.obj, '.obj'), w.obj, pos, w.skin, (f) => (!w.only || w.only(f)) && (!w.it.faces || w.it.faces(f)) && !(under && f.c.every((c) => w.gp[c[0] * 3 + 2] > hem + 9)), w.mat, { dye: w.it.dye, fab: w.it.kind ? null : FABRIC[w.it.item + ':' + w.it.as] || FABRIC[w.it.item] || 'cotton', opaque: OPAQUE.has(w.it.item), alpha: !!w.it.alpha, soft: !!w.it.soft, two: !!w.it.two || !!w.it.alpha, kind: w.it.kind || 'cloth', size: w.it.size, neutral: !!w.it.neutral, patch: w.it.patch, puff: under ? (vi) => pf + (0.1 - pf) * tk(vi) : ck ? (vi) => pf * ck(vi) : pf }); }
  const files = [spec.name + '.bin', spec.name + '.1.bin', spec.name + '.2.bin'], sizes = LV.map((l, k) => { const b = Buffer.concat(l.chunks); writeFileSync(join(OUT, files[k]), b); return b.length; }), triOf = (l) => l.parts.reduce((t, p) => t + p.tris, 0);
  const invOff = LV[0].inv, off = sizes[0], lod = LV.map((l, k) => ({ bin: files[k], inv: l.inv, tris: triOf(l), bytes: sizes[k], parts: l.parts }));
  const meta = { v: 2, name: spec.name, bones: BONES, inv: invOff, scale: +scale.toFixed(4), rest: REST.flat().map((x) => +x.toFixed(4)), helpers, parts, lod, credit: 'Body, skin, hair and clothes: MakeHuman community assets, CC0 (see models/CREDITS.txt)' };
  writeFileSync(join(OUT, spec.name + '.json'), JSON.stringify(meta));
  const tri = parts.reduce((s, p) => s + p.tris, 0); console.log(spec.name, parts.length, 'parts', parts.reduce((s, p) => s + p.n, 0), 'verts', tri, 'triangles', (off / 1e6).toFixed(2), 'MB', 'size x' + scale.toFixed(3), parts.map((p) => p.name + ':' + p.tris).join(' '), '| mid', lod[1].tris, (sizes[1] / 1e6).toFixed(2) + ' MB', lod[1].parts.map((p) => p.name + ':' + p.tris).join(' '), '| low', lod[2].tris, (sizes[2] / 1e6).toFixed(2) + ' MB', lod[2].parts.map((p) => p.name + ':' + p.tris).join(' '));
}
for (const p of PEOPLE) if (!ONLY || p.name === ONLY) await build(p);
if (!TRY) for (const sk of SKINS) { const m = loadMhmat(find(sk, true)); await texture(m.diffuse, basename(m.diffuse).replace(/\.\w+$/, ''), 2048); }   // skins any body can wear
if ((!ONLY && !TRY) || process.env.ZONES) zones();
if (!ONLY && !TRY) writeFileSync(join(OUT, 'used.json'), JSON.stringify([...USED].sort(), null, 1));   // every pack item that went into the build (for models/CREDITS.txt)
