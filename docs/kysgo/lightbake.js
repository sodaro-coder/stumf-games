// The map's baked light, as one RGBA texel per 1/K m of floor (world.js samples it in every surface shader):
//   R  how high the sun's shadow reaches at this spot (a point above it is in sunlight)
//   G  ambient occlusion on the floor (corners, under walls)
//   B  the floor's height (walls darken towards their foot)
//   A  indirect light: how much sky this spot sees, plus sunlight bounced off nearby lit floors (0.5 = unchanged)
// Rooms: a ray from under a roof may leave through a door or over a window sill, under the lintel. So the sun lays a
// patch on the floor inside a doorway (R), and a room's indirect light (A) is the sky it sees through its openings plus
// what its sunlit patches throw back, plus the map's own lamps (c.indoor): bright by the door, dim in the far corner.
//
// Two qualities from the same code:
//   quick  run in the browser while a map loads (and for maps made in the editor): one hard sun ray, 8-way AO, no GI.
//   full   run OFFLINE by browserdev/lightbake.mjs (on a PC or a free GitHub Actions runner), never on the player's
//          machine: a soft sun (12 rays over the sun's disc and penumbra), 16-way AO at 8 distances, sky visibility from
//          32 horizon traces and one bounce of sunlight. Shipped gzipped per map (bake_<map>.lmz) and swapped in when
//          it arrives, so weak PCs get path-traced-style light for the price of one texture read.
// Pure JavaScript (no three.js, no DOM): the same file runs in Node.
export const BAKE_VERSION = 1;

const SLAB = 0.35;   // how thick a ceiling counts for a ray (the drawn slab is 0.3 m)
// how much sky a point under a roof sees through doors and windows: per direction, the gap between the lowest lintel on
// the way out and the horizon beyond it; 0 = none, ~0.3 = standing in a wide doorway
export function skyThrough(c, px, pz, y, DIRS = 16, far = 24) {
  const { topR, roofAt } = c; let open = 0;
  for (let k = 0; k < DIRS; k++) {
    const a = (k + 0.5) / DIRS * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a); let top = Infinity, out = 0, hz = 0;
    for (let t = 0.35; t < far; t += t < 4 ? 0.35 : t < 12 ? 0.8 : 1.6) {
      const qx = px + dx * t, qz = pz + dz * t, h = topR(qx, qz), r = roofAt(qx, qz);
      if (!out) { if (h > y) break; if (r > y) { const e = (r - y) / t; if (e < top) top = e; continue; } out = t; }
      const e = (Math.max(h, r) - y) / t; if (e > hz) hz = e; if (hz >= top) break;
    }
    if (out) { const s1 = top / Math.hypot(1, top), s0 = hz / Math.hypot(1, hz); if (s1 > s0) open += s1 - s0; }
  }
  return open / DIRS;
}

export function bakeLight(c, full = false) {
  const { w, d, K, topR, roofAt, occAt, maxH, sd, albedo } = c, TW = w * K, TD = d * K, indoor = c.indoor ?? 0.1;
  const out = new Uint8Array(TW * TD * 4), enc = (v) => Math.max(0, Math.min(255, Math.round((v + 2) / 16 * 255)));
  const sl = Math.hypot(sd[0], sd[2]), st = 1 / K;
  // sun rays: the centre ray, or (full) a disc of rays spread ~2.5 degrees for soft shadow edges
  const rays = [];
  const az0 = Math.atan2(sd[2], sd[0]), el0 = Math.atan2(sd[1], sl);
  if (!full) rays.push([Math.cos(az0), Math.sin(az0), Math.tan(el0)]);
  else for (let k = 0; k < 12; k++) { const a = k * 2.39996, r = 0.045 * Math.sqrt((k + 0.5) / 12); rays.push([Math.cos(az0 + Math.cos(a) * r), Math.sin(az0 + Math.cos(a) * r), Math.tan(el0 + Math.sin(a) * r)]); }
  const AO_D = full ? [0.2, 0.4, 0.65, 0.95, 1.35, 1.9, 2.6, 3.4] : [0.3, 0.65, 1.1, 1.8, 2.6];
  const NDIR = full ? 16 : 8, AO_DIR = [];
  for (let k = 0; k < NDIR; k++) { const a = k / NDIR * Math.PI * 2; AO_DIR.push([Math.cos(a), Math.sin(a)]); }
  const sunH = (px, pz, y0, best0, hx, hz, tanEl) => {
    let best = best0; const ox = Math.floor(px), oz = Math.floor(pz);
    for (let t = st; ; t += st) {
      const lim = maxH - t * tanEl; if (lim <= best || lim < y0 - 0.3) break;
      const qx = px + hx * t, qz = pz + hz * t; if (Math.floor(qx) === ox && Math.floor(qz) === oz) continue;
      const o = occAt(qx, qz); if (o <= y0 + 0.02) continue;   // level ground next door shades nothing here (it left a shadow 5 cm under the floor at each cell's edge: with a low sun, a dark line every metre)
      const v = o - t * tanEl; if (v > best) best = v;
    }
    return best;
  };
  // the sun from under a roof: true when the ray gets out (under the lintels, over the sills) and up past everything
  const sunIn = (px, pz, y0, hx, hz, tanEl) => {
    let py = y0;
    for (let t = st; t < 80; t += st) {
      const y = y0 + 0.02 + t * tanEl; if (y > maxH + SLAB) return true;
      const qx = px + hx * t, qz = pz + hz * t; if (topR(qx, qz) > y) return false;
      const r = roofAt(qx, qz); if (r > -50 && y >= r && py <= r + SLAB) return false;   // met a ceiling between the last step and this one
      py = y;
    }
    return true;
  };
  // quick bake: a room's indirect light per 1 m cell (the full bake does it properly in indirect())
  const roomA = full ? null : new Float32Array(w * d).fill(-1);
  const roomLight = (px, pz, y0) => { const i = Math.min(d - 1, Math.max(0, Math.floor(pz))) * w + Math.min(w - 1, Math.max(0, Math.floor(px))); if (roomA[i] < 0) roomA[i] = Math.min(1.6, (0.22 + indoor + 1.7 * skyThrough(c, Math.floor(px) + 0.5, Math.floor(pz) + 0.5, y0 + 1.2, 8, 14)) / 0.9); return roomA[i]; };
  for (let tz = 0; tz < TD; tz++) for (let tx = 0; tx < TW; tx++) {
    const px = (tx + 0.5) / K, pz = (tz + 0.5) / K, y0 = topR(px, pz);
    const rOver = roofAt(px, pz), under = rOver > y0;
    let best = 0;
    if (under) for (const [hx, hz, tanEl] of rays) best += sunIn(px, pz, y0, hx, hz, tanEl) ? y0 - 0.6 : rOver;
    else for (const [hx, hz, tanEl] of rays) best += sunH(px, pz, y0, -2, hx, hz, tanEl);
    best /= rays.length;
    let occ = 0;
    for (const [dx, dz] of AO_DIR) { let mo = 0; for (const dd of AO_D) { const dh = topR(px + dx * dd, pz + dz * dd) - y0; if (dh > 0.05) { const s = dh / Math.hypot(dh, dd); if (s > mo) mo = s; } } occ += mo; }
    let blob = 1; if (c.blobs) for (const [bx, bz, br] of c.blobs) { const dd = Math.hypot(px - bx, pz - bz); if (dd < br * 1.6) blob = Math.min(blob, 0.5 + 0.5 * Math.min(1, Math.max(0, (dd - br * 0.5) / (br * 1.1)))); }   // a barrel, a trunk, a lamp post darken the ground they stand on
    const k = (tz * TW + tx) * 4;
    out[k] = enc(best); out[k + 1] = Math.round(255 * (1 - occ / NDIR * 0.8) * (under ? 0.62 : 1) * blob); out[k + 2] = enc(y0); out[k + 3] = under && !full ? Math.round(128 * roomLight(px, pz, y0)) : 128;
  }
  if (full) indirect(c, out, TW, TD);
  return { K, TW, TD, data: out };
}

// sky visibility + one bounce, into A. Computed on a 2 texel-per-metre grid (light this soft needs no more), then
// spread over the full-resolution texels; normalised so open ground keeps the map's balanced brightness (A ~ 0.5).
function indirect(c, out, TW, TD) {
  const { w, d, K, topR, roofAt, occAt, albedo } = c, G = 2, GW = w * G, GD = d * G, gi = new Float32Array(GW * GD), indoor = c.indoor ?? 0.1;
  const sunlit = (x, z) => { const tx = Math.min(TW - 1, Math.max(0, Math.floor(x * K))), tz = Math.min(TD - 1, Math.max(0, Math.floor(z * K))); const sh = out[(tz * TW + tx) * 4] / 255 * 16 - 2; return topR(x, z) + 0.05 > sh ? 1 : 0; };
  const DIRS = 32, vals = [];
  for (let j = 0; j < GD; j++) for (let i = 0; i < GW; i++) {
    const px = (i + 0.5) / G, pz = (j + 0.5) / G, y = topR(px, pz) + 0.4;
    if (roofAt(px, pz) > y) {   // a room: the sky through its doors and windows, its sunlit patches (weighted by distance), its lamps
      let fl = 0, fw = 0;
      for (let b = -4; b <= 4; b += 1) for (let a = -4; a <= 4; a += 1) { const wgt = 1 / (1 + (a * a + b * b) * 0.35), qx = px + a, qz = pz + b; fw += wgt; if (roofAt(qx, qz) > topR(qx, qz) && sunlit(qx, qz)) { const al = albedo(qx, qz); fl += wgt * (al[0] + al[1] + al[2]) / 765; } }
      const v = 0.22 + indoor + 1.7 * skyThrough(c, px, pz, y + 0.8, 32, 28) + 2.2 * fl / fw;
      gi[j * GW + i] = v; vals.push(v); continue;
    }
    let open = 0, bounce = 0, bw = 0;
    for (let k = 0; k < DIRS; k++) {
      const a = k / DIRS * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a); let hz = 0, hitT = 0;
      for (let t = 0.35; t < 28; t += t < 3 ? 0.35 : t < 10 ? 0.8 : 1.6) { const e = (occAt(px + dx * t, pz + dz * t) - y) / t; if (e > hz) { hz = e; hitT = t; } }
      const sinH = hz / Math.hypot(1, hz); open += 1 - sinH;
      // what that blocker throws back: a sunlit wall face nearby reflects its colour into this spot
      if (hitT > 0 && hitT < 10) { const qx = px + dx * (hitT - 0.3), qz = pz + dz * (hitT - 0.3), al = albedo(px + dx * hitT, pz + dz * hitT); bounce += sinH * (al[0] + al[1] + al[2]) / 765 * sunlit(qx, qz) / (1 + hitT * 0.15); bw += 1; }
      // and the floor around it, lit by the sun
    }
    let fl = 0, fn = 0;
    for (let b = -2; b <= 2; b += 1) for (let a = -2; a <= 2; a += 1) { const al = albedo(px + a, pz + b); fl += (al[0] + al[1] + al[2]) / 765 * sunlit(px + a, pz + b); fn++; }
    open /= DIRS; const v = (0.35 + 0.65 * open) + 0.45 * (bw ? bounce / DIRS * 4 : 0) + 0.15 * fl / fn;
    gi[j * GW + i] = v; vals.push(v);
  }
  vals.sort((a, b) => a - b); const ref = vals[Math.floor(vals.length * 0.85)] || 1;   // open ground: unchanged
  for (let tz = 0; tz < TD; tz++) for (let tx = 0; tx < TW; tx++) {
    const gx = Math.min(GW - 1.001, Math.max(0, (tx + 0.5) / K * G - 0.5)), gz = Math.min(GD - 1.001, Math.max(0, (tz + 0.5) / K * G - 0.5)), i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j;
    const i1 = Math.min(GW - 1, i + 1), j1 = Math.min(GD - 1, j + 1);
    const g = (gi[j * GW + i] * (1 - u) + gi[j * GW + i1] * u) * (1 - v) + (gi[j1 * GW + i] * (1 - u) + gi[j1 * GW + i1] * u) * v;
    out[(tz * TW + tx) * 4 + 3] = Math.max(0, Math.min(255, Math.round(g / ref * 0.5 * 255)));
  }
}

// Local lights (street lamps after dark, the lamps in lit rooms): what each lays on the floor and the foot of the walls
// around it, as RGB at G texels per metre, 255 = `scale` times the surface shader's unit of light (A: see below). A light reaches a
// point when the straight line between them clears every wall top and does not pass through a ceiling: light spills
// out of a doorway and stops at the wall beside it. lights: [x, y, z, r, g, b, reach in metres]. Run at map load.
export function bakeLamps(c, lights, G = 2, scale = 4) {
  const { w, d, topR, roofAt } = c, LW = w * G, LD = d * G, out = new Uint8Array(LW * LD * 4);
  const sees = (px, py, pz, L) => {
    const dx = L[0] - px, dz = L[2] - pz, dist = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(dist / 0.3)); let above = false, below = false;
    for (let i = 0; i <= n; i++) { const t = i / n, qx = px + dx * t, qz = pz + dz * t, y = py + (L[1] - py) * t;
      if (i > 0 && i < n && topR(qx, qz) > y) return false;
      const r = roofAt(qx, qz); if (r > -50 && r > topR(qx, qz) + 0.5) { if (y > r) above = true; else below = true; if (above && below) return false; } }
    return true;
  };
  for (let tz = 0; tz < LD; tz++) for (let tx = 0; tx < LW; tx++) {
    const px = (tx + 0.5) / G, pz = (tz + 0.5) / G, py = topR(px, pz) + 1.0; let r = 0, g = 0, b = 0;
    for (const L of lights) { const dd = Math.hypot(L[0] - px, L[2] - pz); if (dd >= L[6] || L[1] < py - 0.5) continue;
      const fall = (1 - dd / L[6]) ** 2 / (1 + dd * dd * 0.06); if (fall < 0.004 || !sees(px, py, pz, L)) continue; r += L[3] * fall; g += L[4] * fall; b += L[5] * fall; }
    const k = (tz * LW + tx) * 4; out[k] = Math.min(255, r / scale * 255); out[k + 1] = Math.min(255, g / scale * 255); out[k + 2] = Math.min(255, b / scale * 255);
    const rf = roofAt(px, pz), fl = py - 1.0; out[k + 3] = Math.min(255, (rf > fl + 0.5 ? rf - fl : 7) / 16 * 255);   // A: how high above the floor this light is let reach (the room's ceiling; 7 m outdoors)
  }
  return { LW, LD, data: out, scale };
}

// the key a shipped bake is valid for: the map's heights and its sun (weather can move the sun)
export function bakeKey(hash, sd) { return `${BAKE_VERSION}:${hash}:${sd.map((v) => Math.round(v * 100)).join(',')}`; }
