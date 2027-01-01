// Rooms that read as rooms: the original maps' interiors were bare 1 m grid walls under a slab, every doorway a slot up to
// the ceiling. A map that sets B.interior gets, inside its roofed rooms: skirting boards, a painted dado with its rail or a
// plain chair rail, a cornice under the ceiling, a wall above each doorway with a casing round it, sockets and a switch by
// the door, windows in the walls that face out (lit from inside at night, sky-bright from inside by day), radiators under
// them, notice boards, and a few things a room of that kind keeps against its walls (B.interior.kit). Looks only: players,
// bullets and bots use the grid, so everything sits within a hand's width of a wall, below knee height or above 2.3 m
// (a door's head), and nothing stands where it could read as cover. Seeded from the grid, so every client sees the same.
// Called from dress.js (dressWorld) with its helpers; the ten copied maps and the club never set B.interior.
import * as THREE from '../sdk/three.module.min.js';

const hash = (a, b, c = 0) => { let h = (a * 374761393 + b * 668265263 + c * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const INWALL = new Set(['plaster', 'brick', 'concrete', 'yellow', 'green', 'sandwall', 'wood', 'darkwood', 'metal', 'rock']);
const PAINT = new Set(['plaster', 'brick', 'concrete', 'yellow', 'green', 'sandwall']);   // walls that take skirting, rails and a cornice (plank and sheet-iron walls get their own trims)
export const DOOR_HEAD = 2.3;   // a doorway's head above its floor: nothing here comes lower over an opening

export function dressInterior({ B, hr, flag, faces, matName, add, ts, box, cyl, at, yawOf, indoor, HR, idx, roofG, detail, log = null }) {
  const cfg = B.interior, { w, d } = B, _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
  const put = (m, g, x, y, z, ry = 0, rx = 0, rz = 0) => { const uv = g.attributes.uv, k = ts(m); if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k); _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(1, 1, 1)); g.applyMatrix4(_m); add(m, g); if (log) log(m, g); };
  const fb = (f, m, s, off, y, sx, sy, sz) => { const [x, z] = at(f, s, off + sz / 2); box(m, x, y, z, sx, sy, sz, yawOf(f)); if (log) log(m, null, x, y, z, sx, sy, sz, f); };   // a box flat on the wall: s along it, off out from it to its back
  const roofAt = (x, z) => { const i = idx(Math.floor(x), Math.floor(z)); return i < 0 ? -99 : roofG[i]; };
  const front = (f, s, off = 0.5) => at(f, s, off);
  const open = (x, z) => { const i = idx(x, z); return i >= 0 && flag[i] === 2; };
  const skip = (x, z) => (B.interiorSkip || []).some((r) => x >= r[0] && x < r[2] && z >= r[1] && z < r[3]);   // a place the map keeps as it is (the arena's hidden hole and its hut)
  const dark = !!cfg.night, kit = cfg.kit || 'base', skirtM = cfg.skirt || 'darkwood', railM = cfg.rail || 'trim', corM = cfg.cornice || 'trim';
  const winOut = dark && (B.indoor || 0) >= 0.2 ? 'glasswarm' : 'glassdark', winIn = dark ? 'glassdark' : 'glasssky';
  // ---- every wall face inside a room ----
  for (const f of faces) {
    const M = matName(f.m), len = f.s1 - f.s0, hgt = f.top - f.bot;
    if (!INWALL.has(M) || hgt < 2.0 || len < 0.9 || !indoor(f)) continue;
    const [cx0, cz0] = front(f, (f.s0 + f.s1) / 2), ceil = Math.min(f.top, roofAt(cx0, cz0)), paint = PAINT.has(M), seed = f.a * 733 + f.s0 * 71 + (f.dirx + 2) * 17 + (f.dirz + 2) * 5;
    if (ceil - f.bot < 2.0 || skip(cx0, cz0) || !open(Math.floor(cx0), Math.floor(cz0))) continue;   // (a wall rising behind a counter is not a room's wall: its foot is the worktop)
    const mid = (f.s0 + f.s1) / 2;
    // skirting (a plank wall gets a darker kick board, sheet iron a steel channel), and the cornice where wall meets ceiling
    fb(f, paint ? skirtM : M === 'metal' ? 'metal' : 'darkwood', mid, 0, f.bot + 0.065, len, 0.13, 0.022);
    if (paint) fb(f, corM, mid, 0, ceil - 0.05, len, 0.1, 0.045);
    else if (M === 'metal' || M === 'wood' || M === 'darkwood') fb(f, M === 'metal' ? 'metal' : 'darkwood', mid, 0, ceil - 0.06, len, 0.12, 0.05);   // a top plate
    // a painted dado below a rail (the hospital's green), or a plain chair rail
    if (paint && cfg.dado) { fb(f, cfg.dado, mid, 0, f.bot + 0.13 + 0.46, len, 0.92, 0.008); fb(f, railM, mid, 0.008, f.bot + 1.07, len, 0.05, 0.026); }
    else if (paint && cfg.chairRail) fb(f, railM, mid, 0, f.bot + 0.92, len, 0.05, 0.024);
    // sheet-iron walls: a post at every panel joint (1.2 m), so the wall reads as built, not extruded
    if (M === 'metal') for (let s = Math.ceil(f.s0 / 1.2) * 1.2 + 0.6; s < f.s1 - 0.3; s += 1.2) fb(f, 'metal', s, 0, (f.bot + ceil) / 2, 0.07, ceil - f.bot, 0.035);
    if (M === 'wood' || M === 'darkwood') for (let s = Math.ceil(f.s0 / 1.5) * 1.5; s < f.s1 - 0.2; s += 1.5) if (s > f.s0 + 0.2) fb(f, 'darkwood', s, 0, (f.bot + ceil) / 2, 0.09, ceil - f.bot, 0.04);   // studs
    // sockets along the skirting, a switch where the wall ends at a doorway
    if (cfg.sockets !== false && len >= 2.5) for (let s = f.s0 + 1.2 + hash(seed, 1) * 1.5; s < f.s1 - 0.8; s += 3.8 + hash(seed, Math.floor(s), 2) * 2) {
      fb(f, 'trim', s, 0, f.bot + 0.32, 0.08, 0.12, 0.014); fb(f, 'glassdark', s, 0.014, f.bot + 0.32, 0.03, 0.05, 0.004); }
    for (const [se, dir] of [[f.s0, -1], [f.s1, 1]]) {   // the cell past this end of the wall, on the wall's own line, is a doorway when it is open
      const lx = f.dirx ? f.a : Math.floor(se + (dir > 0 ? 0.5 : -0.5)), lz = f.dirx ? Math.floor(se + (dir > 0 ? 0.5 : -0.5)) : f.a;
      if (!open(lx, lz)) continue;
      fb(f, 'trim', se - dir * 0.04, 0, f.bot + DOOR_HEAD / 2 + 0.03, 0.08, DOOR_HEAD + 0.06, 0.03);   // the casing's jamb on this side
      if (cfg.switches !== false && len >= 1.2) { fb(f, 'trim', se - dir * 0.3, 0, f.bot + 1.25, 0.08, 0.12, 0.012); fb(f, 'glassdark', se - dir * 0.3, 0.012, f.bot + 1.27, 0.025, 0.04, 0.004); }
    }
    // a board on a long bare wall: notices (hospital, base), a picture (home)
    if (detail >= 1 && len >= 3.4 && hash(seed, 3) < (cfg.boards ?? 0.45)) {
      const s = f.s0 + 1.2 + hash(seed, 4) * (len - 2.4), y = f.bot + 1.55, bw = kit === 'home' ? 0.7 + hash(seed, 5) * 0.4 : 1.1, bh = kit === 'home' ? 0.5 + hash(seed, 6) * 0.3 : 0.75;
      if (kit === 'home') {   // a framed landscape on a pale mount: sky, a far hill, a field, a low sun (our own painting, a different sky every time)
        fb(f, 'darkwood', s, 0, y, bw + 0.1, bh + 0.1, 0.03); fb(f, 'trim', s, 0.03, y, bw - 0.02, bh - 0.02, 0.004);
        const iw = bw - 0.16, ih = bh - 0.16, hz = y - ih * (0.05 + hash(seed, 11) * 0.2), sky = ['cblue', 'corange', 'sill'][Math.floor(hash(seed, 7) * 3)];
        fb(f, sky, s, 0.034, (y + ih / 2 + hz) / 2, iw, y + ih / 2 - hz, 0.003); fb(f, hash(seed, 12) < 0.5 ? 'cgreen' : 'green', s, 0.034, (hz + y - ih / 2) / 2, iw, hz - y + ih / 2, 0.003);
        fb(f, 'darkwood', s - iw * 0.15, 0.037, hz + 0.03, iw * 0.5, 0.06, 0.002); fb(f, 'yellow', s + iw * 0.28, 0.037, hz + ih * 0.22, 0.07, 0.07, 0.002); }
      else { fb(f, 'darkwood', s, 0, y, bw + 0.06, bh + 0.06, 0.025); fb(f, 'sand:cork', s, 0.025, y, bw, bh, 0.006);   // phone7: cork (the map's B.photos.cork, else the tan sand painter): the crate's planks read as a shipping crate nailed to the wall
        for (let k = 0; k < 5; k++) fb(f, k % 3 === 2 ? 'yellow' : 'trim', s - bw / 2 + 0.16 + hash(seed, 10 + k) * (bw - 0.32), 0.031, y - bh / 2 + 0.16 + hash(seed, 20 + k) * (bh - 0.32), 0.18, 0.24, 0.003); }
    }
    // hung on the wall by kind of room: an extinguisher, a first-aid box, a coat hook rail, a clock
    if (detail >= 1 && len >= 2 && hash(seed, 8) < 0.35) {
      const s = f.s0 + 0.5 + hash(seed, 9) * (len - 1), r = hash(seed, 30);
      if (kit !== 'home' && r < 0.5) { const [x, z] = at(f, s, 0.11); put('cred', new THREE.CylinderGeometry(0.075, 0.075, 0.48, 10), x, f.bot + 1.0, z); put('metal', new THREE.CylinderGeometry(0.02, 0.03, 0.08, 6), x, f.bot + 1.28, z); fb(f, 'metal', s, 0, f.bot + 1.05, 0.05, 0.3, 0.035); }
      else if (kit !== 'home') { fb(f, 'trim', s, 0, f.bot + 1.5, 0.32, 0.26, 0.11); fb(f, 'cred', s, 0.11, f.bot + 1.5, 0.12, 0.03, 0.003); fb(f, 'cred', s, 0.11, f.bot + 1.5, 0.03, 0.12, 0.003); }
      else if (r < 0.5) { fb(f, 'darkwood', s, 0, f.bot + 1.7, 0.9, 0.08, 0.025); for (let k = 0; k < 4; k++) { const [x, z] = at(f, s - 0.33 + k * 0.22, 0.06); put('metal', new THREE.CylinderGeometry(0.01, 0.01, 0.07, 5), x, f.bot + 1.69, z, yawOf(f), Math.PI / 2); } }
      else { const [x, z] = at(f, s, 0.025); put('trim', new THREE.CylinderGeometry(0.15, 0.15, 0.04, 16), x, f.bot + 2.05, z, yawOf(f), Math.PI / 2); const [x2, z2] = at(f, s, 0.047); put('darkwood', new THREE.BoxGeometry(0.012, 0.1, 0.004), x2, f.bot + 2.08, z2, yawOf(f)); }
    }
  }
  // ---- a wall over each doorway (it was a slot up to the ceiling) and the casing's head on both sides ----
  for (const o of doorHeads({ B, hr, flag, roofG, matName })) {
    const { axis, cx, cz, sx, sz, y0, y1, wid, fl } = o;
    if (y1 - y0 > 0.05) box(o.wallM, cx, (y0 + y1) / 2, cz, sx, y1 - y0, sz);
    if (log) log('head', null, cx, (y0 + y1) / 2, cz, sx, y1 - y0, sz);
    box('trim', cx, y0 + 0.04, cz, axis ? 1.06 : wid + 0.16, 0.08, axis ? wid + 0.16 : 1.06);   // the casing's head, both faces
    box('sill', cx, fl + 0.01, cz, axis ? 1.0 : wid, 0.02, axis ? wid : 1.0);   // a threshold strip (2 cm: nothing to trip on)
  }
  // ---- windows in walls that face out: one position for both faces of a wall, so the inside and the outside agree ----
  if (cfg.windows !== false) for (const f of faces) {
    const M = matName(f.m), len = f.s1 - f.s0, hgt = f.top - f.bot;
    if (!PAINT.has(M) && M !== 'wood' && M !== 'darkwood' && M !== 'metal') continue;
    if (hgt < 2.6 || hgt >= 4.4 || len < 2.4) continue;
    const inside = indoor(f), axis = f.dirx ? 1 : 0, bk = f.a - (f.dirx || f.dirz), fr = f.a + (f.dirx || f.dirz);
    const cellAt = (line, s) => (axis ? [line, s] : [s, line]);
    // the wall must be one cell thick here and for a cell either side, open on both faces: out of doors from a room, or into a room from out of doors
    const fits = (s) => { for (let q = s - 1; q <= s + 1; q++) { const [bx, bz] = cellAt(bk, q), [fx, fz] = cellAt(fr, q), [wx2, wz2] = cellAt(f.a, q); if (!open(bx, bz) || !open(fx, fz) || open(wx2, wz2)) return false;
      if ((roofAt(bx + 0.5, bz + 0.5) > HR(bx, bz) + 1.2) === inside) return false; } return true; };
    const ph = Math.floor(hash(axis * 977 + f.a, 0, 40) * 3); let s0 = Math.ceil(f.s0) + 1; s0 += ((ph - s0) % 3 + 3) % 3;   // on a grid of the wall's own, the same from both faces
    for (let s = s0; s <= Math.floor(f.s1) - 2; s += 3) {
      if (hash(axis * 977 + f.a, s, 41) < 0.3 || !fits(s) || skip(...cellAt(fr, s))) continue;
      const sc = s + 0.5, ww = 1.0, wh = 1.15, wy = f.bot + 1.55;
      if (wy + wh / 2 + 0.15 > f.top - 0.2) continue;
      fb(f, inside ? winIn : winOut, sc, 0, wy, ww, wh, 0.012);
      fb(f, 'trim', sc, 0.012, wy + wh / 2 + 0.04, ww + 0.16, 0.08, 0.04); fb(f, 'trim', sc - ww / 2 - 0.04, 0.012, wy, 0.08, wh, 0.04); fb(f, 'trim', sc + ww / 2 + 0.04, 0.012, wy, 0.08, wh, 0.04);
      fb(f, 'trim', sc, 0.012, wy, 0.05, wh, 0.02); fb(f, 'trim', sc, 0.012, wy + 0.1, ww, 0.04, 0.02);   // glazing bars
      fb(f, 'sill', sc, 0, wy - wh / 2 - 0.05, ww + 0.3, 0.06, inside ? 0.16 : 0.12);
      if (inside && detail >= 1 && (kit === 'home' || kit === 'hospital')) {   // a radiator under it
        fb(f, 'trim', sc, 0.03, f.bot + 0.45, 0.8, 0.55, 0.07); for (let k = 0; k < 8; k++) fb(f, 'trim', sc - 0.35 + k * 0.1, 0.1, f.bot + 0.45, 0.035, 0.5, 0.012);
        fb(f, 'metal', sc + 0.42, 0.04, f.bot + 0.2, 0.03, 0.12, 0.03);
      }
      if (inside && kit === 'home' && detail >= 1) for (const sd of [-1, 1]) fb(f, 'velvet', sc + sd * (ww / 2 + 0.2), 0.05, wy + 0.05, 0.28, wh + 0.5, 0.05);   // curtains drawn back
    }
  }
  // ---- what a room of this kind keeps against its walls (Medium and up), never in a lane: a cell next to a wall, under a ceiling ----
  if (detail >= 1) for (let z = 1; z < d - 1; z++) for (let x = 1; x < w - 1; x++) {
    const i = z * w + x; if (flag[i] !== 2 || roofG[i] < hr[i] + 1.8 || hash(x, z, 301) > (cfg.clutter ?? 0.12) || skip(x, z)) continue;
    let wx = 0, wz = 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (HR(x + dx, z + dz) > hr[i] + 2.0) { wx = dx; wz = dz; break; }
    if (!wx && !wz) continue;
    let doorNear = false; for (const [dx, dz] of [[wz, wx], [-wz, -wx]]) if (HR(x + dx + wx, z + dz + wz) < hr[i] + 0.5) doorNear = true;   // not beside a doorway
    if (doorNear) continue;
    const fl = hr[i], cx = x + 0.5 + wx * 0.3, cz = z + 0.5 + wz * 0.3, yaw = Math.atan2(-wx, -wz), r = hash(x, z, 302), pick = Math.floor(hash(x, z, 303) * 4);
    if (kit === 'hospital') {
      if (pick === 0) { put('cblue', new THREE.CylinderGeometry(0.2, 0.17, 0.62, 12), cx, fl + 0.33, cz); put('metal', new THREE.CylinderGeometry(0.21, 0.21, 0.03, 12), cx, fl + 0.65, cz); }   // a pedal bin
      else if (pick === 1) { put('corange', new THREE.CylinderGeometry(0.2, 0.15, 0.34, 10), cx, fl + 0.17, cz); for (let k = 0; k < 4; k++) put('grass', new THREE.SphereGeometry(0.17 - k * 0.025, 7, 5), cx + (hash(x, z, 310 + k) - 0.5) * 0.12, fl + 0.42 + k * 0.1, cz + (hash(x, z, 320 + k) - 0.5) * 0.12); }   // a plant
      else if (pick === 2) { put('cgreen', new THREE.BoxGeometry(0.45, 0.04, 0.42), cx, fl + 0.45, cz, yaw); put('cgreen', new THREE.BoxGeometry(0.45, 0.42, 0.04), cx + wx * 0.2, fl + 0.68, cz + wz * 0.2, yaw); for (const [a, b] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) put('metal', new THREE.CylinderGeometry(0.012, 0.012, 0.45, 5), cx + Math.cos(yaw) * a + Math.sin(yaw) * b, fl + 0.225, cz - Math.sin(yaw) * a + Math.cos(yaw) * b); }   // a waiting-room chair
      else { put('trim', new THREE.BoxGeometry(0.4, 0.5, 0.3), cx, fl + 0.25, cz, yaw); put('yellow', new THREE.BoxGeometry(0.3, 0.12, 0.02), cx - wx * 0.16, fl + 0.38, cz - wz * 0.16, yaw); }   // a sharps box on a cabinet
    } else if (kit === 'home') {
      if (pick === 0) { put('corange', new THREE.CylinderGeometry(0.17, 0.13, 0.3, 10), cx, fl + 0.15, cz); for (let k = 0; k < 3; k++) put('grass', new THREE.SphereGeometry(0.16 - k * 0.03, 7, 5), cx, fl + 0.38 + k * 0.1, cz); }
      else if (pick === 1) { put('darkwood', new THREE.BoxGeometry(0.42, 0.03, 0.42), cx, fl + 0.55, cz, yaw); put('darkwood', new THREE.CylinderGeometry(0.03, 0.04, 0.55, 6), cx, fl + 0.275, cz); put('trim', new THREE.CylinderGeometry(0.06, 0.08, 0.2, 8), cx, fl + 0.67, cz); }   // a side table with a lamp base
      else if (pick === 2) { for (let k = 0; k < 6; k++) put(['cred', 'cblue', 'cgreen', 'corange', 'yellow', 'darkwood'][k], new THREE.BoxGeometry(0.22, 0.04, 0.16), cx, fl + 0.02 + k * 0.04, cz, yaw + (hash(x, z, 330 + k) - 0.5) * 0.5); }   // a stack of old magazines
      else { put('darkwood', new THREE.CylinderGeometry(0.12, 0.12, 0.5, 10, 1, true), cx, fl + 0.25, cz); put('metal', new THREE.CylinderGeometry(0.012, 0.012, 0.8, 4), cx + 0.03, fl + 0.4, cz, 0, 0.1, 0.1); }   // an umbrella stand
    } else if (kit === 'cold') {
      if (pick < 2) { put('cgreen', new THREE.BoxGeometry(0.7, 0.36, 0.4), cx, fl + 0.18, cz, yaw); put('metal', new THREE.BoxGeometry(0.72, 0.04, 0.42), cx, fl + 0.37, cz, yaw); }   // an ammo chest
      else if (pick === 2) { put('cred', new THREE.CylinderGeometry(0.13, 0.13, 0.7, 10), cx, fl + 0.35, cz); put('metal', new THREE.CylinderGeometry(0.04, 0.05, 0.1, 6), cx, fl + 0.75, cz); }   // a gas bottle for the heater
      else { put('metal', new THREE.BoxGeometry(0.5, 0.5, 0.25), cx, fl + 0.25, cz, yaw); put('lava', new THREE.BoxGeometry(0.36, 0.08, 0.01), cx - wx * 0.13, fl + 0.3, cz - wz * 0.13, yaw); }   // a heater, its element glowing
    } else {
      if (pick === 0) { put('cgreen', new THREE.BoxGeometry(0.8, 0.34, 0.42), cx, fl + 0.17, cz, yaw); put('metal', new THREE.BoxGeometry(0.06, 0.06, 0.44), cx, fl + 0.36, cz, yaw); }   // a footlocker
      else if (pick === 1) { put('cblue', new THREE.CylinderGeometry(0.17, 0.15, 0.3, 10), cx, fl + 0.15, cz); put('metal', new THREE.CylinderGeometry(0.008, 0.008, 1.1, 4), cx + 0.05, fl + 0.6, cz, 0, 0.12, 0.05); put('trim', new THREE.CylinderGeometry(0.06, 0.04, 0.12, 6), cx + 0.08, fl + 0.06, cz); }   // a mop and bucket
      else if (pick === 2) { put('cgreen', new THREE.BoxGeometry(0.17, 0.46, 0.34), cx, fl + 0.23, cz, yaw); put('metal', new THREE.CylinderGeometry(0.03, 0.03, 0.06, 8), cx, fl + 0.49, cz); }   // a jerry can
      else { put('crate', new THREE.BoxGeometry(0.5, 0.36, 0.4), cx, fl + 0.18, cz, yaw + r * 0.3); }
    }
  }
}

// The walls drawn over doorways (above DOOR_HEAD, up to the ceiling or the wall top), found from the grid alone: no
// tier, no randomness, so every client and the host get the same list. dressInterior draws them; world.js adds them to
// what bullets and sight lines hit (not to movement: they are all above a door's head), so what a player sees over a
// doorway is what stops a shot. hr: the drawn heights (raiseBuildings), roofG: ceiling height per cell (-99 none).
// Returns {axis, cx, cz, sx, sz, y0, y1, wid, fl, wallM, mat, cells: [cell index...]} per head.
export function doorHeads({ B, hr, flag, roofG, matName }) {
  const { w, d } = B, out = [];
  const idx = (x, z) => (x < 0 || z < 0 || x >= w || z >= d ? -1 : z * w + x);
  const HR = (x, z) => { const i = idx(x, z); return i < 0 ? B.wallH : hr[i]; };
  const roofAt = (x, z) => { const i = idx(Math.floor(x), Math.floor(z)); return i < 0 ? -99 : roofG[i]; };
  const skip = (x, z) => (B.interiorSkip || []).some((r) => x >= r[0] && x < r[2] && z >= r[1] && z < r[3]);
  const solid = (x, z) => { const i = idx(x, z); return i < 0 || flag[i] === 0; };
  for (const axis of [0, 1]) {
    const A = axis ? w : d, Bn = axis ? d : w;   // lines of cells along x (axis 0: a door in a wall that runs along x) or along z
    for (let l = 1; l < A - 1; l++) {
      let b = 0;
      while (b < Bn) {
        const X = (q) => (axis ? l : q), Z = (q) => (axis ? q : l);
        if (solid(X(b), Z(b))) { b++; continue; }
        let e = b; while (e < Bn && !solid(X(e), Z(e))) e++;
        const wid = e - b;
        if (wid >= 1 && wid <= 4 && b > 0 && e < Bn && !skip(X(b), Z(b))) {
          const lh = Math.min(HR(X(b - 1), Z(b - 1)), HR(X(e), Z(e))), fl = HR(X(b), Z(b)), wallM = matName(B.mat[idx(X(b - 1), Z(b - 1))]);
          // a passage through a one-cell wall: open on both sides across the line, walls at both ends, a ceiling over at least one side
          const nA = axis ? [l - 1, b] : [b, l - 1], nB = axis ? [l + 1, b] : [b, l + 1];
          const thin = !solid(...(axis ? [l - 1, b] : [b, l - 1])) && !solid(...(axis ? [l + 1, b] : [b, l + 1]));
          // and a wall, not a corridor: at least one of the wall cells beside the opening is open on both sides across the line (a corridor's walls run on)
          const thinEnd = (q) => !solid(...(axis ? [l - 1, q] : [q, l - 1])) && !solid(...(axis ? [l + 1, q] : [q, l + 1]));
          const roofed = roofAt(nA[0] + 0.5, nA[1] + 0.5) > fl + 1.5 || roofAt(nB[0] + 0.5, nB[1] + 0.5) > fl + 1.5 || roofAt(X(b) + 0.5, Z(b) + 0.5) > fl + 1.5;
          const ceil = Math.max(roofAt(nA[0] + 0.5, nA[1] + 0.5), roofAt(nB[0] + 0.5, nB[1] + 0.5), roofAt(X(b) + 0.5, Z(b) + 0.5)), top = ceil > fl + DOOR_HEAD ? Math.min(lh, ceil) : lh;
          if (thin && (thinEnd(b - 1) || thinEnd(e)) && roofed && lh - fl >= DOOR_HEAD + 0.3 && lh - fl < 4.5 && INWALL.has(wallM) && Math.abs(HR(X(b - 1), Z(b - 1)) - HR(X(e), Z(e))) < 0.05) {
            const y0 = fl + DOOR_HEAD, y1 = top, c = (b + e) / 2, cx = axis ? l + 0.5 : c, cz = axis ? c : l + 0.5, sx = axis ? 1.02 : wid, sz = axis ? wid : 1.02, cells = [];
            for (let q = b; q < e; q++) cells.push(idx(X(q), Z(q)));
            out.push({ axis, cx, cz, sx, sz, y0, y1, wid, fl, wallM, mat: B.mat[idx(X(b - 1), Z(b - 1))], cells });
          }
        }
        b = e;
      }
    }
  }
  return out;
}

// Tracks across open ground (B.tracks: [{ kind: 'ruts' | 'path', pts: [[x, z], ...] }]): a vehicle's two ruts, slush in the
// bottom and a low ridge of snow pushed up either side, or a trodden path. Ribbons a centimetre over the ground, only on
// open cells (never up the side of a block), so they change nothing anyone walks on.
export function dressTracks({ B, hr, flag, add, ts, idx }) {
  const ribbon = (m, pts, half, lift, edgeLift = lift) => {   // a strip along pts (each [x, z, nx, nz]), half-width half; its edges at edgeLift (a ridge when higher than lift); one piece per 4 m (merged with the rest of its material later)
    let pos = [], uv = []; const k = ts(m);
    const flush = () => { if (!pos.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); add(m, g); pos = []; uv = []; };
    for (let i = 0; i + 1 < pts.length; i++) {
      if (i % 8 === 0) flush();
      const [ax, az, anx, anz, ay] = pts[i], [bx, bz, bnx, bnz, by] = pts[i + 1];
      if (ay == null || by == null) continue;
      const P = [[ax - anx * half, ay + edgeLift, az - anz * half], [ax, ay + lift, az], [ax + anx * half, ay + edgeLift, az + anz * half]], Q = [[bx - bnx * half, by + edgeLift, bz - bnz * half], [bx, by + lift, bz], [bx + bnx * half, by + edgeLift, bz + bnz * half]];
      for (let j = 0; j < 2; j++) for (const [p0, p1, p2] of [[P[j], Q[j], Q[j + 1]], [P[j], Q[j + 1], P[j + 1]]]) {
        const up = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]) > 0, tri = up ? [p0, p1, p2] : [p0, p2, p1];   // wound to face up whichever way the track runs
        for (const p of tri) { pos.push(...p); uv.push(p[0] * k, p[2] * k); } }
    }
    flush();
  };
  const ground = (x, z) => { const i = idx(Math.floor(x), Math.floor(z)); return i < 0 || flag[i] !== 2 ? null : hr[i]; };
  for (const t of B.tracks) {
    const line = [];   // resampled every 0.5 m with the sideways normal, wobbling a little like a real track
    for (let i = 0; i + 1 < t.pts.length; i++) {
      const [ax, az] = t.pts[i], [bx, bz] = t.pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 0.5)), nx = -(bz - az) / L, nz = (bx - ax) / L;
      for (let k = i ? 1 : 0; k <= n; k++) { const u = k / n, q = line.length, wob = Math.sin(q * 0.37) * 0.07 + Math.sin(q * 0.11 + 1.3) * 0.12; line.push([ax + (bx - ax) * u + nx * wob, az + (bz - az) * u + nz * wob, nx, nz]); }
    }
    const off = (o) => line.map(([x, z, nx, nz]) => { const px = x + nx * o, pz = z + nz * o; return [px, pz, nx, nz, ground(px, pz)]; });
    const slush = B.photos && B.photos.slush ? 'snow:slush' : 'dirt', trod = B.photos && B.photos.trodden ? 'snow:trodden' : 'dirt';   // (the map's own tints of its snow; dirt where it has none)
    if (t.kind === 'ruts') for (const o of [-0.85, 0.85]) { const sg = Math.sign(o); ribbon(slush, off(o), 0.13, 0.006); ribbon('snow', off(o - 0.21 * sg), 0.08, 0.035, 0.008); ribbon('snow', off(o + 0.21 * sg), 0.08, 0.035, 0.008); }
    else { ribbon(trod, off(0), 0.3, 0.008); ribbon('snow', off(-0.36), 0.07, 0.03, 0.008); ribbon('snow', off(0.36), 0.07, 0.03, 0.008); }   // a path: packed snow between the low banks kicked up either side
  }
}

// Furniture that was a bare box (B.furnish: [{ kind, at: [x0, z0, x1, z1], head: 'n' | 's' | 'e' | 'w' }]): the box stays
// the collision, this draws what it is. Everything lies on the box or against its faces (at most 3 cm out, 12 cm over its
// top, a bed's rails 25 cm), so a player still sees and shoots over exactly what they could before. Never on a box in
// B.breaks (a broken crate's dressing would float).
export function dressFurniture({ B, hr, add, ts, box, cyl, idx }) {
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
  const put = (m, g, x, y, z, ry = 0, rx = 0, rz = 0) => { const uv = g.attributes.uv, k = ts(m); if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k); _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s); g.applyMatrix4(_m); add(m, g); };
  const H = (x, z) => { const i = idx(Math.floor(x), Math.floor(z)); return i < 0 ? 0 : hr[i]; };
  const broken = (r) => (B.breaks || []).some((b) => b[0] < r[2] && b[2] > r[0] && b[1] < r[3] && b[3] > r[1]);
  for (const F of B.furnish || []) {
    const [x0, z0, x1, z1] = F.at; if (broken(F.at)) continue;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, top = H(cx, cz), fl = Math.min(H(x0 - 0.5, cz), H(x1 + 0.5, cz), H(cx, z0 - 0.5), H(cx, z1 + 0.5)), W = x1 - x0, D = z1 - z0;
    const alongX = W >= D, L = alongX ? W : D, S = alongX ? D : W, ry = alongX ? 0 : Math.PI / 2;   // local frame: u along the long side, v across it
    const P = (u, v) => (alongX ? [cx + u, cz + v] : [cx + v, cz + u]);   // u along, v across, from the centre
    const hd = F.head ? ({ e: [1, 0], w: [-1, 0], s: [0, 1], n: [0, -1] })[F.head] : [1, 0], hu = alongX ? hd[0] : hd[1], hv = alongX ? hd[1] : hd[0];   // which end (u) or side (v) is the head / front
    const bx = (m, u, v, y, su, sy, sv) => { const [x, z] = P(u, v); box(m, x, y, z, su, sy, sv, ry); };
    const k = F.kind;
    if (k === 'bed' || k === 'hbed') {   // a blanket over the box, a pillow at the head, a fold back at the top; a hospital bed's steel rails at both ends
      bx(F.sheet || 'trim', 0, 0, top - 0.07, L + 0.03, 0.28, S + 0.03);   // the mattress in its sheet, down over the frame's top edge
      bx(F.blanket || 'fence', -hu * 0.2, 0, top + 0.04, L * 0.72, 0.04, S + 0.05); bx(F.blanket || 'fence', -hu * 0.2, 0, top - 0.1, L * 0.72, 0.26, S + 0.05 + 0.012); bx('trim', hu * (L * 0.16 - 0.15), 0, top + 0.05, 0.18, 0.04, S + 0.055);   // a blanket over it, falling down its sides, folded back at the top
      if (k === 'hbed' || F.frame) bx('metal', 0, 0, top - 0.24, L + 0.035, 0.05, S + 0.035);   // the bed's steel frame under the mattress
      { const [x, z] = P(hu * (L / 2 - 0.32), 0); put('trim', new THREE.CapsuleGeometry(0.1, Math.max(0.1, S * 0.55), 3, 8), x, top + 0.12, z, ry + Math.PI / 2, 0, Math.PI / 2); }
      if (k === 'hbed') for (const e of [-1, 1]) { const u = e * (L / 2 + 0.015); for (const sv of [-1, 1]) { const [x, z] = P(u, sv * (S / 2 - 0.05)); cyl('metal', x, fl, z, x, top + 0.25, z, 0.018, 6); } { const [ax, az] = P(u, -S / 2 + 0.05), [bx2, bz2] = P(u, S / 2 - 0.05); cyl('metal', ax, top + 0.25, az, bx2, top + 0.25, bz2, 0.018, 6); cyl('metal', ax, top + 0.1, az, bx2, top + 0.1, bz2, 0.012, 6); } }
    } else if (k === 'banquet' || k === 'table') {   // a cloth (banquet: to the floor on every side) and what is laid on it
      if (k === 'banquet') { bx('trim', 0, 0, top + 0.012, L + 0.06, 0.024, S + 0.06); for (const [u, v, su, sv] of [[0, S / 2 + 0.025, L + 0.06, 0.01], [0, -S / 2 - 0.025, L + 0.06, 0.01], [L / 2 + 0.025, 0, 0.01, S + 0.06], [-L / 2 - 0.025, 0, 0.01, S + 0.06]]) bx('trim', u, v, top - (top - fl) * 0.45, su, (top - fl) * 0.9, sv); }
      else bx('darkwood', 0, 0, top + 0.015, L + 0.08, 0.03, S + 0.08);
      const n = Math.max(1, Math.floor(L / 0.7)), t0 = top + (k === 'banquet' ? 0.024 : 0.03);
      for (let i = 0; i < n; i++) for (const sv of S >= 1.6 ? [-1, 1] : [1]) { const u = -L / 2 + (i + 0.5) * L / n, [x, z] = P(u, sv * (S / 2 - 0.28));
        put(k === 'banquet' ? 'trim' : 'metal', new THREE.CylinderGeometry(0.13, 0.11, 0.015, 14), x, t0 + 0.008, z); if (k === 'banquet') { const [gx, gz] = P(u + 0.18, sv * (S / 2 - 0.42)); put('glassdark', new THREE.CylinderGeometry(0.03, 0.025, 0.12, 8), gx, t0 + 0.06, gz); } }
      if (k === 'banquet') for (const u of L >= 2.4 ? [-L / 4, L / 4] : [0]) { const [x, z] = P(u, 0); put('metal', new THREE.CylinderGeometry(0.07, 0.09, 0.04, 10), x, t0 + 0.02, z); put('trim', new THREE.CylinderGeometry(0.02, 0.02, 0.22, 8), x, t0 + 0.15, z); put('lava', new THREE.SphereGeometry(0.018, 6, 4), x, t0 + 0.275, z); }   // candles
      if (F.bottles) for (let i = 0; i < F.bottles; i++) { const [x, z] = P(-L / 3 + i * 0.2, (i % 2 ? 0.15 : -0.1)); put(i % 3 ? 'glassdark' : 'cgreen', new THREE.CylinderGeometry(0.035, 0.04, 0.24, 8), x, t0 + 0.12, z); put(i % 3 ? 'glassdark' : 'cgreen', new THREE.CylinderGeometry(0.012, 0.03, 0.08, 8), x, t0 + 0.28, z); }
    } else if (k === 'desk') {   // a top that overhangs, drawer fronts on the front, a lamp, papers and a screen or a blotter
      bx(F.top || 'darkwood', 0, 0, top + 0.015, L + 0.08, 0.03, S + 0.06);
      for (let i = 0; i < Math.floor(L / 0.6); i++) { const u = -L / 2 + 0.3 + i * 0.6; bx('darkwood', u, hv * (S / 2 + 0.012), top - 0.18, 0.52, 0.22, 0.024); bx('metal', u, hv * (S / 2 + 0.03), top - 0.16, 0.12, 0.02, 0.012); }
      const t0 = top + 0.03;
      { const [x, z] = P(-L / 2 + 0.3, -hv * (S / 2 - 0.25)); put('metal', new THREE.CylinderGeometry(0.07, 0.08, 0.02, 10), x, t0 + 0.01, z); cyl('metal', x, t0, z, x, t0 + 0.3, z, 0.01, 5); put(F.shade || 'cgreen', new THREE.CylinderGeometry(0.05, 0.1, 0.1, 10, 1, true), x, t0 + 0.33, z); }
      for (let i = 0; i < 3; i++) { const [x, z] = P(-0.1 + i * 0.07, hv * 0.05 + i * 0.03); put('trim', new THREE.BoxGeometry(0.21, 0.004, 0.297), x, t0 + 0.003 + i * 0.004, z, ry + (i - 1) * 0.2); }
      if (F.screen) { const [x, z] = P(L / 2 - 0.45, -hv * (S / 2 - 0.2)); put('metal', new THREE.BoxGeometry(0.2, 0.02, 0.15), x, t0 + 0.01, z, ry); put('metal', new THREE.BoxGeometry(0.04, 0.22, 0.04), x, t0 + 0.12, z, ry); const [sx, sz] = P(L / 2 - 0.45, -hv * (S / 2 - 0.22)); put('glassdark', new THREE.BoxGeometry(0.52, 0.32, 0.03), sx, t0 + 0.36, sz, ry); }
    } else if (k === 'counter') {   // a worktop of its own colour, cupboard doors with handles on the front, a sink and a kettle
      bx(F.top || 'darkwood', 0, 0, top + 0.02, L + 0.04, 0.04, S + 0.04);
      for (const sv of F.both ? [-1, 1] : [hv]) for (let i = 0; i < Math.floor(L / 0.6); i++) { const u = -L / 2 + 0.3 + i * 0.6; bx(F.doors || 'trim', u, sv * (S / 2 + 0.01), (fl + top) / 2 + 0.03, 0.55, top - fl - 0.2, 0.02); bx('metal', u + 0.2, sv * (S / 2 + 0.028), top - 0.15, 0.015, 0.12, 0.015); }
      { const [x, z] = P(-L / 4, 0); put('metal', new THREE.BoxGeometry(0.5, 0.012, 0.4), x, top + 0.041, z, ry); put('glassdark', new THREE.BoxGeometry(0.42, 0.006, 0.32), x, top + 0.046, z, ry); const [tx, tz] = P(-L / 4, -0.24); cyl('metal', tx, top + 0.04, tz, tx, top + 0.3, tz, 0.015, 6); }
      { const [x, z] = P(L / 4, 0.05); put('metal', new THREE.CylinderGeometry(0.08, 0.09, 0.2, 10), x, top + 0.14, z); }
    } else if (k === 'shelves') {   // shelf boards on the long faces and rows of boxes or books on them
      for (const sv of [-1, 1]) for (let y = fl + 0.35; y < top - 0.15; y += 0.4) {
        bx(F.board || 'darkwood', 0, sv * (S / 2 + 0.01), y, L, 0.025, 0.02);
        for (let u = -L / 2 + 0.05; u < L / 2 - 0.1;) { const r = hash(Math.round(u * 10), Math.round(y * 10), Math.round(cx * 7 + cz * 13 + sv)), wb = F.books ? 0.03 + r * 0.04 : 0.28 + r * 0.12, hb = F.books ? 0.22 + r * 0.1 : 0.25;
          if (r > 0.12) bx(F.books ? ['cred', 'cblue', 'cgreen', 'darkwood', 'corange', 'sill'][Math.floor(r * 6)] : (r > 0.6 ? 'crate' : 'trim'), u + wb / 2, sv * (S / 2 + 0.012), y + 0.012 + hb / 2, wb - 0.008, hb, 0.022); u += wb; }
      }
    } else if (k === 'car') {   // wheels, a band of windows, lights, bumpers: a car-shaped reading of a car-sized box
      const Hc = top - fl;
      for (const e of [-1, 1]) for (const sv of [-1, 1]) { const [x, z] = P(e * (L / 2 - 0.75), sv * (S / 2 + 0.005)); const ax = alongX ? [Math.PI / 2, 0] : [0, Math.PI / 2]; put('asphalt', new THREE.CylinderGeometry(0.33, 0.33, 0.06, 16), x, fl + 0.33, z, 0, ax[0], ax[1]); put('metal', new THREE.CylinderGeometry(0.18, 0.18, 0.065, 12), x, fl + 0.33, z, 0, ax[0], ax[1]); }   // (axle across the car)
      for (const sv of [-1, 1]) { bx('glassdark', 0, sv * (S / 2 + 0.006), fl + Hc - 0.25, L * 0.62, 0.36, 0.01); bx('metal', 0, sv * (S / 2 + 0.008), fl + Hc - 0.44, L * 0.9, 0.03, 0.012); }
      for (const e of [-1, 1]) { bx('glassdark', e * (L / 2 + 0.006), 0, fl + Hc - 0.25, 0.01, 0.36, S * 0.8); bx('asphalt', e * (L / 2 + 0.02), 0, fl + 0.35, 0.04, 0.16, S + 0.04);
        for (const sv of [-1, 1]) bx(e === hu ? 'trim' : 'cred', e * (L / 2 + 0.008), sv * (S / 2 - 0.3), fl + 0.68, 0.012, 0.1, 0.28); }
    } else if (k === 'fridge') {   // tall steel cabinets: doors with a glass window and a long handle on the front, a vent at the foot
      const n = Math.max(1, Math.round(L / 0.9));
      for (let i = 0; i < n; i++) { const u = -L / 2 + (i + 0.5) * L / n; bx('metal', u, hv * (S / 2 + 0.01), (fl + top) / 2 + 0.05, L / n - 0.04, top - fl - 0.25, 0.02); bx('glassdark', u, hv * (S / 2 + 0.022), top - 0.55, L / n - 0.3, 0.6, 0.006); bx('trim', u + L / n / 2 - 0.12, hv * (S / 2 + 0.04), (fl + top) / 2, 0.025, 0.6, 0.025); bx('asphalt', u, hv * (S / 2 + 0.012), fl + 0.09, L / n - 0.1, 0.1, 0.012); }
    }
  }
}
