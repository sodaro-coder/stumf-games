// phone5: weak phones (Performance / Potato, where a weak Android lands): bodies, guns and props take the room's lamp light (they stood
// pure black in the Mansion) from the same bake the walls carry on their corners, read as a texture by those few pixels only; the
// underside of a plain roof is the plaster ceiling on every tier (Performance showed the red-brown roof tiles overhead).
import { check } from './env.mjs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K)), Wm = await import(new URL('world.js', K)), G = await import(new URL('graphics.js', K));
const AND = 'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const build = (id, tier, ua = AND) => { const gfx = new G.GraphicsSettingsManager(G.codeOf(tier), { navigator: { userAgent: ua, hardwareConcurrency: 8, maxTouchPoints: 5 } });
  return Wm.buildWorld({ tex: { canvas: () => null } }, MAPS[id], new THREE.Scene(), gfx.q, { ...gfx.worldOpts(), bakeK: 2, probes: false, streamDelay: 1e9 }); };
export default async function () {
  console.log('phone5: weak phones: lamp light on bodies, plaster ceilings');
  for (const tier of ['low', 'potato']) {
    const W = build('mansion', tier), L = Wm.LIGHT, t = L.lampTex.value, d = t && t.image && t.image.data;
    let mx = 0; if (d) for (let i = 0; i < d.length; i += 4) mx = Math.max(mx, d[i]);
    check(`${tier}: the Mansion's lamp bake reaches bodies, guns and props (lampInfo on, a ${MAPS.mansion.build().w * 2}-wide texture with light in it)`, L.lampInfo.value.x === 1 && t.isDataTexture && t.image.width === MAPS.mansion.build().w * 2 && mx > 40, `info ${L.lampInfo.value.x}, ${t && t.image && t.image.width}, max ${mx}`);
    check(`${tier}: the walls and floors still carry it on their corners (no lamp texture read in the surface shader)`, W.chunks.some((c) => c.material.defines && c.material.defines.VLAMP !== undefined) && !W.chunks.some((c) => c.material.defines && c.material.defines.LAMPS !== undefined));
    let ceil = null; W.group.traverse((o) => { if (o.isMesh && o.name === 'roofs' && o.userData.ceiling) ceil = o; });
    check(`${tier}: plain roofs have a plaster ceiling underneath (not roof tiles), lit by its room's lamps`, ceil && ceil.geometry.attributes.position.count >= 4 && (ceil.userData.roofs || []).some((r) => r.ceil) && ceil.geometry.attributes.vlamp && Math.max(...ceil.geometry.attributes.vlamp.array) > 20, ceil ? 'lamp ' + (ceil.geometry.attributes.vlamp ? Math.max(...ceil.geometry.attributes.vlamp.array) : 'none') : 'no ceiling mesh');
    W.dispose();
  }
  { const W = build('dust', 'low'); check('a map with no lamps (Dust) keeps the body lamp off on Performance', Wm.LIGHT.lampInfo.value.x === 0); W.dispose(); }
  { const W = build('mansion', 'high'), t = Wm.LIGHT.lampTex.value; check('Medium and up: unchanged (the lamp texture is the surfaces\' own, LAMPS in the surface shader)', Wm.LIGHT.lampInfo.value.x === 1 && W.chunks.some((c) => c.material.defines && c.material.defines.LAMPS !== undefined) && t.isDataTexture); W.dispose(); }
}
