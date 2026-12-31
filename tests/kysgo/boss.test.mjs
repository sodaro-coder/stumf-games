import { check } from './env.mjs';
import { world, clock } from './sim.test.mjs';
import { mission } from './story.test.mjs';
import { readFileSync, readdirSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const H = await import(new URL('hideout.js', K)), ST = await import(new URL('story.js', K));
const A = ST.BOSS.attacks.hide_beam;
// the boss fight of the arena level, started at the boss with the opening scenes skipped
const fight = (diff = 'normal', seed = 7) => { const T = mission('m25', { char: 'ricky', diff, obj: 1, seed }); let g = 0; while (!T.match.boss && g++ < 400) { T.skip(); T.step(0.1); } T.skip(); return T; };
const inPoly = (O, u, v) => { let c = false; for (let i = 0, j = O.length - 1; i < O.length; j = i++) { const [ui, vi] = O[i], [uj, vj] = O[j]; if ((vi > v) !== (vj > v) && u < (uj - ui) * (v - vi) / (vj - vi) + ui) c = !c; } return c; };

export default async function () {
  clock.on();
  console.log('boss: the beam under its new name and shape');
  {
    const old = new RegExp('g' + 'oy[\\s_-]?b' + 'eam|g' + 'oy_', 'i'), hits = [];   // (spelled in pieces so this file does not hold it either)
    const scan = (dir, ok) => { for (const f of readdirSync(dir, { withFileTypes: true })) { if (f.isDirectory()) { if (!/^(models|vo|sdk|node_modules|fixtures)$/.test(f.name)) scan(new URL(f.name + '/', dir), ok); } else if (ok.test(f.name) && old.test(readFileSync(new URL(f.name, dir), 'utf8'))) hits.push(f.name); } };
    scan(K, /\.(js|json|html|txt|md|css)$/); scan(new URL('../', import.meta.url), /\.(mjs|js|py|json)$/); scan(new URL('../../tools/', import.meta.url), /\.(mjs|js|py|json)$/);
    if (old.test(readFileSync(new URL('vo/index.json', K), 'utf8'))) hits.push('vo/index.json');
    check('the old name and its id are nowhere in the game, the tools or the tests (the recording index included)', hits.length === 0, hits.join(' '));
    { let kept = false; try { kept = readFileSync(new URL('vo/0acca82e1a3b.mp3', K)).length > 1000; } catch (e) { /* gone */ }
      check('the old shout\'s recording is still on disk but no line and no index entry can play it', kept && !Object.values(JSON.parse(readFileSync(new URL('vo/index.json', K), 'utf8'))).includes('0acca82e1a3b')); }
    check('the attack is listed under its new name in both phases that use it', A && A.name === 'Saddam Hussein Hiding Spot Beam' && ST.BOSS.phases.filter((p) => p.attacks.includes('hide_beam')).length === 2 && ST.BOSS.phases.every((p) => p.attacks.every((a) => ST.BOSS.attacks[a])));
    check('damage, warning time, cooldown and the head-shot cancel are what they were', A.dmgFrac === 0.5 && A.cd === 14 && A.cancelOnHeadDmg === 600 && A.warn === 2.0 && ST.STORY_DIFF.easy.beamWarn === 2.6 && ST.STORY_DIFF.normal.beamWarn === 2.0 && ST.STORY_DIFF.hard.beamWarn === 2.0);
    check('his shouts for it come from the words file and the first is the name', ST.BOSS.barks.beam[0] === A.name + '!' && ST.BOSS.barks.beamCancel.length > 0);
  }
  {   // the outline that is drawn and the area that hurts are the same set of points
    let bad = 0, n = 0, area = 0;
    for (const [D, s] of [[9, 1], [9, -1], [22.5, 1], [41, -1], [60, 1]]) {
      const O = H.beamOutline(A, D, s), bm = { x: 0, z: 0, dx: 1, dz: 0, d: D, s };
      for (let u = -3.05; u < D + 3; u += 0.1) for (let v = -12.05; v < 12; v += 0.1) { n++; const hit = H.beamHit(A, bm, u, v), [lu, lv] = H.beamLocal(bm, u, v); if (hit !== inPoly(O, lu, lv)) bad++; if (hit && D === 22.5) area += 0.01; }
    }
    check('every point is inside the drawn outline exactly when it is inside the damage area', bad === 0, `${bad} of ${n} differ`);
    check('its area is the formula\'s', Math.abs(area - H.beamArea(A, 22.5)) < 1.5, `${area.toFixed(1)} vs ${H.beamArea(A, 22.5).toFixed(1)} m2`);
    const bm = { x: 3, z: -2, dx: 0.6, dz: 0.8, d: 20, s: -1 }, [x, z] = H.beamWorld(bm, 7, -3), [u, v] = H.beamLocal(bm, x, z);
    check('a point goes to the boss\'s frame and back', Math.abs(u - 7) < 1e-9 && Math.abs(v + 3) < 1e-9);
    check('the room is on the side asked for, the target stands in the middle of its depth, the way in is as wide as the old line was', H.beamHit(A, { ...bm, s: 1 }, ...H.beamWorld(bm, 19, 6)) && !H.beamHit(A, { ...bm, s: -1 }, ...H.beamWorld(bm, 19, 6)) && H.beamFoot(A, 18) === 18 + A.room / 2 && A.shaft === 1.4 && H.beamFoot(A, 1) === A.minLen && H.beamFoot(A, 500) === A.maxLen);
  }
  {   // on the real arena: the quads the screen draws against what the host would hit
    const W = world('stadium'), view = H.beamView(THREE, A), fill = view.group.children[0], edge = view.group.children[1];
    let worst = 0, outside = 0, quads = 0, hidden = 0;
    for (const [bx, bz, tx, tz, s] of [[45, 30, 52, 40, 1], [36, 40, 80, 20, -1], [50, 26, 20, 60, 1], [45, 35, 45, 66, -1]]) {
      const d = Math.hypot(tx - bx, tz - bz), bm = { x: bx, y: W.groundAt(bx, bz, 60), z: bz, dx: (tx - bx) / d, dz: (tz - bz) / d, d: H.beamFoot(A, d), s, warn: true, t: 2 };
      view.tick(bm, W, 0);
      const P = fill.geometry.attributes.position.array, nq = fill.geometry.drawRange.count / 6, eye = { x: bm.x, y: bm.y + 2.6, z: bm.z }; let drawn = 0;
      for (let q = 0; q < nq; q++) { const o = q * 12, cx = (P[o] + P[o + 6]) / 2, cz = (P[o + 2] + P[o + 8]) / 2; quads++;
        if (!H.beamHit(A, bm, cx, cz)) outside++; if (!W.los(eye, { x: cx, y: W.topAt(cx, cz) + 1.2, z: cz })) hidden++;
        drawn += Math.hypot(P[o + 3] - P[o], P[o + 5] - P[o + 2]) * Math.hypot(P[o + 9] - P[o], P[o + 11] - P[o + 2]); }
      let hurt = 0; for (let x = 0.05; x < W.w; x += 0.1) for (let z = 0.05; z < W.d; z += 0.1) if (H.beamHit(A, bm, x, z) && W.los(eye, { x, y: W.topAt(x, z) + 1.2, z })) hurt += 0.01;
      worst = Math.max(worst, Math.abs(drawn - hurt) / hurt);
      if (!(edge.geometry.drawRange.count > 0 && fill.visible && edge.visible)) outside++;
    }
    check('every quad of the floor drawing lies inside the damage area, where he can see', quads > 500 && outside === 0 && hidden === 0, `${quads} quads, ${outside} outside, ${hidden} out of his sight`);
    check('the drawn floor and the floor that hurts are the same size on the real arena (within 4%)', worst < 0.04, (worst * 100).toFixed(1) + '% apart at worst');
    view.tick({ x: 45, y: 0, z: 30, dx: 0, dz: 1, d: 12, s: 1, warn: false, t: 0.2 }, W, 0);
    check('when it fires the light stands over both parts; with no beam nothing is shown', view.group.children.filter((m) => m.visible && m.geometry.type === 'BoxGeometry').length === 2 && (view.tick(null), view.group.children.every((m) => !m.visible)));
    view.dispose();
  }
  for (const diff of ['easy', 'normal', 'hard']) {   // the host: warning as long as before, half of full health inside the shape, nothing outside it
    const T = fight(diff), m = T.match, b = m.boss, me = T.me; if (!b) { check(`the boss fight starts (${diff})`, false); continue; }
    const arm = () => { b.hp = b.maxHp * 0.6; for (const k of Object.keys(b.cd)) b.cd[k] = 99; b.cd.hide_beam = 0; b.beam = null; me.hp = me.maxHp; me.alive = true; me.downed = false; };
    for (const e of [...m.enemies]) { const q = m.players.get(e); if (q && q !== b && q.alive) m.kill(q, me, 'ak47', false, false); }
        const put = (q, x, z) => { q.x = x; q.z = z; q.y = T.W.groundAt(x, z, 60); q.vx = q.vz = 0; };
    const home = () => { put(b, 36, 30); put(me, 52, 40); for (const q of m.players.values()) if (q.squad && q !== me) put(q, 34.5, 29); };   // on the open court; the AI squad stands behind him, so the player is the furthest
    home(); arm(); const n0 = T.evs.length; let g = 0; while (!b.beam && g++ < 60) m.bossTick(1 / 30);
    const bm = b.beam, bark = T.evs.slice(n0).find((e) => e.type === 'bark' && e.data.who === 'boss');
    check(`${diff}: it starts with one of his own lines, aimed at the furthest of the squad, charging for ${ST.STORY_DIFF[diff].beamWarn} s`, !!bm && bm.charge && Math.abs(bm.t - ST.STORY_DIFF[diff].beamWarn) < 0.04 && !!bark && ST.BOSS.barks.beam.includes(bark.data.text) && (bm.s === 1 || bm.s === -1) && Math.abs(bm.d - H.beamFoot(A, Math.hypot(52 - 36, 40 - 30))) < 1e-9 && bm.dx > 0.8, bm ? `t ${bm.t} d ${bm.d}` : 'no beam');
    if (!bm) continue;
    const st = T.evs.filter((e) => e.type === 'story').pop();
    check(`${diff}: every screen is told the shape (origin, aim, foot, side)`, !!st && !!st.data.beam && st.data.beam.d === bm.d && st.data.beam.s === bm.s && st.data.beam.warn === true && st.data.beam.y === +bm.y.toFixed(2));
    const [ix, iz] = H.beamWorld(bm, bm.d - A.room / 2, bm.s * (A.reach - 1)); me.x = ix; me.z = iz; me.y = T.W.groundAt(ix, iz, 60);   // deep in the room, well off the old line
    const hp0 = me.hp; let t = 0; while (b.beam && b.beam.charge && t < 4) { m.bossTick(1 / 30); t += 1 / 30; }
    check(`${diff}: standing in the room costs half of full health when it fires, after the full warning`, Math.abs((hp0 - me.hp) - me.maxHp * 0.5) <= 1 && Math.abs(t - ST.STORY_DIFF[diff].beamWarn) < 0.08, `lost ${(hp0 - me.hp).toFixed(1)} of ${me.maxHp} after ${t.toFixed(2)} s`);
    while (b.beam) m.bossTick(1 / 30);
    home(); arm(); g = 0; while (!b.beam && g++ < 60) m.bossTick(1 / 30);
    { const q = b.beam, [ox, oz] = H.beamWorld(q, q.d - A.room / 2, -q.s * (A.shaft + 0.3)); me.x = ox; me.z = oz; me.y = T.W.groundAt(ox, oz, 60); const h1 = me.hp; while (b.beam) m.bossTick(1 / 30);
      check(`${diff}: one step out of the way in, on the side away from the room, costs nothing`, me.hp === h1, `lost ${h1 - me.hp}`); }
    home(); arm(); g = 0; while (!b.beam && g++ < 60) m.bossTick(1 / 30);
    { const n1 = T.evs.length, h1 = me.hp; const [ix2, iz2] = H.beamWorld(b.beam, 6, 0); me.x = ix2; me.z = iz2; m.sceneT = 0;
      m.damage(b, me, 320, 'ak47', 'head', false); const half = b.beam && b.beam.charge; m.damage(b, me, 320, 'ak47', 'head', false); m.bossTick(1 / 30);
      const said = T.evs.slice(n1).find((e) => e.type === 'bark' && e.data.who === 'boss');
      check(`${diff}: 600 damage to his head while he charges cancels it (not less), with his own line, and nobody is hurt`, half && !b.beam && !!said && ST.BOSS.barks.beamCancel.includes(said.data.text) && me.hp === h1, `after 320: ${half ? 'still charging' : 'gone'}; after 640: ${b.beam ? 'still there' : 'cancelled'}`); }
  }
}

// ---- the hidden hole and who is in it -----------------------------------------------------------------------------------
export async function hideout() {
  clock.on();
  console.log('boss: the hidden hole in the arena');
  const { moveStep } = await import(new URL('controller.js', K)), { ACHIEVEMENTS } = await import(new URL('achievements.js', K)), { Profile } = await import(new URL('backend.js', K));
  const W = world('stadium'), B = W.B, h = B.hideout;
  check('the arena has the hole, the hut over the room and a place to land outside it', !!h && h.depth === -2.6 && Math.abs(W.topAt(h.x + 4.5, h.z + 3) - h.depth) < 1e-5 && Math.abs(W.topAt(h.x + 7, h.z + 2.5) - h.depth) < 1e-5 && W.topAt(h.x + 5.5, h.z + 0.5) === 3 && W.topAt(h.out[0], h.out[1]) === 0 && !H.inHideout(h, h.out[0], h.out[1], 0));
  check('"in the hole" is below the floor only: the room and the deep end are, the floor beside it, a jump over it and the top of the slope are not', H.inHideout(h, h.x + 4, h.z + 3, h.depth) && H.inHideRoom(h, h.x + 7, h.z + 2, h.depth) && !H.inHideRoom(h, h.x + 4, h.z + 3, h.depth) && !H.inHideout(h, h.x + 4, h.z + 3, 0.4) && !H.inHideout(h, h.x + 0.4, h.z + 3, W.topAt(h.x + 0.4, h.z + 3)) && !H.inHideout(h, h.x + 4, h.z + 0.5, 0));
  const hole = (x, z) => x >= h.x && x < h.x + 9 && z >= h.z + 1 && z < h.z + 4 && W.topAt(x, z) < -0.01;   // any point of the dug-out floor
  {   // bots: no cell of it is a place to stand for the path finder, and no path crosses it
    let stand = 0, cells = 0; for (let z = h.z; z < h.z + 5; z++) for (let x = h.x; x < h.x + 10; x++) if (hole(x + 0.5, z + 0.5)) { cells++; const p = W.path(x + 0.5, z + 0.5, x + 0.5, z + 0.5); if (p && p.some(([px, pz]) => hole(px, pz))) stand++; }
    let s = 99; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const ends = [[h.out[0], h.out[1]], [h.x + 4, h.z - 1.5], [h.x + 4, h.z + 6.5], [h.x - 3, h.z + 3], [45, 35], [80, 66], [86, 36], [45, 66], [h.x + 2, h.z + 0.5], [h.x + 2, h.z + 5.5]]; let cross = 0, paths = 0, none = 0;
    for (let k = 0; k < 160; k++) { const a = k < 60 ? ends[k % ends.length] : W.randomIn([60, 30, 88, 70], rnd), b = k < 60 ? ends[(k * 7 + 3) % ends.length] : W.randomIn([60, 30, 88, 70], rnd), p = W.path(a[0], a[1], b[0], b[1]); if (!p) { none++; continue; } paths++;
      for (let i = 1; i < p.length; i++) { const L = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]), n = Math.ceil(L / 0.15); for (let j = 0; j <= n; j++) if (hole(p[i - 1][0] + (p[i][0] - p[i - 1][0]) * j / n, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * j / n)) { cross++; break; } } }
    check('the path finder cannot stand anywhere in it', cells === 21 && stand === 0, `${cells} cells, ${stand} usable`);
    check('no bot path crosses it (160 routes around the east concourse, ends right beside the hole included)', paths > 150 && cross === 0, `${paths} paths, ${cross} cross, ${none} none`);
    const into = W.path(45, 35, h.x + 7, h.z + 2.5), end = into && into[into.length - 1];
    check('sent to a spot inside it a bot is led to the floor beside it instead', !!end && !hole(end[0], end[1]) && W.topAt(end[0], end[1]) === 0, end ? end.join(',') : 'no path');
  }
  {   // out again by walking, from anywhere in it: no jump, no special input (what a stick, a key or a thumb gives: "forward")
    const starts = []; for (let z = h.z + 1; z < h.z + 4; z++) for (let x = h.x; x < h.x + 9; x++) for (const [ox, oz] of [[0.5, 0.5], [0.45, 0.45], [0.55, 0.55]]) if (hole(x + ox, z + oz)) starts.push([x + ox, z + oz]);
    let worst = 0, stuck = [];
    for (const [hz, speed, walk] of [[30, 5.4, false], [60, 5.4, false], [144, 6.35, false], [30, 5.4, true], [20, 3.2, false]]) for (const [sx, sz] of starts) {
      const p = { x: sx, z: sz, y: W.groundAt(sx, sz, 0.2 + W.topAt(sx, sz)), vx: 0, vy: 0, vz: 0, yaw: 0, crouch: 0, prone: 0 }; let t = 0, out = false;
      while (t < 14 && !out) { const tx = p.x > h.x + 5.2 && Math.abs(p.z - (h.z + 3)) > 0.45 ? h.x + 6.4 : p.x > h.x + 5.2 ? h.x + 4 : h.out[0], tz = h.z + 3; p.yaw = Math.atan2(-(tx - p.x), -(tz - p.z)); moveStep(W, p, { f: 1, s: 0, walk }, 1 / hz, speed); t += 1 / hz; out = p.y >= -0.001 && p.onGround && !hole(p.x, p.z); }
      if (!out) stuck.push(`${sx},${sz}@${hz}`); worst = Math.max(worst, t);
    }
    check('from every cell of it (the ledge and the passage too) walking forward gets you back on the floor, at 20 to 144 ticks a second, running or at a walk', stuck.length === 0, stuck.length ? stuck.slice(0, 4).join(' ') : `${starts.length} starts x 5, slowest ${worst.toFixed(1)} s`);
    const p = { x: h.x + 4, z: h.z + 0.6, y: 0, vx: 0, vy: 0, vz: 0, yaw: Math.PI, crouch: 0, prone: 0 }; for (let t = 0; t < 2; t += 1 / 60) moveStep(W, p, { f: 1, s: 0 }, 1 / 60, 5.4);
    check('and walking over its edge you fall in (to the bottom, standing)', Math.abs(p.y - h.depth) < 0.01 && p.onGround && hole(p.x, p.z), `y ${p.y.toFixed(2)}`);
  }
  {   // the host's rules, in the boss level
    const T = mission('m25', { char: 'ricky', diff: 'normal', obj: 0 }); let g = 0; while (T.match.obj < 0 && g++ < 300) { T.skip(); T.step(0.1); } T.skip();
    const m = T.match, me = T.me, tps = [], ol = m.onLocal; m.onLocal = (t, d) => { if (t === 'tp') tps.push(d); ol(t, d); };
    const evs = (n0) => T.evs.slice(n0).filter((e) => e.type === 'hideout').map((e) => e.data), foes = () => [...m.enemies].map((id) => m.players.get(id)).filter((e) => e && e.alive);
    const put = (q, x, z, y) => { q.x = x; q.z = z; q.y = y ?? W.groundAt(x, z, 60); q.vx = q.vz = 0; }, room = [h.x + 6.5, h.z + 2.5], tick = (sec) => { for (let t = 0; t < sec - 1e-9; t += 1 / 30) { me.hp = Math.max(me.hp, 1); m.holeTick(1 / 30); m.clock = (m.clock || 0) + 1 / 30; } };
    check('the level starts with the Brotherhood on the concourse (a fight is on)', foes().length > 0, foes().length + ' alive');
    for (const q of m.players.values()) if (q !== me) put(q, 20 + (q.squad ? 0 : 4), 30);   // everybody else far away, so only the rules act
    put(me, h.x + 4, h.z + 3, h.depth); let n0 = T.evs.length; tick(0.2);
    check('in the deep end you are hidden but have not found him yet', me.hid === true && evs(n0).length === 0);
    put(me, room[0], room[1], h.depth); const hp0 = me.hp; tick(0.2); const f = evs(n0);
    check('walking into the room finds him: one event with your id and one of his made-up lines', f.length === 1 && f[0].found === true && f[0].id === me.id && H.BABBLE.includes(f[0].say));
    const foe = foes()[0]; m.sceneT = 0; m.damage(me, foe, 40, 'ak47', 'chest', false); const fh = foe.hp; m.damage(foe, me, 40, 'ak47', 'chest', false); m.damage(me, null, 40, 'he', 'chest', false);
    check('down there nothing from the floor hurts you and you hurt nothing up on it', me.hp === hp0 && foe.hp === fh && me.alive);
    tick(HIDE_WARN_AT - 0.4 - 0.3); const w0 = evs(n0).filter((e) => e.warn).length; tick(0.6); const w = evs(n0).filter((e) => e.warn);
    check(`he fusses at ${H.HIDE.warn} s (once, with the seconds left) and keeps babbling meanwhile`, w0 === 0 && w.length === 1 && w[0].left === H.HIDE.grace - H.HIDE.warn && [...H.BABBLE_WARN].includes(w[0].say) && evs(n0).filter((e) => !e.found && !e.warn && !e.out && H.BABBLE.includes(e.say)).length >= 1);
    tick(H.HIDE.grace - H.HIDE.warn - 0.7); const still = me.hid && H.inHideout(h, me.x, me.z, me.y); tick(0.8); const o = evs(n0).filter((e) => e.out);
    check(`after ${H.HIDE.grace} s of a fight you are thrown back onto the floor beside it, unhurt, and every screen is told`, still && o.length === 1 && o[0].shut === H.HIDE.lock && me.hid === false && me.y === 0 && !hole(me.x, me.z) && Math.hypot(me.x - h.out[0], me.z - h.out[1]) < 1.6 && tps.length === 1 && tps[0].x === me.x && me.hp === hp0, `at ${me.x.toFixed(1)},${me.z.toFixed(1)} y ${me.y}`);
    put(me, room[0], room[1], h.depth); n0 = T.evs.length; tick(0.1);
    check('walking straight back in throws you straight back out: the hole is shut to you', !H.inHideout(h, me.x, me.z, me.y) && me.hid === false && evs(n0).length === 1 && evs(n0)[0].out && evs(n0)[0].shut > H.HIDE.lock - 2);
    m.clock += H.HIDE.lock + 0.5; put(me, room[0], room[1], h.depth); n0 = T.evs.length; tick(1);
    check(`${H.HIDE.lock} s later it takes you again (and he is not "found" twice)`, me.hid === true && evs(n0).every((e) => !e.found && !e.out));
    tick(4); const t5 = me.holeT; put(me, 30, 30); tick(4); const t3 = me.holeT; put(me, room[0], room[1], h.depth); tick(H.HIDE.grace - t3 - 0.3); const inn = me.hid; tick(0.5);
    check('time down there is paid back at half speed on the floor, so hopping in and out buys nothing', Math.abs(t5 - 5) < 0.1 && Math.abs(t3 - 3) < 0.1 && inn && !me.hid, `in 5 s: ${t5.toFixed(2)}, 4 s out: ${t3.toFixed(2)}`);
    m.clock += H.HIDE.lock + 0.5;
    // the AI squad, the Brotherhood and the boss are never left in it
    const mate = [...m.players.values()].find((q) => q.squad && q.bot && q.alive); m.spawnBoss({ x: 45, z: 35 }); const boss = m.boss; put(mate, h.x + 4.5, h.z + 2.5, h.depth); put(foe, h.x + 7, h.z + 3, h.depth); put(boss, h.x + 3.5, h.z + 3.5, h.depth); tick(0.05);
    check('an AI squadmate, one of the Brotherhood and the boss put down there are back on the floor on the next tick, apart from each other', [mate, foe, boss].every((q) => q.y === 0 && !hole(q.x, q.z) && !q.hid) && Math.hypot(mate.x - foe.x, mate.z - foe.z) > 0.5 && Math.hypot(boss.x - foe.x, boss.z - foe.z) > 0.5);
    // the boss and somebody hiding: his timers run on, he aims at nobody down there
    for (const q of m.players.values()) if (q.squad && q.bot) { q.alive = false; } put(boss, 60, 40); put(me, room[0], room[1], h.depth); tick(0.1);
    boss.hp = boss.maxHp * 0.6; for (const k of Object.keys(boss.cd)) boss.cd[k] = 0.2; const bx = boss.x, bz = boss.z; for (let t = 0; t < 1; t += 1 / 30) { m.holeTick(1 / 30); m.bossTick(1 / 30); m.ballTick && m.ballTick(1 / 30); }
    check('with the only player down the hole the boss starts no beam, no dunk and no ball, and his cooldowns still count down', me.hid && !boss.beam && boss.x === bx && boss.z === bz && m.balls.length === 0 && boss.cd.hide_beam < -0.5 && boss.cd.dunk < -0.5);
    put(me, 62, 44); tick(0.1); for (let t = 0; t < 0.2; t += 1 / 30) m.bossTick(1 / 30);
    check('back on the floor he is on you at once', !me.hid && (!!boss.beam || boss.x !== bx || m.balls.length > 0));
    // nobody left to fight: no limit
    for (const e of foes()) { e.alive = false; } boss.alive = false; m.clock += 60; me.holeT = 0; me.holeLock = 0; put(me, room[0], room[1], h.depth); n0 = T.evs.length; tick(40);
    check('with nobody left to fight you may stay as long as you like', me.hid === true && H.inHideRoom(h, me.x, me.z, me.y) && evs(n0).every((e) => !e.out && !e.warn) && evs(n0).length >= 6);
    const src = readFileSync(new URL('bots.js', K), 'utf8'), sim = readFileSync(new URL('story_sim.js', K), 'utf8');
    check('enemy bots do not pick somebody down there as a target; the host runs the rules every tick', /!q\.spectator && !q\.npc && !q\.hid\)/.test(src) && /super\.tick\(dt\);\n\s*this\.holeTick\(dt\);/.test(sim));
    const T2 = mission('m1', { char: 'ricky' }); T2.match.holeTick(1 / 30); T2.me.hid = undefined; const e2 = [...T2.match.players.values()].find((q) => q !== T2.me);
    check('a level without the hole is untouched by any of it', !T2.W.B.hideout && T2.evs.every((e) => e.type !== 'hideout') && !!e2);
  }
  {   // the hidden achievement
    const a = ACHIEVEMENTS.find((q) => q.id === 'hideout'), ui = readFileSync(new URL('ui.js', K), 'utf8'), gj = readFileSync(new URL('game.js', K), 'utf8');
    check('one new achievement: hidden, no coins, earned by the finding alone', !!a && a.hidden === true && a.pay === 0 && ACHIEVEMENTS.filter((q) => q.hidden).length === 1 && ACHIEVEMENTS.length === 17 && a.test({}) === false && a.test({ hideout: 1 }) === true);
    check('the list shows it as ??? with no description until it is yours', /secret = a\.hidden && !has/.test(ui) && /esc\(secret \? '\?\?\?' : a\.name\)/.test(ui) && /secret \? 'Hidden until you find it' : a\.desc/.test(ui));
    check('the game marks it when the host says this player found him, and only then', /onFound: foundHideout/.test(gj) && /if \(a\.hideout\) return; a\.hideout = 1; profile\.achievements\(\{\}\)/.test(gj) && /if \(type === 'hideout'\) storyUI\(\)\.onEvent\(type, data\)/.test(gj) && /if \(data\.id === myId && data\.found && onFound\) onFound\(\);/.test(readFileSync(new URL('story_client.js', K), 'utf8')));
    const P = new Profile({}); P.d.ach = { got: [] }; const coins = P.d.coins, none = await P.achievements({}); P.d.ach.hideout = 1; const first = await P.achievements({}), again = await P.achievements({});
    check('it unlocks once, pays nothing, and stays unlocked', none.length === 0 && first.length === 1 && first[0].id === 'hideout' && first[0].paid === 0 && P.d.coins === coins && again.length === 0 && P.d.ach.got.filter((x) => x === 'hideout').length === 1);
  }
  {   // what he says is nonsense: no word of a real language
    const WORDS = new Set(('a an and are as at be but by come do for from get go got have he her here him his how i in is it me my no not of oh ok on one or out she so stay that the there they this to up us was we what who why with yes you your ' +
      'hide hole help stop shoo scram away leave quiet shh hush hello hi hey bye please thanks sorry friend enemy food water gun shoot boss beam ball dunk blast war oil gold man men ' +
      'si no que hola adios gracias por favor amigo oui non merci bonjour salut zob ja nein danke bitte hallo da nyet privet spasibo ciao grazie prego ' +
      'salam salaam shukran habibi yalla yallah wallah inshallah mashallah allah akbar khalas haram halal ya la na ana anta abu ibn bin al el aiwa naam marhaba ahlan shu wen kif zubb zib zibb zub ' +
      'boop bop blip blob blurb glob flub nub rub tub pip pop poof oof oomf weeb frunk dizzle wonka blarg derp').split(/\s+/));
    const all = [...H.BABBLE, ...H.BABBLE_WARN, ...H.BABBLE_OUT], toks = all.join(' ').toLowerCase().split(/[^a-z]+/).filter(Boolean), real = toks.filter((t) => WORDS.has(t));
    check('none of his lines holds a word from the list (English, Spanish, French, German, Russian, Italian, Arabic greetings and common words, slang)', all.length >= 8 && toks.length >= 24 && real.length === 0, real.join(' ') || toks.length + ' made-up sounds');
    check('and nothing in them is spelled to sound like an accent or a script: plain a-z sounds, no "kh", "gh", "al-", apostrophes or doubled vowels', all.every((l) => /^[A-Za-z .,!?-]+$/.test(l)) && toks.every((t) => !/kh|gh|^al$|^el$|aa|ii|uu|allah|abd|ibn/.test(t)));
  }
  {   // every screen draws him from the map's own numbers
    const v = H.hideoutView(THREE, h, W), box = new THREE.Box3().setFromObject(v.group), size = box.getSize(new THREE.Vector3());
    let tris = 0; v.group.traverse((o) => { if (o.geometry) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
    check('the man is built from plain shapes, lies on the ledge inside the room and fits under its lid', tris > 1500 && tris < 16000 && box.min.x >= h.x + 8 - 0.2 && box.max.x <= h.x + 9 && box.min.z >= h.z + 1 && box.max.z <= h.z + 4 && box.min.y >= h.depth + 0.5 - 0.03 && box.max.y < -0.35 && size.z > 2.4, `${Math.round(tris)} triangles, ${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)} m`);
    v.say('Blorp!'); v.tick(0.016, 1); v.tick(5, 6); v.dispose();
    const cl = readFileSync(new URL('story_client.js', K), 'utf8');
    check('the story screen builds him when the level has the hole and drops him when it has not', /if \(W && W\.B && W\.B\.hideout\) \{ hide = hideoutView\(THREE, W\.B\.hideout, W\)/.test(cl) && /if \(hide\) \{ grp\.remove\(hide\.group\); hide\.dispose\(\); hide = null; \}/.test(cl));
  }
}
const HIDE_WARN_AT = H.HIDE.warn;
