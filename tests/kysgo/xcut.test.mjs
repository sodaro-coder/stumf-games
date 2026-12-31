// What the people cost (worker xcut): culling with one sphere a body, no shadow draws for the small parts, the joined
// low level (one draw, one shared program), the caster mesh on the shadowLo tiers, the level by size on screen and the
// nearest-N cap; and the small fixes (spent cases follow the profile, rigFor / tickDecoys make nothing per frame).
// Checked in node: no GPU, so the atlas is drawn through a stand-in renderer; the pictures and counts are in the rig.
import { readFileSync, existsSync } from 'node:fs';
import { check } from './env.mjs';
const K = new URL('../../kysgo/', import.meta.url), DIR = new URL('models/people/', K);

export default async function () {
  console.log('people cost: culling, shadow draws, the joined low level, levels by size');
  const THREE = await import(new URL('../sdk/three.module.min.js', K)), PP = await import(new URL('people.js', K)), C = await import(new URL('chars.js', K)), G = await import(new URL('graphics.js', K)), S = await import(new URL('skins.js', K));
  const f0 = globalThis.fetch; globalThis.fetch = async (u) => { const p = new URL(String(u).replace(/^models\/people\//, ''), DIR); if (!existsSync(p)) return { ok: false }; const b = readFileSync(p); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
  try {
    for (const l of [0, 1, 2]) await PP.loadPeople(['man_op', 'man_gloves'], l);
    const meta = JSON.parse(readFileSync(new URL('man_op.json', DIR), 'utf8')), bones = () => meta.bones.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
    PP.setPeopleTier('xbox'); const bs = bones(), ms = PP.personMeshes('man_op', bs, { hq: true, look: S.AGENT_BY_ID.a_t_ops.look.person, lod: 1 }), sph = PP.cullSphere(bs[0]);
    check('every skinned mesh of a person is culled, with the one sphere of its body (1.3 m round its hips)', ms.every((m) => m.frustumCulled && m.boundingSphere === sph) && sph.radius === 130);
    const cast = ms.filter((m) => m.userData.caster), joinT = meta.lod[2].parts.filter((p) => !p.soft && p.kind !== 'teeth').reduce((t, p) => t + p.tris, 0);
    check('Xbox Optimized: one joined low mesh casts for the body, seen by the shadow camera only', cast.length === 1 && cast[0].layers.mask === 1 << G.CASTER_LAYER && cast[0].geometry.index.count / 3 === joinT, `${cast.length} caster, ${cast[0] && cast[0].geometry.index.count / 3} of ${joinT} triangles`);
    for (const m of ms) m.layers.enable(G.CASTER_LAYER);   // (what graphics.js markCaster does)
    check('none of the parts drawn casts on that tier (the joined mesh does it for them)', ms.filter((m) => !m.userData.caster).every((m) => !(m.layers.mask & (1 << G.CASTER_LAYER))));
    PP.setPeopleTier('ultra'); const mu = PP.personMeshes('man_op', bones(), { hq: true, lod: 0 }); for (const m of mu) m.layers.enable(G.CASTER_LAYER);
    const small = mu.filter((m) => m.userData.part && (m.userData.part.soft || /^(eye|teeth)$/.test(m.userData.part.kind)));
    check('Ultra: no caster mesh; the parts cast, but never the brows, lashes, eyes, teeth or tongue', !mu.some((m) => m.userData.caster) && small.length === 5 && small.every((m) => !(m.layers.mask & 4)) && mu.filter((m) => m.userData.part.kind === 'skin').every((m) => m.layers.mask & 4), small.map((m) => m.name).join(','));
    PP.setPeopleTier('xbox'); PP.setPeopleRenderer(null);
    check('without a renderer the joined level says it never will be (the parts stay)', PP.personMeshes('man_op', bones(), { hq: true, lod: 3 }) === false);
    // the joined level through a stand-in renderer: the parts' textures marked as arrived
    let draws = 0; const fakeR = { getRenderTarget: () => null, setRenderTarget() {}, getClearColor: (c) => c, getClearAlpha: () => 1, setClearColor() {}, clear() {}, render() { draws++; } };
    PP.setPeopleRenderer(fakeR);
    const joinOf = (look) => { const pm = PP.personMeshes('man_op', bones(), { hq: true, look, lod: 2 }); for (const m of pm) { if (m.material.map) m.material.map.image = { width: 1, height: 1 }; const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; if (m.material.onBeforeCompile) m.material.onBeforeCompile(sh, null); if (sh.uniforms.pTone) sh.uniforms.pTone.value.image = { width: 1, height: 1 }; } return PP.personMeshes('man_op', bones(), { hq: true, look, lod: 3 }); };
    const A = S.AGENT_BY_ID.a_ct_swat.look.person, B = { ...A, tint: { ...A.tint, top: '#3c4e66', legs: '#2c3442' } }, ja = joinOf(A), jb = joinOf(B);
    const ok = Array.isArray(ja) && ja.length === 1 && ja[0].userData.lod === 3; const g = ok && ja[0].geometry, uv = g && g.attributes.uv.array;
    check('the joined low level is one skinned mesh with every part but brows, lashes and teeth, its uv inside the atlas', ok && g.index.count / 3 === joinT && [...uv].every((v) => v > 0 && v < 1) && g.attributes.pk && g.attributes.scalp, ok ? `${g.index.count / 3} triangles` : String(ja));
    check('its atlas is drawn once a look, a tile a part (in one go, on the GPU)', draws === 2 * meta.lod[2].parts.filter((p) => !p.soft && p.kind !== 'teeth').length && PP.atlasCount() === 2, `${draws} tiles, ${PP.atlasCount()} atlases`);
    const sh = (m) => { const s = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; m.onBeforeCompile(s, null); return s; }, sa = ok && sh(ja[0].material);
    check('its shader: per-part values from uniform arrays in the vertex shader, folds, skin and hair light, sRGB decoded, lit like the world', ok && /vPI = pC\[pi\]/.test(sa.vertexShader) && /vRest = position;/.test(sa.vertexShader) && /pFoldH\(vRest\)/.test(sa.fragmentShader) && /pDirect\(directLight, geometryNormal/.test(sa.fragmentShader) && /pow\(\(sampledDiffuseColor\.rgb \+ 0\.055\) \/ 1\.055/.test(sa.fragmentShader) && /shTex/.test(sa.fragmentShader) && /reflectedLight\.indirectSpecular \*= vPI\.z/.test(sa.fragmentShader) && sa.uniforms.pC.value.length === 12);
    check('two looks on one body that differ only in dye share one program (two materials, two atlases)', ok && Array.isArray(jb) && ja[0].material !== jb[0].material && ja[0].material.customProgramCacheKey() === jb[0].material.customProgramCacheKey());
    { const mime = S.AGENT_BY_ID.a_ct_mime.look.person; await PP.loadPeople([mime.n], 2); const mm = (() => { const b2 = JSON.parse(readFileSync(new URL(mime.n + '.json', DIR), 'utf8')).bones.map((n) => { const b = new THREE.Bone(); b.name = n; return b; }); const pm = PP.personMeshes(mime.n, b2, { hq: true, look: mime, lod: 2 }); for (const m of pm) { if (m.material.map) m.material.map.image = { width: 1 }; const s = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; m.material.onBeforeCompile(s, null); if (s.uniforms.pTone) s.uniforms.pTone.value.image = { width: 1 }; } return PP.personMeshes(mime.n, b2.map((x) => { const b = new THREE.Bone(); b.name = x.name; return b; }), { hq: true, look: mime, lod: 3 }); })();
      const sm = Array.isArray(mm) && sh(mm[0].material);
      check('a look with a pattern keeps it on its own part at the joined level (the mime\'s hoops), in a program of its own', !!sm && /if \(abs\(vPk - \d+\.0\) < 0\.5\) \{ float ps = vRest\.z/.test(sm.fragmentShader) && mm[0].material.customProgramCacheKey() !== (ok && ja[0].material.customProgramCacheKey())); }
    PP.setPeopleRenderer(null); PP.setPeopleTier('ultra');
    // levels by size on screen, nearest-N
    const pp = { near: 1, far: 2, at: 6, full: 2 }, rig = (z, vis = true) => ({ person: { n: 'man_op' }, personLod: 2, g: { position: new THREE.Vector3(0, 0, z), scale: new THREE.Vector3(1, 1, 1), visible: vis } });
    const rs = [rig(-3), rig(-4), rig(-5), rig(-1, false), rig(-40)]; C.peopleRank(rs, 0, 0, pp.full);
    check('only the nearest people.full visible bodies may take the near level (your own hidden body takes no place)', rs[0].pTop && rs[1].pTop && !rs[2].pTop && !rs[3].pTop && !rs[4].pTop);
    const ppm = 1080 / (2 * Math.tan(73.74 * Math.PI / 360)), lv = (r, d, k = ppm) => { const v = C.personPick(r, d, k, pp); return v === 3 ? 2 : v; };   // (3: the far level joined, as it is here once its file is in)
    check('on the reference screen the near level ends at people.at metres, 12% either side; a body past the cap takes the far level wherever it stands', lv(rs[0], 5.2) === 1 && lv(rs[0], 6.5) === 1 && lv(rs[0], 6.9) === 2 && lv(rs[0], 6.0) === 2 && lv(rs[0], 5.2) === 1 && lv(rs[2], 3) === 2);
    const z = rig(-3); z.pTop = true; check('a 4x scope keeps a body at 20 m on the near level; half the render height lets go at half the distance', lv(z, 20, ppm * 4) === 1 && (() => { const h = rig(-3); h.pTop = true; return lv(h, 3.3, ppm / 2) === 2; })());
    check('Xbox Optimized: the four nearest may be near; the level line is still 6 m on a 1080-line screen', G.PROFILES.xbox.people.full === 4 && G.PROFILES.xbox.people.at === 6);
    // the small fixes
    const GF = await import(new URL('gunfx.js', K)), BL = await import(new URL('ballistics.js', K)), fx = GF.createGunFx({ scene: new THREE.Scene(), hq: true, casings: () => 5 }), fy = GF.createGunFx({ scene: new THREE.Scene(), hq: true });
    for (let i = 0; i < 40; i++) { fx.eject(0, 1.4, 0, 1, 0.4, 0.3, 3, BL.calOf('m4a4')); fy.eject(0, 1.4, 0, 1, 0.4, 0.3, 3, BL.calOf('m4a4')); }
    check('spent cases on the ground follow the profile\'s casings (it was never read: always 28)', fx.stats().cases === 5 && fy.stats().cases === 28, `${fx.stats().cases} / ${fy.stats().cases}`);
    const src = readFileSync(new URL('game.js', K), 'utf8');
    check('game: the profile\'s casings reach the effects; tickDecoys makes no set, key list or key string a frame; rigFor checks its inputs before building a key', /casings: \(\) => P\.casings/.test(src) && !/\[\.\.\.decoys\.keys\(\)\]/.test(src) && !/toFixed\(2\) \+ ':' \+ e\.z/.test(src) && /if \(r0 && r0\.kA === agentId && r0\.kT === team/.test(src));
    const mo = readFileSync(new URL('models.js', K), 'utf8'); check('a gun in a third-person hand is culled (its merged parts too); the first-person gun never is', /o\.castShadow = !hands; o\.frustumCulled = !hands;/.test(mo) && /m\.frustumCulled = list\[0\]\.frustumCulled;/.test(mo));
  } finally { globalThis.fetch = f0; PP.setPeopleRenderer(null); }
}
