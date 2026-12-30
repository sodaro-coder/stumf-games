// Reading MakeHuman's free (CC0) body, shapes, rig, clothes and materials, and fitting them to the game's skeleton.
// Build-time only: nothing here is loaded by the game. See build.mjs.
import { readFileSync, existsSync } from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { dirname, join } from 'node:path';

// ---- small matrix kit (column-major 4x4 in Float64Array, like three.js) ----
export const M = {
  id: () => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a, b) { const o = new Float64Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  inv(m) {   // general inverse (cofactors)
    const a = m, o = new Float64Array(16), [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a;
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06, d = 1 / det;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d; o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d; o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d; o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d; o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d; return o;
  },
  pt(m, p) { return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]; },
  dir(m, p) { return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]]; },
  basis(x, y, z, o) { return new Float64Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, o[0], o[1], o[2], 1]); },
  scale(sx, sy, sz) { const o = M.id(); o[0] = sx; o[5] = sy; o[10] = sz; return o; },
};
export const V = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: (a) => Math.hypot(a[0], a[1], a[2]), norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };

// ---- Wavefront .obj: positions, uvs, faces (3 or 4 corners) with their group ----
export function loadObj(path) {
  const v = [], vt = [], faces = []; let g = '';
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (line.startsWith('v ')) { const p = line.split(/\s+/); v.push(+p[1], +p[2], +p[3]); }
    else if (line.startsWith('vt ')) { const p = line.split(/\s+/); vt.push(+p[1], +p[2]); }
    else if (line.startsWith('g ')) g = line.slice(2).trim();
    else if (line.startsWith('f ')) { const c = line.trim().split(/\s+/).slice(1).map((s) => { const [a, b] = s.split('/'); return [(+a) - 1, b ? (+b) - 1 : -1]; }); faces.push({ c, g }); }
  }
  return { v: Float64Array.from(v), vt: Float64Array.from(vt), faces };
}
// a shape ("target"): lines of "vertex dx dy dz"
export function loadTarget(path) {
  const txt = (path.endsWith('.gz') ? gunzipSync(readFileSync(path)) : readFileSync(path)).toString('utf8'), out = [];
  for (const line of txt.split('\n')) { if (!line || line[0] === '#') continue; const p = line.trim().split(/\s+/); if (p.length >= 4) out.push(+p[0], +p[1], +p[2], +p[3]); }
  return out;
}
export function applyTarget(v, t, w = 1) { for (let i = 0; i < t.length; i += 4) { const k = t[i] * 3; v[k] += t[i + 1] * w; v[k + 1] += t[i + 2] * w; v[k + 2] += t[i + 3] * w; } }

// ---- a material file (.mhmat): just the texture names and a few flags ----
export function loadMhmat(path) {
  const o = { dir: dirname(path) }; if (!existsSync(path)) return o;
  for (const line of readFileSync(path, 'utf8').split('\n')) { const p = line.trim().split(/\s+/); if (p[0] === 'diffuseTexture') o.diffuse = join(o.dir, p[1]); else if (p[0] === 'normalmapTexture') o.normal = join(o.dir, p[1]); else if (p[0] === 'diffuseColor') o.color = [+p[1], +p[2], +p[3]]; else if (p[0] === 'transparent') o.transparent = /true/i.test(p[1]); else if (p[0] === 'backfaceCull') o.cull = /true/i.test(p[1]); }
  return o;
}
// ---- a fitted mesh (.mhclo): every vertex hangs off three body vertices, plus an offset scaled with the body ----
export function loadMhclo(path) {
  const o = { dir: dirname(path), verts: [], del: [], scale: {} }; let mode = '';
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim(); if (!line || line[0] === '#') continue; const p = line.split(/\s+/);
    if (p[0] === 'verts') { mode = 'verts'; continue; } if (p[0] === 'delete_verts') { mode = 'del'; continue; } if (p[0] === 'weights' || p[0] === 'delete' || p[0] === 'obj_data') { mode = ''; continue; }
    if (mode === 'verts' && /^-?\d/.test(p[0])) { if (p.length >= 9) o.verts.push([+p[0], +p[1], +p[2], +p[3], +p[4], +p[5], +p[6], +p[7], +p[8]]); else if (p.length === 1) o.verts.push([+p[0], +p[0], +p[0], 1, 0, 0, 0, 0, 0]); continue; }
    if (mode === 'del' && /^\d/.test(p[0])) { for (let i = 0; i < p.length; i++) { if (p[i] === '-') { const a = +p[i - 1], b = +p[i + 1]; for (let k = a + 1; k <= b; k++) o.del.push(k); i++; } else if (/^\d+$/.test(p[i])) o.del.push(+p[i]); } continue; }
    if (mode === 'del') mode = '';   // (a material or weights line may sit inside the vertex list: the list goes on after it)
    if (p[0] === 'obj_file') o.obj = join(o.dir, p[1]); else if (p[0] === 'material') o.material = join(o.dir, p.slice(1).join(' ')); else if (p[0] === 'name') o.name = p.slice(1).join(' ');
    else if (/^[xyz]_scale$/.test(p[0])) o.scale[p[0][0]] = [+p[1], +p[2], +p[3]]; else if (p[0] === 'license') o.license = p.slice(1).join(' ');
  }
  return o;
}
// where a fitted mesh's vertices are on this body
export function fit(clo, body) {
  const s = [1, 1, 1]; for (const [ax, k] of [['x', 0], ['y', 1], ['z', 2]]) if (clo.scale[ax]) { const [a, b, d] = clo.scale[ax]; s[k] = Math.abs(body[a * 3 + k] - body[b * 3 + k]) / d; }
  const out = new Float64Array(clo.verts.length * 3);
  clo.verts.forEach((r, i) => { for (let k = 0; k < 3; k++) out[i * 3 + k] = r[3] * body[r[0] * 3 + k] + r[4] * body[r[1] * 3 + k] + r[5] * body[r[2] * 3 + k] + r[6 + k] * s[k]; });
  return out;
}
