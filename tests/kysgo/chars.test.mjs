import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
// Costumes that are people (a cardigan and curlers, a pair of trunks, a hospital gown) are drawn on the human body, not on
// the armoured soldier painted in their colours. The real character data is loaded here and the soldiers are built.
const K = new URL('../../kysgo/', import.meta.url);

export default async function () {
  console.log('characters: costumes that are people get a person\'s body');
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url));
  const C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K)), ST = await import(new URL('story.js', K));
  const civ = S.AGENTS.filter((a) => C.civLook(a.look)).map((a) => a.id).sort().join(' ');
  check('the ten clothed or bare-skinned joke agents are people (the Beta Tester in a tee and jeans under the dunce cap)', civ === 'a_beta a_ct_chef a_ct_cone a_ct_karen a_ct_mime a_ct_tighty a_t_florida a_t_gamer a_t_grandma a_t_speedo', civ);
  const suits = S.AGENTS.filter((a) => C.suitLook(a.look)).map((a) => a.id).sort().join(' ');
  check('the four mascot suits are a person in a suit', suits === 'a_ct_pigeon a_ct_poo a_t_banana a_t_hotdog', suits);
  check('only the log keeps its own model (the glowing Mythics are masked operators on a person body)', S.AGENTS.filter((a) => !C.isHuman(a.look)).map((a) => a.id).sort().join(' ') === 'a_t_log');
  check('mascot suits, glowing outfits and the standard agents are not', ['a_t_hotdog', 'a_ct_poo', 'a_ct_pigeon', 'a_t_banana', 'a_t_reactor', 'a_ct_void', 'a_t_log', 'a_t_default', 'a_ct_default', 'a_t_ops', 'a_ct_swat'].every((id) => !C.civLook(S.AGENT_BY_ID[id].look)));
  check('a civilian is always on the human body', S.AGENTS.every((a) => !C.civLook(a.look) || C.isHuman(a.look)));
  check('the standard agents keep the human body they had', ['a_t_default', 'a_ct_default', 'a_t_ops', 'a_ct_swat'].every((id) => C.isHuman(S.AGENT_BY_ID[id].look)));
  check('only the two trunks agents are bare-skinned', S.AGENTS.filter((a) => C.bareSkin(a.look)).map((a) => a.id).sort().join(' ') === 'a_ct_tighty a_t_speedo');
  check('every civilian agent has hair, a beard or brows of their own', S.AGENTS.filter((a) => C.civLook(a.look)).every((a) => a.look.face));
  const squad = ['ricky', 'igor', 'cancer'].map((k) => ST.CHARACTERS[k].look);
  check('Ricky, Igor and Cancer are people on every tier (with and without the detailed-model switch)', squad.every((L) => C.civLook(L) && C.civLook({ ...L, real: true })));
  check('the looks this pass leaves alone are unchanged', Object.entries(ST.STORY_LOOKS).filter(([, L]) => L.bikini).every(([, L]) => !C.civLook(L) && !C.isHuman(L)));

  // build them from the real character file
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => { try { if (!/^chars\.(json|bin)$/.test(String(u))) return { ok: false };   // only the character file: other code still running from earlier tests must not start finding files
    const b = readFileSync(new URL(String(u), K)); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  let built = true;
  try { C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await new Promise((r) => setTimeout(r, 20)); } catch (e) { built = false; }
  globalThis.fetch = real;
  if (!built || !C.charsReady()) { check('the character file loads without a screen', false, 'not ready'); return; }
  const make = (L, team = 'T') => C.makeSoldier(L, team, false);
  const body = (r) => { let m = null; r.g.traverse((o) => { if (o.isSkinnedMesh && o.geometry.attributes.part && !m) m = o; }); return m; };
  const partBox = (m, part, z0 = -1e9, z1 = 1e9) => { const P = m.geometry.attributes.position, pt = m.geometry.attributes.part, b = { x: 0, y: -1e9, n: 0 }; for (let i = 0; i < P.count; i++) if (Math.round(pt.getX(i)) === part && P.getZ(i) >= z0 && P.getZ(i) <= z1) { b.x = Math.max(b.x, Math.abs(P.getX(i))); b.y = Math.max(b.y, P.getY(i)); b.n++; } return b; };

  const steve = make(S.AGENT_BY_ID.a_t_speedo.look), sb = body(steve), su = sb && sb.material.userData.human;
  check('Speedo Steve is one skinned human body', !!sb && !!su);
  if (su) {
    check('his shirt, trousers and gloves are his skin colour', ['human_shirt', 'human_pants', 'human_glove'].every((p) => su.cols[p] === S.AGENT_BY_ID.a_t_speedo.look.head), JSON.stringify(su.cols).slice(0, 120));
    check('the trunks are drawn in their colour from a high-cut hem to the waistband', '#' + su.garment.getHexString() === '#2246d8' && su.cut.x > 60 && su.cut.x < 85 && su.cut.z > 100 && su.cut.z < 112 && su.drawn.includes('human_pants'));
    check('bare skin carries no cloth weave', su.bare.includes('human_shirt') && su.bare.includes('human_pants'));
  }
  const tim = make(S.AGENT_BY_ID.a_ct_tighty.look, 'CT'), gran = make(S.AGENT_BY_ID.a_t_grandma.look), tb = body(tim), gb = body(gran);
  const PANTS = 1, SHIRT = 0, VEST = 6;
  check('bare legs have no cargo pockets sticking out', partBox(tb, PANTS, 62, 78).x < partBox(gb, PANTS, 62, 78).x - 0.5, partBox(tb, PANTS, 62, 78).x.toFixed(1) + ' vs ' + partBox(gb, PANTS, 62, 78).x.toFixed(1));
  check('Steve has a belly and Tim does not', partBox(sb, SHIRT, 105, 130).y > partBox(tb, SHIRT, 105, 130).y + 5, partBox(sb, SHIRT, 105, 130).y.toFixed(1) + ' vs ' + partBox(tb, SHIRT, 105, 130).y.toFixed(1));
  check('a civilian wears no plate carrier', partBox(gb, VEST).n === 0 && partBox(body(make({ ...S.AGENT_BY_ID.a_t_ops.look, person: undefined })), VEST).n > 0);
  check('Ur Grandma has her own hands, not tactical gloves', gb.material.userData.human.cols.human_glove === S.AGENT_BY_ID.a_t_grandma.look.head);
  check('a civilian\'s shirt is plain, a rebel\'s keeps its flannel check', gb.material.userData.human.pMat[0].w % 2 === 0 && body(make({ ...S.AGENT_BY_ID.a_t_ops.look, person: undefined })).material.userData.human.pMat[0].w % 2 === 1);
  // hats: on the skull, not over the eyes
  const hatOf = (r) => { let h = null; r.head.traverse((o) => { if (o.isMesh && o !== r.helm && !h && o.parent !== r.head) h = o; }); return h; };
  const gh = hatOf(gran);
  check('her curlers sit on a group lifted onto the skull', !!gh && gh.parent.position.y > 0.08 && gh.parent.position.y < 0.14, gh ? gh.parent.position.y.toFixed(3) : 'no hat');
  check('faces grow hair: a grandmother is not bald', (() => { let n = 0; gran.g.traverse((o) => { if (o.isSkinnedMesh && !o.geometry.attributes.part) n++; }); return n >= 2; })());   // hair and brows (the hidden helmet is one more)
  // a hat stays on a head that tilts or lies flat (every emote was posed and looked at: tests/kysgo notes, shots/emotes)
  { const sc = new THREE.Scene(), g2 = make(S.AGENT_BY_ID.a_t_grandma.look); sc.add(g2.g); const em = { anim: 'lmao', t: 0, dur: 1e9 }, v = new THREE.Vector3(); let ok = true;
    try { for (let k = 0; k < 40; k++) { em.t += 1 / 60; sc.updateMatrixWorld(true); C.poseSoldier(g2, { dt: 1 / 60, yaw: 0, emote: em }); } } catch (e) { ok = false; }
    sc.updateMatrixWorld(true); g2.bones.Head.getWorldPosition(v); g2.g.worldToLocal(v); const off = g2.head.position.clone().sub(v);
    check('lying flat in an emote, her curlers stay on her head (the hat hung 12 cm straight down from the head bone)', ok && Math.abs(off.length() - 0.12) < 0.005 && Math.abs(off.y) < 0.09, off.toArray().map((x) => x.toFixed(3)).join(' '));
    const all = S.EMOTES.every((e) => { const r2 = make(S.AGENT_BY_ID.a_t_banana.look), e2 = { anim: e.anim, t: 0, dur: 1e9 }; sc.add(r2.g); try { for (let k = 0; k < 20; k++) { e2.t += 1 / 60; sc.updateMatrixWorld(true); C.poseSoldier(r2, { dt: 1 / 60, yaw: 0, emote: e2 }); } } catch (err) { return false; }
      const fine = Object.values(r2.bones).every((b) => b.quaternion.toArray().every(Number.isFinite) && b.position.toArray().every(Number.isFinite)); sc.remove(r2.g); return fine; });
    check('all 20 emotes pose the new bodies without a broken bone', all); }
  // the story squad wear what their lines say
  const ricky = make(ST.CHARACTERS.ricky.look, 'CT'), igor = make(ST.CHARACTERS.igor.look, 'CT'), cancer = make(ST.CHARACTERS.cancer.look, 'CT');
  check('Ricky wears his gold chains ("My chains got hot, man")', !!ricky.chain && ricky.chest.visible && !ricky.vest.visible);
  C.setGear(ricky, 0, false); check('and keeps them with no armour bought', ricky.chest.visible && !!ricky.chain.visible);
  const ih = hatOf(igor); let furBox = null; if (ih) { ih.geometry.computeBoundingBox(); furBox = ih.geometry.boundingBox; }
  check('Igor\'s hat is a low fur hat, not a tall chef\'s hat ("I am wearing a ushanka")', !!furBox && furBox.max.y < 0.34 && furBox.max.x > 0.12, furBox ? furBox.max.y.toFixed(3) + ' ' + furBox.max.x.toFixed(3) : 'none');
  check('Igor wears gloves', body(igor).material.userData.human.cols.human_glove === '#2a2622');
  const cu = body(cancer).material.userData.human;
  check('Cancer wears a hospital gown: bare shins, the gown drawn to above the knee', cu.cols.human_pants === ST.CHARACTERS.cancer.look.head && cu.drawn.join() === 'human_pants' && cu.cut.x > 50 && cu.cut.x < 64 && '#' + cu.garment.getHexString() === ST.CHARACTERS.cancer.look.legs, JSON.stringify(cu.cut));
  check('the gown has its print and no trouser pockets', cu.pMat[0].w >= 16 && partBox(body(cancer), PANTS, 62, 78).x < partBox(gb, PANTS, 62, 78).x - 0.5);
  check('a bald man\'s severed-head colour is his skin, not a balaclava', cancer.headCol === ST.CHARACTERS.cancer.look.head, cancer.headCol);
  // mascot suits and patterns
  const WL = ST.CHARACTERS.wiener.look, wiener = make(WL, 'CT'), wu = body(wiener).material.userData.human, BALA = 4, SKIN = 9;
  check('Sergeant Wiener is a man in a hotdog suit on every tier', C.suitLook(WL) && !C.civLook(WL));
  check('his hood is the hotdog, his face is his own skin', wu.cols.human_bala === WL.head && wu.cols.human_skin === WL.skin && wu.pMat[BALA].w === 64 && wu.pMat[SKIN].w === 4 + 128 + 256, wu.pMat[BALA].w + ' ' + wu.pMat[SKIN].w);
  check('the mustard is on his chest, and his moustache shows', wu.pat === 3 && wu.pMat[0].w >= 32 && (() => { let n = 0; wiener.g.traverse((o) => { if (o.isSkinnedMesh && !o.geometry.attributes.part && o.visible) n++; }); return n >= 2; })());
  check('a suit has no plate carrier, no trouser pockets and no flannel check', partBox(body(wiener), VEST).n === 0 && partBox(body(wiener), PANTS, 62, 78).x < partBox(gb, PANTS, 62, 78).x - 0.5 && wu.pMat[0].w % 2 === 0);
  check('his bun sits on the hood', (() => { const h = hatOf(wiener); return !!h && h.parent.position.y > 0.08; })());
  check('the mime has hoops, the cone has reflective bands', body(make(S.AGENT_BY_ID.a_ct_mime.look, 'CT')).material.userData.human.pat === 1 && body(make(S.AGENT_BY_ID.a_ct_cone.look, 'CT')).material.userData.human.pat === 2);
  check('the mime wears white gloves over a white face', body(make(S.AGENT_BY_ID.a_ct_mime.look, 'CT')).material.userData.human.cols.human_glove === '#f4f4f4');
  check('a standard agent has no pattern, hood or drawn garment', (() => { const u = body(make({ ...S.AGENT_BY_ID.a_t_ops.look, person: undefined })).material.userData.human; return u.pat === 0 && u.drawn.length === 0 && u.pMat.every((v) => v.w < 8); })());
  // sleeves, and your own arms in first person
  const SK = (id) => body(make(S.AGENT_BY_ID[id].look)).material.userData.human.pMat[SKIN].w;
  check('a cardigan has sleeves to the wrist; trunks, rags and a gown leave the arms bare', SK('a_t_grandma') === 4 + 128 && SK('a_t_speedo') === 4 && SK('a_t_florida') === 4 && cu.pMat[SKIN].w === 4 && SK('a_t_ops') === 4);
  const AC = (L, t) => C.armColours(L, t).join(' ');
  check('first-person arms: the standard agents keep the team sleeve and glove', AC(S.AGENT_BY_ID.a_t_default.look, 'T') === '#5e5440 #2c2824' && AC(S.AGENT_BY_ID.a_ct_swat.look, 'CT') === '#33445c #1e2126' && AC(null, 'T') === '#5e5440 #2c2824');
  check('first-person arms: Ur Grandma sees her pink sleeve and her own hand', AC(S.AGENT_BY_ID.a_t_grandma.look, 'T') === '#e48ab4 #e8c4a8 false');
  check('first-person arms: Speedo Steve sees a bare arm', AC(S.AGENT_BY_ID.a_t_speedo.look, 'T') === '#e8b48e #e8b48e true');
  check('first-person arms: the banana sees yellow fleece, the mime white gloves, Igor his gloves', AC(S.AGENT_BY_ID.a_t_banana.look, 'T') === '#f2d33c #f2d33c' && C.armColours(S.AGENT_BY_ID.a_ct_mime.look, 'CT')[1] === '#f4f4f4' && C.armColours(ST.CHARACTERS.igor.look, 'CT')[1] === '#2a2622');
  // story extras with no hat are bare-headed people, not soldiers in balaclavas
  const doc = make(ST.STORY_LOOKS.doctor), zom = make(ST.STORY_LOOKS.zombie_c);
  check('the doctor, the man in the suit, the zombies and the reaper are bare-headed', ['doctor', 'suit', 'zombie_a', 'zombie_b', 'zombie_c', 'reaper'].every((k) => C.civLook(ST.STORY_LOOKS[k])) && partBox(body(doc), VEST).n === 0 && doc.headCol === ST.STORY_LOOKS.doctor.head);
  check('the fat zombie has its belly', partBox(body(zom), SHIRT, 105, 130).y > partBox(body(doc), SHIRT, 105, 130).y + 5);
  check('the winter soldiers stay soldiers', !C.civLook(ST.STORY_LOOKS.winter_a) && C.isHuman(ST.STORY_LOOKS.winter_a));
}

// Hit reactions: a hit shoves the body, the legs step to catch it, and it ends standing where the game has the player.
export async function stagger() {
  console.log('hit reactions: a shove rocks the body and the legs step to catch it');
  const C = await import(new URL('chars.js', K));
  const run = (power, zone, planted = true, dir = [1, 0]) => { const r = { soldier: true }; C.soldierShove(r, dir[0], dir[1], power, zone); const s = r.stag; let peak = 0, lag = 0, lift = 0, t = 0, calm = 0, twoUp = false;
    for (let k = 0; k < 300 && C.staggerTick(s, 1 / 60, planted); k++) { t += 1 / 60; const o = Math.hypot(s.ox, s.oz); peak = Math.max(peak, o); const F = [s.feet.Left, s.feet.Right];
      for (const f of F) { lag = Math.max(lag, Math.hypot(s.ox - f.x, s.oz - f.z)); lift = Math.max(lift, f.lift); } if (F[0].t > 0 && F[1].t > 0) twoUp = true;
      if (o > 0.01 || F.some((f) => Math.hypot(f.x, f.z) > 0.01 || f.t > 0)) calm = t; }
    return { s, peak, lag, lift, calm, twoUp, steps: s.feet.Left.steps + s.feet.Right.steps }; };
  const rifle = run(1, 'chest'), pistol = run(0.55, 'chest'), sniper = run(1.6, 'chest'), legs = run(1, 'legs'), walk = run(1, 'chest', false);
  check('a rifle round moves the hips about 10 cm and both legs step', rifle.peak > 0.08 && rifle.peak < 0.13 && rifle.s.feet.Left.steps > 0 && rifle.s.feet.Right.steps > 0, `${(rifle.peak * 100).toFixed(1)} cm, ${rifle.steps} steps`);
  check('a pistol round only rocks him (no step)', pistol.peak > 0.03 && pistol.peak < 0.065 && pistol.steps === 0, `${(pistol.peak * 100).toFixed(1)} cm`);
  check('the heaviest hit still keeps the body within 18 cm of its hit boxes', sniper.peak <= C.STAG.MAX + 1e-9 && run(5, 'chest').peak <= C.STAG.MAX + 1e-9, (sniper.peak * 100).toFixed(1) + ' cm');
  check('one foot is always on the ground, and a step lifts it 7.5 cm at most', !rifle.twoUp && !sniper.twoUp && sniper.lift <= C.STAG.LIFT + 1e-9 && rifle.lift > 0.05);
  check('he is back over his feet within a second and ends exactly where he stood', rifle.calm < 1.0 && sniper.calm < 1.0 && [rifle, sniper, pistol].every((q) => q.s.ox === 0 && q.s.oz === 0 && q.s.feet.Left.x === 0 && q.s.feet.Right.x === 0), `${rifle.calm.toFixed(2)} s, ${sniper.calm.toFixed(2)} s`);
  check('a leg hit buckles the knee and pushes less', legs.peak < rifle.peak * 0.7 && (() => { const r = { soldier: true }; C.soldierShove(r, 1, 0, 1, 'legs'); return r.stag.buckle > 0.5; })());
  check('on the move the feet go with the body (the walk carries them)', walk.steps === 0 && walk.lag < 1e-9);
  check('the push follows the bullet, whichever way it came', (() => { const q = run(1, 'chest', true, [0, -2]); let ok = true; const r = { soldier: true }; C.soldierShove(r, 0, -2, 1, 'chest'); C.staggerTick(r.stag, 0.1, true); return r.stag.oz < -0.02 && Math.abs(r.stag.ox) < 1e-9 && q.peak > 0.08 && ok; })());
  check('the dead and the unhit are left alone', (() => { const d = { soldier: true, dead: true }; C.soldierShove(d, 1, 0, 1); const z = { soldier: true }; C.soldierShove(z, 0, 0, 1); return !d.stag && !z.stag && C.staggerTick(undefined, 0.016) === false; })());
  const src = readFileSync(new URL('game.js', K), 'utf8');
  check('bullet hits and grenade blasts both shove the bodies they reach', /hitReact\(rg, D\.x, D\.z/.test(src) && /function hitReact\(rg, dx, dz, group, k = 1, pellets = false\) \{[^}]*\}[^}]*soldierShove\(rg, dx, dz/.test(src) && /bd < 8 && Math\.abs\(q\.y - data\.y\) < 4\) soldierShove\(rg2/.test(src));
  // on a real body: the feet stay planted while the hips go
  const real = globalThis.fetch; globalThis.fetch = async (u) => { try { if (!/^chars\.(json|bin)$/.test(String(u))) return { ok: false }; const b = readFileSync(new URL(String(u), K)); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await new Promise((r) => setTimeout(r, 20)); globalThis.fetch = real;
  if (C.charsReady()) { const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url)), S = await import(new URL('skins.js', K));
    const sc = new THREE.Scene(), p = C.makeSoldier({ ...S.AGENT_BY_ID.a_t_ops.look, person: undefined }, 'T', false); sc.add(p.g); const v = new THREE.Vector3(), at = (b) => p.bones[b].getWorldPosition(v).clone();
    const pose = () => { sc.updateMatrixWorld(true); C.poseSoldier(p, { dt: 1 / 60, yaw: 0, rest: 1 }); sc.updateMatrixWorld(true); };
    for (let k = 0; k < 40; k++) pose(); const h0 = at('Hips'), f0 = at('RightFoot'), l0 = at('LeftFoot');
    C.soldierShove(p, 1, 0, 0.55, 'chest'); for (let k = 0; k < 10; k++) pose(); const h1 = at('Hips'), f1 = at('RightFoot'), l1 = at('LeftFoot');
    check('on the real body a light hit moves the hips and leaves both feet where they stood', h1.x - h0.x > 0.03 && Math.abs(f1.x - f0.x) < 0.012 && Math.abs(l1.x - l0.x) < 0.012, `hips ${((h1.x - h0.x) * 100).toFixed(1)} cm, feet ${((f1.x - f0.x) * 100).toFixed(1)} / ${((l1.x - l0.x) * 100).toFixed(1)} cm`);
    for (let k = 0; k < 120; k++) pose(); const h2 = at('Hips');
    check('and two seconds later he stands where he stood', Math.abs(h2.x - h0.x) < 0.005 && Math.abs(h2.z - h0.z) < 0.005, ((h2.x - h0.x) * 100).toFixed(2) + ' cm'); }
}

// Walking and running: the planted foot stays where it is on the ground, whatever the speed or direction.
export async function gait() {
  console.log('walking and running: the feet go the right way round and do not slide');
  const C = await import(new URL('chars.js', K));
  const [wt, wk] = C.gaitOf('walk', 1.0), [rt1, rk1] = C.gaitOf('run', 3.0), [rt2, rk2] = C.gaitOf('run', 7.1), [rt3] = C.gaitOf('run', 30);
  check('a clip at its own speed plays as it is; faster, both the cadence and the stride grow', wt === 1 && wk === 1 && rt1 === 1 && rk1 === 1 && rt2 > 1.5 && rk2 > 1.25 && Math.abs(rt2 * rk2 * 3.0 - 7.1) < 0.2 && rt3 <= 1.85, `sprint 7.1 m/s: x${rt2.toFixed(2)} speed, x${rk2.toFixed(2)} stride`);
  const real = globalThis.fetch; globalThis.fetch = async (u) => { try { if (!/^chars\.(json|bin)$/.test(String(u))) return { ok: false }; const b = readFileSync(new URL(String(u), K)); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  C.loadChars(false); for (let k = 0; k < 200 && !C.charsReady(); k++) await new Promise((r) => setTimeout(r, 20)); globalThis.fetch = real;
  if (!C.charsReady()) return;
  const THREE = await import(new URL('../../sdk/three.module.min.js', import.meta.url)), S = await import(new URL('skins.js', K)), sc = new THREE.Scene(), dt = 1 / 60;
  // the weight-bearing foot (the lower one, read at the ball of the foot: that is what stands on the ground while the heel rolls up off it) and how fast it moves over the ground along the way he is going: the middle value over two seconds
  const drift = (speed, deg, o = {}) => { const p = C.makeSoldier({ ...S.AGENT_BY_ID.a_t_ops.look, person: undefined }, 'T', false); sc.add(p.g); const an = deg * Math.PI / 180, vx = -Math.sin(an) * speed, vz = -Math.cos(an) * speed, v = []; let prev = null;
    for (let k = 0; k < 240; k++) { p.g.position.x += vx * dt; p.g.position.z += vz * dt; sc.updateMatrixWorld(true); C.poseSoldier(p, { dt, vx, vz, vy: o.vy || 0, yaw: 0, crouch: o.crouch || 0, air: o.air ?? false }); sc.updateMatrixWorld(true);
      const A = (n) => p.bones[n + 'ToeBase'].getWorldPosition(new THREE.Vector3()), cur = { L: A('Left'), R: A('Right') };
      if (prev && k > 110 && Math.abs(cur.L.y - cur.R.y) > 0.015) { const f = cur.L.y < cur.R.y ? 'L' : 'R'; if (cur[f].y < 0.03 && prev[f].y < 0.03) v.push(((cur[f].x - prev[f].x) * vx + (cur[f].z - prev[f].z) * vz) / speed / dt); } prev = cur; }
    v.sort((a, b) => a - b); sc.remove(p.g); return { d: v.length > 12 ? v[v.length >> 1] : 9, n: v.length, base: p.base, ts: p.act[p.base].timeScale }; };   // (too few frames with a foot down counts as a failure)
  const fwd = drift(4, 0), slow = drift(1.2, 0), spr = drift(7.1, 0), back = drift(4, 180), left = drift(4, 90), right = drift(4, -90), shift = drift(2.84, 0);
  check('running forward the planted foot stays put on the ground (it travelled forward at 7.8 m/s: every stride was a moonwalk)', Math.abs(fwd.d) < 0.35 && fwd.base === 'run', `drift ${fwd.d.toFixed(2)} m/s at 4 m/s`);
  check('and walking, and at a sprint', Math.abs(slow.d) < 0.2 && slow.base === 'walk' && Math.abs(spr.d) < 0.6, `walk ${slow.d.toFixed(2)} m/s at 1.2, sprint ${spr.d.toFixed(2)} m/s at 7.1`);
  check('and backwards and to either side', Math.abs(back.d) < 0.45 && Math.abs(left.d) < 0.45 && Math.abs(right.d) < 0.45, `back ${back.d.toFixed(2)}, left ${left.d.toFixed(2)}, right ${right.d.toFixed(2)} m/s at 4 m/s`);
  check('the quiet walk (2.8 m/s) is a slow run, not a walk played at double speed', shift.base === 'run' && shift.ts < 1.1 && Math.abs(shift.d) < 0.35, `${shift.base} x${shift.ts.toFixed(2)}, drift ${shift.d.toFixed(2)} m/s`);
  const cr = drift(1.86, 0, { crouch: 1 });
  check('crouched he takes steps (the squat used to glide with its feet still)', Math.abs(cr.d) < 0.15, `drift ${cr.d.toFixed(2)} m/s at 1.86 m/s`);
  const ramp = drift(5, 0, { vy: -3 }), jump = drift(5, 0, { vy: 1, air: true });
  check('running down a ramp he runs (it played the jump: a fall\'s speed, both feet on the ground); in the air he jumps', ramp.base === 'run' && jump.base === 'jump', `${ramp.base} / ${jump.base}`);
  check('the game tells each body whether its feet are on the ground', /air: p\.alive \? p\.y > W\.groundAt\(p\.x, p\.z, p\.y\) \+ 0\.15 : false/.test(readFileSync(new URL('game.js', K), 'utf8')));
}
