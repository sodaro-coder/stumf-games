import { check } from './env.mjs';
import { world, clock } from './sim.test.mjs';
const K = new URL('../../kysgo/', import.meta.url);
const { StoryMatch } = await import(new URL('story_sim.js', K)); const { Bots } = await import(new URL('bots.js', K)); const { MISSIONS } = await import(new URL('story.js', K));

// one story mission, played headless: the local player is moved to each marker and holds USE, enemies of the stage are removed
export function mission(id, { char = 'ricky', diff = 'normal', obj = 0, seed = 7 } = {}) {
  const m = MISSIONS.find((q) => q.id === id), W = world(m.map);
  let s = seed; const rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const evs = [];
  const match = new StoryMatch({ W, mode: 'story', mapId: m.map, botLevel: 'normal', send: () => {}, rng, onLocal: (t, d) => { if (t === 'ev') evs.push({ type: d.type, data: d.data }); } }, { mission: m.index, diff, host: char, obj });
  match.hostId = 'me'; const me = match.add('me', { name: 'T', char }); me.local = true;
  const bots = new Bots(match); match.start();
  const step = (sec) => { for (let t = 0; t < sec; t += 1 / 30) { clock.t += 1 / 30; try { bots.tick(1 / 30); } catch (e) { /* a bot with nothing to do */ } match.tick(1 / 30); } };
  const skip = () => { let g = 0; while ((match.cutT > 0 || match.sceneT > 0) && g++ < 600) { match.skipVote(me); step(0.1); } };
  const toObj = (target) => {
    let guard = 0;
    while (match.obj < target && !match.result && guard++ < 4000) {
      if (match.cutT > 0 || match.sceneT > 0) { match.skipVote(me); step(0.1); continue; }
      const st = match.state, o = match.mission.objectives[match.obj]; if (!st) { step(0.2); continue; }
      me.hp = me.maxHp || 100; me.alive = true;
      const mk = match.markers.find((q) => !q.done && (o.kind !== 'interact' || !st.puzzle || q.n === st.next));
      if (['clear', 'rescue', 'stealth', 'collect', 'interact', 'defuse', 'intel'].includes(o.kind)) for (const eid of [...match.enemies]) { const e = match.players.get(eid); if (e && e.alive && !e.boss) match.kill(e, me, 'ak47', false, false); }
      if (mk && o.kind !== 'clear') { me.x = mk.x; me.z = mk.z; me.y = W.groundAt(mk.x, mk.z, 60); me.defusing = true; }
      if (o.kind === 'intel') { const a = match.markers.find((q) => q.opt === st.answer); if (a) { me.x = a.x; me.z = a.z; } }
      step(0.25);
    }
    me.defusing = false;
  };
  return { m, W, match, me, evs, step, skip, toObj };
}
const guns = (p) => Object.values(p.inv || {}).map((v) => v.wid + (v.sw ? '(sw)' : '')).sort().join(' ') || '(empty)';

export default async function () {
  clock.on();
  console.log('story: weapons the level hands out survive a death and "Continue" (was: lost for good, blocking the boss)');
  for (const [id, char, at] of [['w4', 'wiener', 3], ['r1', 'ricky', 3], ['o1', 'cancer', 5], ['w5', 'wiener', 1]]) {
    for (const diff of ['normal', 'hard']) {
      const T = mission(id, { char, diff }); T.toObj(at); T.skip();
      const before = guns(T.me);
      T.match.kill(T.me, null, 'world', false, false); T.step(0.1); T.match.checkWin(); T.step(5); T.skip();
      const after = guns(T.me);
      // on Real Shoota the retry goes back one objective on odd ones, so the kit may rightly be the earlier one: it must never be empty
      // on Real Shoota the retry goes back to the last even objective: the kit must be the one a fresh run has there
      const back = T.match.obj, F = back === at ? null : mission(id, { char, diff }); if (F) { F.toObj(back); F.skip(); }
      check(`${id} ${diff}: kit after dying at objective ${at}`, after === (F ? guns(F.me) : before) && back <= at, `${before} -> ${after}${F ? ' (back at objective ' + back + ')' : ''}`);
    }
    const C = mission(id, { char, obj: at }); C.step(1.2); C.skip();
    const full = mission(id, { char }); full.toObj(at); full.skip();
    check(`${id}: "Continue" at objective ${at} has the same kit as playing there`, guns(C.me) === guns(full.me), `${guns(full.me)} vs ${guns(C.me)}`);
  }

  console.log('story: the lines that answer a finished objective are shown (was: wiped by the scene that follows)');
  let lost = 0, kept = 0, total = 0; const misses = [], undriven = [];
  for (const M of MISSIONS) {
    const objs = M.objectives || [];
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i]; if (!o.done || !o.done.length) continue;
      const nx = objs[i + 1], intoScene = nx ? Array.isArray(nx.scene) && nx.scene.length : ((M.cut || {}).out || []).length;
      if (!intoScene) continue; total++;
      const T = mission(M.id, { char: (M.featured || 'ricky') }); T.toObj(i); T.skip(); T.evs.length = 0;
      T.toObj(i + 1); T.step(0.2);
      if (T.match.obj < i + 1 && !T.match.result) { undriven.push(`${M.id}#${i}`); total--; continue; }   // a boss fight or a timed stage this simple driver can't finish
      const texts = o.done.map((l) => l[1]);
      const inCut = T.evs.filter((e) => e.type === 'cut').some((e) => texts.every((t) => (e.data.lines || []).some((l) => l.text === t)));
      const talkBeforeCut = (() => { const k = T.evs.findIndex((e) => e.type === 'talk' && texts.every((t) => (e.data.lines || []).some((l) => l.text === t))); return k >= 0 && T.evs.slice(k).some((e) => e.type === 'cut'); })();
      if (inCut) kept++; else { lost++; if (talkBeforeCut || true) misses.push(`${M.id}#${i}`); }
    }
  }
  check('every such exchange now opens the scene that follows it', total >= 6 && lost === 0, `${kept} of ${total} kept${misses.length ? '; lost: ' + misses.join(' ') : ''}${undriven.length ? '; not reachable by this driver: ' + undriven.join(' ') : ''}`);
}

export async function calm() {
  clock.on();
  console.log('story: no gunmen appear in scenes written as empty (was: two armed enemies beside an unarmed child, at a memorial, in the tutorial)');
  for (const [id, char, at] of [['w4', 'wiener', 2], ['m27', 'ricky', 1], ['m1', 'ricky', 1], ['o1', 'cancer', 3]]) {
    const T = mission(id, { char }); T.toObj(at); T.skip(); T.step(1);
    const armed = [...T.match.enemies].map((e) => T.match.players.get(e)).filter((e) => e && e.alive && !e.boss).length;
    check(`${id}: objective ${at} ("${T.match.mission.objectives[at].hint}") starts with no enemies`, T.match.obj === at && armed === 0, `${armed} enemies`);
  }
  const T = mission('m2', { char: 'ricky' }); let seen = 0; for (let i = 0; i < (T.match.mission.objectives || []).length && !seen; i++) { T.toObj(i); T.skip(); T.step(0.5); seen = Math.max(seen, T.match.enemies.size); }
  check('an ordinary combat mission still gets its enemies', seen > 0, `${seen} enemies in m2`);
}
