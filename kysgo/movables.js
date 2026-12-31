// Things with weight: tyres, empty drums, boxes, chairs, cans and bottles lying about on the original maps, that a
// round, a blast or a running player moves. Each is one rigid piece on the map's height grid (destruct.js debrisStep:
// gravity, floors, ramps, walls, a bounce that always loses speed, friction, sleep), with its own weight, bounce and
// grip. The HOST decides: its match steps them and sends one small 'mov' event when a thing starts to move (where it
// is and how fast) and one when it has come to rest (where); every other machine runs the same steps from the same
// start in between and is put exactly right by the second event. A late joiner is sent where every moved thing lies.
// Where they stand is made from the map's own grid alone (never from the graphics setting), so every machine has the
// same list. They never block a player and never stop a round: they are too light to be cover, and cover that moves
// would have to be simulated on every machine in step. Nothing here is placed on the ten maps taken from another game
// or in the club.
import * as THREE from '../sdk/three.module.min.js';
import { debrisStep, DEBRIS } from './destruct.js';

// [radius of the ball it collides as (m), height it rests at above the floor, kg, bounce, grip (m/s2 lost sliding), rolls (0..1)]
export const MOV = {
  tyre: { r: 0.3, rest: 0.11, kg: 9, bounce: 0.5, drag: 3.2, roll: 0, mat: 'rubber' },       // lying flat: it slides and turns
  drum: { r: 0.36, rest: 0.44, kg: 17, bounce: 0.22, drag: 4.2, roll: 0, mat: 'metal' },     // an empty 200 l steel drum
  box: { r: 0.26, rest: 0.2, kg: 4, bounce: 0.12, drag: 6.5, roll: 0, mat: 'wood' },           // a small packing crate
  chair: { r: 0.3, rest: 0.42, kg: 5, bounce: 0.15, drag: 6, roll: 0, mat: 'wood' },
  can: { r: 0.05, rest: 0.033, kg: 0.35, bounce: 0.35, drag: 3, roll: 1, mat: 'metal' },
  bottle: { r: 0.06, rest: 0.04, kg: 0.5, bounce: 0.3, drag: 3.2, roll: 1, mat: 'glass' },
};
export const MOV_KINDS = Object.keys(MOV), MOV_MAX = 28, MOV_STEP = 1 / 60;
const NO_MAPS = new Set(['dust', 'spaghettown', 'bazaar', 'overpants', 'nuke', 'ship', 'crust', 'yacht', 'range', 'town', 'club', 'climb']);
const INDOOR = ['chair', 'box', 'can', 'bottle', 'box', 'chair'], OUTDOOR = ['tyre', 'drum', 'box', 'can', 'tyre', 'bottle', 'drum'];
const hash = (a, b, c) => { let h = (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791)) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// where they stand on a map: level floor cells beside a wall or a crate, away from spawns and bomb sites, a fixed
// pseudo-random pick spread over the map (the same on every machine)
export function listMovables(W, mapId) {
  if (W.movList && W.movFor === mapId) return W.movList;
  const out = []; W.movFor = mapId; W.movList = out; if (!mapId || NO_MAPS.has(mapId) || !W.h || !W.idx) return out;
  const B = W.B, w = W.w, d = W.d, rid = B.rid, flat = (x, z) => { const i = W.idx(x, z); return i >= 0 && W.flag[i] === 2 && !(rid && rid[i] >= 0) && !(W.lavaAt && W.lavaAt(x + 0.5, z + 0.5)); };
  const near = (x, z, list, r) => list.some((s) => Math.hypot(s[0] - x, s[1] - z) < r), spawns = [...(B.spawns.T || []), ...(B.spawns.CT || []), ...((B.duel && B.duel.T) || []), ...((B.duel && B.duel.CT) || [])];
  const inSite = (x, z) => Object.values(B.sites || {}).some((s) => x >= s[0] - 1 && x <= s[2] + 1 && z >= s[1] - 1 && z <= s[3] + 1), cand = [];
  for (let z = 2; z < d - 2; z++) for (let x = 2; x < w - 2; x++) {
    if (!flat(x, z)) continue; const h0 = W.h[W.idx(x, z)]; let wall = 0, open = 0, wx = 0, wz = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i = W.idx(x + dx, z + dz), hh = i < 0 ? 99 : W.h[i]; if (hh - h0 > 0.9) { wall++; wx += dx; wz += dz; } else if (flat(x + dx, z + dz) && Math.abs(hh - h0) < 0.05) open++; }
    if (wall < 1 || wall > 2 || open < 2 || near(x + 0.5, z + 0.5, spawns, 4) || inSite(x, z)) continue;
    cand.push([hash(x, z, 77), x, z, wx, wz, h0]);
  }
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  for (const [r, x, z, wx, wz, h0] of cand) { if (out.length >= MOV_MAX) break; if (out.some((p) => Math.hypot(p.x0 - x, p.z0 - z) < 7)) continue;
    const roof = W.roofAt ? W.roofAt(x + 0.5, z + 0.5) : -99, indoor = roof > h0 + 1.5 && roof < h0 + 6, set = indoor ? INDOOR : OUTDOOR, kind = set[Math.floor(hash(x, z, 5) * set.length)], K = MOV[kind];
    const off = 0.5 - Math.min(0.28, K.r + 0.04), px = x + 0.5 + Math.sign(wx) * Math.min(off, 0.5 - K.r - 0.03), pz = z + 0.5 + Math.sign(wz) * Math.min(off, 0.5 - K.r - 0.03);
    out.push({ i: out.length, kind, x0: px, y0: h0 + K.rest, z0: pz, yaw0: hash(x, z, 9) * 6.283 }); }
  return out;
}

const Q = (v) => Math.round(v * 100), QY = (v) => Math.ceil(v * 100 - 1e-6);   // (heights round UP: a thing is never sent a hair under its floor)
export class Movables {
  constructor(W, mapId) { this.W = W; this.list = listMovables(W, mapId); const n = this.list.length; this.n = n; this.q = this.list.map((p) => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: MOV[p.kind].rest, rest: true, K: MOV[p.kind], yaw: 0, spin: 0, moved: false, t: 0, rolled: 0, hit: 0 })); this.acc = 0; this.out = []; this.awake = 0; this.reset(); }
  // every thing back where the map has it (a new round)
  reset() { for (const p of this.list) { const q = this.q[p.i]; q.x = p.x0; q.y = p.y0; q.z = p.z0; q.vx = q.vy = q.vz = 0; q.rest = true; q.yaw = p.yaw0; q.spin = 0; q.moved = false; q.t = 0; q.rolled = 0; } this.awake = 0; this.acc = 0; }
  // a push in kg m/s on thing i along (dx, dy, dz), on the host: it starts to move, and everyone is told from where and how fast
  push(i, px, py, pz, spin = 0) {
    const q = this.q[i]; if (!q) return null; const k = 1 / q.K.kg; q.vx += px * k; q.vy += py * k; q.vz += pz * k;
    const sp = Math.hypot(q.vx, q.vy, q.vz); if (sp < 0.25) { if (q.rest) q.vx = q.vy = q.vz = 0; return null; }   // too little to notice: it stays (and nothing is sent)
    if (sp > 14) { const f = 14 / sp; q.vx *= f; q.vy *= f; q.vz *= f; }   // a can hit by a rifle round: fast, never a bullet itself
    if (q.rest) this.awake++; q.rest = false; q.moved = true; q.t = 0; q.spin = spin || (q.vx - q.vz) * 1.5; q.hit++;
    const e = [i, 1, Q(q.x), QY(q.y), Q(q.z), Q(q.vx), Q(q.vy), Q(q.vz), Q(q.yaw), Q(q.spin)]; this._snap(q, e); return e;
  }
  _snap(q, e) { q.x = e[2] / 100; q.y = e[3] / 100; q.z = e[4] / 100; if (e[1] === 1) { q.vx = e[5] / 100; q.vy = e[6] / 100; q.vz = e[7] / 100; q.yaw = e[8] / 100; q.spin = e[9] / 100; } else { q.yaw = e[5] / 100; q.vx = q.vy = q.vz = 0; q.spin = 0; } }   // (the host goes on from the same rounded numbers it sent)
  // a round's path o -> e (arrays): the first thing it passes through is pushed with the round's momentum (it does not stop the round)
  shot(o, e, mom) {
    const out = this.out; out.length = 0; if (!this.n || !(mom > 0)) return out; const dx = e[0] - o[0], dy = e[1] - o[1], dz = e[2] - o[2], L = Math.hypot(dx, dy, dz); if (L < 1e-6) return out;
    let best = -1, bt = 2;
    for (let i = 0; i < this.n; i++) { const q = this.q[i], rr = Math.max(q.K.r, 0.07), mx = q.x - o[0], my = q.y - o[1], mz = q.z - o[2], t = (mx * dx + my * dy + mz * dz) / (L * L); if (t < 0 || t > 1 || t >= bt) continue;
      const cx = mx - dx * t, cy = my - dy * t, cz = mz - dz * t; if (cx * cx + cy * cy + cz * cz <= rr * rr) { best = i; bt = t; } }
    if (best < 0) return out; const q = this.q[best], k = mom * (q.K.kg < 1 ? 0.5 : 0.8) / L;   // (a round goes through a can or a tyre: it leaves most of its push in a heavy thing, half in a light one)
    const ev = this.push(best, dx * k, Math.abs(dy * k) + mom * 0.15, dz * k); if (ev) out.push(ev); return out;
  }
  // a blast: everything within its radius is thrown away from it, by its face (r squared) over its weight; cover between is not asked (they are loose things on the floor)
  blast(x, y, z, radius, J = 60) {
    const out = this.out; out.length = 0;
    for (let i = 0; i < this.n; i++) { const q = this.q[i], dx = q.x - x, dy = q.y + 0.15 - y, dz = q.z - z, dd = Math.hypot(dx, dy, dz); if (dd > radius) continue;
      const m = q.K.kg, dv = Math.min(11, J * (1 - dd / radius) * Math.max(0.012, q.K.r * q.K.r / m) * 15 / Math.max(0.4, dd)), il = 1 / Math.max(0.3, dd), up = Math.max(0.45, dy * il), nn = dv * m / Math.hypot(dx * il, up, dz * il);
      const ev = this.push(i, dx * il * nn, up * nn, dz * il * nn); if (ev) out.push(ev); }
    return out;
  }
  // players walking or running into a thing knock it along (the player is not slowed: they are light)
  bump(players) {
    const out = this.out; out.length = 0; if (!this.n) return out;
    for (const p of players.values ? players.values() : players) { if (!p || p.alive === false) continue; const sp = Math.hypot(p.vx || 0, p.vz || 0); if (sp < 1.2) continue;
      for (let i = 0; i < this.n; i++) { const q = this.q[i], dx = q.x - p.x, dz = q.z - p.z, rr = 0.34 + q.K.r; if (dx * dx + dz * dz > rr * rr || q.y - q.r > p.y + 1.1 || q.y + q.K.r < p.y - 0.05) continue;
        const along = (q.vx * p.vx + q.vz * p.vz) / (sp * sp); if (along > 0.75 || (!q.rest && q.t < 0.2)) continue;   // already going his way as fast as he is, or only just kicked
        const dl = Math.hypot(dx, dz) || 1, m = q.K.kg, k = Math.min(1.25, 26 / (m + 8)), want = sp * k, ev = this.push(i, ((p.vx / sp) * 0.7 + (dx / dl) * 0.3) * want * m - q.vx * m, (m < 1 ? 1.2 : 0.5) * m, ((p.vz / sp) * 0.7 + (dz / dl) * 0.3) * want * m - q.vz * m); if (ev) out.push(ev); } }
    return out;
  }
  // fixed 1/60 s steps (the same on every machine); on the host, a thing that came to rest is told to everyone
  step(dt, host = true) {
    const out = this.out; out.length = 0; if (!this.awake) { this.acc = 0; return out; }
    this.acc = Math.min(this.acc + dt, MOV_STEP * 8);
    while (this.acc >= MOV_STEP) { this.acc -= MOV_STEP;
      for (let i = 0; i < this.n; i++) { const q = this.q[i]; if (q.rest) continue; q.t += MOV_STEP;
        MOVD.bounce = q.K.bounce; MOVD.drag = q.K.drag; stepOne(this.W, q); { const sp = Math.hypot(q.vx, q.vz); if (q.K.roll > 0) { if (sp > 0.3) q.yaw = Math.atan2(q.vx, q.vz) + Math.PI / 2; q.rolled += sp * MOV_STEP * q.K.roll / q.K.rest; } else q.yaw += q.spin * MOV_STEP; }   // a can or a bottle turns across the way it goes and rolls; the rest slide and turn if (q.y <= this.W.topAt(q.x, q.z) + q.r + 0.01) q.spin *= 0.94;
        if (!q.rest && q.t > 12) { q.vx = q.vy = q.vz = 0; q.rest = true; }   // (never for ever)
        if (q.rest) { this.awake--; q.spin = 0; if (host) { const e = [i, 2, Q(q.x), QY(q.y), Q(q.z), Q(q.yaw)]; this._snap(q, e); out.push(e); } } }   // (a client's copy that stopped waits where it is for the host's word, which puts it exactly right)
    }
    return out;
  }
  // a client: the host's word on one thing (started from here at this speed / came to rest here)
  apply(e) {
    if (!Array.isArray(e) || !Number.isInteger(e[0]) || e[0] < 0 || e[0] >= this.n || (e[1] !== 1 && e[1] !== 2) || e.length < (e[1] === 1 ? 10 : 6)) return null;
    for (let k = 2; k < e.length; k++) if (!Number.isFinite(e[k]) || Math.abs(e[k]) > 1e6) return null;
    const q = this.q[e[0]], was = q.rest; this._snap(q, e); q.moved = true;
    if (e[1] === 1) { if (was) this.awake++; q.rest = false; q.t = 0; q.hit++; } else { if (!was) this.awake--; q.rest = true; }
    return q;
  }
  // for a late joiner: every thing that is not where the map put it, as rest events (one still moving is sent where it is now, and its rest event follows)
  snapshot() { const s = []; for (let i = 0; i < this.n; i++) { const q = this.q[i]; if (q.moved) s.push([i, 2, Q(q.x), QY(q.y), Q(q.z), Q(q.yaw)]); } return s; }
  restore(s) { this.reset(); if (Array.isArray(s)) for (const e of s) if (Array.isArray(e) && e[1] === 2) this.apply(e); }
  // what a test compares: where everything is, to the centimetre
  hash() { let h = 0; for (const q of this.q) h = (Math.imul(h, 31) + Q(q.x) + Q(q.y) * 7 + Q(q.z) * 13 + (q.rest ? 1 : 0)) | 0; return h; }
}
// one step of one thing: debrisStep with this thing's own bounce and grip (the shared constants are set for it and put back)
const MOVD = { bounce: 0.3, drag: 5 };
function stepOne(W, q) { const b = DEBRIS.bounce, d = DEBRIS.drag; DEBRIS.bounce = MOVD.bounce; DEBRIS.drag = MOVD.drag; try { debrisStep(W, q, MOV_STEP); } finally { DEBRIS.bounce = b; DEBRIS.drag = d; } }

// ---- drawing (each machine's own): one small mesh per thing, shared geometry and material per kind, moved in place ----
const COL = { tyre: 0x17181a, drum: 0x3d5a6e, box: 0x9a7b4f, chair: 0x6e5236, can: 0xb9bcc0, bottle: 0x3f6b3a };
function geoOf(kind) {
  if (kind === 'tyre') { const g = new THREE.TorusGeometry(0.21, 0.1, 8, 18); g.rotateX(Math.PI / 2); return g; }
  if (kind === 'drum') return new THREE.CylinderGeometry(0.29, 0.29, 0.88, 16);
  if (kind === 'box') return new THREE.BoxGeometry(0.42, 0.4, 0.42);
  if (kind === 'can') { const g = new THREE.CylinderGeometry(0.033, 0.033, 0.12, 10); g.rotateZ(Math.PI / 2); return g; }
  if (kind === 'bottle') { const g = new THREE.CylinderGeometry(0.018, 0.04, 0.26, 10); g.rotateZ(Math.PI / 2); return g; }
  // a chair: seat, back and four legs in one geometry
  const parts = [[0.42, 0.04, 0.42, 0, 0.02, 0], [0.42, 0.44, 0.04, 0, 0.26, -0.19], [0.04, 0.44, 0.04, -0.18, -0.22, -0.18], [0.04, 0.44, 0.04, 0.18, -0.22, -0.18], [0.04, 0.44, 0.04, -0.18, -0.22, 0.18], [0.04, 0.44, 0.04, 0.18, -0.22, 0.18]];
  const pos = [], nor = [], idx = []; for (const [w, h, d, x, y, z] of parts) { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); const o = pos.length / 3; pos.push(...b.attributes.position.array); nor.push(...b.attributes.normal.array); for (const k of b.index.array) idx.push(k + o); b.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
const _ax = new THREE.Vector3(), _qr = new THREE.Quaternion(), _qy = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
// the game's own scanned models where it has one (glb.js model(): an empty group at once, filled when the file comes):
// [model id, how tall it stands here (m), laid on its side]. Until it is there, and for the kinds with no model, the
// plain shape above is drawn.
const REAL = { tyre: ['tyre', 0.62, true], drum: ['barrel2', 0.88, false], box: ['crate', 0.4, false] };
const _bx = new THREE.Box3(), _bs = new THREE.Vector3(), _bc = new THREE.Vector3();
function fitReal(g, kind) { const [, tall, flat] = REAL[kind]; g.scale.setScalar(1); g.rotation.set(0, 0, 0); g.position.set(0, 0, 0); g.updateMatrixWorld(true); _bx.setFromObject(g); _bx.getSize(_bs); if (!(_bs.y > 1e-4)) return false;
  const lay = flat && _bs.y > Math.min(_bs.x, _bs.z) * 1.5, s = tall / (flat ? Math.max(_bs.x, _bs.y, _bs.z) : _bs.y); _bx.getCenter(_bc); if (lay) g.rotation.x = Math.PI / 2; g.scale.setScalar(s); g.position.set(-_bc.x * s, lay ? _bc.z * s : -_bc.y * s, lay ? -_bc.y * s : -_bc.z * s); return true; }
export function createMovablesFx({ scene, audio = null, cam = null, parts = null, model = null } = {}) {
  const root = new THREE.Group(); root.name = 'movables'; if (scene) scene.add(root); const geos = {}, mats = {}; let M = null, meshes = [], pend = 0;
  const mat = (k) => mats[k] || (mats[k] = new THREE.MeshStandardMaterial({ color: COL[k], roughness: k === 'can' || k === 'drum' ? 0.45 : k === 'bottle' ? 0.25 : 0.85, metalness: k === 'can' || k === 'drum' ? 0.7 : 0 }));
  const place = (i) => { const q = M.q[i], m = meshes[i]; m.position.set(q.x, q.y, q.z); _qy.setFromAxisAngle(UP, q.yaw); if (q.K.roll > 0 && q.rolled) m.quaternion.copy(_qy).multiply(_qr.setFromAxisAngle(_ax.set(1, 0, 0), q.rolled)); else m.quaternion.copy(_qy); };
  return { root,
    setWorld(mov) { for (const m of meshes) root.remove(m); meshes = []; pend = 0; M = mov; if (!M) return; for (const p of M.list) { const m = new THREE.Group(), plain = new THREE.Mesh(geos[p.kind] || (geos[p.kind] = geoOf(p.kind)), mat(p.kind)); plain.castShadow = true; plain.receiveShadow = true; m.add(plain); m.userData.plain = plain; if (model && REAL[p.kind]) { const g = model(REAL[p.kind][0], { hq: false }); g.visible = false; m.add(g); m.userData.real = g; m.userData.kind = p.kind; pend++; } meshes.push(m); root.add(m); place(p.i); } },
    sync() { if (M) for (let i = 0; i < M.n; i++) place(i); },
    // a thing was hit or came down: a knock by what it is made of (once per event; the rolling itself is silent)
    play(e) { if (!M || !e) return; const q = M.q[e[0]]; if (!q) return; place(e[0]); if (e[1] === 1 && audio && audio.at) audio.at(q.K.mat === 'metal' ? 'impact_metal' : q.K.mat === 'glass' ? 'impact_glass' : 'impact_wood', q.x, q.y, q.z, cam, 26, { vol: Math.min(1, 0.35 + q.K.kg / 20) });
      if (e[1] === 1 && parts && parts.emit && q.K.kg >= 4) parts.emit(q.x, q.y - q.r + 0.05, q.z, { n: 5, colors: [0x8a8278, 0x6e675e], speed: 1.2, up: 0.6, size: 0.035, life: 0.5, g: 1 }); },
    tick() { if (M && M.awake) for (let i = 0; i < M.n; i++) if (!M.q[i].rest) place(i);
      if (pend) for (const m of meshes) { const g = m.userData.real; if (g && !g.visible && g.userData.ready) { pend--; if (g.children.length && fitReal(g, m.userData.kind)) { g.visible = true; m.userData.plain.visible = false; } else m.userData.real = null; } } },   // (a model that arrived takes the plain shape's place; one that did not come leaves it)
    count() { return meshes.length; },
    dispose() { for (const m of meshes) root.remove(m); meshes = []; for (const g of Object.values(geos)) g.dispose(); for (const m of Object.values(mats)) m.dispose(); if (root.parent) root.parent.remove(root); } };
}
