// The scanned standard agents' far level: each light operator file (models/operator_lo.glb, operator2_lo.glb) cut down by quadric edge collapse
// (decimate.mjs: every point left is one of the file's own, with its uv and skin weights) and written as a geometry-only file (the skin, its joints
// and their bind matrices; no pictures, no animation): the game puts this geometry on the soldier's own body mesh at distance (chars.js soldierLOD),
// so it is drawn with the close model's material and skeleton. Build time only.
//   node tools/people/soldierfar.mjs [--tris 2000,2600] [--dry]
import { readFileSync, writeFileSync } from 'node:fs';
import { decimate } from './decimate.mjs';
const K = new URL('../../kysgo/', import.meta.url), arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const JOBS = [['operator', 'models/operator_lo.glb', 'models/operator_far.glb'], ['operator2', 'models/operator2_lo.glb', 'models/operator2_far.glb']], TRIS = (arg('--tris') || '2000,2600').split(',').map(Number);
const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function parse(buf) { const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength); let off = 12, json = null, bin = null; while (off < buf.byteLength) { const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true); if (type === 0x4E4F534A) json = JSON.parse(buf.subarray(off + 8, off + 8 + len).toString('utf8')); else if (type === 0x004E4942) bin = buf.subarray(off + 8, off + 8 + len); off += 8 + len; } return { json, bin }; }
function read(J, bin, i) { const a = J.accessors[i], v = J.bufferViews[a.bufferView], T = COMP[a.componentType], n = NUM[a.type], off = bin.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0); if (v.byteStride && v.byteStride !== T.BYTES_PER_ELEMENT * n) throw new Error('interleaved'); return new T(bin.buffer.slice(off, off + a.count * n * T.BYTES_PER_ELEMENT)); }
const man = JSON.parse(readFileSync(new URL('models/manifest.json', K), 'utf8'));
JOBS.forEach(([id, src, dst], ji) => {
  const { json: J, bin } = parse(readFileSync(new URL(src, K))), prim = J.meshes[0].primitives[0], A = prim.attributes;
  const P = read(J, bin, A.POSITION), N = read(J, bin, A.NORMAL), U = read(J, bin, A.TEXCOORD_0), SI = read(J, bin, A.JOINTS_0), SW = read(J, bin, A.WEIGHTS_0), TG = A.TANGENT !== undefined ? read(J, bin, A.TANGENT) : null, I = read(J, bin, prim.indices);
  const n = P.length / 3, g = decimate({ n, P, N, U, SI: Float32Array.from(SI), SW, I: Uint32Array.from(I) }, TRIS[ji]);
  // the tangents of the points kept (each kept point is one of the file's own: found again by place and uv)
  const key = (p, u, i, j) => p[i * 3].toFixed(6) + ',' + p[i * 3 + 1].toFixed(6) + ',' + p[i * 3 + 2].toFixed(6) + ',' + u[j * 2].toFixed(6) + ',' + u[j * 2 + 1].toFixed(6), at = new Map(); for (let i = 0; i < n; i++) at.set(key(P, U, i, i), i);
  const m = g.n, T4 = new Float32Array(m * 4); let lost = 0; for (let i = 0; i < m; i++) { const s = at.get(key(g.P, g.U, i, i)); if (s === undefined) { lost++; T4.set([1, 0, 0, 1], i * 4); } else if (TG) T4.set(TG.subarray(s * 4, s * 4 + 4), i * 4); }
  const out = { asset: J.asset, scene: J.scene, scenes: J.scenes, nodes: J.nodes, skins: J.skins, meshes: [{ name: (J.meshes[0].name || id) + '_far', primitives: [{ attributes: {}, indices: 0, material: 0 }] }], materials: [{ name: 'far', pbrMetallicRoughness: { baseColorFactor: [0.5, 0.5, 0.5, 1], metallicFactor: 0, roughnessFactor: 1 } }], accessors: [], bufferViews: [], buffers: [] };
  const parts = []; let len = 0; const put = (arr, type, comp, target, extra = {}) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - (len % 4)) % 4; if (pad) { parts.push(Buffer.alloc(pad)); len += pad; } out.bufferViews.push({ buffer: 0, byteOffset: len, byteLength: b.length, ...(target ? { target } : {}) }); parts.push(b); len += b.length; out.accessors.push({ bufferView: out.bufferViews.length - 1, componentType: comp, count: arr.length / NUM[type], type, ...extra }); return out.accessors.length - 1; };
  const I2 = m < 65536 ? Uint16Array.from(g.I) : Uint32Array.from(g.I); out.meshes[0].primitives[0].indices = put(I2, 'SCALAR', I2 instanceof Uint16Array ? 5123 : 5125, 34963);
  let lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], g.P[i * 3 + k]); hi[k] = Math.max(hi[k], g.P[i * 3 + k]); }
  const pa = out.meshes[0].primitives[0].attributes; pa.POSITION = put(Float32Array.from(g.P), 'VEC3', 5126, 34962, { min: lo, max: hi }); pa.NORMAL = put(Float32Array.from(g.N), 'VEC3', 5126, 34962); if (TG) pa.TANGENT = put(T4, 'VEC4', 5126, 34962); pa.TEXCOORD_0 = put(Float32Array.from(g.U), 'VEC2', 5126, 34962);
  pa.JOINTS_0 = put(Uint16Array.from(g.SI), 'VEC4', 5123, 34962); pa.WEIGHTS_0 = put(Float32Array.from(g.SW), 'VEC4', 5126, 34962);
  out.skins = J.skins.map((s) => ({ ...s, inverseBindMatrices: s.inverseBindMatrices !== undefined ? put(read(J, bin, s.inverseBindMatrices), 'MAT4', 5126, 0) : undefined }));
  const B = Buffer.concat(parts); out.buffers.push({ byteLength: B.length });
  const js = Buffer.from(JSON.stringify(out)), jp = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]), bp = Buffer.concat([B, Buffer.alloc((4 - (B.length % 4)) % 4)]);
  const hdr = Buffer.alloc(12); hdr.writeUInt32LE(0x46546C67, 0); hdr.writeUInt32LE(2, 4); hdr.writeUInt32LE(12 + 8 + jp.length + 8 + bp.length, 8);
  const ch = (t, b) => { const h = Buffer.alloc(8); h.writeUInt32LE(b.length, 0); h.writeUInt32LE(t, 4); return Buffer.concat([h, b]); }, file = Buffer.concat([hdr, ch(0x4E4F534A, jp), ch(0x004E4942, bp)]);
  console.log(id, 'light file', I.length / 3, 'tris ->', g.I.length / 3, 'tris,', m, 'points, tangents not found', lost, ',', file.length, 'bytes');
  if (!process.argv.includes('--dry')) { writeFileSync(new URL(dst, K), file); man[id].files.far = dst; man[id].tris.far = g.I.length / 3; man[id].bytes.far = file.length; }
});
if (!process.argv.includes('--dry')) { writeFileSync(new URL('models/manifest.json', K), JSON.stringify(man, null, 1)); console.log('manifest: files.far written'); }
