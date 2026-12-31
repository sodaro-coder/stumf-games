// The original maps' rooms, tracks and furniture (interior.js) and their light on every tier: what was added is looks
// only (the grid is untouched and every added piece lies against a wall or a block, flat on the floor or over a door's
// head), the copied maps and the club get none of it, and the Performance tiers light a night map's rooms without a
// texture read of their own.
import { check } from './env.mjs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K)), Wm = await import(new URL('world.js', K)), G = await import(new URL('graphics.js', K)), I = await import(new URL('interior.js', K));
const COPIED = ['dust', 'spaghettown', 'bazaar', 'overpants', 'nuke', 'ship', 'crust', 'yacht', 'range', 'town'];
const DRESSED = ['barracks', 'barracks_night', 'hospital', 'stadium', 'wiener_house', 'mansion', 'outpost'];
const build = (id, tier, hook) => { const gfx = new G.GraphicsSettingsManager(G.codeOf(tier), { navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', hardwareConcurrency: 8 } }); let B = null;
  const def = { ...MAPS[id], build: () => { B = MAPS[id].build(); if (hook) hook(B); return B; } };
  const W = Wm.buildWorld({ tex: { canvas: () => null } }, def, new THREE.Scene(), gfx.q, { ...gfx.worldOpts(), bakeK: 2, probes: false, streamDelay: 1e9 }); return { W, B }; };

export default async function () {
  // 1. nothing anyone walks on, shoots through or plans a path over changes: the grid after the world is built (dressing included) is the grid the map wrote
  { const bad = [];
    for (const id of DRESSED.concat(['climb'])) { const B0 = MAPS[id].build(), { W, B } = build(id, 'ultra'), { W: W2, B: B2 } = build(id, 'ultra', (b) => { delete b.interior; delete b.tracks; delete b.furnish; delete b.interiorSkip; });   // (the world moves spawns out of each other's sight itself: compared with the same map built undressed)
      const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
      if (!same(B0.h, B.h) || !same(B0.mat, B.mat) || !same(B0.flag, B.flag) || JSON.stringify([B2.spawns, B2.sites, B2.zones, B2.buy, B2.duel, B2.breaks]) !== JSON.stringify([B.spawns, B.sites, B.zones, B.buy, B.duel, B.breaks])) bad.push(id);
      W.dispose(); W2.dispose(); }
    check('dressing the original maps changes no cell, spawn, site, zone or buy area', bad.length === 0, bad.join(' ')); }
  // 2. every piece the room, track and furniture passes add is off the playable space: flat on the floor, over a doorway's
  //    head, or against something solid at least as tall (within 0.65 m: a chair or a bin by a wall), or a small thing on a block
  { const out = [], counts = [];
    for (const id of DRESSED) {
      const { W, B } = build(id, 'ultra', (b) => { b._dressLog = []; }), { w, d, h, flag } = B, log = B._dressLog;
      const cell = (x, z) => { const ix = Math.floor(x), iz = Math.floor(z); return ix < 0 || iz < 0 || ix >= w || iz >= d ? -1 : iz * w + ix; };
      const solidNear = (x, z, y, r) => { for (let zz = Math.floor(z - r); zz <= Math.floor(z + r); zz++) for (let xx = Math.floor(x - r); xx <= Math.floor(x + r); xx++) { const i = cell(xx + 0.5, zz + 0.5); if (i < 0) return true; if (flag[i] === 0 && h[i] >= y - 0.3) { const dx = Math.max(xx - x, 0, x - xx - 1), dz = Math.max(zz - z, 0, z - zz - 1); if (Math.hypot(dx, dz) <= r) return true; } } return false; };
      let bad = 0, first = '';
      for (const [k, bb] of log) {
        const { min, max } = bb; let fl = Infinity;
        for (let x = min.x + 0.01; x <= max.x; x += Math.max(0.2, (max.x - min.x) / 6)) for (let z = min.z + 0.01; z <= max.z; z += Math.max(0.2, (max.z - min.z) / 6)) { const i = cell(x, z); if (i >= 0 && flag[i] !== 0) fl = Math.min(fl, h[i]); }
        if (fl !== Infinity && max.y <= fl + 0.12) continue;   // flat on the floor (tracks, thresholds, a fallen magazine)
        if (fl !== Infinity && min.y >= fl + I.DOOR_HEAD - 0.01) continue;   // over a doorway's head
        const ci = cell((min.x + max.x) / 2, (min.z + max.z) / 2);
        if (ci >= 0 && flag[ci] === 0 && Math.max(max.x - min.x, max.z - min.z) <= 0.6 && max.y - min.y <= 0.6 && h[ci] <= min.y + 0.05) continue;   // a small thing on a block (a lamp, a screen, a kettle)
        if ([[min.x, min.z], [max.x, min.z], [min.x, max.z], [max.x, max.z]].every(([x, z]) => solidNear(x, z, max.y, 0.65))) continue;   // against or on something solid
        bad++; if (!first) first = `${k} ${min.toArray().map((v) => v.toFixed(2))} ${max.toArray().map((v) => v.toFixed(2))}`;
      }
      counts.push(`${id} ${log.length}`); if (bad) out.push(`${id}: ${bad} (${first})`); W.dispose();
    }
    check('every added piece in the dressed maps is flat on the floor, over a door, or against something solid', out.length === 0, out.join(' | ') || counts.join(', ')); }
  // 3. the copied maps and the club are left exactly as they were: no rooms, tracks or furniture, no corner lamp light
  { const bad = [];
    for (const id of COPIED.concat(['club'])) { const B = MAPS[id].build(); if (B.interior || B.tracks || B.furnish || B.roomLamps || B.interiorSkip) bad.push(id + ' sets'); }
    for (const id of ['dust', 'club']) for (const tier of ['potato', 'ultra']) { const { W, B } = build(id, tier, (b) => { b._dressLog = []; }); if (B._dressLog.length || W.chunks.some((c) => c.material.defines && c.material.defines.VLAMP !== undefined)) bad.push(id + '/' + tier); W.dispose(); }
    check('the copied maps and the club get no dressed rooms, tracks, furniture or corner lamp light', bad.length === 0, bad.join(' ')); }
  // 4. Performance tiers: a night map's rooms are lit through the corners of its faces (they were black at Potato), with no texture read added
  { const { W } = build('mansion', 'potato'), lit = W.chunks.filter((c) => c.material.defines && c.material.defines.VLAMP !== undefined && c.geometry.attributes.vlamp);
    let mx = 0; for (const c of lit) { const a = c.geometry.attributes.vlamp.array; for (let i = 0; i < a.length; i++) if (a[i] > mx) mx = a[i]; }
    const tex = W.chunks.some((c) => c.material.defines && c.material.defines.LAMPS !== undefined);
    check('Potato lights the mansion\'s rooms by face corners (a lamp texture only on the tiers that read one)', lit.length > 0 && mx > 40 && !tex, `${lit.length} chunks, brightest ${mx}`); W.dispose();
    const U = build('mansion', 'ultra').W; check('Ultra keeps the lamp texture and needs no corner light', U.chunks.some((c) => c.material.defines && c.material.defines.LAMPS !== undefined) && !U.chunks.some((c) => c.geometry.attributes.vlamp)); U.dispose(); }
  // 5. the rooms nobody could see into are lit: the dawn barracks' huts, the outpost's posts, the arena's blast tank (and only it there)
  { const fx = (id) => { const { W } = build(id, 'high'); const n = []; W.group.traverse((o) => { if (o.isMesh && o.geometry.type === 'BoxGeometry' && o.geometry.parameters.width === 0.5 && o.geometry.parameters.height === 0.06) n.push([o.position.x, o.position.z]); }); W.dispose(); return n; };
    const b = fx('barracks'), o = fx('outpost'), s = fx('stadium');
    check('the dawn barracks (armory too), the outpost\'s three posts and the arena\'s blast tank have their room lamps', b.filter(([x, z]) => x > 46 && z > 38).length >= 3 && o.length >= 3 && s.length > 0 && s.every(([x, z]) => x > 38 && x < 52 && z < 9), `${b.length} ${o.length} ${s.length}`); }
  // 6. the snow map reads: the sun at least twice the sky's light, the shade blue, the fog darker than fresh snow, tracks across the valley
  { const B = MAPS.outpost.build(), c = (hex) => new THREE.Color(hex), lum = (k) => 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b, sun = c(B.sunColor).multiplyScalar(B.sunI / Math.PI), sky = c(B.amb[0]).multiplyScalar(1.45 * B.ambI / Math.PI), fog = c(B.fog);
    check('Post 7: sun over twice the sky\'s light, a blue sky in the shade, fog greyer than the snow, tracks to follow', lum(sun) > 2 * lum(sky) && sky.b > sky.r * 1.15 && lum(fog) < 0.75 && B.tracks.length >= 3, `${(lum(sun) / lum(sky)).toFixed(2)} ${(sky.b / sky.r).toFixed(2)} ${lum(fog).toFixed(2)}`); }
  // 7. the hospital is green again: mint walls over a green dado
  { const B = MAPS.hospital.build(), t = new THREE.Color(B.photos.plaster[2]);
    check('St. Mercy: mint plaster (green over red and blue) and a green dado to rail height', t.g > t.r && t.g > t.b && B.interior.dado === 'green'); }
}
