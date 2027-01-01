// fair2: soldiers as easy to spot on every tier as live in the club and at the stadium (rig table in fair2_NOTES), and the weak tiers' lamp pool without a straight edge.
// Performance / Potato carry the lamps' light on face corners; a big face where a lamp's light varies is now cut into ~1.25 m cells that each read the bake at their corners.
import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K)), Wm = await import(new URL('world.js', K)), G = await import(new URL('graphics.js', K));
const AND = 'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const gfxOf = (tier, ua) => new G.GraphicsSettingsManager(G.codeOf(tier), { navigator: { userAgent: ua, hardwareConcurrency: 8, maxTouchPoints: 0 } });
// the corner light a floor point gets: the upward triangle under (x, z), its three corners' vlamp blended (what the GPU interpolates)
function floorLamp(W, x, z) {
  let best = null, by = -1e9;
  for (const c of W.chunks) { const a = c.geometry.attributes.vlamp, p = c.geometry.attributes.position, ix = c.geometry.index; if (!a || !ix) continue;
    for (let t = 0; t < ix.count; t += 3) { const i0 = ix.getX(t), i1 = ix.getX(t + 1), i2 = ix.getX(t + 2), x0 = p.getX(i0), z0 = p.getZ(i0), x1 = p.getX(i1), z1 = p.getZ(i1), x2 = p.getX(i2), z2 = p.getZ(i2);
      const d = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2); if (Math.abs(d) < 1e-9) continue;
      const l0 = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / d, l1 = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) / d, l2 = 1 - l0 - l1; if (l0 < -1e-6 || l1 < -1e-6 || l2 < -1e-6) continue;
      const y = l0 * p.getY(i0) + l1 * p.getY(i1) + l2 * p.getY(i2), ys = [p.getY(i0), p.getY(i1), p.getY(i2)]; if (Math.max(...ys) - Math.min(...ys) > 0.05 || y < by) continue;   // the top flat surface there
      by = y; best = [0, 1, 2].reduce((s, k) => s + l0 * a.getComponent(i0, k) + l1 * a.getComponent(i1, k) + l2 * a.getComponent(i2, k), 0); } }
  return best;
}
export default async function () {
  console.log('fair2: soldier visibility between tiers, the weak tiers\' lamp pool');
  { const gfx = gfxOf('low', AND), W = Wm.buildWorld({ tex: { canvas: () => null } }, MAPS.stadium, new THREE.Scene(), gfx.q, { ...gfx.worldOpts(), bakeK: 2, probes: false, streamDelay: 1e9 });
    // the street lamp at (6, 30): its pool falls off round it. Before, one corner of the road's big face carried it over the face's whole triangle: 8 m up the road
    // (towards the camera at the T spawn) still had 70-100% of the light next to the post, ending at the quad's diagonal
    const at = (dz) => floorLamp(W, 6.6, 30 - dz), near = at(0.8), mid = at(4), far = at(8), side = floorLamp(W, 1.5, 22);
    check('stadium, Performance: the lamp pool falls off round the post (4 m: under 60% of beside it, 8 m: under 20%), no lit wedge out to the face\'s diagonal', near > 0.05 && mid < near * 0.6 && far < near * 0.2 && side < near * 0.2, `beside ${near && near.toFixed(3)}, 4 m ${mid && mid.toFixed(3)}, 8 m ${far && far.toFixed(3)}, 8.5 m to the side ${side && side.toFixed(3)}`);
    let tris = 0; for (const c of W.chunks) tris += (c.geometry.index ? c.geometry.index.count : c.geometry.attributes.position.count) / 3;
    check('stadium, Performance: the cells cost triangles only near lamps (world 34,078 before, about 35,700 now; node) and no extra draws', tris < 37000 && W.chunks.length === 15, `${Math.round(tris)} triangles, ${W.chunks.length} chunks`); }
  { const w = readFileSync(new URL('world.js', K), 'utf8'), gj = readFileSync(new URL('game.js', K), 'utf8');
    check('weak-tier bodies: a tenth of the composite\'s floor (shade1 had 0.4; it greyed them to the club\'s wall brightness), none in the club kept as live', /vec3\(0\.0048, 0\.006, 0\.0092\) \* 0\.1 \* \(1\.0 - lampInfo\.y\)/.test(w));
    check('club (kept as live), weak tiers only: bodies get half the club\'s key light from above, as live lit them', /#if defined\( KYS_BODY \) && defined\( TONE_MAPPING \)\s*litVis = mix\(litVis, 1\.0, 0\.5 \* lampInfo\.y\);/.test(w));
    check('club (kept as live): its walls keep live\'s sheen under the roof and draw no weathering stains (the brick was 0.65 L* darker than live on Medium and up)', /mix\(mix\(0\.25, 1\.0, vis\) \* min\(1\.0, gi\), 1\.0, shInfo\.z\)/.test(w) && /LIGHT\.shInfo\.value\.set\(1 \/ w, 1 \/ d, AS_LIVE\.has\(def\.id\) \? 1 : 0, 0\)/.test(w) && /const wxOn = [^;]*&& !AS_LIVE\.has\(def\.id\);/.test(w));
    check('Ultra: the wide occlusion ring at 0.3 (stadium CT/T on Ultra were just under live)', /return \(1\.0 - o \/ 8\.0 \* 0\.3\) \* \(1\.0 - o2 \/ 8\.0 \* 0\.35\);/.test(gj)); }
}
