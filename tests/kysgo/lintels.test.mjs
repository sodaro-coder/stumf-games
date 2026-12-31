// The walls drawn over doorways on the original maps (interior.js doorHeads, from 2.3 m above the floor) stop rounds and
// sight lines as they are seen: a shot over a door's head hits the wall there and costs a wall's penetration, a shot
// under it passes, every tier draws them (Potato too) and every tier and the host get the same list. Nothing else
// moves: spawns, sites, zones, paths and standing eye lines are as they were without the heads.
import { check } from './env.mjs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K)), Wm = await import(new URL('world.js', K)), G = await import(new URL('graphics.js', K)), I = await import(new URL('interior.js', K)), D = await import(new URL('dress.js', K));
const DRESSED = ['barracks', 'barracks_night', 'hospital', 'stadium', 'wiener_house', 'mansion', 'outpost'];
const build = (id, tier, opt = {}) => { const gfx = new G.GraphicsSettingsManager(G.codeOf(tier), { navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', hardwareConcurrency: 8 } });
  return Wm.buildWorld({ tex: { canvas: () => null } }, MAPS[id], new THREE.Scene(), gfx.q, { ...gfx.worldOpts(), bakeK: 2, probes: false, streamDelay: 1e9, ...opt }); };
const headsOf = (B) => { const { w, d } = B, hr = Float32Array.from(B.h), roofG = new Float32Array(w * d).fill(-99); D.raiseBuildings(B, hr, (m) => Wm.MAT_LIST[m]);
  for (const [x0, z0, x1, z1, rh] of B.roofs || []) for (let z = Math.max(0, z0); z < Math.min(d, z1); z++) for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) roofG[z * w + x] = Math.max(roofG[z * w + x], rh);
  return I.doorHeads({ B, hr, flag: B.flag, roofG, matName: (m) => Wm.MAT_LIST[m] }).filter((o) => o.y1 - o.y0 > 0.05); };
// a level shot across the doorway at height y, from 2 m out on one side to 2 m out on the other
const across = (W, o, y) => { const a = o.axis ? { x: o.cx - 2, y, z: o.cz } : { x: o.cx, y, z: o.cz - 2 }, dr = o.axis ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 }; return { a, dr, hit: W.ray(a, dr, 4) }; };
let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);

export default async function () {
  if (!Wm.MAT_LIST) { check('world.js exports MAT_LIST for the door-head check', false); return; }
  const over = [], under = [], pen = [], same = [], drawn = [], counts = [];
  for (const id of DRESSED) {
    const W = build(id, 'ultra'), W0 = build(id, 'ultra', { headBlock: false }), heads = headsOf(MAPS[id].build()); counts.push(`${id} ${heads.length}`);
    if (!heads.length) over.push(id + ': no heads');
    for (const o of heads) {
      const hi = across(W, o, Math.min(o.y1 - 0.1, o.y0 + 0.4)), lo = across(W, o, o.fl + 1.6);
      if (!hi.hit || Math.abs(hi.hit.t - 1.5) > 0.1) over.push(`${id} ${o.cx},${o.cz} ${hi.hit ? hi.hit.t.toFixed(2) : 'none'}`);
      if (lo.hit && lo.hit.t < 2.5) under.push(`${id} ${o.cx},${o.cz}`);
      if (hi.hit) { const th = W.thickness(hi.a, hi.dr, hi.hit.t); if (!(th > 0.9 && th < 1.2)) pen.push(`${id} ${th}`); }
    }
    // nothing else moves: spawns, sites, zones, buy areas, paths and standing eye lines between random cells
    const J = (X) => JSON.stringify([X.B.spawns, X.B.duel, X.B.sites, X.B.zones, X.B.buy]); let ch = J(W) !== J(W0) ? 1 : 0;
    const B = W.B, open = []; for (let i = 0; i < B.w * B.d; i++) if (B.flag[i] === 2) open.push(i);
    for (let k = 0; k < 2500; k++) { const i = open[Math.floor(rnd() * open.length)], j = open[Math.floor(rnd() * open.length)], P = (c) => { const x = c % B.w + 0.5, z = Math.floor(c / B.w) + 0.5; return { x, y: W.groundAt(x, z, 50, 0.1) + 1.62, z }; };
      const a = P(i), b = P(j); if (W.los(a, b) !== W0.los(a, b)) ch++; if (k < 60 && JSON.stringify(W.path(a, b)) !== JSON.stringify(W0.path(a, b))) ch++; }
    if (ch) same.push(`${id} ${ch}`);
    W.dispose(); W0.dispose();
    // every tier draws the heads (a vertex at each head's top corners) and stops rounds at them
    for (const tier of ['potato', 'ultra']) { const V = build(id, tier), pts = []; V.group.traverse((m) => { if (m.isMesh && m.geometry.attributes.position) pts.push(m.geometry.attributes.position.array); });
      const has = (x, y, z) => pts.some((a) => { for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i] - x) < 2e-3 && Math.abs(a[i + 1] - y) < 2e-3 && Math.abs(a[i + 2] - z) < 2e-3) return true; return false; });
      let miss = 0, stop = 0; for (const o of heads) { if (!has(o.cx - o.sx / 2, o.y1, o.cz - o.sz / 2) || !has(o.cx + o.sx / 2, o.y1, o.cz + o.sz / 2)) miss++; if (across(V, o, o.y0 + 0.2).hit) stop++; }
      if (miss || stop !== heads.length) drawn.push(`${id}/${tier} missing ${miss}, stopping ${stop}/${heads.length}`); V.dispose(); }
  }
  check('a shot over a doorway\'s head hits the wall drawn there', over.length === 0, over.slice(0, 4).join(' | ') || counts.join(', '));
  check('a shot through the doorway under its head still passes', under.length === 0, under.slice(0, 4).join(' | '));
  check('a doorway\'s head costs a round its full depth (about 1 m), not a sliver', pen.length === 0, pen.slice(0, 4).join(' | '));
  check('the heads move no spawn, site, zone, buy area, path or standing eye line', same.length === 0, same.join(' | '));
  check('Potato and Ultra both draw every doorway\'s head and both stop rounds there', drawn.length === 0, drawn.join(' | '));
  // the copied maps and the club have no heads at all (they set no B.interior)
  { const bad = []; for (const id of ['dust', 'spaghettown', 'bazaar', 'overpants', 'nuke', 'ship', 'crust', 'yacht', 'range', 'town', 'club', 'climb']) { const B = MAPS[id].build(); if (B.interior) bad.push(id); }
    check('the copied maps, the club and Climb get no doorway heads', bad.length === 0, bad.join(' ')); }
}
