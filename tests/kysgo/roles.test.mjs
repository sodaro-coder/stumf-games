import { check } from './env.mjs';
import { readFileSync, existsSync } from 'node:fs';
// The story's other roles: Frank's father, Death and the three zombies on bodies of their own (packs' CC0 items only), the two
// children as stylised figures on the game's skeleton (figure.js), never a person body made small; the club untouched.
const K = new URL('../../kysgo/', import.meta.url), DIR = new URL('models/people/', K);

export default async function () {
  console.log('roles: Dad, Death, the zombies, the two children');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const C = await import(new URL('chars.js', K)), PP = await import(new URL('people.js', K)), ST = await import(new URL('story.js', K)), T = await import(new URL('../../tools/people/people.mjs', import.meta.url));
  const L = ST.STORY_LOOKS, BODY = { father: 'father', reaper: 'reaper', zombie_a: 'zombie_a', zombie_b: 'zombie_b', zombie_c: 'zombie_c' }, spec = (n) => T.PEOPLE.find((p) => p.name === n);
  check('Dad, Death and the three zombies each name a body of their own; the doctor, the guard and the man in the suit keep theirs', Object.entries(BODY).every(([k, n]) => L[k].person && L[k].person.n === n) && ['doctor', 'security', 'suit'].every((k) => L[k].person && spec(L[k].person.n)));
  check('the club looks are as they were (no body, bikini and bomb vest, the bob)', ['dancer_a', 'dancer_b', 'dancer_c', 'headliner'].every((k) => !L[k].person && !L[k].figure && L[k].bikini && L[k].bombvest && L[k].hat === 'bob'));
  check('every id is kept (the old looks, the bosses\' looks, the zombies sim.js picks)', ['wiener_young', 'wiener_little', 'father', 'reaper', 'doctor', 'suit', 'zombie_a', 'zombie_b', 'zombie_c'].every((k) => L[k]) && ST.BOSSES.father.look === 'father' && ST.BOSSES.reaper.look === 'reaper');
  check('they are still drawn as people where no body is loaded (weak tiers): bare-headed civilians, Dad no longer in a bun', ['father', 'reaper', 'zombie_a', 'zombie_b', 'zombie_c'].every((k) => C.civLook(L[k]) && C.isHuman(L[k])) && L.father.hat === 'none');
  // ---- what goes into the bodies: only the packs' items, nothing a rule leaves out
  const ex = JSON.parse(readFileSync(new URL('../../tools/people/excluded.json', import.meta.url), 'utf8')), bad = new Set(Object.values(ex).flat().map((s) => s.split(' ')[0]));
  const items = Object.values(BODY).flatMap((n) => spec(n).wear.map((w) => w.item).filter(Boolean));
  check('their clothes are pack items not on the excluded list (the robe and its hood, the frayed tees, the cargo trousers), and no pack zombie skin (both paint wounds and organs)', items.every((i) => !bad.has(i)) && items.includes('donitz_monk_robe') && items.includes('donitz_monk_robe_hood') && items.includes('elvs_crude_t-shirt_male') && Object.values(BODY).every((n) => !/zombie/.test(spec(n).skin)) && !JSON.stringify(L).includes('zombie_skin'));
  const credits = readFileSync(new URL('models/CREDITS.txt', K), 'utf8');
  check('CREDITS names the robe, its hood and the pack they come from', /donitz_monk_robe\b/.test(credits) && /donitz_monk_robe_hood/.test(credits) && /suits02/.test(credits));
  check('Dad has Wiener\'s face, older (Wiener\'s shapes and age on top, none past 0.6)', JSON.stringify(T.FACES.father).startsWith(JSON.stringify(T.FACES.wiener).slice(0, -1)) && T.FACES.father.length > T.FACES.wiener.length && T.FACES.father.every(([, w]) => w <= 0.6));
  const meta = (n) => JSON.parse(readFileSync(new URL(n + '.json', DIR), 'utf8')), M = Object.fromEntries(Object.values(BODY).map((n) => [n, existsSync(new URL(n + '.json', DIR)) ? meta(n) : null]));
  check('five bodies are built, three levels of detail each', Object.values(M).every((m) => m && m.lod.length === 3 && m.lod.every((l) => existsSync(new URL(l.bin, DIR)))));
  if (Object.values(M).some((m) => !m)) return;
  const part = (n, nm, lv = 0) => M[n].lod[lv].parts.find((p) => p.name === nm);
  check('Death: a robe to the floor and its hood dyed with it, bald under it, gloved; no hair', part('reaper', 'dress') && part('reaper', 'cowl') && part('reaper', 'cowl').dye === 'dress' && part('reaper', 'gloves') && !part('reaper', 'hair') && part('reaper', 'cowl', 2));
  // ---- materials: Death's face is dark in the hood, the zombies' skin drained and their clothes ripped (drawn, never cut)
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => { try { const s = String(u), f = /^chars\.(json|bin)$/.test(s) ? new URL(s, K) : /^models\/people\/[\w.]+$/.test(s) ? new URL(s, K) : null; if (!f || !existsSync(f)) return { ok: false };
    const b = readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  let ok = true; try { C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await new Promise((r) => setTimeout(r, 20)); for (const n of Object.values(BODY)) for (const lv of [0, 1, 2]) await PP.loadPerson(n, lv); } catch (e) { ok = false; }
  globalThis.fetch = real;
  if (!ok || !C.charsReady()) { check('the character file and the five bodies load without a screen', false); return; }
  PP.setPeopleTier('ultra');
  const bones = (n) => M[n].bones.map((b) => { const o = new THREE.Bone(); o.name = b; return o; });
  const compile = (m) => { const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} }; m.onBeforeCompile(sh, { }); return sh; };
  { const ms = PP.personMeshes('reaper', bones('reaper'), { hq: true, look: L.reaper.person }), sk = ms.find((m) => m.userData.part.kind === 'skin').material, eye = ms.find((m) => m.userData.part.name === 'eyes').material, robe = ms.find((m) => m.userData.part.name === 'dress').material;
    check('Death\'s face and eyes are all but black and do not shine; the robe is dyed, not darkened with them', sk.color.r < 0.04 && eye.color.r < 0.04 && sk.roughness === 1 && sk.envMapIntensity === 0 && robe.color.r > 0.003 && robe.color.r < 0.05 && robe.roughness < 1); }
  { const ms = PP.personMeshes('zombie_a', bones('zombie_a'), { hq: true, look: L.zombie_a.person }), sk = compile(ms.find((m) => m.userData.part.kind === 'skin').material), top = compile(ms.find((m) => m.userData.part.name === 'top').material), legs = compile(ms.find((m) => m.userData.part.name === 'legs').material);
    const plain = PP.personMeshes('zombie_a', bones('zombie_a'), { hq: true, look: { ...L.zombie_a.person, pallor: 0, pattern: null } }), sk0 = compile(plain.find((m) => m.userData.part.kind === 'skin').material);
    check('a zombie\'s skin is drained to grey with sunken eyes (and only a zombie\'s), its tee and trousers carry grime and rips', /0\.299, 0\.587, 0\.114/.test(sk.fragmentShader) && /0\.36, 0\.33, 0\.4/.test(sk.fragmentShader) && !/0\.299, 0\.587, 0\.114/.test(sk0.fragmentShader) && /vec4 R\[5\]/.test(top.fragmentShader) && /vec4 R\[5\]/.test(legs.fragmentShader) && !/discard/.test(top.fragmentShader.split('vec4 R[5]')[1].split('}')[0])); }
  // ---- the bodies built, posed, at every level
  { let bad = ''; const sc = new THREE.Scene();
    for (const [k, n] of Object.entries(BODY)) for (const lv of [0, 1, 2]) for (const hq of [true, false]) { let r = null; try { r = C.makeSoldier({ ...L[k], lod: lv }, 'T', hq); sc.add(r.g); sc.updateMatrixWorld(true); for (let s = 0; s < 3; s++) C.poseSoldier(r, { dt: 1 / 60, vx: 1, vz: 0.5, yaw: 0.3, pitch: 0.1, near: true }); } catch (e) { bad += k + ':' + e.message + ' '; continue; }
      if (!r.person || r.person.n !== n || r.personLod !== lv || r.child) bad += k + ':' + lv + (hq ? 'h' : 'l') + ' '; sc.remove(r.g); }
    check('Dad, Death and the zombies build their bodies at all three levels, both qualities, and walk (30 soldiers)', !bad, bad.slice(0, 300)); }
  // ---- the children: a figure on the skeleton, no person, no built body, never wounded
  const kids = ['wiener_young', 'wiener_little'];
  check('the two children are figures (big head, flat colours: figure.js), marked as children, with no person body', kids.every((k) => L[k].figure && L[k].figure.child && !L[k].person && L[k].hat === 'none'));
  check('in first person a child\'s arms are bare skin from the short sleeve down', kids.every((k) => C.armColours(L[k], 'T').join() === [L[k].figure.skin, L[k].figure.skin, true].join()));
  const story = readFileSync(new URL('story.js', K), 'utf8');
  check('the flashback keeps Frank at two thirds and Danny at a half (their size in play is unchanged)', /scale: \{ wiener: 0\.66 \}, look: \{ wiener: 'wiener_young' \}/.test(story) && /look: 'wiener_little', scale: 0\.5/.test(story));
  { let bad = ''; const sc = new THREE.Scene(); const H = [];
    for (const k of kids) for (const hq of [true, false]) { let r; try { r = C.makeSoldier(L[k], 'T', hq); } catch (e) { bad += k + ':' + e.message + ' '; continue; } sc.add(r.g);
      const sk = []; r.root.traverse((o) => { if (o.isSkinnedMesh) sk.push(o); });
      if (!r.figure || !r.child || r.person || r.human || sk.length !== 1 || sk[0].name !== 'figure' || !sk[0].geometry.attributes.skinIndex || r.helm.visible) bad += k + (hq ? 'h' : 'l') + ':parts ';
      if (sk[0] && sk[0].geometry.index.count / 3 > 12000) bad += k + ':tris ';
      sc.updateMatrixWorld(true); let nan = false, top = -1e9, low = 1e9; const v = new THREE.Vector3();
      for (let s = 0; s < 20; s++) C.poseSoldier(r, { dt: 1 / 30, vx: s < 10 ? 2 : 0, vz: 0, yaw: 0.2, pitch: 0, near: true, crouch: s > 14 ? 1 : 0 });
      sc.updateMatrixWorld(true); const g = sk[0]; g.skeleton.update(); for (let i = 0; i < g.geometry.attributes.position.count; i += 7) { g.getVertexPosition(i, v).applyMatrix4(g.matrixWorld); if (!Number.isFinite(v.y)) nan = true; top = Math.max(top, v.y); low = Math.min(low, v.y); }
      if (nan) bad += k + ':nan '; H.push([k, top, low]); sc.remove(r.g); }
    check('both children build at both qualities as one skinned mesh (one draw), walk and crouch with every point finite', !bad, bad);
    const r = C.makeSoldier(L.wiener_little, 'T', true); sc.add(r.g); sc.updateMatrixWorld(true); const v = new THREE.Vector3(), g = r.root.children.find((o) => o.isSkinnedMesh); g.skeleton.update(); let top = -1e9, low = 1e9;
    for (let i = 0; i < g.geometry.attributes.position.count; i++) { g.getVertexPosition(i, v).applyMatrix4(g.matrixWorld); top = Math.max(top, v.y); low = Math.min(low, v.y); }
    const head = r.bones.Head.getWorldPosition(new THREE.Vector3()).y, hip = r.bones.Hips.getWorldPosition(new THREE.Vector3()).y;
    check('a child\'s proportions, standing: soles on the ground, 1.55 to 1.8 m at full size (the story scales it), hips under half its height, the head a fifth of it', Math.abs(low) < 0.03 && top > 1.55 && top < 1.8 && hip / top < 0.5 && (top - head) / top > 0.17, [low, top, hip, head].map((x) => x.toFixed(3)).join(' ')); }
  const game = readFileSync(new URL('game.js', K), 'utf8');
  check('a child\'s body is never wounded or cut apart, at any Gore setting', /function bodyWound\(r, group, dir, wid, dist\) \{\n\s+if \(r\.child\) return;/.test(game) && /function goreKill\([^)]*\) \{\n[^\n]*\n[^\n]*\n\s+if \(r\.child\) return;/.test(game));
}
