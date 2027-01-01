// Hands that close on the gun that is drawn. The fingers were folded round a guessed bar or box (chars.js wrapHand): on the
// real models they stood open beside a wide rail or went through a narrow one. Here the gun's own surface is measured once
// per model (gunField: the distance to the nearest surface on a 4 mm grid round the grip and the handguard, in the gun's
// space) and every finger is folded, joint by joint the way a finger bends, until its flesh lies on that surface and no part
// of it is inside (graspHand). The rig's finger bones run along the BACK of each finger (measured on the people's mesh: the
// flesh's middle lies 2 to 10 mm towards the palm, 7 to 11 mm thick), so each finger bone is a rounded bar offset that way.
import * as THREE from '../sdk/three.module.min.js';

const CELL = 0.004, QU = 0.00025, FAR = 255 * QU, fields = new Map(), _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
export const graspStats = { built: 0, ms: 0, solves: 0 };
const BUDGET = 2; let tick = 0, inTick = 0;
// the gun's surface as a distance grid (gun space in metres: x right, y up, z back), from the grip and handguard sockets. Built a few
// milliseconds a frame (a gun's 5 to 17 thousand triangles take 30 to 80 ms in all): until it is ready the caller folds the hand the old way.
let SLICE = 3, SYNC = false; export function graspSync(on) { SLICE = on ? 1e9 : 3; SYNC = !!on; }   // (tests and tools build it at once, and solve every hand every frame: the per-frame budget below goes by the clock, so with it a measure depended on how fast the machine ran)
const jobs = new Map(), clock = () => (typeof performance !== 'undefined' ? performance.now() : 0);
export function gunField(gm) {
  const ud = gm.userData, c0 = ud._gf; if (c0 && c0.real === ud.real && c0.n === gm.children.length) { if (c0.f) return c0.f; } else ud._gf = null;
  const S = ud.sock || {}, R = S.R ? S.R.position : ud.grip, L = S.L && S.L.visible !== false ? S.L.position : null; if (!R) return null;
  let key = ud._gf ? ud._gf.key : null, J = key ? jobs.get(key) : null;
  if (!key) { gm.updateWorldMatrix(true, true); const meshes = []; let nt = 0;
    gm.traverse((o) => { if (!o.isMesh || !o.visible || o === ud.flash || o.userData.noGrasp) return; for (let q = o.parent; q && q !== gm; q = q.parent) if (!q.visible || q === ud.leftArm || q === ud.flash) return; const P = o.geometry.attributes.position; if (!P) return; meshes.push(o); nt += (o.geometry.index ? o.geometry.index.count : P.count) / 3; });
    key = (ud.wid || '') + '|' + (ud.real || '') + '|' + nt + '|' + gm.scale.x.toFixed(4) + '|' + (L ? L.z.toFixed(3) : '') + '|' + R.z.toFixed(3); ud._gf = { real: ud.real, n: gm.children.length, f: fields.get(key) || null, key }; if (ud._gf.f) return ud._gf.f;
    J = jobs.get(key);
    if (!J) { const sL = gm.scale.x, inv = new THREE.Matrix4().copy(gm.matrixWorld).invert(), Rz = R.z * sL, Ry = R.y * sL, Lz = L ? L.z * sL : Rz, Ly = L ? L.y * sL : Ry;
      const x0 = -0.056, x1 = 0.056, z1 = Rz + 0.085, z0 = Math.max(z1 - 0.78, Math.min(Rz - 0.13, Lz - 0.15)), y0 = Math.min(Ry - 0.13, Ly - 0.1), y1 = Math.max(Ry + 0.1, Ly + 0.12), nx = Math.ceil((x1 - x0) / CELL), ny = Math.ceil((y1 - y0) / CELL), nz = Math.ceil((z1 - z0) / CELL);
      J = { key, x0, y0, z0, x1, y1, z1, nx, ny, nz, sxy: nx * ny, d: new Float32Array(nx * ny * nz).fill(FAR), sL, tris: nt, stage: 0, mi: 0, ti: 0, T: null, ms: 0,
        meshes: meshes.map((o) => ({ geo: o.geometry, m: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld) })) }; jobs.set(key, J); } }
  if (!J) { ud._gf.f = fields.get(key) || null; return ud._gf.f; }
  const t0 = clock(), { x0, y0, z0, x1, y1, z1, nx, ny, nz, sxy, d, sL } = J;
  while (J.stage === 0) {   // points of the surface, 3 mm apart or closer, each written to the eight grid points round it
    const M = J.meshes[J.mi]; if (!M) { for (let i = 0; i < d.length; i++) if (d[i] < FAR) d[i] = Math.sqrt(d[i]); J.stage = 1; J.meshes = null; J.T = null; break; }   // (squares while gathering)
    const P = M.geo.attributes.position, ix = M.geo.index, n = (ix ? ix.count : P.count) / 3;
    if (!J.T) { const e = M.m.elements, T = J.T = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); T[i * 3] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * sL; T[i * 3 + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * sL; T[i * 3 + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * sL; } }
    const T = J.T; let t = J.ti;
    for (; t < n; t++) { if (!(t & 255) && clock() - t0 > SLICE) break;
      const i0 = (ix ? ix.getX(t * 3) : t * 3) * 3, i1 = (ix ? ix.getX(t * 3 + 1) : t * 3 + 1) * 3, i2 = (ix ? ix.getX(t * 3 + 2) : t * 3 + 2) * 3, ax = T[i0], ay = T[i0 + 1], az = T[i0 + 2], bx = T[i1], by = T[i1 + 1], bz = T[i1 + 2], cx = T[i2], cy = T[i2 + 1], cz = T[i2 + 2];
      if (Math.max(ax, bx, cx) < x0 - CELL || Math.min(ax, bx, cx) > x1 + CELL || Math.max(ay, by, cy) < y0 - CELL || Math.min(ay, by, cy) > y1 + CELL || Math.max(az, bz, cz) < z0 - CELL || Math.min(az, bz, cz) > z1 + CELL) continue;
      const mu = Math.min(120, Math.ceil(Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2 + (bz - az) ** 2) / 0.003)), mw = Math.min(120, Math.ceil(Math.sqrt((cx - ax) ** 2 + (cy - ay) ** 2 + (cz - az) ** 2) / 0.003));
      for (let i = 0; i <= mu; i++) { const u = mu ? i / mu : 0, jm = Math.ceil(mw * (1 - u) - 1e-9); for (let j = 0; j <= jm; j++) { const w = Math.min(1 - u, mw ? j / mw : 0), px = ax + (bx - ax) * u + (cx - ax) * w, py = ay + (by - ay) * u + (cy - ay) * w, pz = az + (bz - az) * u + (cz - az) * w;
        const gx = Math.floor((px - x0) / CELL - 0.5), gy = Math.floor((py - y0) / CELL - 0.5), gz = Math.floor((pz - z0) / CELL - 0.5); if (gx < -1 || gy < -1 || gz < -1 || gx >= nx || gy >= ny || gz >= nz) continue;
        for (let dz = 0; dz <= 1; dz++) { const z = gz + dz; if (z < 0 || z >= nz) continue; const ez = (z + 0.5) * CELL + z0 - pz; for (let dy = 0; dy <= 1; dy++) { const y = gy + dy; if (y < 0 || y >= ny) continue; const ey = (y + 0.5) * CELL + y0 - py; for (let dx = 0; dx <= 1; dx++) { const x = gx + dx; if (x < 0 || x >= nx) continue; const ex = (x + 0.5) * CELL + x0 - px, q = ex * ex + ey * ey + ez * ez, ii = z * sxy + y * nx + x; if (q < d[ii]) d[ii] = q; } } } } } }
    if (t < n) { J.ti = t; J.ms += clock() - t0; return null; } J.mi++; J.ti = 0; J.T = null; }
  // further out: carried from cell to cell (two sweeps of the 13 cells already passed; near the surface the grid holds the true distance)
  while (J.stage === 1 || J.stage === 2) { if (clock() - t0 > SLICE) { J.ms += clock() - t0; return null; }
    const s = J.stage === 1 ? 1 : -1, off = [], wt = []; for (let dz = -1; dz <= 0; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (dz === 0 && (dy > 0 || (dy === 0 && dx >= 0))) continue; off.push((dz * sxy + dy * nx + dx) * s); wt.push(CELL * Math.sqrt(dx * dx + dy * dy + dz * dz)); }
    const no = off.length; for (let zz = 1; zz < nz - 1; zz++) { const z = s > 0 ? zz : nz - 1 - zz; for (let yy = 1; yy < ny - 1; yy++) { const y = s > 0 ? yy : ny - 1 - yy; let ii = z * sxy + y * nx + (s > 0 ? 1 : nx - 2); for (let xx = 1; xx < nx - 1; xx++, ii += s) { let b = d[ii]; if (b < CELL) continue; for (let k = 0; k < no; k++) { const q = d[ii + off[k]] + wt[k]; if (q < b) b = q; } d[ii] = b; } } }
    J.stage++; }
  const g = new Uint8Array(d.length); for (let i = 0; i < d.length; i++) g[i] = Math.min(255, Math.round(d[i] / QU));
  const top = new Float32Array(nz).fill(-9); for (let z = 0; z < nz; z++) for (let y = ny - 1; y >= 0 && top[z] < -1; y--) for (let x = 0; x < nx; x++) if (Math.abs(x0 + (x + 0.5) * CELL) <= 0.035 && g[z * sxy + y * nx + x] * QU < 0.0025) { top[z] = y0 + (y + 0.5) * CELL; break; }   // the top line of the gun's section, slice by slice (what a hand's fingertips stay under)
  const bot = new Float32Array(nz).fill(9); for (let z = 0; z < nz; z++) for (let y = 0; y < ny && bot[z] > 1; y++) for (let x = 0; x < nx; x++) if (Math.abs(x0 + (x + 0.5) * CELL) <= 0.035 && g[z * sxy + y * nx + x] * QU < 0.0025) { bot[z] = y0 + (y + 0.5) * CELL; break; }   // (and its underside: where the other hand's thumb rises from)
  const xl = new Float32Array(nz).fill(0), xr = new Float32Array(nz).fill(0); for (let z = 0; z < nz; z++) { if (bot[z] > 1) continue; let lo = 9, hi = -9; for (let y = Math.max(0, Math.round((bot[z] - y0) / CELL - 0.5)); y < ny && y0 + (y + 0.5) * CELL < bot[z] + 0.03; y++) for (let x = 0; x < nx; x++) if (g[z * sxy + y * nx + x] * QU < 0.0025) { const px = x0 + (x + 0.5) * CELL; if (px < lo) lo = px; if (px > hi) hi = px; } if (lo < hi) { xl[z] = lo; xr[z] = hi; } }   // (and its sides within 3 cm above that underside: a model off the bore's line, the AWP's stock 1.5 cm to the left, has its near side there, not 2 cm from the middle)
  const f = { g, nx, ny, nz, x0, y0, z0, sxy, key, tris: J.tris, top, bot, xl, xr }; jobs.delete(key);
  fields.set(key, f); if (fields.size > 14) fields.delete(fields.keys().next().value);   // (about 0.3 MB a gun; the guns in play)
  graspStats.built++; graspStats.ms += J.ms + clock() - t0; ud._gf.f = f; return f;
}
// distance from a point (gun space, metres) to the gun's surface: between the eight grid points round it
export function fieldAt(f, x, y, z) {
  let gx = (x - f.x0) / CELL - 0.5, gy = (y - f.y0) / CELL - 0.5, gz = (z - f.z0) / CELL - 0.5; let out = 0;
  if (gx < 0) { out += -gx; gx = 0; } else if (gx > f.nx - 1.001) { out += gx - (f.nx - 1.001); gx = f.nx - 1.001; } if (gy < 0) { out += -gy; gy = 0; } else if (gy > f.ny - 1.001) { out += gy - (f.ny - 1.001); gy = f.ny - 1.001; } if (gz < 0) { out += -gz; gz = 0; } else if (gz > f.nz - 1.001) { out += gz - (f.nz - 1.001); gz = f.nz - 1.001; }
  const ix = gx | 0, iy = gy | 0, iz = gz | 0, fx = gx - ix, fy = gy - iy, fz = gz - iz, g = f.g, i = iz * f.sxy + iy * f.nx + ix, j = i + f.sxy, nx = f.nx;
  const a = g[i] + (g[i + 1] - g[i]) * fx, b = g[i + nx] + (g[i + nx + 1] - g[i + nx]) * fx, c = g[j] + (g[j + 1] - g[j]) * fx, e = g[j + nx] + (g[j + nx + 1] - g[j + nx]) * fx, p = a + (b - a) * fy, q = c + (e - c) * fy;
  return (p + (q - p) * fz) * QU + out * CELL;
}
// how far a world point stands past the gun's far edge (gun space, metres; + past it, towards +x for the left hand): the edge `up` above the point (a knuckle's bone lies a palm's
// thickness, ~2 cm, under what the hand holds: read there, not at the gun's lowest point, which in front of a magazine is the magazine's)
export function pastEdge(gm, p, sx = 1, up = 0.028) { const f = gunField(gm); if (!f || !f.bot) return null; const sW = _v.setFromMatrixColumn(gm.matrixWorld, 0).length(); _gi.copy(gm.matrixWorld).invert(); _v.copy(p).applyMatrix4(_gi).multiplyScalar(sW);
  const iz = Math.max(0, Math.min(f.nz - 1, Math.round((_v.z - f.z0) / CELL - 0.5))); const iy = Math.max(0, Math.min(f.ny - 1, Math.round((_v.y + up - f.y0) / CELL - 0.5)));
  for (let k = 0; k < f.nx; k++) { const ix = sx > 0 ? f.nx - 1 - k : k; if (f.g[iz * f.sxy + iy * f.nx + ix] * QU < 0.0025) return (_v.x - (f.x0 + (ix + 0.5) * CELL)) * sx; } return null; }
// a world point's distance to the gun (and to any of the other hand's finger bars given): for placing a palm against it
const _gi = new THREE.Matrix4();
export function gunGap(gm, p, obs = null) { const f = gunField(gm); if (!f) return FAR; const sW = _v.setFromMatrixColumn(gm.matrixWorld, 0).length(); _gi.copy(gm.matrixWorld).invert(); _v.copy(p).applyMatrix4(_gi).multiplyScalar(sW); let d = fieldAt(f, _v.x, _v.y, _v.z); if (obs) for (let i = 0; i < obs.length; i += 7) d = Math.min(d, segDist(_v.x, _v.y, _v.z, obs, i) - obs[i + 6]); return d; }
function segDist(x, y, z, o, i) { const ax = o[i], ay = o[i + 1], az = o[i + 2], dx = o[i + 3] - ax, dy = o[i + 4] - ay, dz = o[i + 5] - az, l2 = dx * dx + dy * dy + dz * dz; let t = l2 > 1e-12 ? ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = ax + dx * t - x, ey = ay + dy * t - y, ez = az + dz * t - z; return Math.sqrt(ex * ex + ey * ey + ez * ez); }

// the flesh of each finger bone: its middle's distance from the bone line towards the palm, its radius, and how far the last bone's flesh runs on (metres, for a hand 11 cm from wrist to middle knuckle; measured on man_tee)
const FT = { Index: { c: [0.0067, 0.0061, 0.0025], r: [0.0102, 0.01, 0.008], tip: 0.02 }, Middle: { c: [0.0097, 0.0057, 0.0015], r: [0.0107, 0.0091, 0.007], tip: 0.021 }, Ring: { c: [0.0079, 0.005, 0.0024], r: [0.0099, 0.0086, 0.0071], tip: 0.022 }, Pinky: { c: [0.0062, 0.0048], r: [0.0081, 0.0068], tip: 0.031 }, Thumb: { c: [0.006, 0.002, 0.001], r: [0.012, 0.0114, 0.0092], tip: 0.021, tip2: 0.052 } };
const SMP3 = [[0, 0.4], [0, 0.8], [1, 0.2], [1, 0.6], [1, 1], [2, 0.5], [2, 1]], SMP2 = [[0, 0.5], [0, 0.95], [1, 0.3], [1, 0.6], [1, 1]];   // where along which bone the flesh is tested
const TOL = 0.0012, GCAP = 0.025, FN = ['Index', 'Middle', 'Ring', 'Pinky'], ALL = ['Thumb1', 'Thumb2', 'Thumb3', 'Index1', 'Index2', 'Index3', 'Middle1', 'Middle2', 'Middle3', 'Ring1', 'Ring2', 'Ring3', 'Pinky1', 'Pinky2', 'Pinky3'];
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _ax = new THREE.Vector3();
function turnWorld(b, axis, ang) { b.parent.getWorldQuaternion(_q); _ax.copy(axis).applyQuaternion(_q.invert()).normalize(); b.quaternion.premultiply(_q2.setFromAxisAngle(_ax, ang)); b.updateMatrixWorld(true); }
const rot = (o, v, k, c, s) => { const kx = k.y * v.z - k.z * v.y, ky = k.z * v.x - k.x * v.z, kz = k.x * v.y - k.y * v.x, kd = (k.x * v.x + k.y * v.y + k.z * v.z) * (1 - c); return o.set(v.x * c + kx * s + k.x * kd, v.y * c + ky * s + k.y * kd, v.z * c + kz * s + k.z * kd); };
const P3 = () => new THREE.Vector3(), _s = [P3(), P3(), P3(), P3()], _w = [P3(), P3(), P3()], _p = P3(), _o = P3(), _k2 = P3(), _t = P3(), _R = [P3(), P3(), P3(), P3(), P3(), P3(), P3(), P3()];
// one finger in gun space: joints, bone vectors, the hinge they all fold about, each bone's palm side
function fingerOf(B, side, fn, toGun, sW, nPalm, hs, out) {
  const bs = [1, 2, 3].map((k) => B[side + 'Hand' + fn + k]).filter(Boolean); if (bs.length < 2) return null;
  const F = FT[fn], n = bs.length, P = bs.map((b) => b.getWorldPosition(P3()).applyMatrix4(toGun).multiplyScalar(sW)), v = []; for (let i = 0; i < n - 1; i++) v.push(P3().copy(P[i + 1]).sub(P[i]));
  v.push(P3().copy(v[n - 2]).normalize().multiplyScalar((fn === 'Thumb' && n === 2 ? F.tip2 : F.tip) * hs));
  out.P0 = P[0]; out.v = v; out.n = n; out.F = F; out.bs = bs; out.hs = hs; return out;
}
function setHinge(fg, k, nPalm) { if (_t.crossVectors(k, fg.v[0]).dot(nPalm) < 0) k.negate(); fg.k = k; fg.w = fg.v.map((v) => P3().crossVectors(k, v).normalize()); }   // a turn about k folds the finger towards the palm; w: each bone's palm side
// the flesh of one pose of a finger against the gun: returns the cost; gaps of the pad / the middle bone / the first in G
const G = [0, 0, 0, 0];
let NB = null, PEN_FROM = 0;   // (PEN_FROM: samples before this one are not counted as inside: the trigger finger's root, whose flesh meets the top of the grip beside the web of the hand wherever the finger goes)   // the folds of the fingers beside this one (second pass): a finger never folds far apart from its neighbours (they share tendons; a lone finger left straight or curled away from the rest reads as a gesture, not a grip)
function fingerCost(f, fg, a1, a2, a3, obs, relax) {
  const n = fg.n, k = fg.k, F = fg.F, hs = fg.hs, th = n === 3 ? [a1, a1 + a2, a1 + a2 + a3] : [a1, a1 + a2], SM = n === 3 ? SMP3 : SMP2; let pen = 0, pad = GCAP, mid = GCAP, first = GCAP;
  for (let i = 0; i < n; i++) { const c = Math.cos(th[i]), s = Math.sin(th[i]); rot(_s[i], fg.v[i], k, c, s); rot(_w[i], fg.w[i], k, c, s); }
  let bx = fg.P0.x, by = fg.P0.y, bz = fg.P0.z, cur = 0;
  for (let q = 0; q < SM.length; q++) { const i = SM[q][0], t = SM[q][1]; while (cur < i) { bx += _s[cur].x; by += _s[cur].y; bz += _s[cur].z; cur++; }
    const co = F.c[i] * hs, r = F.r[i] * hs, x = bx + _s[i].x * t + _w[i].x * co, y = by + _s[i].y * t + _w[i].y * co, z = bz + _s[i].z * t + _w[i].z * co; let d = fieldAt(f, x, y, z);
    if (obs) for (let o = 0; o < obs.length; o += 7) { const e = segDist(x, y, z, obs, o) - obs[o + 6]; if (e < d) d = e; }
    const g = d - r; if (g < -TOL && q >= PEN_FROM) pen += -TOL - g; if (i === n - 1) { if (g < pad) pad = g; } else if (i === n - 2 && t > 0.5) { if (g < mid) mid = g; } else if (i === 0 && t > 0.7 && n === 3) first = g; }
  G[0] = pad; G[1] = mid; G[2] = first; G[3] = pen;
  // nothing inside the gun; then the flesh on it (within 2 mm counts as touching); then, of the folds that touch, the most closed: a hand that holds wraps what it holds (the flat of a finger laid along the gun's side also touches). A finger with nothing in reach hangs half closed.
  const tch = (g) => Math.max(0, Math.min(g, GCAP) - 0.002), free = pad >= GCAP && mid >= GCAP;
  return (pen > 0 ? 0.05 + 20 * pen : 0) + tch(pad) + 0.6 * tch(mid) + 0.3 * tch(first) + (free ? 0.01 * ((a1 - 0.55) ** 2 + (a2 - 0.75) ** 2) : -0.006 * (a1 + 0.8 * a2 + 0.3 * a3)) + 0.012 * Math.max(0, 0.9 - a1 - a2) + 0.012 * Math.max(0, 0.3 - a1) + (NB ? 0.15 * (Math.max(0, Math.abs(a1 - NB[0]) - 0.3) ** 2 + Math.max(0, Math.abs(a2 - NB[1]) - 0.35) ** 2) : 0);   // (and never laid out straight along it like a pointing finger: the root joint bends too)
}
function solveFinger(f, fg, obs, res) {
  const three = fg.n === 3, A2 = three ? 1.8 : 1.5; let b1 = 0.5, b2 = 0.7, b3 = three ? 0.42 : 0, bc = Infinity;
  for (const bent of [0.84, -9]) { if (bc < 0.05) break;   /* a holding finger is bent, 48 degrees at the least over its first two joints; only where every bent fold would go into the gun is it laid straighter */
  for (let a1 = bent > 0 ? 0.1 : -0.35; a1 <= 1.61; a1 += 0.15) for (let a2 = 0; a2 <= A2 + 0.01; a2 += 0.15) { if (a1 + a2 < bent) continue; const c = fingerCost(f, fg, a1, a2, 0.6 * a2, obs); if (c < bc) { bc = c; b1 = a1; b2 = a2; b3 = 0.6 * a2; } } }
  const lo1 = b1 >= 0.1 ? 0.1 : -0.35;   // (a holding finger's root joint bends forward, never back: only a finger with no bent fold clear of the gun is let straighter)
  for (let st = 0.075; st > 0.03; st /= 2) { const c1 = b1, c2 = b2; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { if (!i && !j) continue; const a1 = Math.max(lo1, Math.min(1.65, c1 + i * st)), a2 = Math.max(0, Math.min(A2, c2 + j * st)), c = fingerCost(f, fg, a1, a2, 0.6 * a2, obs); if (c < bc) { bc = c; b1 = a1; b2 = a2; b3 = 0.6 * a2; } } }
  if (three) for (let a3 = 0; a3 <= 1.31; a3 += 0.1) { const c = fingerCost(f, fg, b1, b2, a3, obs) + 0.0008 * (a3 - 0.6 * b2) ** 2; if (c < bc) { bc = c; b3 = a3; } }
  fingerCost(f, fg, b1, b2, b3, obs); res.pad = G[0]; res.mid = G[1]; res.pen = G[3]; res.a = [b1, b2, b3]; return res;
}
// Where a two-bone thumb's skin ends, in its last bone's own space: the people's left hand has no third thumb bone, and its end, modelled as the last bone's line carried on
// 5.2 cm, was 2.2 cm off the skin's (the skin there is curled 27 degrees towards the palm): a thumb the search put up a handguard's near side lay under it in the picture.
// The far end of the skin that bone carries (its vertices farthest from the joint, in the bind pose, through the bone's inverse bind matrix), once per body.
const T2END = new WeakMap();
function thumbEnd(r, b) { if (!b || !r.root) return null; let m = null; r.root.traverse((o) => { if (!m && o.isSkinnedMesh && o.visible !== false && o.skeleton && o.geometry.attributes.skinIndex && o.skeleton.bones.indexOf(b) >= 0) m = o; }); if (!m) return null;
  let c = T2END.get(m.geometry); if (!c) T2END.set(m.geometry, (c = {})); const bi = m.skeleton.bones.indexOf(b); if (c[bi] !== undefined) return c[bi];
  const P = m.geometry.attributes.position, si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight, inv = m.skeleton.boneInverses[bi], v = new THREE.Vector3(), pts = [];
  for (let i = 0; i < si.count; i++) { let bw = 0, bj = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bj = si.getComponent(i, k); } } if (bj === bi) pts.push(v.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix).applyMatrix4(inv).clone()); }
  let far = 0; for (const q of pts) far = Math.max(far, q.length()); const e = new THREE.Vector3(); let n = 0; for (const q of pts) if (q.length() > 0.85 * far) { e.add(q); n++; }
  return (c[bi] = n >= 3 ? e.multiplyScalar(1 / n) : null); }
// the solved finger's bones as bars (gun space) for the thumb and the other hand to keep off: [ax,ay,az,bx,by,bz,r] each
function fingerBars(fg, a, out) { const n = fg.n, k = fg.k, th = n === 3 ? [a[0], a[0] + a[1], a[0] + a[1] + a[2]] : [a[0], a[0] + a[1]]; let bx = fg.P0.x, by = fg.P0.y, bz = fg.P0.z;
  for (let i = 0; i < n; i++) { const c = Math.cos(th[i]), s = Math.sin(th[i]); rot(_s[0], fg.v[i], k, c, s); rot(_w[0], fg.w[i], k, c, s); const co = fg.F.c[i] * fg.hs; out.push(bx + _w[0].x * co, by + _w[0].y * co, bz + _w[0].z * co, bx + _s[0].x + _w[0].x * co, by + _s[0].y + _w[0].y * co, bz + _s[0].z + _w[0].z * co, fg.F.r[i] * fg.hs); bx += _s[0].x; by += _s[0].y; bz += _s[0].z; } }
// how far a finger's last two bones stand above the gun's top line where they are (metres, + above), as a cost: fingertips curled over the top of a handguard read as a claw
function topOver(f, fg, a) { if (!f.top) return 0; const n = fg.n, k = fg.k, F = fg.F, hs = fg.hs, th = n === 3 ? [a[0], a[0] + a[1], a[0] + a[1] + a[2]] : [a[0], a[0] + a[1]]; let bx = fg.P0.x, by = fg.P0.y, bz = fg.P0.z, over = -1, near = 0;
  for (let i = 0; i < n; i++) { const c = Math.cos(th[i]), s = Math.sin(th[i]); rot(_s[0], fg.v[i], k, c, s); rot(_w[0], fg.w[i], k, c, s); const co = F.c[i] * hs, r = F.r[i] * hs;
    if (i >= n - 2) for (const t of [0.5, 1]) { const x = bx + _s[0].x * t + _w[0].x * co, y = by + _s[0].y * t + _w[0].y * co, z = bz + _s[0].z * t + _w[0].z * co, iz = Math.max(0, Math.min(f.nz - 1, Math.round((z - f.z0) / CELL - 0.5))); if (Math.abs(x) < 0.08) over = Math.max(over, y + 0.6 * r - f.top[iz]); if (t === 1 && i === n - 1) near = Math.max(near, 0.008 - x); }   // (and the tip on the far side: a finger swung up the near side, beside the thumb, reads as pointing)
    bx += _s[0].x; by += _s[0].y; bz += _s[0].z; }
  return (over > -0.004 ? 2 * (over + 0.004) : 0) + (near > 0 ? 2 * near : 0); }
// one fold for all four fingers of a hand: the same total bend (first joint + 1.6 x the second: the last follows the second), so their last two bones run side by side
// whatever each one's first joint does (where a knuckle stands under the handguard rather than past its edge, that finger lies along the underside and bends up at
// the edge; one past the edge bends at the knuckle). Each finger takes the split of that bend that suits it best (fingerCost); the tips are kept under the top line.
const split = (fg, T, a1) => { if (fg.n === 2) return T - a1 < 0 || T - a1 > 2 ? null : [a1, T - a1, 0]; const a2 = (T - a1) / 1.6; return a2 < 0 || a2 > 1.9 ? null : [a1, a2, 0.6 * a2]; };   // (the little finger's second bone carries its last two: it lies along the others' last)
function bestSplit(f, fg, T, obs, out) { let bc = Infinity; for (let a1 = -0.2; a1 <= 1.61; a1 += 0.1) { const a = split(fg, T, a1); if (!a) continue; const c = fingerCost(f, fg, a[0], a[1], a[2], obs) + topOver(f, fg, a); if (c < bc) { bc = c; out[0] = a[0]; out[1] = a[1]; out[2] = a[2]; } } return bc; }
function sharedFold(f, fgs, obs, fanI = FAN_I) {   // (a chain over the fingers: each one's last bone within FAN of its neighbours' in the plane they fold in, the sum of their costs least; returns each finger's total bend)
  const nT = 67, T0 = 0.3, dT = 0.05, tmp = [0, 0, 0], C = fgs.map((F) => { const c = new Float32Array(nT); for (let i = 0; i < nT; i++) c[i] = bestSplit(f, F.fg, T0 + i * dT, obs, tmp); return c; });
  const ph = fgs.map((F) => { const a = new Float32Array(nT), v0 = F.fg.v[0], vl = F.fg.v[F.fg.n - 1], rc = Math.atan2(_t.crossVectors(v0, vl).dot(F.fg.k), v0.dot(vl)) - (F.fg.n === 2 ? PINKY_RC : 0); for (let i = 0; i < nT; i++) a[i] = T0 + i * dT + rc; return a; });   // (the last bone's turn from the first's line, about the fold axis: the total bend plus the curl the finger has at rest, which differs finger to finger)
  const acc = [Float32Array.from(C[0])], from = [null]; for (let k = 1; k < fgs.length; k++) { const a = new Float32Array(nT).fill(Infinity), fr = new Int16Array(nT), lim = k === 1 && fgs[0].fn === 'Index' ? fanI : FAN;
    for (let i = 0; i < nT; i++) { let b = Infinity, bj = -1; for (let j = 0; j < nT; j++) { const d = Math.abs(ph[k][i] - ph[k - 1][j]); if (d <= lim && acc[k - 1][j] < b) { b = acc[k - 1][j]; bj = j; } } if (bj >= 0) { a[i] = b + C[k][i]; fr[i] = bj; } } acc.push(a); from.push(fr); }
  let bi = 0; const L = acc[acc.length - 1]; for (let i = 1; i < nT; i++) if (L[i] < L[bi]) bi = i;
  const T = new Array(fgs.length); if (!isFinite(L[bi])) { for (let k = 0; k < fgs.length; k++) T[k] = 1.2; return T; } for (let k = fgs.length - 1; k >= 0; k--) { T[k] = T0 + bi * dT; if (k) bi = from[k][bi]; }
  for (let k = 0; k < fgs.length; k++) { const rc = ph[k][0] - T0, lim = (j) => (Math.min(k, j) === 0 && fgs[0].fn === 'Index' ? fanI : FAN), ok = (t) => [k - 1, k + 1].every((j) => j < 0 || j >= fgs.length || Math.abs(t + rc - (T[j] + ph[j][0] - T0)) <= lim(j) + 1e-6);   // (then each finger on a finer step, still within its neighbours' reach)
    let bc = bestSplit(f, fgs[k].fg, T[k], obs, tmp), bt = T[k]; for (let d = -0.04; d <= 0.0401; d += 0.01) { const t = T[k] + d; if (!d || !ok(t)) continue; const c = bestSplit(f, fgs[k].fg, t, obs, tmp); if (c < bc) { bc = c; bt = t; } } T[k] = bt; }
  return T; }
const FAN_OPEN = 0.006, FAN_IW = 0.8, FAN = 0.15, FAN_I = 0.3, PINKY_RC = 0.2;   // (the little finger's skin runs on past its last bone's line, its own end bones curled less than they look: measured on man_tee, its end ~11 degrees straighter than the ring finger's at the same bend)   // (radians: about 9 degrees between neighbouring fingers' last bones at the most; the index, first along the handguard where the hand crosses it on a slant, lies up to 17 degrees straighter than the middle finger, as an index often does)
// The other hand under a handguard: the hand the arm put there lay tipped about its own line, the index knuckle against the gun and the little finger's 3 to 4 cm
// off it. The hand turns about its own line (the forearm's twist, which a wrist does freely) until the index and little-finger knuckles stand the same distance off it.
// (HT_LEVEL.yaw > 0 also turns it sideways towards fingers pointing across the handguard, HT_LEVEL.slant forward of square: off, it swings the knuckles off the gun.)
// the firing hand's thumb: its end on the grip's far side (x: at least this far past the middle, metres), and not standing up: above its own second joint by more than `rise` costs `up` a metre
// the trigger finger at rest: the middle joint's bends tried up to a2max (the end joint d3 of it), the fold's tilt, the flesh gap counted up to `cap` (metres), the weight (metres a radian) on its end bones lying level along the bore, and on keeping its pad out of the guard
export const IX_REST = { a2max: 0.56, d3: 0.2, tw: -0.45, cap: 0.06, ang: 0.2, yawFree: 0.06, guard: 2, above: -0.005, lowW: 3 };
// the trigger finger on the trigger: the least middle-joint bend (radians), the end joint's share of it, the pad's aim below the measured trigger point (metres: the blade's curve, not its root under the receiver), how far the tip may stand ahead of the trigger, the weights on the tip and on flesh inside the gun
export const IX_ON = { a2min: 0.75, a2want: 1.1, curlW: 0.012, gain: 0.012, tiltW: 0.012, d3: 0.6, down: 0.007, ahead: 0.008, under: 0.01, tipW: 3, pen: 4, tw: -0.45, rise: 0.008, riseW: 1 };
export const TH_FAR = { x: 0.012, w: 4, up: 1, rise: 0.01, pen: 8 };   // (pen: the weight on its flesh inside the gun: pushed across at 3 it went 1.1 to 1.6 cm into a pistol's frame)
export const HT_LEVEL = { slant: 0.35, yaw: 0, tight: 0.14, tightP: 1 };
function rollHand(hand, m1, a) { const ax = m1.getWorldPosition(P3()).sub(hand.getWorldPosition(P3())).normalize(); turnWorld(hand, ax, a); }
export function levelHand(hand, m1, i1, p1, gm, side, st = null) {
  const hW = hand.getWorldPosition(P3()), f = m1.getWorldPosition(P3()).sub(hW).normalize(), across = i1.getWorldPosition(P3()).sub(p1.getWorldPosition(P3())), n = P3().crossVectors(f, across).normalize().multiplyScalar(side === 'Left' ? 1 : -1);
  const gx = P3().setFromMatrixColumn(gm.matrixWorld, 0).normalize(), gz = P3().setFromMatrixColumn(gm.matrixWorld, 2).normalize(), want = P3().copy(gx).multiplyScalar(Math.cos(HT_LEVEL.slant)).addScaledVector(gz, -Math.sin(HT_LEVEL.slant));
  want.addScaledVector(n, -want.dot(n)); if (HT_LEVEL.yaw > 0 && want.lengthSq() > 1e-6) { want.normalize(); const fp = P3().copy(f).addScaledVector(n, -f.dot(n)).normalize(); let a = Math.atan2(P3().crossVectors(fp, want).dot(n), fp.dot(want)); a = Math.max(-HT_LEVEL.yaw, Math.min(HT_LEVEL.yaw, a)); turnWorld(hand, n, a); }
  const kb = [i1, m1.parent.children.find((c) => /Ring1$/.test(c.name)) || null, p1].filter(Boolean), spread = () => { let lo = 9, hi = -9; for (const b of kb) { const g = gunGap(gm, b.getWorldPosition(_p)); lo = Math.min(lo, g); hi = Math.max(hi, g); } return hi - lo; };
  let best = 0, bc = spread(), at = 0; for (let a = -0.5; a <= 0.501; a += 0.05) { rollHand(hand, m1, a - at); at = a; const c = spread() + 0.004 * Math.abs(a); if (c < bc) { bc = c; best = a; } }
  if (st && st._lr !== undefined && Math.abs(st._lr - best) > 1e-6) { rollHand(hand, m1, st._lr - at); at = st._lr; if (spread() + 0.004 * Math.abs(at) < bc + 0.002) best = at; }   // (the turn of the frames before, unless another is clearly better: a turn that flips between two near equal ones moves the hand on the gun, and the fingers are folded again each time)
  rollHand(hand, m1, best - at); if (st) st._lr = best; }   // (the four knuckles' distances to it as near equal as the turn makes them: a round handguard's far edge is not where a flat one's is)
// the fold axis of a hand's fingers turned part of the way (k: 0..1) towards the bore: a hand that lies across a handguard on a slant (the forearm comes up to it from
// behind) folds its fingers round the handguard, not across it on the slant, so they lie up its far side, sloping forward, instead of standing off it
const hingeOn = (kG, k) => { const z = P3().set(0, 0, kG.z >= 0 ? 1 : -1); return P3().copy(kG).multiplyScalar(1 - k).addScaledVector(z, k).normalize(); };
// Close one hand on the gun it holds. o: { trigger: 0..1 (the firing hand: the index lies along the frame, and goes to o.trig, a world point, as it fires), obs: the other hand's bars }.
// Leaves in r.grasp[side]: pad (the worst gap between a finger's pad and the gun, metres; the trigger finger left out), pen (how deep any finger is in the gun), bars (this hand's fingers, for the other hand).
export function graspHand(r, side, gm, o = {}) {
  const B = r.bones, hand = B[side + 'Hand'], m1 = B[side + 'HandMiddle1'], i1 = B[side + 'HandIndex1'], p1 = B[side + 'HandPinky1']; if (!hand || !m1 || !i1 || !p1) return false;
  const f = gunField(gm); if (!f) return false;
  const GR = r.grasp || (r.grasp = {}), C = GR[side] || (GR[side] = { p: P3().set(9, 9, 9), d: P3(), u: P3(), q: ALL.map(() => new THREE.Quaternion()), qi: [0, 1, 2].map(() => new THREE.Quaternion()), ok: false, bars: [], pad: 0, pen: 0, gaps: {} });
  // the same gun at the same place in the hand (within 2.5 mm and 2 degrees): the fold found before (the search turns each finger ~200 times)
  hand.updateWorldMatrix(true, false); _gi.copy(hand.matrixWorld).invert(); gm.updateWorldMatrix(true, false);
  _a.setFromMatrixPosition(gm.matrixWorld).applyMatrix4(_gi).multiplyScalar(_v.setFromMatrixColumn(hand.matrixWorld, 0).length()); _b.setFromMatrixColumn(gm.matrixWorld, 2).transformDirection(_gi); _c.setFromMatrixColumn(gm.matrixWorld, 1).transformDirection(_gi);
  const now = typeof performance !== 'undefined' ? performance.now() : 0; if (now - tick > 12) { tick = now; inTick = 0; }
  const fit = C.ok && C.f === f && _a.distanceToSquared(C.p) < 6.25e-6 && _b.dot(C.d) > 0.9994 && _c.dot(C.u) > 0.9994 && C.no === (o.obs ? o.obs.length : 0), same = fit || (C.ok && C.f === f && inTick >= BUDGET && !o.now && !SYNC);   // (many soldiers changing hold at once: two hands are solved per frame, the rest keep their last fold a frame or two longer)
  if (!same) { inTick++;
    graspStats.solves++; C.p.copy(_a); C.d.copy(_b); C.u.copy(_c); C.f = f; C.no = o.obs ? o.obs.length : 0;
    for (const nm of ALL) { const b = B[side + 'Hand' + nm]; if (b && b.userData.q0) b.quaternion.copy(b.userData.q0); } hand.updateMatrixWorld(true);
    const hW = hand.getWorldPosition(P3()), mW = m1.getWorldPosition(P3()), fW = P3().copy(mW).sub(hW), hs = fW.length() / 0.11; fW.normalize();
    const across = i1.getWorldPosition(P3()).sub(p1.getWorldPosition(P3())), nW = P3().crossVectors(fW, across).normalize().multiplyScalar(side === 'Left' ? 1 : -1), kW = P3().crossVectors(nW, fW).normalize();
    // fingers side by side (as modelled they fan out)
    { const dm = B[side + 'HandMiddle2'].getWorldPosition(P3()).sub(mW).normalize(); for (const fn of ['Index', 'Ring', 'Pinky']) { const b1 = B[side + 'Hand' + fn + '1'], b2 = B[side + 'Hand' + fn + '2']; if (!b1 || !b2) continue; const df = b2.getWorldPosition(P3()).sub(b1.getWorldPosition(P3())).normalize(); const to = df.clone().lerp(dm, fn === 'Index' && o.trigger !== undefined ? 0.5 : 1).normalize();
        if (o.together) { const ac = b1.getWorldPosition(P3()).sub(mW), aw = ac.addScaledVector(dm, -ac.dot(dm)); if (aw.lengthSq() > 1e-8) to.addScaledVector(aw.normalize(), -Math.tan(HT_LEVEL.tight * (fn === 'Pinky' ? HT_LEVEL.tightP : 1))).normalize(); }   // (holding, they also lie against each other: the tips a little in towards the middle finger, closing the gaps the modelled hand has between them)
        if (df.dot(to) < 0.99995) { const ax = P3().crossVectors(df, to); if (ax.lengthSq() > 1e-10) turnWorld(b1, ax.normalize(), Math.acos(Math.min(1, df.dot(to)))); } } hand.updateMatrixWorld(true); }
    const sW = _v.setFromMatrixColumn(gm.matrixWorld, 0).length(), toGun = new THREE.Matrix4().copy(gm.matrixWorld).invert(), dirG = (v) => P3().copy(v).transformDirection(toGun), nG = dirG(nW), kG = dirG(kW), fG = dirG(fW);
    C.bars.length = 0; C.pen = 0; C.pad = 0; const res = {}, fgs = [], trigBars = []; let prevA = null;
    for (const fn of FN) { const fg = fingerOf(B, side, fn, toGun, sW, nG, hs, {}); if (!fg) continue; setHinge(fg, o.hinge && fn !== 'Index' || o.hinge && o.trigger === undefined ? hingeOn(kG, o.hinge) : P3().copy(kG), nG);
      if (fn === 'Index' && o.trigger !== undefined) {   // the trigger finger: straight along the frame, lifted or laid out sideways just enough to clear it; firing, its pad goes to the trigger
        let b1 = 0, bs = 0, bc = Infinity; const v0 = fg.v.map((v) => v.clone()), w0 = fg.w.map((v) => v.clone()), k0 = fg.k.clone(), swing = (sp) => { const c = Math.cos(sp), s = Math.sin(sp); for (let i = 0; i < fg.n; i++) { rot(fg.v[i], v0[i], nG, c, s); rot(fg.w[i], w0[i], nG, c, s); } rot(fg.k, k0, nG, c, s); };
        // the fold tipped about the first bone (tilt): the hinge of a hand round a raked grip lies on the rake, so a curl goes in AND down (into the guard on the trigger; at rest the end bones come back level after the first rises to the frame's side)
        const kB = k0.clone(), ax0 = P3().copy(v0[0]).normalize(), tilt = (a) => { k0.copy(kB).applyAxisAngle(ax0, a); for (let i = 0; i < fg.n; i++) w0[i].crossVectors(k0, v0[i]).normalize(); };
        let t1 = 0.4, t2 = 0.9, ts = 0, tc = Infinity, b2 = 0.12, twT = 0; const tg = o.trig ? P3().copy(o.trig).applyMatrix4(toGun).multiplyScalar(sW) : null, tp = P3(), pj = P3();
        // where the finger's joints and pad go for one fold (gun space): _p = the end bone's pad, tp = its tip, pj = the middle joint; returns the first bone's rise (metres)
        const place = (a1, a2, a3) => { const th = [a1, a1 + a2, a1 + a2 + a3]; let rise = 0; _p.copy(fg.P0); for (let i = 0; i < fg.n; i++) { const c = Math.cos(th[i]), s = Math.sin(th[i]); rot(_s[0], fg.v[i], fg.k, c, s); if (i === 0) rise = _s[0].y; if (i === 1) pj.copy(_p); if (i === fg.n - 1) { rot(_w[0], fg.w[i], fg.k, c, s); tp.copy(_p).add(_s[0]).addScaledVector(_w[0], 0.5 * fg.F.c[i] * hs); _p.addScaledVector(_s[0], 0.55).addScaledVector(_w[0], fg.F.c[i] * hs); } else _p.add(_s[0]); } return rise; };
        // off the trigger: laid flat along the frame's side above the guard, parallel to the bore. Scored: nothing inside the gun, the middle and end flesh touching the gun, the line from the middle joint to the tip level and
        // along the bore (IX_REST.ang a radian: a finger left free to find the frame rose 17 to 28 degrees up to the receiver and read as a finger gun), the pad out of the guard (near the trigger, 1.8 cm or more out from the gun's middle), the least turn
        const restC = (sp, a1, a2) => { swing(sp); const a3 = IX_REST.d3 * a2; place(a1, a2, a3); const dz = pj.z - tp.z; if (dz < 0.01) return Infinity; const pitch = Math.atan2(tp.y - pj.y, dz), yaw = Math.atan2(Math.abs(tp.x - pj.x), dz); fingerCost(f, fg, a1, a2, a3, o.obs); const pen = G[3], g0 = G[0], g1 = G[1];
          return (pen > 0 ? 1 + 50 * pen : 0) + Math.max(0, Math.min(g0, IX_REST.cap)) + 0.5 * Math.max(0, Math.min(g1, IX_REST.cap)) + IX_REST.ang * Math.hypot(1.5 * pitch, Math.max(0, yaw - IX_REST.yawFree)) + 0.02 * Math.abs(sp) + 0.01 * Math.abs(a1) + 0.004 * a2 + (tg ? IX_REST.lowW * Math.max(0, tg.y + IX_REST.above - Math.min(_p.y, pj.y)) : 0) + (tg && _p.distanceTo(tg) < 0.035 ? IX_REST.guard * Math.max(0, 0.018 - Math.abs(_p.x)) : 0); };
        tilt(IX_REST.tw); PEN_FROM = 2; for (let sp = -0.6; sp <= 0.61; sp += 0.1) for (let a1 = -0.3; a1 <= 0.91; a1 += 0.1) for (let a2 = 0; a2 <= IX_REST.a2max + 1e-6; a2 += 0.08) { const c = restC(sp, a1, a2); if (c < bc) { bc = c; b1 = a1; bs = sp; b2 = a2; } }
        for (let st = 0.04; st > 0.015; st /= 2) { const s0 = bs, c0 = b1, d0 = b2; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { if (!i && !j && !k) continue; const a2 = d0 + k * st; if (a2 < 0) continue; const c = restC(s0 + i * st, c0 + j * st, a2); if (c < bc) { bc = c; bs = s0 + i * st; b1 = c0 + j * st; b2 = a2; } } } PEN_FROM = 0;   // (finer steps round the best: on the 0.1-radian grid the nearest parallel fold and the nearest touching one were a step apart)
        if (tg) {   // on the trigger: the finger curls onto it as a real one does: the middle and end joints bent (IX_ON.a2min or more; the end joint IX_ON.d3 of the middle one's bend), the end bone's pad on the trigger's face, its tip no further ahead than IX_ON.ahead past the trigger (a straight finger
          // that only reached it, scored by reach alone, read from the side as a finger pointing past the trigger), its first bone not climbing (IX_ON.rise), nothing of it inside the frame or the guard
          const W = o.wrist, twOn = W ? 0 : IX_ON.tw, tgc = P3().set(tg.x * 0.3, tg.y - (W ? 0 : IX_ON.down), tg.z - fg.F.r[fg.n - 1] * hs); tilt(twOn); PEN_FROM = 2;   // (a stock-wrist hand (o.wrist) sits too far back to curl: its finger reaches for the trigger as before)
          // two searches: curled (IX_ON.a2min or more) and from straight (the curl still preferred by its weight); the straighter one is taken only where it reaches the trigger IX_ON.gain nearer (a hand too far back for a curled finger: the AUG's, inside its big guard, hooked a claw under the trigger)
          const B2 = [0, 1].map(() => ({ c: Infinity, d: 9, a1: 0, a2: 0, sp: 0, tw: twOn }));
          for (const twi of W ? [0] : [twOn, 0.5 * twOn, 0, -0.5 * twOn]) { tilt(twi); const tq = IX_ON.tiltW * Math.abs(twi - twOn);   // (the curl's tilt eased where the trigger stands higher than the finger's root: tipped fully, the finger hooked under it)
            for (let pass = W ? 1 : 0; pass < 2; pass++) { const lo = pass ? 0 : IX_ON.a2min, R = B2[pass];
              for (let sp = -0.75; sp <= 0.76; sp += 0.125) { swing(sp); for (let a1 = -0.2; a1 <= 0.91; a1 += 0.1) for (let a2 = lo; a2 <= 1.61; a2 += 0.1) { const a3 = IX_ON.d3 * a2, rise = place(a1, a2, a3), d = _p.distanceTo(tgc); if (d > R.c + 0.02) continue; fingerCost(f, fg, a1, a2, a3, o.obs);
                const c = tq + (W ? d + 0.004 * a2 : d + IX_ON.curlW * Math.max(0, IX_ON.a2want - a2) + IX_ON.tipW * (Math.max(0, tg.z - IX_ON.ahead - tp.z) + Math.max(0, tgc.y - IX_ON.under - tp.y)) + IX_ON.riseW * Math.max(0, Math.abs(rise) - IX_ON.rise) + IX_ON.pen * G[3] + 0.002 * a2 + 0.004 * Math.abs(sp)); if (c < R.c) { R.c = c; R.d = d; R.a1 = a1; R.a2 = a2; R.sp = sp; R.tw = twi; } } } } }
          const P = W || B2[0].d - B2[1].d > IX_ON.gain ? B2[1] : B2[0]; t1 = P.a1; t2 = P.a2; ts = P.sp; const tb = P.tw;
          PEN_FROM = 0; tilt(tb); swing(ts); place(t1, t2, IX_ON.d3 * t2); tc = Math.hypot(_p.x - tgc.x, _p.z - tgc.z, Math.max(0, _p.y - tg.y, tg.y - 0.012 - _p.y)); twT = tb; }   // (miss: the pad's distance to the trigger blade's face, its top 1.2 cm)
        tilt(IX_REST.tw); swing(0); C.trg = { b1, b2, bs, t1, t2, ts, tw: twT, twr: IX_REST.tw, d3r: IX_REST.d3, n: nW.clone(), k: kW.clone(), has: !!tg, miss: tg ? tc : 0 };
        swing(bs); fingerBars(fg, [b1, b2, IX_REST.d3 * b2], C.bars); fingerCost(f, fg, b1, b2, IX_REST.d3 * b2, o.obs); C.gaps.Index = G[0]; C.pen = Math.max(C.pen, G[3]); tilt(0); swing(0);
        continue; }
      NB = null; solveFinger(f, fg, o.obs, res); fgs.push({ fn, fg, a: res.a.slice(), pad: res.pad, pen: res.pen }); }
    // second pass: each finger again, held near the mean of its neighbours' first folds (the little finger, two bones here, takes the ring finger's first two)
    for (let i = 0; i < fgs.length; i++) { const F = fgs[i], nb = [fgs[i - 1], fgs[i + 1]].filter(Boolean); if (!nb.length) continue;
      const fold = (x) => (x.fg.n === 3 && F.fg.n === 2 ? [x.a[0], x.a[1] + 0.5 * x.a[2]] : x.a);   // (the little finger's second bone carries both last joints)
      NB = [0, 1].map((k) => nb.reduce((t, x) => t + fold(x)[k], 0) / nb.length); solveFinger(f, F.fg, o.obs, res); NB = null; if (res.pen <= F.pen + 1e-5 || res.pen < 0.001) { F.a = res.a.slice(); F.pad = res.pad; F.pen = res.pen; } }
    // the other hand on a handguard or a foregrip: the four fingers fold as one (a hand that holds a bar closes its fingers together: each folded alone, they found
    // the surface at different folds and fanned out like a claw, 60 to 90 degrees apart seen from the side, although every pad touched), the tips kept under the top line
    if (o.together && fgs.length >= 3) { const b = [0, 0, 0], fold = (T) => fgs.map((F, k) => { bestSplit(f, F.fg, T[k], o.obs, b); fingerCost(f, F.fg, b[0], b[1], b[2], o.obs); return { a: b.slice(), pad: G[0], pen: G[3] }; }), worst = (R) => Math.max(...R.map((x) => x.pad));
      let R = fold(sharedFold(f, fgs, o.obs)); if (worst(R) > FAN_OPEN) { const R2 = fold(sharedFold(f, fgs, o.obs, FAN_IW)); if (worst(R2) < worst(R) - 0.003 && R2.every((x) => x.pen < 0.001)) R = R2; }   // (a finger left open 6 mm or more off a tall flat-sided forend (the AWP's: the index stops at its lower corner, the longer middle finger has to bend on further to reach the side): the middle finger may then curl up to 46 degrees more than the index)
      for (let k = 0; k < fgs.length; k++) { const F = fgs[k]; F.a = R[k].a; F.pad = R[k].pad; F.pen = R[k].pen; F.shared = true; } }
    for (const F of fgs) { const fn = F.fn, fg = F.fg; res.a = F.a; res.pad = F.pad; res.pen = F.pen;
      if (res.pad > 0.006 && prevA && !F.shared) { const a2 = fg.n === 3 ? prevA : [Math.min(1.65, prevA[0] + 0.1), Math.min(1.5, prevA[1] + 0.5 * prevA[2]), 0]; fingerCost(f, fg, a2[0], a2[1], a2[2], o.obs); if (G[3] <= 0) { res.a = a2.slice(); res.pad = G[0]; res.pen = 0; } }   // a finger that reaches nothing (the little finger past the end of a forend) closes with the finger beside it instead of hanging open
      prevA = res.a; const kWf = P3().copy(fg.k).transformDirection(gm.matrixWorld);
      turnWorld(fg.bs[0], kWf, res.a[0]); turnWorld(fg.bs[1], kWf, res.a[1]); if (fg.bs[2]) turnWorld(fg.bs[2], kWf, res.a[2]);
      fingerBars(fg, res.a, C.bars); C.gaps[fn] = res.pad; (C.pens || (C.pens = {}))[fn] = res.pen; (C.ang || (C.ang = {}))[fn] = res.a.slice(); C.pad = Math.max(C.pad, res.pad); C.pen = Math.max(C.pen, res.pen); }
    // the thumb: swung in the palm's plane and across it, then bent, to lie on the gun without crossing it or the fingers (the other hand's on a handguard: up its near side,
    // 1.5 cm or more above the underside, not laid along under it like a shelf)
    { const fg = fingerOf(B, side, 'Thumb', toGun, sW, nG, hs, {}); if (fg && fg.n === 2 && o.together && f.bot) { const e = thumbEnd(r, B[side + 'HandThumb2']); if (e) fg.v[1] = _o.copy(e).applyMatrix4(B[side + 'HandThumb2'].matrixWorld).applyMatrix4(toGun).multiplyScalar(sW).sub(fg.P0).sub(fg.v[0]).clone(); }   // (a two-bone thumb under a handguard: its end where the skin has it, see thumbEnd)
    if (fg) { const pc = P3().copy(hW).lerp(mW, 0.6).addScaledVector(nW, 0.02).applyMatrix4(toGun).multiplyScalar(sW), iG = i1.getWorldPosition(P3()).applyMatrix4(toGun).multiplyScalar(sW);
      const sAb = _t.crossVectors(nG, fg.v[0]).dot(P3().copy(iG).sub(fg.P0)) > 0 ? 1 : -1, sOp = _t.crossVectors(fG, fg.v[0]).dot(nG) > 0 ? 1 : -1, kt = P3().crossVectors(fg.v[1], P3().copy(pc).sub(fg.P0).sub(fg.v[0])).normalize(), wt = fg.v.map((v) => P3().crossVectors(kt, v).normalize());
      const own = C.bars.slice(0, 42).concat(o.obs || []), F = fg.F, n = fg.n, R = _R; let best = [0.3, 0.45, 0.25], bc = Infinity; const gp = [0, 0];
      const low = !!(o.together && f.bot), far = o.trigger !== undefined && !low, sx = side === 'Left' ? 1 : -1, y0s = fg.P0.y + fg.v[0].y, cost = (ab, op, fl) => { let lo = 0; const c1 = Math.cos(ab * sAb), s1 = Math.sin(ab * sAb), c2 = Math.cos(op * sOp), s2 = Math.sin(op * sOp), tw = (o2, v) => rot(o2, rot(_o, v, nG, c1, s1), fG, c2, s2); tw(_k2, kt); let pen = 0, pad = GCAP, mid = GCAP;
        tw(R[0], fg.v[0]); let x0 = fg.P0.x + R[0].x, y0 = fg.P0.y + R[0].y, z0 = fg.P0.z + R[0].z;
        for (let i = 1; i < n; i++) { const a = i === 1 ? fl : fl * 1.7, c = Math.cos(a), s = Math.sin(a); tw(_p, fg.v[i]); rot(R[1], _p, _k2, c, s); tw(_p, wt[i]); rot(R[2], _p, _k2, c, s); const co = F.c[i] * hs, r = F.r[i] * hs, ts = n === 2 ? [0.2, 0.45, 0.7, 1] : i === 1 ? [0.35, 0.75] : [0.4, 1];
          for (const t of ts) { const x = x0 + R[1].x * t + R[2].x * co, y = y0 + R[1].y * t + R[2].y * co, z = z0 + R[1].z * t + R[2].z * co; let d = fieldAt(f, x, y, z); for (let q = 0; q < own.length; q += 7) { const e = segDist(x, y, z, own, q) - own[q + 6]; if (e < d) d = e; } const g = d - r; if (g < -TOL) pen += -TOL - g; if (i === n - 1 && t >= (n === 2 ? 0.7 : 0.4)) pad = Math.min(pad, g); else mid = Math.min(mid, g); if (low && i === n - 1 && t === 1) { const iz = Math.max(0, Math.min(f.nz - 1, Math.round((z - f.z0) / CELL - 0.5))); lo = Math.max(0, f.bot[iz] + 0.015 - y) + Math.max(0, x * sx + 0.02, f.xl ? (x - (sx > 0 ? f.xl[iz] : f.xr[iz])) * sx : 0); } else if (far && i === n - 1 && t === 1) lo = TH_FAR.w * Math.max(0, TH_FAR.x - x * sx) + TH_FAR.up * Math.max(0, y - y0s - TH_FAR.rise); }
          x0 += R[1].x; y0 += R[1].y; z0 += R[1].z; }
        gp[0] = pad; gp[1] = pen; return (far ? TH_FAR.pen : 3) * pen + Math.max(0, pad) + 0.6 * lo + 0.4 * Math.max(0, mid) + 0.008 * ((ab - 0.1) ** 2 + (op - 0.1) ** 2 + (fl - 0.15) ** 2); };   // (kept to what a thumb does at ease: it lies on the gun where it can, and is never thrown out sideways to clear it; its root is pressed into what the palm holds)
      for (let ab = -0.3; ab <= 0.61; ab += 0.15) for (let op = -0.75; op <= 0.91; op += 0.15) for (let fl = -0.1; fl <= 0.71; fl += 0.16) { const c = cost(ab, op, fl); if (c < bc) { bc = c; best = [ab, op, fl]; } }
      for (let st = 0.07; st > 0.03; st /= 2) { const b0 = best.slice(); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { if (!i && !j && !k) continue; if (b0[1] + j * st < -0.8 || b0[1] + j * st > 0.95 || b0[0] + i * st < -0.35 || b0[0] + i * st > 0.65) continue; const c = cost(b0[0] + i * st, b0[1] + j * st, b0[2] + k * st); if (c < bc) { bc = c; best = [b0[0] + i * st, b0[1] + j * st, b0[2] + k * st]; } } }
      cost(best[0], best[1], best[2]); C.gaps.Thumb = gp[0]; (C.pens || (C.pens = {})).Thumb = gp[1]; (C.ang || (C.ang = {})).Thumb = best.slice(); C.pen = Math.max(C.pen, gp[1]); C.padThumb = gp[0];
      const ktW = P3().copy(kt).transformDirection(gm.matrixWorld); turnWorld(fg.bs[0], nW, best[0] * sAb); turnWorld(fg.bs[0], fW, best[1] * sOp);
      ktW.applyAxisAngle(nW, best[0] * sAb).applyAxisAngle(fW, best[1] * sOp); turnWorld(fg.bs[1], ktW, best[2]); if (fg.bs[2]) turnWorld(fg.bs[2], ktW, best[2] * 0.7); } }
    for (let i = 0; i < ALL.length; i++) { const b = B[side + 'Hand' + ALL[i]]; if (b) C.q[i].copy(b.quaternion); } C.ok = true;
  } else for (let i = 0; i < ALL.length; i++) { const b = B[side + 'Hand' + ALL[i]]; if (b) b.quaternion.copy(C.q[i]); }
  if (C.trg && o.trigger !== undefined) {   // the trigger finger between its two solved places
    const T = C.trg, k = T.has ? Math.max(0, Math.min(1, o.trigger)) : 0, b1 = B[side + 'HandIndex1'], b2 = B[side + 'HandIndex2'], b3 = B[side + 'HandIndex3'], e = k * k * (3 - 2 * k);
    for (const [j, b] of [[3, b1], [4, b2], [5, b3]]) if (b) b.quaternion.copy(C.q[j]); hand.updateMatrixWorld(true);
    // (the stored axes are the hand's as it was solved; the hand has not moved on the gun since)
    const nW = _a.copy(T.n), kW = _b.copy(T.k); if (same) { /* same hand pose relative to the gun, but the gun may have moved in the world: take the axes from the hand again */ const hW = hand.getWorldPosition(P3()), fW = m1.getWorldPosition(P3()).sub(hW).normalize(), ac = i1.getWorldPosition(P3()).sub(p1.getWorldPosition(P3())); nW.crossVectors(fW, ac).normalize().multiplyScalar(side === 'Left' ? 1 : -1); kW.crossVectors(nW, fW).normalize(); }
    const sp = T.bs + (T.ts - T.bs) * e, a1 = T.b1 + (T.t1 - T.b1) * e, a2 = T.b2 + (T.t2 - T.b2) * e, a3 = T.d3r * T.b2 + (T.t2 * IX_ON.d3 - T.d3r * T.b2) * e, tw = T.twr + (T.tw - T.twr) * e;
    turnWorld(b1, nW, sp); kW.applyAxisAngle(nW, sp); if (_c.crossVectors(kW, b2.getWorldPosition(P3()).sub(b1.getWorldPosition(P3()))).dot(nW) < 0) kW.negate(); if (tw) { b1.updateMatrixWorld(true); kW.applyAxisAngle(_c.copy(b2.getWorldPosition(P3())).sub(b1.getWorldPosition(P3())).normalize(), tw); }
    turnWorld(b1, kW, a1); turnWorld(b2, kW, a2); if (b3) turnWorld(b3, kW, a3); }
  hand.updateMatrixWorld(true); return true;
}
