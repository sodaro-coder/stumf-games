// phone6: the ten copied maps keep live's roof tiles under their roofs (Nuke's alcove went flat plaster); the story maps keep the plaster
// ceiling; the club's is a suspended ceiling (flat plaster read as one pink lid at phone size).
import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K)), Wm = await import(new URL('world.js', K)), G = await import(new URL('graphics.js', K));
const AND = 'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const build = (id, tier, ua = AND) => { const gfx = new G.GraphicsSettingsManager(G.codeOf(tier), { navigator: { userAgent: ua, hardwareConcurrency: 8, maxTouchPoints: 5 } });
  return Wm.buildWorld({ tex: { canvas: () => null } }, MAPS[id], new THREE.Scene(), gfx.q, { ...gfx.worldOpts(), bakeK: 2, probes: false, streamDelay: 1e9 }); };
const roofsOf = (W) => { const r = []; W.group.traverse((o) => { if (o.isMesh && o.name === 'roofs') r.push(o); }); return r; };
export default async function () {
  console.log('phone6: copied maps as live, ceilings, puddles in shade, wall trims, gun feel, far guns');
  check('the copied-map list is the ten maps copied from another game', Wm.COPIED.size === 10 && ['dust', 'spaghettown', 'bazaar', 'overpants', 'nuke', 'ship', 'crust', 'yacht', 'range', 'town'].every((m) => Wm.COPIED.has(m) && MAPS[m]));
  for (const tier of ['low', 'high']) {
    for (const id of ['nuke', 'town', 'range']) { const W = build(id, tier), R = roofsOf(W); check(`${tier}: ${id}: plain roofs show tiles from below too (no plaster ceiling, as live)`, R.length > 0 && !R.some((o) => o.userData.ceiling) && (R[0].userData.roofs || []).every((r) => !r.ceil)); W.dispose(); }
    for (const id of ['mansion', 'barracks']) { const W = build(id, tier), R = roofsOf(W); check(`${tier}: ${id}: story rooms keep their plaster ceiling`, R.some((o) => o.userData.ceiling)); W.dispose(); }
  }
  check('the club ceiling is the painted suspended-ceiling set (not flat plaster)', (MAPS.club.build().photos || {})['^plaster'] && MAPS.club.build().photos['^plaster'][0] === 'ceiling');
  { const src = readFileSync(new URL('world.js', K), 'utf8'), l = src.split('\n').find((x) => x.includes('vec3 env = mix(gndCol')), i = src.indexOf(l), nx = src.slice(i, src.indexOf('\n', src.indexOf('\n', i) + 1));
    check('the sky reflected in smooth ground is dimmed in shade and under cover (pale blotches on shaded asphalt)', /col \+= env \* Fv[^;]*mix\(0\.25, 1\.0, vis\)[^;]*min\(1\.0, gi\)/.test(nx)); }
  { const src = readFileSync(new URL('dress.js', K), 'utf8');
    check('dressing boxes scale each face by its own size (a long dado no longer squeezes its texture into sideways streaks)', /su = \[sz, sz, sx, sx, sx, sx\], sv = \[sy, sy, sz, sz, sy, sy\]/.test(src) && !/big = Math\.max\(sx, sy, sz\)/.test(src));
    const ph = MAPS.hospital.build().photos; check('the hospital dado is painted plaster (the scan set the walls already load, tinted green)', ph.green && ph.green[0] === 'sc_plaster' && ph.plaster[0] === 'sc_plaster'); }
}
