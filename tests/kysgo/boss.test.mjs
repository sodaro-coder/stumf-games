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
