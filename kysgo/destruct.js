// Destruction: glass that cracks and then falls, props that break, wooden cover that is shot to pieces.
//
// Who decides: the HOST. Its Match owns one Destruct (sim.js); a shot's path, a blast or a body going through a pane
// is tested there, and when a thing changes state (0 intact, 1 damaged, 2 broken) ONE small event goes out:
// [index, state, x, y, z, dx, dz] (where it was hit and which way the round was going). Every machine, the host's too,
// then plays the cosmetic side by itself (cracks, shards, planks, dust, sound: createDestructFx below); none of that is
// ever sent. Clients mirror the state and, for cover, the collision. Someone joining late gets the list of what is
// already damaged or broken (snapshot / restore). A new round puts everything back.
//
// What can break is found from the map alone, the same on every machine: the breakable props (maps.js B.prop: glass
// panes, a TV, a lamp, a barrel...) and the cover a map lists in B.breaks (wooden crates: cells of the height grid,
// which drop to the floor when the crate goes, so cover and sight lines really change). Nothing here needs a screen.
import * as THREE from '../sdk/three.module.min.js';

// hp: in the same units as weapon damage (a pane takes a pistol round and cracks, the next one drops it; a crate takes
// about eight rifle rounds or one frag next to it); mat: what flies off it (fx2.js SURFACE); stages: it shows damage
// (state 1) before it breaks; props break on the first hit, as they always did
export const BREAKS = { glass: { hp: 40, mat: 'glass', stages: true }, crate: { hp: 240, mat: 'wood', stages: true },
  tv: { hp: 1, mat: 'glass' }, lamp: { hp: 1, mat: 'glass' }, discoball: { hp: 1, mat: 'glass' }, duck: { hp: 1, mat: 'cloth' }, speaker: { hp: 1, mat: 'wood' }, stool: { hp: 1, mat: 'metal' }, barrel: { hp: 1, mat: 'metal' } };
const BALL = { tv: [1.25, 0.55], lamp: [3.85, 0.3], duck: [0.3, 0.35], speaker: [0.8, 0.5], stool: [0.4, 0.4], discoball: [3.3, 0.5], barrel: [0.6, 0.5] };   // [height of its middle, radius], as models.js builds them
const r2 = (v) => Math.round(v * 100) / 100;

// every breakable thing on a map, in a fixed order (made once per world and kept on it: cover remembers its heights)
export function listBreakables(W) {
  if (W.breakList) return W.breakList;
  const B = W.B, out = []; let n = 0;
  for (const p of B.props || []) {
    const gy = W.H(Math.floor(p.x), Math.floor(p.z));
    if (p.type === 'glass') { const w = p.w || 2, h = p.h || 1.6; out.push({ i: out.length, kind: 'glass', prop: n++, x: p.x, y: gy + (p.base || 1.0) + h / 2, z: p.z, rot: p.rot || 0, w, h, r: Math.hypot(w, h) / 2 }); }
    else if (BALL[p.type]) out.push({ i: out.length, kind: p.type, prop: n++, x: p.x, y: gy + BALL[p.type][0], z: p.z, r: BALL[p.type][1] });
  }
  for (const [x0, z0, x1, z1] of B.breaks || []) {   // a box of grid cells: its top from the grid, its foot the lowest ground beside it
    const cells = [], tops = []; let top = -1e9, base = 1e9;
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { const i = W.idx(x, z); if (i < 0) continue; cells.push(i); tops.push(W.h[i]); top = Math.max(top, W.h[i]); }
    for (let z = z0 - 1; z <= z1; z++) for (let x = x0 - 1; x <= x1; x++) { if (x >= x0 && x < x1 && z >= z0 && z < z1) continue; const i = W.idx(x, z); if (i >= 0 && W.h[i] < base) base = W.h[i]; }
    if (!cells.length || top - base < 0.2) continue;
    out.push({ i: out.length, kind: 'crate', x: (x0 + x1) / 2, y: (base + top) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, top - base, z1 - z0) / 2, box: [x0, base, z0, x1, top, z1], cells, tops: Float32Array.from(tops), base });
  }
  return (W.breakList = out);
}

export class Destruct {
  constructor(W) { this.W = W; this.list = listBreakables(W); this.hp = new Float32Array(this.list.length); this.state = new Uint8Array(this.list.length); this.out = []; this.panes = this.list.filter((b) => b.kind === 'glass'); this.reset(); }
  // everything whole again (a new round); cover stands in the grid again
  reset() { for (const b of this.list) { this.hp[b.i] = BREAKS[b.kind].hp; this.state[b.i] = 0; this._solid(b, true); } }
  _solid(b, on) { if (!b.cells) return; const h = this.W.h; for (let k = 0; k < b.cells.length; k++) h[b.cells[k]] = on ? b.tops[k] : b.base; }
  // where the segment o -> e (arrays) meets a thing, as 0..1 along it; -1 when it misses
  _meet(b, o, e) {
    const dx = e[0] - o[0], dy = e[1] - o[1], dz = e[2] - o[2];
    if (b.kind === 'glass') {   // the pane's plane, then inside its rectangle
      const s = Math.sin(b.rot), c = Math.cos(b.rot), ox = o[0] - b.x, oz = o[2] - b.z, l0 = ox * s + oz * c, ld = dx * s + dz * c; if (Math.abs(ld) < 1e-7) return -1;
      const t = -l0 / ld; if (t < 0 || t > 1) return -1;
      return Math.abs((ox + dx * t) * c - (oz + dz * t) * s) <= b.w / 2 && Math.abs(o[1] + dy * t - b.y) <= b.h / 2 ? t : -1;
    }
    if (b.box) {   // slabs, a hand wider than the box (a round that stopped ON its face counts)
      let t0 = 0, t1 = 1; const P = 0.06, bx = b.box;
      for (let a = 0; a < 3; a++) { const d = a === 0 ? dx : a === 1 ? dy : dz, lo = bx[a] - P - o[a], hi = bx[a + 3] + P - o[a];
        if (Math.abs(d) < 1e-9) { if (lo > 0 || hi < 0) return -1; continue; }
        const ta = lo / d, tb = hi / d; t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb)); if (t0 > t1) return -1; }
      return t0;
    }
    const L2 = dx * dx + dy * dy + dz * dz || 1, u = Math.max(0, Math.min(1, ((b.x - o[0]) * dx + (b.y - o[1]) * dy + (b.z - o[2]) * dz) / L2));
    const px = o[0] + dx * u - b.x, py = o[1] + dy * u - b.y, pz = o[2] + dz * u - b.z; return px * px + py * py + pz * pz < b.r * b.r ? u : -1;
  }
  _hurt(b, dmg, x, y, z, dx, dz) {
    const K = BREAKS[b.kind]; this.hp[b.i] -= dmg;
    const s = this.hp[b.i] <= 0 ? 2 : K.stages && (b.kind === 'glass' || this.hp[b.i] <= K.hp / 2) ? 1 : 0;
    if (s <= this.state[b.i]) return;
    const L = Math.hypot(dx, dz) || 1, ev = [b.i, s, r2(x), r2(y), r2(z), r2(dx / L), r2(dz / L)]; this.apply(ev); this.out.push(ev);
  }
  // HOST. A shot from o to e (arrays) doing dmg: everything on its path takes it. Returns the events to send (a list
  // that is reused: read it before the next call)
  shot(o, e, dmg) {
    this.out.length = 0; if (!o || !e) return this.out;
    for (const b of this.list) { if (this.state[b.i] > 1) continue; const t = this._meet(b, o, e); if (t < 0) continue;
      this._hurt(b, Math.max(20, dmg), o[0] + (e[0] - o[0]) * t, o[1] + (e[1] - o[1]) * t, o[2] + (e[2] - o[2]) * t, e[0] - o[0], e[2] - o[2]); }
    return this.out;
  }
  // HOST. A blast: full force next to it, nothing at its edge
  blast(x, y, z, r, power = 420) {
    this.out.length = 0;
    for (const b of this.list) { if (this.state[b.i] > 1) continue;
      const bx = b.box, px = bx ? Math.max(bx[0], Math.min(bx[3], x)) : b.x, py = bx ? Math.max(bx[1], Math.min(bx[4], y)) : b.y, pz = bx ? Math.max(bx[2], Math.min(bx[5], z)) : b.z, d = Math.hypot(px - x, py - y, pz - z);
      if (d < r) this._hurt(b, power * (1 - d / r) ** 2 + (b.kind === 'glass' ? 40 : 0), px, py, pz, b.x - x || 1e-3, b.z - z);   // (glass anywhere inside the blast goes)
    }
    return this.out;
  }
  // HOST. A body through a pane takes it out (the pane never blocked anyone: it is not in the collision grid).
  // players: the match's Map (or any list) of players
  touch(players) {
    this.out.length = 0; if (!this.panes.length) return this.out;
    for (const p of (players.values ? players.values() : players)) { if (!p.alive) continue;
      for (const b of this.panes) { if (this.state[b.i] > 1) continue; const ox = p.x - b.x, oz = p.z - b.z; if (Math.abs(ox) + Math.abs(oz) > b.w + 1) continue;
        const s = Math.sin(b.rot), c = Math.cos(b.rot), lz = ox * s + oz * c, lx = ox * c - oz * s;
        if (Math.abs(lz) < 0.3 && Math.abs(lx) < b.w / 2 + 0.15 && p.y < b.y + b.h / 2 && p.y + 1.7 > b.y - b.h / 2) this._hurt(b, 999, p.x, Math.max(b.y - b.h / 2, Math.min(b.y + b.h / 2, p.y + 1)), p.z, lz > 0 ? -s : s, lz > 0 ? -c : c); } }
    return this.out;
  }
  // EVERYONE. Take an event: the state, and for cover the collision. Returns the thing when something changed
  apply(ev) {
    const b = Array.isArray(ev) ? this.list[ev[0] | 0] : null, s = b ? ev[1] | 0 : 0; if (!b || s < 1 || s > 2 || s <= this.state[b.i]) return null;
    this.state[b.i] = s; if (s === 2) { this.hp[b.i] = 0; this._solid(b, false); } return b;
  }
  // for someone joining: [index, state, index, state, ...] of everything not whole
  snapshot() { const a = []; for (const b of this.list) if (this.state[b.i]) a.push(b.i, this.state[b.i]); return a; }
  restore(a) { this.reset(); if (Array.isArray(a)) for (let k = 0; k + 1 < a.length && k < 4000; k += 2) this.apply([a[k], a[k + 1]]); }
}

// ---- rigid debris: one step of one piece on the height grid (shared by the game and the tests) ----
// q: { x, y, z, vx, vy, vz, r (how far its middle rests above the floor), rest }. Gravity; the floor under it, a ramp as
// its slope (the piece slides down it and is slowed going up, so its energy never grows); walls; ceilings; a bounce
// that always loses speed; friction on the ground; sleep once it lies still. A step never moves a piece more than
// 0.25 m: a fast piece or a slow frame is cut into as many steps as it takes, so nothing goes through a wall.
export const DEBRIS = { g: 9.81, bounce: 0.3, keep: 0.6, drag: 5, wall: 0.3, sleep: 0.25 };
// is the ground at (x, z) something a piece at height foot runs INTO? A ramp's slope is not (up to 1.5 in 1); anything
// else more than a finger higher is: a kerb, a step, a crate, a wall
function blocked(W, x, z, foot, run, v2) {
  const rise = W.topAt(x, z) - foot; if (rise <= 0) return false;
  if (rise > v2 / (2 * DEBRIS.g)) return true;   // it has not the speed to climb that much: its energy can only go down
  if (rise <= 0.03) return false;
  const B = W.B, i = B && B.rid && W.idx ? W.idx(Math.floor(x), Math.floor(z)) : -1;
  return !(i >= 0 && B.rid[i] >= 0 && rise <= 0.05 + run * 1.5);
}
export function debrisStep(W, q, dt) {
  if (q.rest) return;
  const n = Math.min(12, Math.max(1, Math.ceil(Math.hypot(q.vx, q.vy, q.vz) * dt / 0.25))), h = dt / n, D = DEBRIS;
  for (let k = 0; k < n; k++) {
    // speed first, then position (each step can only lose energy that way): gravity; lying on the ground, the part of
    // it that pushes into the ground is taken by the ground (what is left runs down a slope), and the ground drags
    const on = q.y <= W.topAt(q.x, q.z) + q.r + 1e-4;
    q.vy -= D.g * h;
    if (on) {
      const sl = slopeAt(W, q.x, q.z), vn = q.vx * sl[0] + q.vy * sl[1] + q.vz * sl[2];
      if (vn < 0) { q.vx -= vn * sl[0]; q.vy -= vn * sl[1]; q.vz -= vn * sl[2]; }
      const sp = Math.hypot(q.vx, q.vy, q.vz), dr = D.drag * h;
      if (sp <= dr + D.sleep * 0.2 && sl[3] * D.g < D.drag) { q.vx = q.vy = q.vz = 0; q.rest = true; return; }   // slow, and the slope cannot move it: asleep
      const f = sp > dr ? (sp - dr) / sp : 0; q.vx *= f; q.vy *= f; q.vz *= f;
    }
    const nx = q.x + q.vx * h, nz = q.z + q.vz * h, foot = q.y - q.r, v2 = q.vx * q.vx + q.vy * q.vy + q.vz * q.vz;
    if (blocked(W, nx, q.z, foot, Math.abs(nx - q.x), v2)) q.vx *= -D.wall; else q.x = nx;
    if (blocked(W, q.x, nz, foot, Math.abs(nz - q.z), v2)) q.vz *= -D.wall; else q.z = nz;
    q.y += q.vy * h;
    if (q.vy > 0 && W.roofAt) { const rf = W.roofAt(q.x, q.z); if (rf > foot + 0.5 && q.y + q.r > rf && q.y - q.vy * h + q.r <= rf) { q.y = rf - q.r; q.vy *= -D.wall; } }   // a ceiling
    const fl = W.topAt(q.x, q.z) + q.r;
    if (q.y >= fl) continue;
    // it met the ground: a hard landing bounces (always losing speed), a soft one or a slide just stays on it; the height
    // it is put back up by is paid for out of its speed
    const up = fl - q.y, sl = slopeAt(W, q.x, q.z), vn = q.vx * sl[0] + q.vy * sl[1] + q.vz * sl[2]; q.y = fl;
    if (vn < 0) { const hard = !on && -vn > 1.2, out = hard ? -vn * D.bounce : 0, kp = hard ? D.keep : 1;
      q.vx = (q.vx - vn * sl[0]) * kp + sl[0] * out; q.vy = (q.vy - vn * sl[1]) * kp + sl[1] * out; q.vz = (q.vz - vn * sl[2]) * kp + sl[2] * out; }
    const w2 = q.vx * q.vx + q.vy * q.vy + q.vz * q.vz; if (up > 1e-9 && w2 > 0) { const f = w2 > 2 * D.g * up ? Math.sqrt(1 - 2 * D.g * up / w2) : 0; q.vx *= f; q.vy *= f; q.vz *= f; }
  }
}
// the ground's unit normal at a point and how steep it is (the sine of its angle), into one reused array. Level floors:
// straight up; a wall or a ledge within a hand of the point is not a slope
const _sl = [0, 1, 0, 0];
function slopeAt(W, x, z) {
  const e = 0.1; let gx = (W.topAt(x + e, z) - W.topAt(x - e, z)) / (2 * e), gz = (W.topAt(x, z + e) - W.topAt(x, z - e)) / (2 * e); if (Math.abs(gx) > 1.5) gx = 0; if (Math.abs(gz) > 1.5) gz = 0;
  const il = 1 / Math.hypot(gx, 1, gz); _sl[0] = -gx * il; _sl[1] = il; _sl[2] = -gz * il; _sl[3] = Math.hypot(gx, gz) * il; return _sl;
}

// ---- what you see and hear (every machine, never sent) ----------------------------------------------------------
// One instanced draw for every loose piece (glass shards, planks, bits of metal and plastic): a fixed pool of 192 unit
// boxes, each scaled into its shape and tinted, the oldest reused; each piece is a small rigid body (debrisStep) that
// falls, bounces, comes to rest lying flat and is taken away after its time. Cracks and splits go through fx2's mark
// atlas (the same single draw call as bullet holes). cfx, parts and audio are the game's own (any may be missing).
const SHAPE = {   // [length, thickness, width] ranges in metres, colours (sRGB), seconds it lies there
  glass: { sx: [0.05, 0.22], sy: [0.005, 0.008], sz: [0.04, 0.15], col: [0xb9d3de, 0x9dbccb, 0xdcecf2], life: [8, 12], r: 0.008 },
  wood: { sx: [0.22, 0.6], sy: [0.018, 0.03], sz: [0.06, 0.12], col: [0x8a5f33, 0xa67c48, 0x6b4726], life: [12, 18], r: 0.02 },
  metal: { sx: [0.05, 0.14], sy: [0.01, 0.03], sz: [0.04, 0.1], col: [0x3c4148, 0x5a626b, 0x25272b], life: [10, 14], r: 0.02 },
  cloth: { sx: [0.04, 0.09], sy: [0.02, 0.04], sz: [0.04, 0.08], col: [0xe8cf3c, 0xd9bd30], life: [6, 9], r: 0.02 },
};
const rnd = (a, b) => a + Math.random() * (b - a);
export function createDestructFx({ scene, cfx = null, parts = null, audio = null, cam = null, n: N = 192 } = {}) {
  let W = null, getD = null, meshes = [], live = 0, head = -1;
  const state = () => (getD ? getD() : null);   // the Destruct in force (the host's match's, or a client's own mirror: it can change under us when a match starts)
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), N); im.name = 'debris'; im.frustumCulled = false; im.visible = false; im.count = 0;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); const _c = new THREE.Color(), _o = new THREE.Object3D(), zero = new THREE.Matrix4().makeScale(0, 0, 0); im.setColorAt(0, _c.setScalar(1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < N; i++) im.setMatrixAt(i, zero); scene.add(im);
  const P = Array.from({ length: N }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0.02, rest: false, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, sx: 1, sy: 1, sz: 1, t: 0, life: 1, laid: false }));
  const dens = () => (cfx ? cfx.density : 1), lifeK = () => (cfx ? Math.max(0.1, cfx.decalLife / 30) : 1), lightAt = (x, y, z) => (cfx ? cfx.lightAt(x, y, z) : 1);
  const place = (i, q, k = 1) => { _o.position.set(q.x, q.y, q.z); _o.rotation.set(q.rx, q.ry, q.rz); _o.scale.set(q.sx * k, q.sy * k, q.sz * k); _o.updateMatrix(); im.setMatrixAt(i, _o.matrix); };
  function piece(kind, x, y, z, vx, vy, vz, lit) {
    const S = SHAPE[kind] || SHAPE.wood, i = head = (head + 1) % N, q = P[i], c = S.col[(Math.random() * S.col.length) | 0];
    if (!q.on) { q.on = true; live++; }
    q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz; q.r = S.r; q.rest = false; q.laid = false; q.t = 0; q.life = rnd(S.life[0], S.life[1]) * lifeK();
    q.sx = rnd(S.sx[0], S.sx[1]); q.sy = rnd(S.sy[0], S.sy[1]); q.sz = rnd(S.sz[0], S.sz[1]); q.rx = rnd(0, 6.28); q.ry = rnd(0, 6.28); q.rz = rnd(0, 6.28); q.wx = rnd(-9, 9); q.wy = rnd(-5, 5); q.wz = rnd(-9, 9);
    im.setColorAt(i, _c.set(c).multiplyScalar(lit)); place(i, q); if (i >= im.count) im.count = i + 1; im.visible = true; im.instanceColor.needsUpdate = true; im.instanceMatrix.needsUpdate = true;
  }
  const near = (x, z, d = 60) => !cam || (cam.position.x - x) ** 2 + (cam.position.z - z) ** 2 < d * d;
  const sound = (s, x, y, z, range, extra) => { if (audio) audio.at(s, x, y, z, cam, range, extra); };
  const key = (b) => 1000 + b.i, _n = new THREE.Vector3(), _p = new THREE.Vector3(), _d = new THREE.Vector3();
  // the merged world mesh has the crate's box in it: when it breaks the box's corners are pressed down to the floor (its
  // lid lies flat where it stood, its sides have no height left); a new round lifts them back
  const moved = new Map();
  function flatten(b) {
    if (!W || !W.chunks || moved.has(b.i)) return 0; const [x0, y0, z0, x1, y1, z1] = b.box, list = [], E = 0.06;   // (a hand wider and higher than the box: the frame rails the dressing lays along its edges go down with it)
    for (const ch of W.chunks) { const bb = ch.geometry.boundingBox; if (bb && (bb.max.x < x0 - E || bb.min.x > x1 + E || bb.max.z < z0 - E || bb.min.z > z1 + E)) continue;
      const pos = ch.geometry.attributes.position; let any = false;
      for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); if (y <= y0 + 0.03 || y > y1 + E) continue; const x = pos.getX(i), z = pos.getZ(i); if (x < x0 - E || x > x1 + E || z < z0 - E || z > z1 + E) continue; list.push(pos, i, y); pos.setY(i, y0 + 0.025); any = true; }
      if (any) pos.needsUpdate = true; }
    moved.set(b.i, list); return list.length / 3;
  }
  function unflatten(b) { const list = moved.get(b.i); if (!list) return; for (let k = 0; k < list.length; k += 3) { list[k].setY(list[k + 1], list[k + 2]); list[k].needsUpdate = true; } moved.delete(b.i); }
  // show a thing in a state; ev: the event (with it the moment is played: pieces, dust, sound; without, only the result: a late joiner)
  function show(b, s, ev = null) {
    const m = meshes[b.prop], K = BREAKS[b.kind], x = ev ? ev[2] : b.x, y = ev ? ev[3] : b.y, z = ev ? ev[4] : b.z, dx = ev ? ev[5] : 0, dz = ev ? ev[6] : 0, play = !!ev && near(b.x, b.z), k = dens();
    if (b.kind === 'glass') {
      const s0 = Math.sin(b.rot), c0 = Math.cos(b.rot), side = dx * s0 + dz * c0 > 0 ? -1 : 1; _n.set(s0 * side, 0, c0 * side);   // the pane's face on the shooter's side
      if (s === 1) {   // cracked: a starred hole where it was hit and long cracks over the pane; it still hangs
        if (cfx) { _p.set(x, y, z); cfx.mark(_p, _n, rnd(0.22, 0.3), 'glass', key(b), 1e6); _p.set(b.x, b.y, b.z); cfx.mark(_p, _n, Math.min(b.w, b.h) * 0.98, 'crack', key(b), 1e6, 0, Math.max(1, b.w / b.h)); }
        if (play) { if (parts) parts.emit(x + dx * 0.05, y, z + dz * 0.05, { n: 6, colors: ['#e6f6ff', '#a8c8d8'], speed: 1.6, up: 0.3, size: 0.014, life: 0.6, stretch: 0.25, dir: { x: dx * 0.6, y: 0, z: dz * 0.6 }, spread: 0.5 }); sound('impact', x, y, z, 40, 'glass'); }
      } else {   // down: the pane is gone, its glass falls where it hung, thrown a little the way the round went
        if (m && m.userData.pane) m.userData.pane.visible = false; if (cfx) cfx.unmark(key(b));
        if (play) { const cnt = Math.round(Math.max(12, Math.min(56, b.w * b.h * 11)) * k), lit = lightAt(b.x, b.y, b.z);
          for (let j = 0; j < cnt; j++) { const u = rnd(-0.5, 0.5) * b.w, v = rnd(-0.5, 0.5) * b.h, near2 = Math.max(0, 1 - Math.hypot(b.x + u * c0 - x, b.y + v - y, b.z - u * s0 - z) / 1.2);
            piece('glass', b.x + u * c0, b.y + v, b.z - u * s0, dx * rnd(0.3, 1.6) * (0.4 + near2 * 2) + rnd(-0.4, 0.4), rnd(-0.5, 0.8) + near2, dz * rnd(0.3, 1.6) * (0.4 + near2 * 2) + rnd(-0.4, 0.4), lit); }
          if (parts) parts.emit(x, y, z, { n: 14, colors: ['#e6f6ff', '#a8c8d8', '#ffffff'], speed: 2.4, up: 0.4, size: 0.02, life: 0.9, stretch: 0.25, dir: { x: dx, y: 0, z: dz }, spread: 0.6 });
          sound('glass', b.x, b.y, b.z, 55); }
      }
      return;
    }
    if (b.kind === 'crate') {
      if (s === 1) {   // damaged: split boards on its faces, splinters; still cover
        if (cfx) for (let j = 0; j < 4; j++) { const f = j % 2 ? 1 : -1, ax = j < 2; _n.set(ax ? f : 0, 0, ax ? 0 : f); _p.set(ax ? (f > 0 ? b.box[3] : b.box[0]) : rnd(b.box[0] + 0.3, b.box[3] - 0.3), rnd(b.base + 0.3, b.box[4] - 0.2), ax ? rnd(b.box[2] + 0.3, b.box[5] - 0.3) : (f > 0 ? b.box[5] : b.box[2])); cfx.mark(_p, _n, rnd(0.5, 0.75), 'wood', key(b), 1e6, rnd(-0.3, 0.3), 1.6); }
        if (play) { if (parts) parts.emit(x, y, z, { n: 12, colors: ['#d8b07a', '#8a5a2a', '#5a3a1a'], speed: 2.6, up: 0.9, size: 0.014, life: 0.8, stretch: 5 }); sound('crunch', x, y, z, 40); }
      } else {   // broken: the box is gone from the world, planks fly and lie about
        flatten(b); if (cfx) cfx.unmark(key(b));
        if (play) { const [x0, y0, z0, x1, y1, z1] = b.box, cnt = Math.round(Math.max(10, Math.min(34, (x1 - x0) * (z1 - z0) * (y1 - y0) * 6)) * k), lit = lightAt(b.x, y1 + 0.1, b.z);
          for (let j = 0; j < cnt; j++) piece('wood', rnd(x0 + 0.1, x1 - 0.1), rnd(y0 + 0.15, y1), rnd(z0 + 0.1, z1 - 0.1), dx * rnd(0.5, 3) + rnd(-1.6, 1.6), rnd(1, 3.6), dz * rnd(0.5, 3) + rnd(-1.6, 1.6), lit);
          if (parts) { parts.emit(b.x, b.y + 0.2, b.z, { n: 26, colors: ['#d8b07a', '#8a5a2a', '#5a3a1a'], speed: 3, up: 1.4, size: 0.016, life: 1.1, stretch: 5 }); if (parts.smoke) parts.smoke(b.x, b.y, b.z, { n: Math.max(1, Math.round(4 * k)), color: '#b9a488', size: 0.7, grow: 2, life: 1.6, rise: 0.3, alpha: 0.5 }); }
          sound('crunch', b.x, b.y, b.z, 60); sound('bounce', b.x, b.y, b.z, 45); }
      }
      return;
    }
    // a prop: gone (a barrel is knocked over and stays); bits of what it was made of
    if (s < 2) return; if (m) { if (b.kind === 'barrel') m.rotation.z = 0.25; else m.visible = false; }
    if (play) { const glassy = K.mat === 'glass', lit = lightAt(b.x, b.y, b.z), cnt = Math.round((b.kind === 'barrel' ? 3 : 9) * k);
      for (let j = 0; j < cnt; j++) piece(j % 3 === 0 && glassy ? 'metal' : K.mat, b.x + rnd(-0.2, 0.2), b.y + rnd(-0.15, 0.15), b.z + rnd(-0.2, 0.2), dx * rnd(0.3, 2) + rnd(-1.2, 1.2), rnd(0.5, 2.6), dz * rnd(0.3, 2) + rnd(-1.2, 1.2), lit);
      if (parts) parts.emit(b.x, b.y, b.z, { n: glassy ? 20 : 12, colors: glassy ? ['#dff2ff', '#a8c8d8', '#ffffff'] : ['#6a4a2a', '#3a3a3a', '#d8c8a0'], speed: 3, up: 1.5, size: glassy ? 0.03 : 0.045, life: 1.2, stretch: glassy ? 0.3 : 1 });
      sound(glassy ? 'glass' : 'bounce', b.x, b.y, b.z, 45); }
  }
  function whole(b) { const m = meshes[b.prop]; if (m) { m.visible = true; m.rotation.z = 0; if (m.userData.pane) m.userData.pane.visible = true; } if (b.box) unflatten(b); if (cfx) cfx.unmark(key(b)); }
  return {
    mesh: im,
    // w: the world; get: () => its Destruct; list: the prop meshes in the order game.js made them (W.breakables)
    setWorld(w, get, list = []) { if (w !== W) { moved.clear(); this.clear(); } W = w; getD = typeof get === 'function' ? get : () => get; meshes = list || []; this.sync(); },
    // an event from the host: play it. (The state itself is the Destruct's: apply(ev) there first.)
    play(ev) { const D = state(), b = D && Array.isArray(ev) ? D.list[ev[0] | 0] : null; if (b) show(b, ev[1] | 0, ev); return b; },
    // make what is drawn match the states, without playing anything (a late joiner; a new round)
    sync() { const D = state(); if (!D) return; for (const b of D.list) { whole(b); if (D.state[b.i]) show(b, D.state[b.i], null); } },
    tick(dt) {
      if (!live || !W) return; let any = false;
      for (let i = 0; i < im.count; i++) { const q = P[i]; if (!q.on) continue; q.t += dt;
        if (q.t >= q.life) { q.on = false; live--; im.setMatrixAt(i, zero); any = true; continue; }
        const fade = q.t > q.life - 1 ? q.life - q.t : 1;
        if (!q.rest) { debrisStep(W, q, Math.min(dt, 0.05)); q.rx += q.wx * dt; q.ry += q.wy * dt; q.rz += q.wz * dt; place(i, q, fade); any = true; }
        else if (!q.laid || fade < 1) { q.laid = true; q.rx = 0; q.rz = 0; place(i, q, fade); any = true; }   // at rest: lying flat on its broad side
      }
      if (any) im.instanceMatrix.needsUpdate = true; if (!live) { im.visible = false; im.count = 0; head = -1; }
    },
    clear() { for (let i = 0; i < N; i++) { if (P[i].on) im.setMatrixAt(i, zero); P[i].on = false; } live = 0; head = -1; im.count = 0; im.visible = false; im.instanceMatrix.needsUpdate = true; },
    get pieces() { return live; }, cap: N, flattened: () => moved.size,
  };
}
