import { check } from './env.mjs';
import { world } from './sim.test.mjs';
import { readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url);
const SP = await import(new URL('setpieces.js', K)), ST = await import(new URL('story.js', K));
// what the script puts on screen, mission by mission (story-rewrite code-changes.md), as set pieces
const NEED = { m2: ['camera', 'lamp', 'windmachine'], w4: ['shoes', 'shoes'], r1: ['giftbag', 'coins', 'stoop', 'kid'], m10: ['door'], o1: ['clipboard', 'cardbag'], m27: ['cardbag'], s5: ['door', 'sign', 'balloons', 'vent'], s6: ['bus', 'chairs', 'grill', 'vent', 'urn', 'kid'] };
const MAP = Object.fromEntries(ST.MISSIONS.map((m) => [m.id, m.map]));
const hash = (a) => { let h = 0; for (let i = 0; i < a.length; i++) h = (h * 31 + Math.round(a[i] * 100)) | 0; return h; };

export default async function () {
  console.log('props: the script\'s set pieces');
  for (const id of Object.keys(NEED)) check(`${id}: its set names everything the script puts on screen`, NEED[id].every((k, i) => SP.SETS[id].filter((s) => s.k === k).length >= NEED[id].filter((q) => q === k).length), SP.SETS[id].map((s) => s.k).join(' '));
  check('w4: one big pair and one small pair by the door', SP.SETS.w4.filter((s) => s.k === 'shoes' && s.o && s.o.big).length === 1 && SP.SETS.w4.filter((s) => s.k === 'shoes' && !(s.o && s.o.big)).length === 1);
  check('r1: the boy wears a paper crown; s6: nine children, one of them Maya in hers, and forty-two chairs', SP.SETS.r1.some((s) => s.k === 'kid' && s.o.crown) && SP.SETS.s6.filter((s) => s.k === 'kid').length === 9 && SP.SETS.s6.filter((s) => s.k === 'kid' && s.o.crown).length === 1 && SP.SETS.s6.find((s) => s.k === 'chairs').n === 42);
  check('m10 and s5 use the same door (one model, the same maker\'s plate); its light is red in m10 and turns red when the s5 call starts', SP.SETS.m10[0].k === 'door' && SP.SETS.m10[0].o.light === 'red' && SP.SETS.s5.find((s) => s.k === 'door').red === 'out');
  for (const k of SP.KINDS) { let ok = false, info = ''; try { const g = SP.makePiece(k, k === 'sign' ? { text: 'X' } : {}); let tris = 0, meshes = 0; g.traverse((o) => { if (o.isMesh) { meshes++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); ok = meshes > 0 && meshes <= 8 && tris < 20000; info = `${meshes} meshes ${tris | 0} tris`; } catch (e) { info = String(e).slice(0, 120); } check(`piece ${k} builds in a few draws`, ok, info); }
  for (const id of Object.keys(SP.SETS)) {
    const m = ST.MISSIONS.find((q) => q.id === id), W = world(MAP[id]), h0 = hash(W.B.h), list = SP.resolve(W, id);
    check(`${id}: every piece found its place on ${MAP[id]}`, list.length === SP.SETS[id].length, `${list.length} of ${SP.SETS[id].length}`);
    const bad = [], sp = W.B.spawns.CT || [];
    for (const p of list) { if (p.wear || p.drive) continue; if (!(p.x > 0 && p.z > 0 && p.x < W.w && p.z < W.d)) bad.push(p.k + ' off the map');
      if (!p.wall && W.topAt(p.x, p.z) > W.groundAt(p.x, p.z, 0.35) + 0.25 + (p.rel ? 0.6 : 0)) bad.push(`${p.k} inside something at ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
      if (p.wall && !(W.topAt(p.x - p.wall.nx * 0.5, p.z - p.wall.nz * 0.5) > p.y + (p.k === 'door' ? 2.2 : 0.35))) bad.push(p.k + ' not on a wall');
      if (sp.some((s) => Math.hypot(s[0] - p.x, s[1] - p.z) < 0.9)) bad.push(p.k + ' on a spawn point'); }
    check(`${id}: free-standing pieces stand on open floor, wall pieces on a wall, none on a spawn point`, !bad.length, bad.join('; '));
    for (const p of list.filter((q) => q.wear)) check(`${id}: ${p.k} is carried by someone who is in the level (${p.wear.who})`, p.wear.who === 'boss' ? !!m.boss : !(m.absent || []).includes(p.wear.who));
    const v = SP.setView(id, W); v.obj(0); v.cut('in'); for (let t = 0; t < 6; t += 0.1) v.tick(0.1, t);
    check(`${id}: no piece has collision: the map's heights are unchanged and nothing was added to the world`, hash(W.B.h) === h0 && !W.group.children.includes(v.group)); v.dispose();
  }
  { const W = world('overpants'), v = SP.setView('s6', W), bus = v.pieces.find((p) => p.s.k === 'bus'); v.cut('in'); let seen = false, path = true; let first = -1; for (let t = 0; t < 16; t += 0.1) { v.tick(0.1, t); if (bus.m.visible) { if (first < 0) first = t; seen = true; const x = bus.m.position.x, z = bus.m.position.z; if (W.topAt(x, z) > W.groundAt(x, z, 50) + 0.3) path = false; } }
    check('s6: the bus drives past on open ground while its line plays (from 6.6 s into the opening scene), then is gone', seen && path && !bus.m.visible && first > 6.5 && first < 8, 'first seen ' + first.toFixed(1) + ' s'); }
  { const W = world('overpants'), v = SP.setView('s5', W), d = v.pieces.find((p) => p.s.k === 'door'); const c0 = d.m.userData.led.color.getHexString(); v.cut('out'); check('s5: the door\'s light is green, then red when the closing scene starts', c0 === '2aff6a' && d.m.userData.led.color.getHexString() === 'ff2a1a'); }
  // the people the new script adds
  const act = (id) => (ST.MISSIONS.find((m) => m.id === id).actors || []).map((a) => a.id);
  check('new faces stand in their levels: the director (m2), the clerk (o1), the accountant (s2), two dads (s6)', act('m2').includes('director') && act('o1').includes('clerk') && act('s2').includes('accountant') && act('s6').includes('dad_a') && act('s6').includes('dad_b'));
  check('every actor\'s look exists', ST.MISSIONS.every((m) => (m.actors || []).every((a) => ST.STORY_LOOKS[a.look])));
  { const m2 = ST.MISSIONS.find((m) => m.id === 'm2'), R = ST.CHARACTERS.ricky.look; check('m2: the Brotherhood wear the squad\'s cap, Ricky\'s model and colour ("That\'s one of our hats")', m2.enemyLooks.length >= 2 && m2.enemyLooks.every((k) => ST.STORY_LOOKS[k].hat === R.hat && ST.STORY_LOOKS[k].hatColor === R.hatColor)); }
  check('Dale has Ricky\'s skin tone in his looks (the gown and the year after)', ST.CHARACTERS.cancer.look.head === ST.CHARACTERS.ricky.look.head && ST.STORY_LOOKS.dale_later.head === ST.CHARACTERS.ricky.look.head);
  check('set pieces are drawn by the story screen only (no match loads them)', /from '\.\/setpieces\.js'/.test(readFileSync(new URL('story_client.js', K), 'utf8')) && !/setpieces/.test(readFileSync(new URL('game.js', K), 'utf8')));
}
