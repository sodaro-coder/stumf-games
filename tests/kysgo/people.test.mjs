// The realistic people's materials (kysgo/people.js): every person builds at every shading level, the shader additions
// land on the hooks three's shader offers (a three.js update that renames one must fail here, not silently draw plain
// people), each tier loads the texture size it is meant to, and dyes still colour cloth and hair.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { check } from './env.mjs';
const ROOT = new URL('../../kysgo/', import.meta.url), DIR = new URL('models/people/', ROOT);
export default async function people() {
  console.log('people: materials, tiers, dyes');
  const THREE = await import(new URL('../sdk/three.module.min.js', ROOT)); const PP = await import(new URL('people.js', ROOT)); const S = await import(new URL('skins.js', ROOT));
  const f0 = globalThis.fetch; globalThis.fetch = async (u) => { const p = new URL(String(u).replace(/^models\/people\//, ''), DIR); if (!existsSync(p)) return { ok: false }; const b = readFileSync(p); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
  const names = readdirSync(DIR).filter((n) => n.endsWith('.bin')).map((n) => n.replace('.bin', '')); await PP.loadPeople(names);
  check('all twelve people load', names.length === 12 && names.every(PP.personReady), names.length);
  const bones = (meta) => meta.bones.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
  const metas = Object.fromEntries(names.map((n) => [n, JSON.parse(readFileSync(new URL(n + '.json', DIR), 'utf8'))]));
  // a compile without a GPU: three's own standard shader text through the material's hook
  const compile = (m) => { const lib = m.isMeshStandardMaterial ? THREE.ShaderLib.standard : THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }; m.onBeforeCompile(sh, null); return sh; };
  const looks = S.AGENTS.filter((a) => a.look.person).map((a) => a.look.person);
  for (const tier of ['ultra', 'high', 'xbox', 'medium', 'low']) { PP.setPeopleTier(tier); const T = PP.peopleTier(); let bad = '', n = 0, sizes = new Set(), files = new Set();
    for (const hq of [true, false]) for (const name of names) { const ms = PP.personMeshes(name, bones(metas[name]), { hq, look: looks.find((l) => l.n === name) || null }); const ends = hq ? metas[name].parts.filter((p) => p.kind === 'hair' && p.alpha && !p.soft).length : 0; if (!ms || ms.length !== metas[name].parts.length + ends || ms.filter((m) => m.userData.ends).length !== ends || ms.some((m) => m.userData.ends && (!m.material.transparent || m.material.depthWrite))) { bad += name + ' parts '; continue; }
      for (const sm of ms) { const m = sm.material, part = sm.userData.part, lv = hq ? T.shade || 1 : 0; n++; let sh; try { sh = compile(m); } catch (e) { bad += name + '/' + part.name + ' ' + e.message + ' '; continue; }
        if (hq !== !!m.isMeshStandardMaterial) bad += name + '/' + part.name + ' type ';
        if (!/shTex/.test(sh.fragmentShader)) bad += name + '/' + part.name + ' unlit ';
        if (hq && part.kind === 'skin' && !/pDirect\(directLight, geometryNormal/.test(sh.fragmentShader)) bad += name + ' skin light hook ';
        if (hq && part.kind === 'skin' && (lv > 1) !== /pz = texture2D\(pZone, vMapUv\)/.test(sh.fragmentShader)) bad += name + ' skin zones ';
        if (hq && part.kind === 'skin' && (lv > 1) !== !!m.normalMap) bad += name + ' pores ';
        if (hq && part.kind === 'hair' && !part.soft && (/pKK\(normalize\(pT \+ N/.test(sh.fragmentShader) !== (lv > 1) || !/pDirect\(directLight/.test(sh.fragmentShader))) bad += name + ' hair strands ';
        if (m.map && m.map.image === undefined && part.tex) bad += name + '/' + part.name + ' map ';
        if (part.kind === 'skin' && hq) { const f = PP.texFile(part.tex, part.tw, T.skin), s = /\.s(\d+)\.webp$/.exec(f); sizes.add(s ? +s[1] : part.tw); files.add(f); } } }
    check(`${tier}: every part of every person builds at both qualities (${n} materials), shading level ${T.shade}`, !bad, bad.slice(0, 300));
    check(`${tier}: skin loads at ${T.skin} px and the files exist`, sizes.size === 1 && [...sizes][0] === T.skin && [...files].every((f) => existsSync(new URL(f, DIR))), [...sizes].join(',') + ' ' + [...files].filter((f) => !existsSync(new URL(f, DIR))).join(',')); }
  check('texture size by tier: 2048 base asked for 1024 and 512, a 512 base never asked for less', PP.texFile('a.webp', 2048, 1024) === 'a.s1024.webp' && PP.texFile('a.webp', 2048, 512) === 'a.s512.webp' && PP.texFile('a.webp', 2048, 2048) === 'a.webp' && PP.texFile('a.webp', 512, 256) === 'a.webp' && PP.texFile('a.webp', 0, 512) === 'a.webp');
  { let missing = ''; for (const n of names) for (const p of metas[n].parts) if (p.tex) for (const w of [2048, 1024, 512]) { const f = PP.texFile(p.tex, p.tw, w); if (!existsSync(new URL(f, DIR))) missing += f + ' '; } check('every size a tier can ask for was built', !missing, missing.slice(0, 200)); }
  { let bad = ''; for (const n of names) { const by = Object.fromEntries(metas[n].parts.map((p) => [p.name, p])); if (!by.teeth || !by.tongue || by.teeth.kind !== 'teeth' || by.teeth.alpha) bad += n + ' teeth '; if (!by.eyes.iris || by.eyes.iris.length !== 4 || by.eyes.iris.some((x) => !(x > 0.05 && x < 0.95))) bad += n + ' iris '; if (!by.brows.soft || !by.lashes.soft) bad += n + ' soft '; }
    check('every person has teeth and a tongue behind the lips, pupils located in the eye texture, blended brows and lashes', !bad, bad);
    PP.setPeopleTier('high'); const ms = PP.personMeshes('man_tee', bones(metas.man_tee), { hq: true }), eye = ms.find((m) => m.userData.part.name === 'eyes').material, brow = ms.find((m) => m.userData.part.name === 'brows').material, sh = compile(eye);
    check('eyes: limbus, lid shade and catch-light are in the shader; brows are blended without writing depth', /pIris/.test(sh.fragmentShader) && /outgoingLight \+= vec3\(1\.0, 0\.98/.test(sh.fragmentShader) && sh.uniforms.pIris && brow.transparent && !brow.depthWrite); }
  { const T = await import(new URL('../../tools/people/people.mjs', import.meta.url)), keys = T.PEOPLE.map((p) => JSON.stringify(T.FACES[p.name] || null)), w = Object.values(T.FACES).flat().map((x) => x[1]);
    check('each of the twelve bodies has a face recipe of its own, every shape between 0 and 0.6 (no caricatures)', T.PEOPLE.length === 12 && new Set(keys).size === 12 && !keys.includes('null') && w.every((x) => x > 0 && x <= 0.6), new Set(keys).size + ' recipes, max ' + Math.max(...w)); }
  { const fl = metas.man_shorts.parts.filter((p) => p.kind === 'hair' && !p.soft); PP.setPeopleTier('ultra'); const L = S.AGENT_BY_ID.a_t_florida.look.person, ms = PP.personMeshes('man_shorts', bones(metas.man_shorts), { hq: true, look: L }), back = ms.find((m) => m.userData.part.name === 'hair_back'), top = ms.find((m) => m.userData.part.name === 'hair');
    check('Florida Man has a mullet: short hair and a long piece at the back, both dyed by the look\'s hair colour', fl.length === 2 && back && back.userData.part.dye === 'hair' && back.material.color.getHexString() === top.material.color.getHexString() && top.material.color.r > 0.1);
    const bald = PP.personMeshes('man_shorts', bones(metas.man_shorts), { hq: true, look: L, skip: (pt) => pt.name === 'hair' }); check('taking the hair off takes every piece of it', !bald.some((m) => m.userData.part.kind === 'hair' && !m.userData.part.soft)); }
  { PP.setPeopleTier('ultra'); const mk = (id, hq) => { const L = S.AGENT_BY_ID[id].look.person; return PP.personMeshes(L.n, bones(metas[L.n]), { hq, look: L }).find((m) => m.userData.part.name === 'top').material; };
    const mime = mk('a_ct_mime', true), cone = mk('a_ct_cone', true), mimeLo = mk('a_ct_mime', false), gamer = mk('a_t_gamer', true), fm = compile(mime), fc = compile(cone), fl = compile(mimeLo), fg = compile(gamer);
    check('patterns: the mime\'s hoops and the cone\'s reflective bands are drawn over the dye, on the Performance tiers too, and on nobody else', /fract\(ps \/ 6\.4\)/.test(fm.fragmentShader) && /vRest = position;/.test(fm.vertexShader) && /abs\(vRest\.z - 117\.0\)/.test(fc.fragmentShader) && /roughnessFactor = mix\(roughnessFactor, 0\.38, pb\)/.test(fc.fragmentShader) && /fract\(ps \/ 6\.4\)/.test(fl.fragmentShader) && mimeLo.isMeshLambertMaterial && !/vRest/.test(fg.fragmentShader));
    check('patterned, plain and differently woven cloth never share a shader program', new Set([mime, cone, mimeLo, gamer].map((m) => m.customProgramCacheKey())).size === 4);
    const fabs = new Set(), rough = {}; for (const n of names) for (const p of metas[n].parts) if (p.kind === 'cloth') { fabs.add(p.fab); } const sw = PP.personMeshes('man_sweater', bones(metas.man_sweater), { hq: true }), top = sw.find((m) => m.userData.part.name === 'top').material, shoe = sw.find((m) => m.userData.part.name === 'shoes').material;
    check('cloth is made of something: cotton, wool, denim, canvas, knit and leather are all worn; wool is matte with a sheen and a knit normal, leather smoother with none', ['cotton', 'wool', 'denim', 'canvas', 'knit', 'leather', 'lycra'].every((f) => fabs.has(f)) && !fabs.has(undefined) && top.roughness > 0.95 && shoe.roughness < 0.6 && top.normalMap && top.normalMap !== shoe.normalMap && /rim \* clamp/.test(compile(top).fragmentShader) && !/rim \* clamp/.test(compile(shoe).fragmentShader), [...fabs].join(','));
    PP.setPeopleTier('medium'); const tm = PP.personMeshes('man_sweater', bones(metas.man_sweater), { hq: true }).find((m) => m.userData.part.name === 'top').material; check('Medium and Xbox Optimized: cloth keeps its roughness but reads no detail normal and adds no sheen', !tm.normalMap && tm.roughness > 0.95 && !/rim \* clamp/.test(compile(tm).fragmentShader)); }
  // dyes: the gamer's green tee, dark hair, and a skin of another name
  PP.setPeopleTier('ultra'); const g = S.AGENT_BY_ID.a_t_gamer.look.person, ms = PP.personMeshes(g.n, bones(metas[g.n]), { hq: true, look: g }), by = (k) => ms.find((m) => m.userData.part.name === k).material;
  const hex = (c) => '#' + c.getHexString(); check('dyes colour the cloth and the hair, skin stays undyed', hex(by('top').color) === g.tint.top && by('hair').color.b < by('hair').color.r && by('hair').color.r < 0.08 && hex(by('body').color) === '#ffffff', hex(by('top').color) + ' ' + hex(by('hair').color));
  const plain = PP.personMeshes(g.n, bones(metas[g.n]), { hq: true }); check('the same person undyed is a different material (dyes do not leak)', plain.find((m) => m.userData.part.name === 'top').material !== by('top'));
  globalThis.fetch = f0;
}
