import { check } from './env.mjs';
import { readFileSync, existsSync } from 'node:fs';
// The story's squad and its boss on the realistic bodies: who they are is unchanged (names, ids, guns, abilities, saves), each
// look names a body of its own that is built at all three levels of detail, and the pieces the game draws on them (a cap,
// a fur hat, a bun, chains) are made to a person's measure.
const K = new URL('../../kysgo/', import.meta.url), DIR = new URL('models/people/', K);

export default async function () {
  console.log('squad: the story\'s six on bodies of their own');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const C = await import(new URL('chars.js', K)), PP = await import(new URL('people.js', K)), ST = await import(new URL('story.js', K)), T = await import(new URL('../../tools/people/people.mjs', import.meta.url));
  const CH = ST.CHARACTERS, B = ST.BOSS;

  // ---- who they are: nothing a save, a menu or a rule reads has moved
  const id = (k) => { const c = CH[k], a = c.ability; return [c.name, c.short, c.role, a ? [a.id, a.name, a.cd ?? a.perLevel, JSON.stringify(a.unlock || null)].join('/') : 'none', c.guns.cats.join('+'), c.guns.ids.join('+')].join(' | '); };
  check('the squad are who they were: names, roles, abilities and what they may carry', ST.SQUAD.join() === 'wiener,cancer,ricky,igor' && Object.keys(CH).join() === 'wiener,cancer,ricky,igor,recruit'
    && id('wiener') === 'Sergeant Wiener | Wiener | Squad leader · heavy | mess_kit/Combat Medic/45/{"mission":"w5","obj":6} | heavy | '
    && id('cancer') === 'Captain Cancer | Cancer | Close quarters · area denial | cancer_nade/Cancer Nade/1/{"mission":"o1","obj":3} | smg | '
    && id('ricky') === 'Recruit Ricky | Ricky | Rifleman | none | rifle | ' && CH.ricky.sidearm.id === 'glock' && CH.ricky.sidearm.mag === 50 && CH.ricky.guns.noZoom === true
    && id('igor') === 'Igor The Sniper | Igor | Marksman | russian_focus/Russian Focus/60/null | sniper | sg553+aug' && CH.igor.ability.dur === 15
    && id('recruit') === 'Private Pudding | Pudding | First day | none | rifle | ' && CH.recruit.extra === true, Object.keys(CH).map(id).join(' ; ').slice(0, 300));
  check('the boss is who he was: id, name, health, size, phases and attacks', B.id === 'ballin' && B.name === 'Osama bin Ballin' && B.hp === 9000 && B.model.scale === 2.6 && B.phases.map((p) => p.name).join() === 'Warm-up,Full Court Press,Overtime'
    && Object.keys(B.attacks).join() === 'dunk,rocket_ball,triple_ball,fart_bomb,minions,hide_beam' && B.attacks.hide_beam.dmgFrac === 0.5);
  { const F = JSON.parse(readFileSync(new URL('./fixtures/story_saves_v1.json', import.meta.url), 'utf8')), who = new Set([...F.camp.map((f) => f.save.char), ...F.progress.flatMap((p) => Object.keys(p.chars || {}))]);
    check('every character an old save names is still there to load', who.size >= 4 && [...who].every((k) => CH[k] && CH[k].look), [...who].join(' ')); }

  // ---- what they wear: each look keeps the game's own pieces and colours, and names a body of its own
  const L = { wiener: CH.wiener.look, cancer: CH.cancer.look, ricky: CH.ricky.look, igor: CH.igor.look, recruit: CH.recruit.look, boss: ST.BOSS_LOOK, dale_later: ST.STORY_LOOKS.dale_later, wiener_off: ST.STORY_LOOKS.wiener_off, pudding_home: ST.STORY_LOOKS.pudding_home };
  const BODY = { wiener: 'wiener', cancer: 'dale', ricky: 'ricky', igor: 'igor', recruit: 'pudding', boss: 'boss', dale_later: 'dale_later', wiener_off: 'wiener_off', pudding_home: 'pudding' };
  check('each of the six, and the three looks a year on, names a body of its own', Object.entries(BODY).every(([k, n]) => L[k].person && L[k].person.n === n), Object.entries(BODY).filter(([k, n]) => !L[k].person || L[k].person.n !== n).map(([k]) => k).join(' '));
  check('the game\'s own pieces are kept: Wiener\'s bun and mustard, Cancer\'s gown and bare head, Ricky\'s cap and chains, Igor\'s fur hat and gloves, Pudding\'s cap, the boss\'s jersey, gold shorts and gold cap',
    L.wiener.hat === 'bun' && L.wiener.mustard && L.wiener.body === '#c8462e' && L.cancer.gown && L.cancer.hat === 'none' && L.ricky.hat === 'cap' && L.ricky.chains && L.ricky.hatColor === '#e8c020' && L.ricky.body === '#7a3cc8'
    && L.igor.hat === 'toque' && L.igor.ushanka && L.igor.gloves === '#2a2622' && L.recruit.hat === 'cap' && L.boss.hat === 'cap' && L.boss.body === B.model.jersey && L.boss.legs === B.model.trim && L.boss.hatColor === B.model.trim
    && L.boss.person.tint.beard === B.model.beard && L.boss.person.tint.shoes === B.model.sneakers);
  check('they are still drawn as they were where there are no people (weak tiers): a mascot suit, four civilians, a civilian boss', C.suitLook(L.wiener) && ['cancer', 'ricky', 'igor', 'recruit', 'boss', 'dale_later', 'wiener_off', 'pudding_home'].every((k) => C.civLook(L[k])));
  const spec = (n) => T.PEOPLE.find((p) => p.name === n);
  check('Dale has his son\'s skin tone: the same head colour in the game, a dark skin of the same family on both bodies, a year on too', L.cancer.head === L.ricky.head && L.dale_later.head === L.ricky.head && /african_male$/.test(spec('dale').skin) && /african_male$/.test(spec('ricky').skin) && spec('dale_later').skin === spec('dale').skin && !L.cancer.person.skin && !L.ricky.person.skin && !L.dale_later.person.skin);
  check('the boss\'s face is nobody\'s: no face shapes at all, MakeHuman\'s three head shapes in equal parts', T.FACES.boss.length === 0 && spec('boss').shape.filter(([t]) => /(caucasian|asian|african)-male-young$/.test(t)).length === 3 && spec('boss').shape.filter(([t]) => /(caucasian|asian|african)-male/.test(t)).every(([, w]) => Math.abs(w - 1 / 3) < 0.01));
  // your own arms in first person are the sleeve and hand of the body you wear
  const AC = (k, team = 'CT') => C.armColours(L[k], team).join(' ');
  check('first-person arms match the bodies: red fleece, a bare dark arm out of the gown, a purple sleeve, an olive sleeve and a dark glove, a bare forearm in the short-sleeved shirt',
    AC('wiener') === '#c8462e #c8462e' && AC('cancer') === '#5a3a26 #5a3a26 true' && AC('ricky') === '#7a3cc8 #5a3a26 false' && AC('igor') === '#4c5a3a #2a2622 false' && AC('recruit') === '#4a5a3a #d8a882 false' && AC('wiener_off') === '#d39b7a #d39b7a true' && AC('dale_later') === '#7a3cc8 #5a3a26 false',
    ['wiener', 'cancer', 'ricky', 'igor', 'recruit', 'wiener_off', 'dale_later'].map((k) => AC(k)).join(' ; '));
  check('a long sleeve in first person is the colour the body\'s top is dyed', ['ricky', 'igor', 'recruit', 'dale_later', 'pudding_home', 'wiener'].every((k) => C.armColours(L[k], 'CT')[0] === L[k].person.tint.top));

  // ---- the files: every body at every level, what each is made of
  const meta = (n) => JSON.parse(readFileSync(new URL(n + '.json', DIR), 'utf8')), names = [...new Set(Object.values(BODY))], M = Object.fromEntries(names.map((n) => [n, existsSync(new URL(n + '.json', DIR)) ? meta(n) : null]));
  check('eight bodies are built for them, three levels of detail each', names.length === 8 && names.every((n) => M[n] && M[n].lod && M[n].lod.length === 3 && M[n].lod.every((l) => existsSync(new URL(l.bin, DIR)))), names.filter((n) => !M[n]).join(' '));
  if (names.some((n) => !M[n])) return;
  const has = (n, part, lv = 0) => M[n].lod[lv].parts.some((p) => p.name === part), part = (n, name, lv = 0) => M[n].lod[lv].parts.find((p) => p.name === name);
  const zOf = (n, name) => { const p = part(n, name), b = readFileSync(new URL(M[n].lod[0].bin, DIR)), a = new Float32Array(b.buffer.slice(b.byteOffset + p.pos, b.byteOffset + p.pos + p.n * 12)); let lo = 1e9, hi = -1e9, wide = 0; for (let i = 0; i < a.length; i += 3) { lo = Math.min(lo, a[i + 2]); hi = Math.max(hi, a[i + 2]); wide = Math.max(wide, Math.abs(a[i])); } return { lo, hi, wide }; };
  check('Wiener\'s suit: a hood dyed with the top, no hair under it, a mustache, gloves; out of the suit he has his hair and keeps the mustache', has('wiener', 'hood') && part('wiener', 'hood').dye === 'top' && part('wiener', 'hood').kind === 'cloth' && !has('wiener', 'hair') && has('wiener', 'beard') && has('wiener', 'gloves') && has('wiener_off', 'hair') && has('wiener_off', 'beard') && !has('wiener_off', 'hood'));
  check('the hood and every beard are still there at the far level (a bare head in a hot dog suit at 20 m is someone else); Ricky\'s short goatee is drawn on his skin at every level', ['wiener', 'igor', 'boss'].every((n) => has(n, 'beard', 1) && has(n, 'beard', 2)) && !has('ricky', 'beard') && L.ricky.person.goatee > 0 && has('wiener', 'hood', 2));
  { const g = zOf('dale', 'top'), sk = part('dale', 'body');
    check('Dale is bald (no hair, a skin with the painted hair taken off its scalp), with grey growth drawn on the skin of his jaw (no strand shells) and a shaved scalp\'s shadow; a year on his hair is back', !has('dale', 'hair') && /_bald\.webp$/.test(sk.tex) && existsSync(new URL(sk.tex, DIR)) && !has('dale', 'beard') && L.cancer.person.stubble > 1 && /^#[a-f0-9]{6}$/.test(L.cancer.person.stubbleColor) && L.cancer.person.shaved > 0 && L.dale_later.person.stubbleColor === L.cancer.person.stubbleColor && has('dale_later', 'hair') && !/_bald/.test(part('dale_later', 'body').tex), sk.tex);
    check('his gown is one garment from the collar to the knee (hem 45 to 62 cm off the floor), with shorts under it and socks', g.lo > 45 && g.lo < 62 && g.hi > 140 && has('dale', 'legs') && has('dale', 'shoes') && part('dale', 'legs').fab === 'lycra', g.lo.toFixed(1) + '..' + g.hi.toFixed(1)); }
  { const j = zOf('boss', 'top'), s = zOf('boss', 'legs'), tee = zOf('pudding', 'top');
    check('the boss\'s jersey has no sleeves (no cloth further out than 27 cm; a sleeved top reaches past 40) and his shorts stop at the knee (above 40 cm)', j.wide < 27 && tee.wide > 40 && s.lo > 40 && s.lo < 62, j.wide.toFixed(1) + ' ' + tee.wide.toFixed(1) + ' ' + s.lo.toFixed(1)); }
  check('beards are drawn as hair and take their own dye; trainers are grey for the game to dye (Ricky\'s white, the boss\'s gold)', ['wiener', 'igor', 'boss'].every((n) => part(n, 'beard').kind === 'hair' && part(n, 'beard').alpha && part(n, 'beard').tex === 'beard_strands.webp') && L.igor.person.tint.beard === '#6a5844' && part('ricky', 'shoes').med > 0 && part('boss', 'shoes').med > 0);

  // ---- built on the game's skeleton, at every level
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => { try { const s = String(u), f = /^chars\.(json|bin)$/.test(s) ? new URL(s, K) : /^models\/people\/[\w.]+$/.test(s) ? new URL(s, K) : null; if (!f || !existsSync(f)) return { ok: false };
    const b = readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  let ok = true; try { C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await new Promise((r) => setTimeout(r, 20)); for (const n of names) for (const lv of [0, 1, 2]) await PP.loadPerson(n, lv); } catch (e) { ok = false; }
  globalThis.fetch = real;
  if (!ok || !C.charsReady()) { check('the character file and the eight bodies load without a screen', false); return; }
  check('all eight bodies load at all three levels', names.every((n) => [0, 1, 2].every((lv) => PP.personReady(n, lv))), names.filter((n) => ![0, 1, 2].every((lv) => PP.personReady(n, lv))).join(' '));
  { let bad = ''; const sc = new THREE.Scene();
    for (const [k, look] of Object.entries(L)) for (const lv of [0, 1, 2]) for (const hq of [true, false]) { let r = null; try { r = C.makeSoldier({ ...look, lod: lv }, k === 'boss' ? 'T' : 'CT', hq); sc.add(r.g); sc.updateMatrixWorld(true); for (let s = 0; s < 3; s++) C.poseSoldier(r, { dt: 1 / 60, yaw: 0, aim: 1, air: false }); } catch (e) { bad += k + ':' + lv + ' ' + e.message.slice(0, 60) + ' | '; continue; }
      if (!r.person || r.person.n !== BODY[k] || r.personLod !== lv || r.person.meshes.length < 6 || r.person.meshes.some((m) => !m.isSkinnedMesh || !m.geometry.attributes.skinWeight || m.skeleton.bones.length !== M[BODY[k]].bones.length + 24)) bad += k + ':' + lv + (hq ? 'h' : 'l') + ' ';
      sc.remove(r.g); }
    check('each of the nine looks builds its body at the full, mid and low level, at both qualities, and takes an aiming pose (54 soldiers)', !bad, bad.slice(0, 300)); }
  // the pieces the game draws on them, to a person's measure (the hat group's own frame: brows at 0.24, the top of the hair at 0.345, the skull 7.8 cm to the side)
  const hatBox = (r) => { const b = new THREE.Box3(); r.head.traverse((o) => { if (o.isMesh && o !== r.helm && o.parent !== r.head) { o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox.clone().applyMatrix4(o.parent.matrix)); } }); return b; };
  { const rk = C.makeSoldier(L.ricky, 'CT', true), pd = C.makeSoldier(L.recruit, 'CT', true), ig = C.makeSoldier(L.igor, 'CT', true), wn = C.makeSoldier(L.wiener, 'CT', true), dl = C.makeSoldier(L.cancer, 'CT', true), a = hatBox(pd), b = hatBox(rk), u = hatBox(ig), bun = hatBox(wn);
    check('a cap sits down on a person\'s head (drawn to that body\'s measure): its band low at the back (20 to 22.5 cm; the brows are at 22.4), its crown just over the hair (Pudding\'s top 32.7: 33.1 to 34.3, it stood at 36), a few millimetres of cloth out from the head and hair (under 10.5 cm a side with the brim\'s corners), a brim out in front (20 to 25 cm)', a.min.y > 0.2 && a.min.y < 0.225 && a.max.y > 0.331 && a.max.y < 0.343 && a.max.x < 0.105 && a.min.x > -0.105 && a.min.z < -0.2 && a.min.z > -0.25, [a.min.y, a.max.y, a.max.x, a.min.z].map((x) => x.toFixed(3)).join(' '));
    check('Ricky wears his turned to the side: the brim points out past his right ear (9.5 cm out), not forward', b.min.x < -0.15 && b.min.z > -0.19 && L.ricky.capTurn > 1, [b.min.x, b.min.z].map((x) => x.toFixed(3)).join(' '));
    // the brim (brims, Dec 31): a crescent that tapers into the band at both ends and keeps its lip above the brows (22.4 cm; 22.3 the boss's), so it covers
    // neither of Ricky's eyes (his is worn turned: its front end used to come down to 21 cm beside his left eye) nor the top of the boss's
    { const capPts = (r) => { const out = [], v = new THREE.Vector3(); r.head.traverse((o) => { if (o.isMesh && o !== r.helm && o.parent !== r.head) { const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i++) out.push(v.fromBufferAttribute(P, i).applyMatrix4(o.parent.matrix).clone()); } }); return out; };
      const low = (pts, bz) => { let m = 9; for (const p of pts) if (p.z < bz - 0.004 && Math.abs(p.x) < 0.07) m = Math.min(m, p.y); return m; };
      const rkL = low(capPts(rk), -0.120), bsL = low(capPts(C.makeSoldier(L.boss, 'T', true)), -0.128);
      check('the brim stays above the brows in front of the eyes: Ricky\'s turned cap over 22.6 cm, the boss\'s over 22.5 (the brows at 22.4 and 22.3)', rkL > 0.226 && bsL > 0.225 && rkL < 0.25 && bsL < 0.25, [rkL, bsL].map((x) => x.toFixed(4)).join(' '));
      const src = readFileSync(new URL('chars.js', K), 'utf8');
      check('its length runs to nothing at both ends (a crescent into the band, no 4 mm stub with a 3 cm drop) and its fall is in proportion to its reach', /Lb = \(b\) => \{ const t = Math\.min\(1, Math\.abs\(b\) \/ BW\), q = 1 - t \* t; return 0\.072 \* Math\.pow\(q, 1\.25\)/.test(src) && /- L \* v \* \(0\.11 \+ 0\.3 \* t \* t\)/.test(src) && !/0\.03 \* \(b \/ BW\) \*\* 2/.test(src)); }
    // the tee under a shouldered gun (brims, Dec 31): its weights round each armpit are spread along the cloth (build.mjs pit), so the cloth stretches across
    // where the body pinches instead of folding over itself into dark slits. Fold = a triangle that turned over against the triangles round it (it faced with
    // them at rest). Measured on the boss's tee in the aim pose: 41 cm2 of folded cloth before (the slits), 2 now
    { const bs = C.makeSoldier(L.boss, 'T', true), sc2 = new THREE.Scene(); sc2.add(bs.g); for (let s2 = 0; s2 < 60; s2++) { sc2.updateMatrixWorld(true); C.poseSoldier(bs, { dt: 1 / 60, yaw: 0, aim: 1, air: false }); } sc2.updateMatrixWorld(true);
      const top = bs.person.meshes.find((m) => m.userData.part.name === 'top'); top.skeleton.update(); const P = top.geometry.attributes.position, ix = top.geometry.index.array, nt = ix.length / 3, pp = new Float32Array(P.count * 3), v = new THREE.Vector3();
      for (let i = 0; i < P.count; i++) { top.getVertexPosition(i, v); v.applyMatrix4(top.matrixWorld); pp[i * 3] = v.x; pp[i * 3 + 1] = v.y; pp[i * 3 + 2] = v.z; }
      const tn = (arr, t) => { const a = ix[t * 3], b = ix[t * 3 + 1], c = ix[t * 3 + 2], e1 = [arr[b * 3] - arr[a * 3], arr[b * 3 + 1] - arr[a * 3 + 1], arr[b * 3 + 2] - arr[a * 3 + 2]], e2 = [arr[c * 3] - arr[a * 3], arr[c * 3 + 1] - arr[a * 3 + 1], arr[c * 3 + 2] - arr[a * 3 + 2]]; return [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; };
      const key = (i) => Math.round(P.getX(i) * 2000) + '_' + Math.round(P.getY(i) * 2000) + '_' + Math.round(P.getZ(i) * 2000), at = new Map();   // (uv seams split points: neighbours found by place)
      for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const kk = key(ix[t * 3 + k]); (at.get(kk) || at.set(kk, []).get(kk)).push(t); }
      const rest = P.array, un = (n) => { const l = Math.hypot(...n) || 1; return n.map((x) => x / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; let area = 0;
      for (let t = 0; t < nt; t++) { const nb = new Set(); for (let k = 0; k < 3; k++) for (const u of at.get(key(ix[t * 3 + k]))) if (u !== t) nb.add(u); if (!nb.size) continue;
        let r0 = [0, 0, 0], p0 = [0, 0, 0]; for (const u of nb) { const a = un(tn(rest, u)), b = un(tn(pp, u)); for (let k = 0; k < 3; k++) { r0[k] += a[k]; p0[k] += b[k]; } }
        const nr = tn(rest, t), np = tn(pp, t); if (dot(un(nr), un(r0)) < 0.5) continue; if (dot(un(np), un(p0)) < -0.2) area += Math.hypot(...np) / 2; }
      check('the boss\'s tee does not fold over itself under the arms in the aim pose (folded cloth under 10 cm2; 41 before the armpit weights were spread)', area * 1e4 < 10 && /pit: \{\}/.test(readFileSync(new URL('../../tools/people/people.mjs', import.meta.url), 'utf8')), (area * 1e4).toFixed(1) + ' cm2'); }
    check('Igor\'s fur hat sits on his head, not round it like a tray: a band from the brows up, 11 to 12.5 cm a side, a crown to 36 to 38 cm', u.min.y > 0.25 && u.min.y < 0.28 && u.max.x > 0.105 && u.max.x < 0.125 && u.max.y > 0.36 && u.max.y < 0.38, [u.min.y, u.max.x, u.max.y].map((x) => x.toFixed(3)).join(' '));
    check('Wiener has his bun; Cancer wears no hat', bun.max.x > 0.15 && bun.max.y > 0.3 && hatBox(dl).isEmpty());
    const cb = new THREE.Box3(); rk.chain.geometry.computeBoundingBox(); cb.copy(rk.chain.geometry.boundingBox);
    check('Ricky\'s chains hang outside his jacket (its front is 22.9 cm ahead of the chest bone at that height; the chains reach 23 to 26) from a neck 9 cm higher than the built body\'s', rk.chest.visible && rk.chain.visible !== false && cb.min.z < -0.23 && cb.min.z > -0.26 && cb.max.y > 0.2 && cb.max.y < 0.25 && !rk.vest.visible, [cb.min.z, cb.max.y].map((x) => x.toFixed(3)).join(' '));
    const pat = (r, name) => { const m = r.person.meshes.find((x) => x.userData.part.name === name), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; m.material.onBeforeCompile(sh, null); return sh.fragmentShader; };
    check('the mustard is on the hot dog\'s chest and the print on the gown (and neither on anyone else)', /sin\(vRest\.z \* 0\.55\) \* 5\.5/.test(pat(wn, 'top')) && !/sin\(vRest\.z \* 0\.55\) \* 5\.5/.test(pat(wn, 'hood')) && /vec2 pg = fract/.test(pat(dl, 'top')) && !/vec2 pg = fract/.test(pat(rk, 'top'))); }
  { const g = readFileSync(new URL('game.js', K), 'utf8');
    check('the boss takes his look from the story file, and the level of detail his size calls for (2.6 times nearer)', /import \{[^}]*BOSS_LOOK[^}]*\} from '\.\/story\.js'/.test(g) && !/const BOSS_LOOK/.test(g) && /1\.8 \* \(r\.g\.scale\.x \|\| 1\) \* pxPerM/.test(readFileSync(new URL('chars.js', K), 'utf8'))); }
}
