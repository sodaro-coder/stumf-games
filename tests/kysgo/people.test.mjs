import { check } from './env.mjs';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
// The built people (kysgo/models/people, made by tools/people/build.mjs): every file of every level of detail is read
// and checked, then one person is put on the game's skeleton and its helper bones are moved.
// The realistic people's materials (kysgo/people.js): every person builds at every shading level, the shader additions
// land on the hooks three's shader offers (a three.js update that renames one must fail here, not silently draw plain
// people), each tier loads the texture size it is meant to, and dyes still colour cloth and hair.
const K = new URL('../../kysgo/', import.meta.url), DIR = new URL('models/people/', K), ROOT = K;

async function bodies() {
  console.log('people: skin weights, levels of detail, helper bones');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const names = readdirSync(DIR).filter((n) => /^[a-z_]+\.json$/.test(n) && n !== 'used.json').map((n) => n.slice(0, -5)).sort();
  check('twenty people are built (twelve costume bodies, the story squad\'s eight)', names.length === 20, names.join(' '));
  let badSum = 0, badIdx = 0, badTri = 0, verts = 0, noLevels = [], noRig = [], sizes = [], over = [];
  const BUDGET = [48000, 14800, 5400];   // triangles a person may cost at the full, mid and low level
  for (const n of names) { const m = JSON.parse(readFileSync(new URL(n + '.json', DIR), 'utf8')), nb = m.bones.length + (m.helpers || []).length;
    if (!m.rest || m.rest.length !== m.bones.length * 3 || !m.helpers || m.helpers.length !== 24 || m.helpers.some((h) => h.q.length !== 4 || h.a.length !== 3 || !(h.of < m.bones.length) || !(h.p < m.bones.length))) noRig.push(n);
    if (!m.lod || m.lod.length !== 3) { noLevels.push(n); continue; }
    m.lod.forEach((L, lv) => { const f = new URL(L.bin, DIR); if (!existsSync(f) || statSync(f).size !== L.bytes) { noLevels.push(n + ':' + lv); return; }
      const b = readFileSync(f), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); let tris = 0;
      if (L.inv + nb * 64 > ab.byteLength) badIdx++;
      for (const p of L.parts) { const sw = new Uint8Array(ab, p.sw, p.n * 4), si = new Uint8Array(ab, p.si, p.n * 4), ix = p.i32 ? new Uint32Array(ab, p.idx, p.tris * 3) : new Uint16Array(ab, p.idx, p.tris * 3); tris += p.tris; verts += p.n;
        for (let i = 0; i < p.n; i++) { if (sw[i * 4] + sw[i * 4 + 1] + sw[i * 4 + 2] + sw[i * 4 + 3] !== 255) badSum++; for (let k = 0; k < 4; k++) if (sw[i * 4 + k] && si[i * 4 + k] >= nb) badIdx++; }
        for (let i = 0; i < ix.length; i++) if (ix[i] >= p.n) badTri++; }
      if (tris !== L.tris) badTri++; if (tris > BUDGET[lv]) over.push(n + ':' + lv + '=' + tris); if (lv === 0) sizes.push([n, tris, m.lod[1].tris, m.lod[2].tris]); }); }
  check('every person carries its own joint places and 24 helper bones', noRig.length === 0, noRig.join(' '));
  check('every person has three levels of detail, each file as long as its list says', noLevels.length === 0, noLevels.join(' '));
  check('the four weight bytes of every vertex of every level add up to exactly 255', badSum === 0 && verts > 300000, badSum + ' of ' + verts);
  check('no vertex is tied to a bone the skeleton lacks, no triangle to a vertex its part lacks', badIdx === 0 && badTri === 0, badIdx + ' ' + badTri);
  check('triangle budgets: full <= 48,000, mid <= 14,800, low <= 5,400 (the far levels were 13,500 and 4,200: the face, the eyes, the brows and the hair now keep theirs, the body gives its own up)', over.length === 0, over.join(' '));
  check('the mid level is under half of the full one and the low level under a sixth', sizes.length === 20 && sizes.every(([, a, b, c]) => b < a * 0.5 && c < a / 6), sizes.map((s) => s.join('/')).join(' '));

  { let bad = ''; for (const n of names) { const m = JSON.parse(readFileSync(new URL(n + '.json', DIR), 'utf8')), t0 = m.lod[0].parts.find((p) => p.name === 'teeth'); if (!t0 || t0.tris > 2400 || m.lod[1].parts.some((p) => p.kind === 'teeth') || m.lod[2].parts.some((p) => p.kind === 'teeth' || p.name === 'lashes') || !m.lod[2].parts.some((p) => p.name === 'brows') || m.lod[2].parts.find((p) => p.kind === 'eye').tris !== m.lod[0].parts.find((p) => p.kind === 'eye').tris) bad += n + ' '; }
    check('teeth and tongue are only in the full level (teeth at most 2,400 triangles there); the low level has no lashes, but keeps its brows and whole eyes (a face without them is a blank at 8 m)', !bad, bad); }
  { let bad = ''; for (const n of names) { const m = JSON.parse(readFileSync(new URL(n + '.json', DIR), 'utf8')); for (const lv of [0, 1, 2]) { const b = m.lod[lv].parts.find((p) => p.kind === 'skin'), bin = readFileSync(new URL(m.lod[lv].bin, DIR)); if (!m.parts.some((p) => p.name === 'hair')) continue;   // (a bald head and a head under a hood have none)
      if (b.sc === undefined) { bad += n + ':' + lv + ' '; continue; } let mx = 0, on = 0; for (let i = 0; i < b.n; i++) { const x = bin[b.sc + i]; if (x > mx) mx = x; if (x > 128) on++; } if (mx < 250 || on < b.n * 0.01 || on > b.n * 0.35) bad += n + ':' + lv + '=' + on + '/' + b.n + ' '; } }
    const ps = readFileSync(new URL('people.js', K), 'utf8');
    check('the skin under hair knows it (a value per point, in every level) and is drawn in the hair\'s colour: hair thinned for distance, or a gap between strands, shows hair and not a pale streak', !bad && /setAttribute\('scalp'/.test(ps) && /vScalp/.test(ps), bad); }
  { const src = readFileSync(new URL('chars.js', K), 'utf8'), m = /const PHAT = \{([^}]*)\}/.exec(src), fit = m ? Object.fromEntries([...m[1].matchAll(/(\w+): \[([^\]]*)\]/g)].map((x) => [x[1], x[2].split(',').map(Number)])) : {}, worn = (await import(new URL('skins.js', K))).AGENTS.filter((a) => a.look.person && !a.look.person.noHat && a.look.hat && a.look.hat !== 'none').map((a) => a.look.hat);
    check('every hat a person wears has its own fit on a person\'s head (the built head is smaller and sits lower)', worn.length >= 6 && worn.every((h) => fit[h] && fit[h].length >= 3 && fit[h].every(Number.isFinite)) && /const f = \(L\.hat === 'headset' \? PHAT0 : phatOf\(L\)\) \|\| PHAT0/.test(src) && /phatOf = \(L\) => PHAT_OWN\[L\.ushanka \? 'ushanka' : L\.hat\] \|\| PHAT\[L\.hat\]/.test(src), worn.filter((h) => !fit[h]).join(' ')); }
  // one person on the game's skeleton
  const C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K)), PP = await import(new URL('people.js', K));
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => { try { if (!/^(chars\.(json|bin)|models\/people\/man_tee(\.\d)?\.(json|bin))$/.test(String(u))) return { ok: false };
    const b = readFileSync(new URL(String(u), K)); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  let ok = true;
  try { C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await new Promise((r) => setTimeout(r, 20)); await PP.loadPerson('man_tee', 2); await PP.loadPerson('man_tee', 0); await PP.loadPerson('man_tee', 1); } catch (e) { ok = false; }
  globalThis.fetch = real;
  if (!ok || !C.charsReady() || !PP.personReady('man_tee', 0)) { check('a person loads without a screen', false); return; }
  const look = S.AGENT_BY_ID.a_t_gamer.look, meta = JSON.parse(readFileSync(new URL('man_tee.json', DIR), 'utf8')), lv = PP.personLevels('man_tee');
  check('the three levels report their triangles and that they are loaded', lv.length === 3 && lv.every((l, k) => l.loaded && l.tris === meta.lod[k].tris));
  const drawn = (r) => { let t = 0; r.g.traverse((o) => { if (o.isSkinnedMesh && o.name.startsWith('person_') && !o.userData.ends) t += o.geometry.index.count / 3; }); return t; };   // (hair's blended second pass draws the same triangles again: not counted)
  const r0 = C.makeSoldier({ ...look, lod: 0 }, 'T', true), r1 = C.makeSoldier({ ...look, lod: 1 }, 'T', true), r2 = C.makeSoldier({ ...look }, 'T', false);
  check('look.lod picks the level; a built-quality (weak tier) soldier takes the low one', drawn(r0) === meta.lod[0].tris && drawn(r1) === meta.lod[1].tris && drawn(r2) === meta.lod[2].tris, [drawn(r0), drawn(r1), drawn(r2)].join(' '));
  check('a far soldier costs under 5,400 triangles of body', drawn(r2) <= 5400, String(drawn(r2)));
  const sm = []; r0.g.traverse((o) => { if (o.isSkinnedMesh && o.name.startsWith('person_')) sm.push(o); }); const skel = sm[0].skeleton, B = Object.fromEntries(skel.bones.map((b) => [b.name.replace('mixamorig', ''), b]));
  check('the skeleton is the rig\'s 49 bones and the helpers, one shared by every part', skel.bones.length === 73 && sm.every((m) => m.skeleton.bones.length === 73) && ['LeftArmHalf', 'LeftArmTw0', 'LeftArmTw2', 'RightForeArmHalf', 'RightForeArmTwist2', 'LeftUpLegHalf', 'RightUpLegTw1', 'RightLegHalf'].every((n) => B[n] && B[n].isBone));
  // at rest: as tall as the game's human, soles on the ground, a person's proportions
  r0.g.updateMatrixWorld(true); const v = new THREE.Vector3(), ext = (m) => { let lo = 1e9, hi = -1e9; m.skeleton.update(); const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i += 3) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); } return [lo, hi]; };
  const body = ext(sm.find((m) => m.name === 'person_body')), shoes = ext(sm.find((m) => m.name === 'person_shoes'));
  check('he stands 1.79 m from his soles to the top of his head, as the built human does', Math.abs(body[1] - 1.786) < 0.012 && Math.abs(shoes[0]) < 0.012, body[1].toFixed(3) + ' ' + shoes[0].toFixed(3));
  const wp = (n) => B[n].getWorldPosition(new THREE.Vector3()), H = body[1], d = (a, b) => wp(a).distanceTo(wp(b));
  const prop = { hip: wp('LeftUpLeg').y / H, shoulder: wp('LeftArm').y / H, knee: wp('LeftLeg').y / H, thigh: d('LeftUpLeg', 'LeftLeg') / H, shank: d('LeftLeg', 'LeftFoot') / H, forearm: d('LeftForeArm', 'LeftHand') / H, trunk: (wp('Neck').y - wp('Hips').y) / H };
  check('joint heights and limb lengths are a person\'s (hip 0.53, knee 0.29, shoulder 0.80-0.82, thigh and shank 0.245, forearm 0.146 of his height; trunk 0.29)',
    Math.abs(prop.hip - 0.53) < 0.015 && Math.abs(prop.knee - 0.285) < 0.015 && prop.shoulder > 0.79 && prop.shoulder < 0.825 && Math.abs(prop.thigh - 0.245) < 0.01 && Math.abs(prop.shank - 0.246) < 0.01 && Math.abs(prop.forearm - 0.146) < 0.01 && prop.trunk > 0.28 && prop.trunk < 0.31, JSON.stringify(Object.fromEntries(Object.entries(prop).map(([k, x]) => [k, +x.toFixed(3)]))));
  // helpers follow their limb, whatever moved it
  const arm = B.LeftArm, half = B.LeftArmHalf, q0 = half.userData.q.clone(), ax = half.userData.a.clone(), deg = (a, b) => a.angleTo(b) * 180 / Math.PI, upd = () => r0.g.updateMatrixWorld(true);
  arm.quaternion.copy(q0); upd();
  check('in the pose the body was sculpted in every upper-arm helper is where the arm is', deg(half.quaternion, q0) < 0.1 && [0, 1, 2].every((k) => deg(B['LeftArmTw' + k].quaternion, q0) < 0.1) && half.position.distanceTo(arm.position) < 1e-6);
  arm.quaternion.copy(q0).multiply(new THREE.Quaternion().setFromAxisAngle(ax, Math.PI / 2)); upd();
  const tw = [0, 1, 2].map((k) => deg(B['LeftArmTw' + k].quaternion, q0));
  check('an upper arm twisted 90 degrees about its own length: none at the shoulder, 30 and 60 on the way to the elbow', deg(half.quaternion, q0) < 0.2 && tw[0] < 0.2 && Math.abs(tw[1] - 30) < 0.3 && Math.abs(tw[2] - 60) < 0.3, tw.map((x) => x.toFixed(1)).join(' '));
  const perp = new THREE.Vector3(1, 0, 0).cross(ax).normalize(); arm.quaternion.copy(q0).multiply(new THREE.Quaternion().setFromAxisAngle(perp, 1.2)); upd();
  check('an upper arm swung 69 degrees: the half-way bone has gone half of it, the twist bones all of it', Math.abs(deg(half.quaternion, q0) - 34.4) < 0.3 && [0, 1, 2].every((k) => deg(B['LeftArmTw' + k].quaternion, arm.quaternion) < 0.2), deg(half.quaternion, q0).toFixed(1));
  arm.quaternion.copy(q0); arm.updateWorldMatrix(true, true); arm.quaternion.copy(q0).multiply(new THREE.Quaternion().setFromAxisAngle(perp, 1.0)); half.updateWorldMatrix(true, false);
  check('a helper read without a whole-scene update has still followed (it works itself out in its own updateMatrix)', Math.abs(deg(half.quaternion, q0) - 28.65) < 0.3, deg(half.quaternion, q0).toFixed(1));
  const hand = B.RightHand, t1 = B.RightForeArmTwist1, t2 = B.RightForeArmTwist2, hq = t1.userData.q.clone(), fa = t1.userData.a.clone(), id = new THREE.Quaternion();
  hand.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(fa, 80 * Math.PI / 180)).multiply(hq); upd();
  check('a hand turned 80 degrees about the forearm: the forearm\'s skin turns 40 half-way and 80 at the wrist', Math.abs(deg(t1.quaternion, id) - 40) < 0.3 && Math.abs(deg(t2.quaternion, id) - 80) < 0.3, deg(t1.quaternion, id).toFixed(1) + ' ' + deg(t2.quaternion, id).toFixed(1));
  arm.scale.setScalar(0.001); upd(); check('a limb shrunk away (severed) takes its helpers with it', half.scale.x < 0.01 && B.LeftArmTw1.scale.x < 0.01); arm.scale.setScalar(1);
  // the level of detail changes in place, and the game picks it by profile and distance
  { const r = C.makeSoldier({ ...look, lod: 0 }, 'T', true), arm0 = r.bones.mixamorigLeftArm || r.bones.LeftArm, sk0 = r.person.meshes[0].skeleton.bones, a = C.personLevel(r, 2), t2 = drawn(r), same = r.person.meshes[0].skeleton.bones === sk0 || r.person.meshes[0].skeleton.bones.every((b, i) => b === sk0[i]), b = C.personLevel(r, 2), c = C.personLevel(r, 0);
    check('a person changes level in place: the low meshes on the same bones, nothing when it is already worn, and back again', a === true && t2 === meta.lod[2].tris && r.personLod === 0 && same && b === false && c === true && drawn(r) === meta.lod[0].tris && !!arm0, [a, t2, b, c, drawn(r)].join(' '));
    const G = await import(new URL('graphics.js', K)), PR = G.PROFILES, lv = (t) => PR[t].people;
    check('profiles: Ultra and High draw people in full near and mid beyond 10 m and 7 m; Xbox Optimized and Medium mid near and low beyond 6 m; Low, Potato and Battery Saver none',
      lv('ultra').near === 0 && lv('ultra').far === 1 && lv('ultra').at === 10 && lv('high').near === 0 && lv('high').far === 1 && lv('high').at === 7 && ['xbox', 'medium'].every((t) => lv(t).near === 1 && lv(t).far === 2 && lv(t).at === 6) && ['low', 'potato', 'battery'].every((t) => lv(t) === null));
    const src = readFileSync(new URL('game.js', K), 'utf8'), th = readFileSync(new URL('thumbs.js', K), 'utf8'), has = (re, t = src) => re.test(t);
    check('game: a rig is keyed by its person having arrived and by the people generation, so it is built again when either changes', has(/\(pp \? 'P' \+ pGen : ''\)/) && has(/pkey = \(n\) => \(n && personReady\(n\) \? 'p' : ''\)/) && has(/r0\.key === key0 \+ \(r0\.dieT != null \? r0\.pk : pkey\(r0\.pn\)\)/));
    check('game: a look\'s person is asked for once and the built body is drawn meanwhile; a tier without people strips the person from the look', has(/else needPerson\(pn, pp\.far\)/) && has(/if \(pAsked\.has\(k\)\) return; pAsked\.add\(k\); loadPerson\(n, lv\)/) && has(/if \(look\.person && !pn\) look = \{ \.\.\.look, person: undefined \}/));
    check('game: the level follows the distance with a 12% band each way (no flicker on the line) and is changed in place', has(/r\.pFar \? d < pp\.at \* 0\.88 : d > pp\.at \* 1\.12/) && has(/else if \(personLevel\(r, want\)\) markCaster\(r\.g\)/));
    check('game: people are released on a tier step down and when the map is rebuilt, and a phone takes the lighter levels', has(/releaseLoaded\(\); dropPeople\(\); \}/) && has(/o\.material\[k\]\.dispose\(\); \}\); dropPeople\(\); \}/) && has(/const dropPeople = \(\) => \{ pGen\+\+; pAsked\.clear\(\); releasePeople\(\);/) && has(/gfx\.mobile \? \{ near: Math\.max\(1, P\.people\.near\), far: 2/));
    check('stills and viewers show the person where the profile has people, and wait for it to arrive', has(/setThumbPeople\(pp \? pp\.near : null\)/) && has(/const lk = lookNow\(a\.look, opt\.live \? PEOPLE : 1\); if \(!lk\) return null;/, th) && has(/figureWait = loadPerson\(pn, lv\)/, th) && has(/const now = charsReady\(\) \? lookNow\(lk, PEOPLE\) : null/, th)); }
  // the clips' hip path starts from this body's own hip height
  const rigHips = JSON.parse(readFileSync(new URL('chars.json', K), 'utf8')).characters[0].bones[0].t, idle = r0.act.idle.getClip().tracks.find((t) => /Hips\.position$/.test(t.name)), plain = C.makeSoldier({ ...S.AGENT_BY_ID.a_t_default.look, plain: false, hat: 'balaclava' }, 'T', false).act.idle.getClip().tracks.find((t) => /Hips\.position$/.test(t.name));
  const off = [0, 1, 2].map((k) => idle.values[k] - plain.values[k]), want = [0, 1, 2].map((k) => meta.rest[k] - rigHips[k]);
  check('the clips move a person\'s hips from their own height (the rig stands 5 cm taller in its boots)', idle !== plain && off.every((x, k) => Math.abs(x - want[k]) < 1e-3) && want[2] < -3 && want[2] > -8 && idle.values.length === plain.values.length, want.map((x) => x.toFixed(2)).join(' '));
}

async function materials() {
  console.log('people: materials, tiers, dyes');
  const THREE = await import(new URL('../sdk/three.module.min.js', ROOT)); const PP = await import(new URL('people.js', ROOT)); const S = await import(new URL('skins.js', ROOT));
  const f0 = globalThis.fetch; globalThis.fetch = async (u) => { const p = new URL(String(u).replace(/^models\/people\//, ''), DIR); if (!existsSync(p)) return { ok: false }; const b = readFileSync(p); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
  const names = readdirSync(DIR).filter((n) => /^[a-z_]+\.bin$/.test(n)).map((n) => n.replace('.bin', '')); await PP.loadPeople(names);   // (a person's full level: name.bin; the lighter ones are name.1.bin and name.2.bin)
  check('all twenty people load', names.length === 20 && names.every((n) => PP.personReady(n, 0)), names.length);
  const bones = (meta) => meta.bones.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
  const metas = Object.fromEntries(names.map((n) => [n, JSON.parse(readFileSync(new URL(n + '.json', DIR), 'utf8'))]));
  // a compile without a GPU: three's own standard shader text through the material's hook
  const compile = (m) => { const lib = m.isMeshStandardMaterial ? THREE.ShaderLib.standard : THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }; m.onBeforeCompile(sh, null); return sh; };
  const ST = await import(new URL('story.js', ROOT)), looks = [...S.AGENTS.map((a) => a.look), ...Object.values(ST.CHARACTERS).map((c) => c.look), ...Object.values(ST.STORY_LOOKS), ST.BOSS_LOOK].filter((L) => L.person).map((L) => L.person);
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
  { const G = readFileSync(new URL('game.js', ROOT), 'utf8'); check('the game hands its graphics tier to the people (both where a profile is applied), a phone on Ultra taking High\'s sizes', (G.match(/setPeopleTier\(gfx\.tier === 'ultra' && gfx\.mobile \? 'high' : gfx\.tier\)/g) || []).length === 2); PP.setPeopleTier('high'); const e = PP.peopleTier(); PP.setPeopleTier('ultra'); check('eyes: 1024 px on Ultra, 512 below', e.eye === 512 && PP.peopleTier().eye === 1024); }
  check('texture size by tier: 2048 base asked for 1024 and 512, a 512 base never asked for less', PP.texFile('a.webp', 2048, 1024) === 'a.s1024.webp' && PP.texFile('a.webp', 2048, 512) === 'a.s512.webp' && PP.texFile('a.webp', 2048, 2048) === 'a.webp' && PP.texFile('a.webp', 512, 256) === 'a.webp' && PP.texFile('a.webp', 0, 512) === 'a.webp');
  { let missing = ''; for (const n of names) for (const p of metas[n].parts) if (p.tex) for (const w of [2048, 1024, 512]) { const f = PP.texFile(p.tex, p.tw, w); if (!existsSync(new URL(f, DIR))) missing += f + ' '; } check('every size a tier can ask for was built', !missing, missing.slice(0, 200)); }
  { let bad = ''; for (const n of names) { const by = Object.fromEntries(metas[n].parts.map((p) => [p.name, p])); if (!by.teeth || !by.tongue || by.teeth.kind !== 'teeth' || by.teeth.alpha) bad += n + ' teeth '; if (!by.eyes.iris || by.eyes.iris.length !== 4 || by.eyes.iris.some((x) => !(x > 0.05 && x < 0.95))) bad += n + ' iris '; if (!by.brows.soft || !by.lashes.soft) bad += n + ' soft '; }
    check('every person has teeth and a tongue behind the lips, pupils located in the eye texture, blended brows and lashes', !bad, bad);
    PP.setPeopleTier('high'); const ms = PP.personMeshes('man_tee', bones(metas.man_tee), { hq: true }), eye = ms.find((m) => m.userData.part.name === 'eyes').material, brow = ms.find((m) => m.userData.part.name === 'brows').material, sh = compile(eye);
    check('eyes: limbus, lid shade and catch-light are in the shader; brows are blended without writing depth', /pIris/.test(sh.fragmentShader) && /outgoingLight \+= vec3\(1\.0, 0\.98/.test(sh.fragmentShader) && sh.uniforms.pIris && brow.transparent && !brow.depthWrite); }
  { const T = await import(new URL('../../tools/people/people.mjs', import.meta.url)), keys = T.PEOPLE.map((p) => JSON.stringify(T.FACES[p.name] || null)), w = Object.values(T.FACES).flat().map((x) => x[1]);
    check('each of the twenty bodies has a face recipe of its own (Wiener out of the suit keeps his; the boss\'s is empty on purpose: the average head), every shape between 0 and 0.6 (no caricatures)', T.PEOPLE.length === 20 && new Set(keys).size === 19 && !keys.includes('null') && T.FACES.wiener_off === T.FACES.wiener && T.FACES.boss.length === 0 && w.every((x) => x > 0 && x <= 0.6), new Set(keys).size + ' recipes, max ' + Math.max(...w)); }
  { const fl = metas.man_shorts.parts.filter((p) => p.kind === 'hair' && !p.soft); PP.setPeopleTier('ultra'); const L = S.AGENT_BY_ID.a_t_florida.look.person, ms = PP.personMeshes('man_shorts', bones(metas.man_shorts), { hq: true, look: L }), back = ms.find((m) => m.userData.part.name === 'hair_back'), top = ms.find((m) => m.userData.part.name === 'hair');
    check('Florida Man has a mullet: short hair and a long piece at the back, both dyed by the look\'s hair colour', fl.length === 2 && back && back.userData.part.dye === 'hair' && back.material.color.getHexString() === top.material.color.getHexString() && top.material.color.r > 0.1);
    const bald = PP.personMeshes('man_shorts', bones(metas.man_shorts), { hq: true, look: L, skip: (pt) => pt.name === 'hair' }); check('taking the hair off takes every piece of it', !bald.some((m) => m.userData.part.kind === 'hair' && !m.userData.part.soft)); }
  { PP.setPeopleTier('ultra'); const mk = (id, hq) => { const L = S.AGENT_BY_ID[id].look.person; return PP.personMeshes(L.n, bones(metas[L.n]), { hq, look: L }).find((m) => m.userData.part.name === 'top').material; };
    const mime = mk('a_ct_mime', true), cone = mk('a_ct_cone', true), mimeLo = mk('a_ct_mime', false), gamer = mk('a_t_gamer', true), fm = compile(mime), fc = compile(cone), fl = compile(mimeLo), fg = compile(gamer);
    check('patterns: the mime\'s hoops and the cone\'s reflective bands are drawn over the dye, on the Performance tiers too, and on nobody else', /fract\(ps \/ 6\.4\)/.test(fm.fragmentShader) && /vRest = position;/.test(fm.vertexShader) && /abs\(vRest\.z - 117\.0\)/.test(fc.fragmentShader) && /roughnessFactor = mix\(roughnessFactor, 0\.38, pb\)/.test(fc.fragmentShader) && /fract\(ps \/ 6\.4\)/.test(fl.fragmentShader) && mimeLo.isMeshLambertMaterial && !/fract\(ps \/ 6\.4\)/.test(fg.fragmentShader) && !/vRest\.z - 117/.test(fg.fragmentShader));
    check('patterned, plain and differently woven cloth never share a shader program', new Set([mime, cone, mimeLo, gamer].map((m) => m.customProgramCacheKey())).size === 4 && new Set([mime, cone, mimeLo, gamer].map((m) => { const c = new THREE.MeshStandardMaterial(); c.onBeforeCompile = m.onBeforeCompile; return c.customProgramCacheKey(); })).size === 4);
    const fabs = new Set(), rough = {}; for (const n of names) for (const p of metas[n].parts) if (p.kind === 'cloth') { fabs.add(p.fab); } const sw = PP.personMeshes('man_sweater', bones(metas.man_sweater), { hq: true }), top = sw.find((m) => m.userData.part.name === 'top').material, shoe = sw.find((m) => m.userData.part.name === 'shoes').material;
    check('cloth is made of something: cotton, wool, denim, canvas, knit and leather are all worn; wool is matte with a sheen and a knit normal, leather smoother with none', ['cotton', 'wool', 'denim', 'canvas', 'knit', 'leather', 'lycra'].every((f) => fabs.has(f)) && !fabs.has(undefined) && top.roughness > 0.95 && shoe.roughness < 0.6 && top.normalMap && top.normalMap !== shoe.normalMap && /rim \* clamp/.test(compile(top).fragmentShader) && !/rim \* clamp/.test(compile(shoe).fragmentShader), [...fabs].join(','));
    PP.setPeopleTier('medium'); const tm = PP.personMeshes('man_sweater', bones(metas.man_sweater), { hq: true }).find((m) => m.userData.part.name === 'top').material; check('Medium and Xbox Optimized: cloth keeps its roughness but reads no detail normal and adds no sheen', !tm.normalMap && tm.roughness > 0.95 && !/rim \* clamp/.test(compile(tm).fragmentShader)); }
  // dyes: the gamer's green tee, dark hair, and a skin of another name
  PP.setPeopleTier('ultra'); const g = S.AGENT_BY_ID.a_t_gamer.look.person, ms = PP.personMeshes(g.n, bones(metas[g.n]), { hq: true, look: g }), by = (k) => ms.find((m) => m.userData.part.name === k).material;
  const hex = (c) => '#' + c.getHexString(); check('dyes colour the cloth and the hair, skin stays undyed', hex(by('top').color) === g.tint.top && by('hair').color.b < by('hair').color.r && by('hair').color.r < 0.08 && by('body').color.r === by('body').color.g && by('body').color.g === by('body').color.b && by('body').color.r > 0.7 && by('body').color.r < 0.9, hex(by('top').color) + ' ' + hex(by('hair').color) + ' ' + hex(by('body').color));
  // the gamer's cloth and skin as the top tier draws them
  { const fsT = compile(by('top')).fragmentShader, fsL = compile(by('legs')).fragmentShader, fsB = compile(by('body')).fragmentShader, lc = by('legs').color, pt = (k) => ms.find((m) => m.userData.part.name === k).userData.part;
    check('a dyed garment is shaded by its texture relative to the cloth\'s own middle grey (a tee\'s white-stitched hems glowed three times as bright as the cloth); denim may fade further than cotton', pt('top').med > 0.2 && pt('legs').med > 0.2 && fsT.includes('sampledDiffuseColor.g / ' + pt('top').med.toFixed(4)) && /1\.0 \+ 0\.10 \* \(1\.0 - exp/.test(fsT) && /1\.0 \+ 0\.55 \* \(1\.0 - exp/.test(fsL), `top ${pt('top').med} legs ${pt('legs').med}`);
    check('black cloth keeps three per cent of the light (jeans dyed #1c1c1c were featureless)', Math.max(lc.r, lc.g, lc.b) >= 0.033 && Math.max(lc.r, lc.g, lc.b) < 0.05, lc.r.toFixed(4));
    const plain = PP.personMeshes(g.n, bones(metas[g.n]), { hq: true, look: { ...g, stubble: 0 } }).find((m) => m.userData.part.name === 'body').material;
    check('stubble is drawn on a look that asks for it and on no other; skin roughness varies in patches', /pStub/.test(fsB) && /vRest \* 9\.0/.test(fsB) && /pst \* \(0\.3 \+ 2\.4 \* sdot\)/.test(fsB) && !/pStub/.test(compile(plain).fragmentShader) && /vMapUv \* 3\.0\)\.a - 0\.6\) \* 0\.22/.test(fsB) && plain !== by('body') && existsSync(new URL('skin_stubble.webp', DIR)));
    check('skin is not one colour or one surface: redder where blood shows and paler on the forehead (a map every skin shares), blotched a centimetre or two across, each pore a darker point with relief that can be seen (0.42; at 0.17 it was plastic)', existsSync(new URL('skin_tone.webp', DIR)) && /pTone/.test(fsB) && /pTone/.test(compile(plain).fragmentShader) && /vMapUv \* 64\.0\)\.a/.test(fsB) && Math.abs(by('body').normalScale.x - 0.42) < 1e-6, String(by('body').normalScale.x));
    { const mt = by('top'), cs = compile(mt), u = cs.uniforms.pFold && cs.uniforms.pFold.value, bs = readFileSync(new URL('../../tools/people/build.mjs', import.meta.url), 'utf8');
      check('a top hangs in folds (from each armpit, at the waist, over the shoulder) placed from the garment\'s own shape, tipping the shading and darkening the valleys; trousers and skin carry none; its collar is brought onto the neck when the body is built (it stood a centimetre off: a dark ring)', !!u && u.x > 12 && u.x < 30 && u.y > 115 && u.y < 150 && u.z > 90 && u.z < 125 && u.z < u.y && /pFoldH\(vRest\)/.test(cs.fragmentShader) && /normal = normalize\(abs\(pdet\)/.test(cs.fragmentShader) && /vRest = position;/.test(cs.vertexShader) && !/pFold/.test(fsL) && !/pFold/.test(fsB) && /a top's collar lies on the neck/.test(bs), u ? [u.x, u.y, u.z].map((x) => x.toFixed(1)).join(' ') : 'none'); }
    check('thin skin glows only against the light (a nose\'s shaded side was red from the front)', /0\.04 \+ 0\.96 \* pow\(clamp\(dot\(V, -L\.direction\)/.test(fsB));
    check('the gamer wears laced shoes with their own photo texture and a short crop with no loose strand cards', pt('shoes').tex === 'shoes02_diffuse.webp' && !ms.some((m) => m.userData.part.name === 'hair_top') && pt('hair').tex === 'short01_diffuse_n.webp', pt('shoes').tex + ' ' + pt('hair').tex); }
  const plain = PP.personMeshes(g.n, bones(metas[g.n]), { hq: true }); check('the same person undyed is a different material (dyes do not leak)', plain.find((m) => m.userData.part.name === 'top').material !== by('top'));
  globalThis.fetch = f0;
}

export default async function () { await bodies(); await materials(); }
