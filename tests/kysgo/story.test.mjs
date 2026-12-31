import { check } from './env.mjs';
import { world, clock } from './sim.test.mjs';
const K = new URL('../../kysgo/', import.meta.url);
const { StoryMatch } = await import(new URL('story_sim.js', K)); const { Bots } = await import(new URL('bots.js', K)); const { MISSIONS } = await import(new URL('story.js', K));

// one story mission, played headless: the local player is moved to each marker and holds USE, enemies of the stage are removed
export function mission(id, { char = 'ricky', diff = 'normal', obj = 0, seed = 7, W: W0 = null, seen = false } = {}) {
  const m = MISSIONS.find((q) => q.id === id), W = W0 || world(m.map);
  let s = seed; const rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const evs = [];
  const match = new StoryMatch({ W, mode: 'story', mapId: m.map, botLevel: 'normal', send: () => {}, rng, onLocal: (t, d) => { if (t === 'ev') evs.push({ type: d.type, data: d.data }); } }, { mission: m.index, diff, host: char, obj, seen });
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
      T.match.kill(T.me, null, 'world', false, false); T.step(0.1); T.match.checkWin();
      // the kit is read the moment the squad stands up again at the checkpoint (it used to be read at a fixed 5 s, a second
      // after the respawn, by when a Real Shoota wave could already have shot him dead again: an empty kit, 1 run in 4)
      for (let k = 0; k < 100 && (T.match.failT > 0 || !T.me.alive); k++) T.step(0.1);
      T.skip();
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

export async function hold() {
  clock.on();
  console.log('story: lines spoken over play are heard out before a scene or the level end clears them; skip needs two presses; a retry resets the mood');
  const { lineTime } = await import(new URL('story_time.js', K));
  // m24 The Last Night: 27 walk-and-talk lines, then "Get some sleep" on the same spot as the last talk point
  const T = mission('m24'); T.skip();
  const said = () => T.evs.filter((e) => e.type === 'talk').reduce((s, e) => s + e.data.lines.reduce((q, l) => q + lineTime(l) + 0.3, 0), 0);
  const t0 = T.match.clock; let guard = 0;
  while (!T.match.result && guard++ < 3000) { const st = T.match.state, mk = T.match.markers.find((q) => !q.done); if (mk) { T.me.x = mk.x; T.me.z = mk.z; T.me.y = T.W.groundAt(mk.x, mk.z, 60); } T.me.hp = 100; T.step(0.25); if (st && st.heldDone && !T.heldSeen) T.heldSeen = T.match.clock - t0; }
  const took = T.match.clock - t0, need = said();
  check('m24: the level waits for the conversation (it used to end 0.8 s after the first line)', !!T.match.result && T.match.result.win && took >= need - 1 && took < need + 15, `ended after ${took.toFixed(0)} s, lines need ${need.toFixed(0)} s`);
  // an ordinary objective waits 20 s at most
  const U = mission('m24'); U.skip(); const o = U.match.mission.objectives.find((q) => q.kind === 'reach'); const was = o.hear; o.hear = false; guard = 0; const u0 = U.match.clock;
  while (!U.match.result && guard++ < 3000) { const mk = U.match.markers.find((q) => !q.done); if (mk) { U.me.x = mk.x; U.me.z = mk.z; U.me.y = U.W.groundAt(mk.x, mk.z, 60); } U.me.hp = 100; U.step(0.25); }
  o.hear = was; check('without the long-conversation mark the wait is capped at 20 s', U.match.clock - u0 < 30, (U.match.clock - u0).toFixed(0) + ' s');
  // skip during the wait ends it
  const V = mission('m24'); V.skip(); guard = 0; const v0 = V.match.clock;
  while (!V.match.result && guard++ < 3000) { const mk = V.match.markers.find((q) => !q.done); if (mk) { V.me.x = mk.x; V.me.z = mk.z; V.me.y = V.W.groundAt(mk.x, mk.z, 60); } V.me.hp = 100; if (V.match.state && V.match.state.heldDone) V.match.skipVote(V.me); V.step(0.25); }
  check('asking to skip ends the wait at once', !!V.match.result && V.match.clock - v0 < 12, (V.match.clock - v0).toFixed(0) + ' s');
  // retry: the mood goes back to what the objective started play with
  const R = mission('m1'); R.toObj(1); R.skip(); R.step(0.5); const v = R.match.vision, mu = R.match.music;
  R.match.vision = 'dread_last'; R.match.music = 'defiant'; R.match.retry();
  check('a retry restores the look and music the objective began with', R.match.vision === v && R.match.music === mu, `${R.match.vision || '(none)'} / ${R.match.music || '(none)'}`);
  const { readFileSync } = await import('node:fs'); const cl = readFileSync(new URL('story_client.js', K), 'utf8'), sim = readFileSync(new URL('story_sim.js', K), 'utf8');
  check('a scene skip needs a second press within 2.5 s, ignores held keys and the first 0.7 s', /\(e && e\.repeat\)\) return;/.test(cl) && /if \(!holding && now - cutT0 < 700\) return;/.test(cl) && /if \(now - skipArm > 2500\) \{ skipArm = now;/.test(cl));
  check('during the wait only Enter (twice) skips, so jumping cannot do it', /e\.code === 'Enter' && performance\.now\(\) < holdEnd/.test(cl) && /this\.event\('hold', \{ t: st\.holdUntil - this\.clock \}\)/.test(sim));
  check('a skipped scene ends its slow motion', /this\.flushDirs\(\); this\.slowT = 0; this\.slowK = 1;/.test(sim));
}

export async function after() {
  clock.on();
  console.log('story: a scene that shows what a thing reveals plays after the player uses it (it used to play first)');
  for (const [id, char, i, expectGun] of [['r1', 'ricky', 2, 'glock(sw)'], ['m27', 'ricky', 1, null], ['o1', 'cancer', 3, null], ['w3', 'ricky', 2, null], ['s1', 'ricky', 3, null]]) {
    const T = mission(id, { char }); T.toObj(i); T.skip();
    const o = T.m.objectives[i], first = o.scene[0][1];
    const cutsBefore = T.evs.filter((e) => e.type === 'cut' && e.data.lines.some((l) => l.text === first)).length;
    const kitBefore = guns(T.me);
    const n0 = T.evs.length; T.toObj(i + 1);   // use the thing (the driver stands on the marker and holds USE)
    let g = 0; while (!T.evs.slice(n0).some((e) => e.type === 'cut') && !T.match.result && g++ < 200) T.step(0.1);
    const cutAfter = T.evs.slice(n0).find((e) => e.type === 'cut' && e.data.lines.some((l) => l.text === first));
    check(`${id}: "${o.hint}" shows its scene only after it is used`, cutsBefore === 0 && !!cutAfter, `before ${cutsBefore}, after ${cutAfter ? 1 : 0}`);
    if (expectGun) { T.skip(); T.step(0.3); check(`${id}: the gun from that scene arrives after it, and comes back after a death later on`, !kitBefore.includes(expectGun) && guns(T.me).includes(expectGun), `${kitBefore} -> ${guns(T.me)}`); }
  }
  // dying ON the use-it objective must not hand out what its scene gives (the scene has not happened yet)
  const R = mission('r1', { char: 'ricky' }); R.toObj(2); R.skip(); R.match.kill(R.me, null, 'world', false, false); R.step(0.1); R.match.checkWin(); R.step(8); R.skip();
  check('r1: a death before the case is opened does not hand out the gun inside it', R.match.obj === 2 && !guns(R.me).includes('glock(sw)'), guns(R.me));
}

export async function cast() {
  clock.on();
  console.log('story: the recruit has a body, sad endings stay quiet, a featured level does not change who you are');
  const squad = (T) => [...T.match.players.values()].filter((p) => p.squad).map((p) => p.char).sort().join(' ');
  const S1 = mission('s1'); S1.skip(); S1.step(1);
  check('Side B solo: the new recruit walks with the squad (he had no body)', squad(S1).split(' ').includes('recruit'), squad(S1));
  const rc = [...S1.match.players.values()].find((p) => p.char === 'recruit');
  check('he is armed and alive like any squadmate', !!rc && rc.alive && rc.bot && Object.keys(rc.inv || {}).length >= 2, rc ? Object.values(rc.inv).map((v) => v.wid).join(' ') : 'none');
  const M27 = mission('m27'); M27.skip(); M27.step(1);
  check('Tape Four: all four are there and the recruit is not (Cancer used to be missing from it)', squad(M27) === 'cancer igor ricky wiener', squad(M27));
  const C = mission('s1', { char: 'cancer' }); C.skip(); C.step(1);
  check('whoever played Cancer plays the recruit, and no second recruit is added', C.me.char === 'recruit' && squad(C).split(' ').filter((c) => c === 'recruit').length === 1, squad(C));
  const W4 = mission('w4', { char: 'ricky' }); W4.step(0.5);
  check('a featured level remembers who you picked', W4.me.char === 'wiener' && W4.me.homeChar === 'ricky', `${W4.me.char} (home ${W4.me.homeChar})`);
  const { MISSIONS: MS } = await import(new URL('story.js', K)); const { readFileSync } = await import('node:fs'); const g = readFileSync(new URL('game.js', K), 'utf8');
  check('the next level is started with the character you picked', /const own = p\.homeChar \|\| p\.char;/.test(g));
  check('five levels that end on a loss play no fanfare and show no reward line or banner', MS.filter((m) => m.somber).map((m) => m.id).join(' ') === 'w3 w4 i1 s5 s6' && /if \(!m\.somber\) audio\.play\('win'\)/.test(g) && /SC\.reward\(m\.somber \? '' : rw\)/.test(g));
  const E = mission('w3'); E.skip(); E.match.complete(); const F = mission('m26'); F.skip(); F.match.complete();
  check('a level that ends on a loss shows no MISSION COMPLETE banner; The Walk, which no longer does, shows it', !E.evs.some((e) => e.type === 'banner' && e.data.text === 'MISSION COMPLETE') && F.evs.some((e) => e.type === 'banner' && e.data.text === 'MISSION COMPLETE'));
}

export async function walk() {
  clock.on();
  console.log('story: The Walk lets the father-and-son exchange finish (the carry took 12 s, the lines need 21 s and were wiped)');
  const { lineTime } = await import(new URL('story_time.js', K));
  const T = mission('m26'); T.skip(); const t0 = T.match.clock;
  const need = T.evs.filter((e) => e.type === 'talk').reduce((s, e) => s + e.data.lines.reduce((q, l) => q + lineTime(l) + 0.3, 0), 0);
  // put the carrier on the goal at once: the fastest any player could do it
  let guard = 0; while (T.match.obj === 0 && guard++ < 800) { const c = [...T.match.players.values()].find((p) => p.carrying) || T.me, mk = T.match.markers[0], pt = T.match.state && T.match.state.pt; if (pt) { c.x = pt[0]; c.z = pt[1]; } else if (mk) { c.x = mk.x; c.z = mk.z; } T.me.hp = 100; T.step(0.25); }
  const took = T.match.clock - t0;
  check('the next scene waits for the lines spoken on the way', T.match.obj === 1 && need > 5 && took >= need - 1, `objective changed after ${took.toFixed(1)} s, lines need ${need.toFixed(1)} s`);
}

// ---- the new script: every word comes from story_words.js --------------------------------------------------------------
// the campaign as v1 saves know it: 37 missions in this order with this many goals each (a save is a mission index and a goal index)
export const V1 = [['m1', 3], ['m2', 3], ['w3', 4], ['w4', 4], ['w5', 7], ['r1', 7], ['m5', 4], ['m6', 2], ['v1', 7], ['m7', 3], ['m8', 3], ['m9', 2], ['m10', 3], ['m11', 3], ['m12', 2], ['m13', 3], ['m14', 3], ['m15', 2], ['m16', 2], ['o1', 7], ['m18', 3], ['m19', 3], ['i1', 4], ['m20', 3], ['m21', 2], ['m22', 3], ['m23', 4], ['m24', 2], ['m25', 3], ['m26', 2], ['m27', 3], ['s1', 4], ['s2', 3], ['s3', 3], ['s4', 4], ['s5', 4], ['s6', 3]];
export async function words() {
  console.log('story: the script lives in one file (story_words.js) and every slot of every mission takes its text from it');
  const { WORDS } = await import(new URL('story_words.js', K)); const ST = await import(new URL('story.js', K)); const { spoken } = await import(new URL('story_time.js', K));
  const { readFileSync } = await import('node:fs'); const idx = JSON.parse(readFileSync(new URL('vo/index.json', K), 'utf8'));
  check('the same 37 missions in the same order with the same number of goals', MISSIONS.length === 37 && V1.every(([id, n], i) => MISSIONS[i].id === id && MISSIONS[i].objectives.length === n), MISSIONS.map((m) => m.id).join(' '));
  const txt = (ls) => (ls || []).map((l) => l[1]).join('\n'), bad = [], kept = [], lines = []; let slots = 0, keeps = 0;
  const same = (where, have, want, mine) => {   // have: what the game plays; want: the slot in the words file
    slots++;
    if (want === 'keep') { keeps++; kept.push(where); if (!have || !have.length) bad.push(where + ' (kept slot is empty)'); return; }
    if (txt(have) !== txt(want)) bad.push(where); if ((have || []).some((l) => l[0] === 'stage')) bad.push(where + ' (a stage direction with nobody in shot)');
    for (const l of have || []) lines.push(l);
  };
  for (const M of MISSIONS) {
    const w = WORDS.missions[M.id]; if (!w) { bad.push(M.id + ' (not in the words file)'); continue; }
    if (M.name !== w.name || M.intro !== w.intro || !M.name) bad.push(M.id + ' name/intro');
    same(M.id + '.in', M.cut.in, w.in); same(M.id + '.out', M.cut.out, w.out);
    if (w.obj.length !== M.objectives.length) bad.push(M.id + ' goal count');
    M.objectives.forEach((o, i) => { const g = w.obj[i] || {};
      if (o.hint !== g.hint || !o.hint) bad.push(`${M.id}#${i} goal text`);
      for (const k of ['say', 'scene', 'done']) { if (g[k] || o[k]) same(`${M.id}#${i}.${k}`, o[k], g[k] || []); }
      if ((o.points || []).length !== (g.points || []).length) bad.push(`${M.id}#${i} points`);
      (o.points || []).forEach((p, j) => { const gp = (g.points || [])[j] || {}; if (p.zone !== gp.zone) bad.push(`${M.id}#${i} point ${j} zone`); same(`${M.id}#${i}.point${j}`, p.say, gp.say); });
    });
  }
  check('every slot plays exactly the words file\'s lines (no slot left with the old text)', bad.length === 0 && slots > 200, `${slots} slots, ${lines.length} lines${bad.length ? '; wrong: ' + bad.slice(0, 12).join(', ') : ''}`);
  check('only the Velvet Rope keeps slots as they were', keeps === 7 && kept.every((k) => k.startsWith('v1')), kept.join(' '));
  const src = readFileSync(new URL('story.js', K), 'utf8'), block = src.slice(src.indexOf('export const CHAPTERS'), src.indexOf('// the words go in')), inline = (block.match(/\['[a-z_]+', '(?:[^'\\]|\\.){12,}'/g) || []).length;
  const keptLines = MISSIONS.find((m) => m.id === 'v1'); let kl = keptLines.cut.in.length; keptLines.objectives.forEach((o, i) => { for (const k of ['say', 'scene', 'done']) if ((WORDS.missions.v1.obj[i] || {})[k] === 'keep') kl += o[k].length; });
  check('story.js itself holds no lines but those kept ones', inline > 0 && inline <= kl, `${inline} lines written in story.js, ${kl} kept`);
  check('chapters take their names from the words file', ST.CHAPTERS.every((c) => c.name === WORDS.chapters[c.id].name && c.name), ST.CHAPTERS.map((c) => c.name).join(' | '));
  // directions that change play must have come across with the new lines, or a level cannot be finished
  const dirs = (M, f) => { const out = []; const walk = (ls) => (ls || []).forEach((l) => { if (l[2] && f(l[2])) out.push(l[2]); }); walk(M.cut.in); walk(M.cut.out); M.objectives.forEach((o) => { walk(o.say); walk(o.scene); walk(o.done); }); return out; };
  const by = (id) => MISSIONS.find((m) => m.id === id);
  check('the scenes still hand over what the levels need (Combat Medic, the canisters, the Switch, the capture)', dirs(by('w5'), (o) => o.unlock === 'wiener').length === 1 && by('w5').objectives[6].scene.some((l) => l[2] && l[2].unlock) && by('o1').objectives[3].scene.some((l) => l[2] && l[2].unlock === 'cancer') && by('r1').objectives[2].scene.some((l) => l[2] && l[2].give && l[2].give[1] === 'glock_sw') && dirs(by('w3'), (o) => o.capture === 'wiener').length === 1);
  check('the hospital fight still ends by its own scene', ST.BOSSES.reaper.end.some((l) => l[2] && l[2].bossEnd) && ST.BOSSES.reaper.fall.some((l) => l[2] && l[2].fullhp) && ST.BOSSES.father.after.length > 0 && ST.BOSSES.father.miss.length === 3);
  const names = new Set(); for (const l of lines) names.add(l[0]); const unnamed = [...names].filter((w) => !ST.CHARACTERS[w] && w !== 'boss' && !(w in ST.SPEAKERS));
  check('every speaker has a name to show', unnamed.length === 0, unnamed.join(' ') || [...names].length + ' speakers');
  // voices: a recording is found by speaker and exact spoken text, so a changed line can never play its old recording
  const spokenLines = lines.filter((l) => !/^\(.*\)$|^\*.*\*$/.test(String(l[1]).trim()) && l[0] !== 'credits'), rec = spokenLines.filter((l) => idx[l[0] + '|' + spoken(l[1])]);
  const g = readFileSync(new URL('game.js', K), 'utf8');
  check('a line is voiced from a recording only when speaker and text match it exactly; the rest fall back to the browser voice', /const id = VO && VO\[\(o\.who \|\| 'announcer:classic'\) \+ '\|' \+ text\]; if \(!id \|\| !ensure\(\)\) return false;/.test(g) && rec.length < spokenLines.length, `${spokenLines.length} spoken lines in the new slots, ${rec.length} have a recording with the same words, ${spokenLines.length - rec.length} need recording`);
  check('no old recording was deleted', Object.keys(idx).length >= 766 && Object.values(idx).every((id) => { try { readFileSync(new URL('vo/' + id + '.mp3', K)); return true; } catch (e) { return false; } }), Object.keys(idx).length + ' recordings');   // (766: the boss's old beam shout is no longer listed, so it can never play; its file stays: boss.test.mjs)
  check('fight shouts, the low-health shouts and Wiener\'s line come from the same file', ST.BARKS === WORDS.barks && ST.LOW_HEALTH === WORDS.lowHealth && ST.FIRST_KILL[1] === 'Huh. That\'s one of our hats.' && Object.values(WORDS.lowHealth).every((l) => l.length === 3));
}

// ---- saves written before the new script still load where they were ------------------------------------------------------
// goal kinds that changed on purpose (the goal count did not): Two O'Clock has no fight
const KIND_NOW = { 's6#0': 'reach' };
export async function saves() {
  clock.on();
  console.log('story: a save from before the new script loads at the same mission and the same goal (every mission, every goal)');
  const { readFileSync } = await import('node:fs'); const F = JSON.parse(readFileSync(new URL('./fixtures/story_saves_v1.json', import.meta.url), 'utf8'));
  check('the saves were made by the old game: all 37 missions, every goal', F.camp.length === V1.reduce((s, v) => s + v[1], 0) && F.progress.length === 38, `${F.camp.length} checkpoint saves, ${F.progress.length} progress saves`);
  const bad = [], maps = new Map(), Wof = (id) => { if (!maps.has(id)) maps.set(id, world(id)); return maps.get(id); }; let mid = 0;   // one world per map: the match only reads it
  for (const f of F.camp) {
    const s = f.save, M = MISSIONS[s.mission], tag = `${f.id}#${s.obj}`;
    if (!M || M.id !== f.id || M.chapter !== f.chapter) { bad.push(tag + ' is now another mission'); continue; }
    if (!M.objectives[s.obj]) { bad.push(tag + ' has no such goal'); continue; }
    // what CONTINUE does with it (ui.js): the same mission index, goal index, difficulty and character
    let T; try { T = mission(M.id, { char: s.char, diff: s.diff, obj: s.obj, W: Wof(M.map) }); T.step(1.2); T.skip(); T.step(0.3); } catch (e) { bad.push(tag + ' threw ' + (e.message || e)); continue; }
    const st = T.match.state, want = KIND_NOW[tag] || f.kind;
    if (T.match.mi !== s.mission || T.match.obj !== s.obj || !st) bad.push(`${tag} started at goal ${T.match.obj}`);
    else if (st.kind !== want) bad.push(`${tag} is a ${st.kind} goal, the save was made on a ${f.kind}`);
    else if (!st.hint || st.hint !== M.objectives[s.obj].hint) bad.push(tag + ' has no goal text');
    else if (!T.me.char || (!T.me.alive && !T.me.spectator)) bad.push(tag + ' leaves the player without a body');
    if (s.obj > 0) mid++;
  }
  check('each one starts at its own mission and goal, with the goal\'s kind, text and a living player', bad.length === 0 && mid >= 90, `${F.camp.length - bad.length} of ${F.camp.length} load (${mid} of them mid-mission)${bad.length ? '; wrong: ' + bad.slice(0, 10).join(', ') : ''}`);
  // the progress save: how many missions are open, best difficulty per mission index
  const pb = F.progress.filter((p) => { const pick = Math.min(p.unlocked, MISSIONS.length - 1); return !MISSIONS[pick] || MISSIONS[pick].id !== V1[pick][0] || Object.keys(p.best).some((k) => !MISSIONS[+k]); });
  const ui = readFileSync(new URL('ui.js', K), 'utf8'), g = readFileSync(new URL('game.js', K), 'utf8');
  check('progress saves open the same missions; the save keys and their reading are untouched', pb.length === 0 && /export const STORY_KEY = 'cs:story:v1';/.test(g) && /const CAMP_KEY = 'cs:story:camp'/.test(g) && /if \(saved && !MISSIONS\[saved\.mission\]\) saved = null;/.test(ui) && /story: \{ mission: saved\.mission, obj: saved\.obj \| 0, diff: saved\.diff \|\| 'normal', host: saved\.char \|\| s\.char, runId: saved\.runId \}/.test(ui));
  // abilities are unlocked by campaign position, so a save past the unlocking scene has them and one before it does not
  const a = mission('w5', { char: 'wiener', obj: 6 }), b = mission('m5', { char: 'wiener', obj: 1 }), c = mission('w5', { char: 'wiener', obj: 2 }); for (const T of [a, b, c]) { T.step(1.2); T.skip(); }
  check('a save after Combat Medic was learned has it; one before does not', b.match.unlocked('wiener') && !c.match.unlocked('wiener') && a.match.unlocked('wiener'), `w5#6 ${a.match.unlocked('wiener')}, m5#1 ${b.match.unlocked('wiener')}, w5#2 ${c.match.unlocked('wiener')}`);
}

// ---- the three approved beats ---------------------------------------------------------------------------------------------
export async function beats() {
  clock.on();
  console.log('story: the held silence after a firefight, Wiener\'s first-kill line, the squad\'s shouts at a badly hurt player');
  const ST = await import(new URL('story.js', K)); const { HURT } = await import(new URL('hurt.js', K)); const { WORDS } = await import(new URL('story_words.js', K));
  const { readFileSync } = await import('node:fs'); const g = readFileSync(new URL('game.js', K), 'utf8'), cl = readFileSync(new URL('story_client.js', K), 'utf8');
  const wipe = (T) => { for (const eid of [...T.match.enemies]) { const e = T.match.players.get(eid); if (e && e.alive && !e.boss) T.match.kill(e, T.me, 'ak47', false, false); } };
  const spoke = (T, n0) => T.evs.slice(n0).filter((e) => e.type === 'talk' || e.type === 'cut' || (e.type === 'bark' && e.data.who !== 'boss'));
  // 1. silence: m5 "Clear the town square" is a fight, and the next goal opens with lines
  const T = mission('m5'); T.toObj(1); T.skip(); T.step(0.5); T.me.hp = T.me.maxHp; T.match.talkEnd = 0; const n0 = T.evs.length; wipe(T); T.step(0.2);   // (the lines said during the fight are over)
  const hush = T.evs.slice(n0).filter((e) => e.type === 'hush');
  check('a fight ends: one silence is called, as long as the words file says', hush.length === 1 && Math.abs(hush[0].data.t - WORDS.beats.silence) < 0.05 && T.match.obj === 1, hush.map((e) => e.data.t.toFixed(2)).join(' ') + ' s');
  const h0 = T.evs.findIndex((e, i) => i >= n0 && e.type === 'hush') + 1; T.step(WORDS.beats.silence - 0.6); const during = spoke(T, h0).length, stillAt = T.match.obj; T.step(1.2);   // (shouts as the last ones fell came before it)
  const afterTalk = T.evs.slice(n0).find((e) => e.type === 'talk');
  check('nobody speaks until it is over; then the next goal starts and its first line is said', during === 0 && stillAt === 1 && T.match.obj === 2 && !!afterTalk && afterTalk.data.lines[0].text === ST.MISSIONS.find((m) => m.id === 'm5').objectives[2].say[0][1], `${during} lines during, goal ${stillAt} -> ${T.match.obj}`);
  check('it is the same quiet hurt.js drops the score for (one length, one start), on every screen', WORDS.beats.silence === HURT.story.kill.quietT && /if \(type === 'hush' && hurtOn\(\)\) \{ hurtFx\.duckK = Math\.max\(hurtFx\.duckK, HT\(\)\.kill\.quiet\); hurtFx\.duckT = Math\.max\(hurtFx\.duckT, /.test(g), `${WORDS.beats.silence} s and ${HURT.story.kill.quietT} s`);
  T.evs.length = 0; T.step(6); check('it is held once', T.evs.filter((e) => e.type === 'hush').length === 0);
  const C = mission('m1'); C.toObj(2); C.skip(); const V = mission('v1'); V.toObj(2); V.skip(); V.step(4);
  const R = mission('m5'); R.toObj(1); R.skip(); R.match.kill(R.me, null, 'world', false, false); R.step(0.1); R.match.checkWin(); R.step(6); R.skip(); R.match.talkEnd = 0; const r0 = R.evs.length; wipe(R); R.step(0.3);
  check('no silence on a level with no fight, none in the Velvet Rope; a retried fight still gets its own', !C.evs.some((e) => e.type === 'hush') && !V.evs.some((e) => e.type === 'hush') && R.evs.slice(r0).filter((e) => e.type === 'hush').length === 1);
  // 2. the first-kill line: Take Fourteen, after Wiener's first kill, once
  const said = (X) => X.evs.filter((e) => e.type === 'talk' && e.data.lines.some((l) => l.text === 'Huh. That\'s one of our hats.' && l.who === 'wiener'));
  const A = mission('m2', { char: 'wiener' }); A.toObj(1); A.skip(); A.me.hp = A.me.maxHp = 1e9; A.step(8); A.match.talkEnd = 0; const before = said(A).length;   // (he stands still the whole time: kept alive, so a squad wipe's restart does not hide the line)
  const en = () => [...A.match.enemies].map((id) => A.match.players.get(id)).filter((e) => e && e.alive);
  A.match.kill(en()[0], A.me, 'nova', false, false); A.step(0.5); const early = said(A).length; A.step(12); const one = said(A).length;
  A.match.kill(en()[0], A.me, 'nova', false, false); A.match.kill(en()[0], A.me, 'nova', false, false); A.step(14);
  check('Wiener kills for the first time in Take Fourteen: his line follows, a moment later, once', before === 0 && early === 0 && one === 1 && said(A).length === 1, `${before} before, ${early} at once, ${one} after, ${said(A).length} after three kills`);
  const B = mission('m2', { char: 'ricky' }); B.toObj(1); B.skip(); B.step(0.3); const eb = [...B.match.enemies].map((id) => B.match.players.get(id)).filter((e) => e && e.alive), mate = [...B.match.players.values()].find((p) => p.squad && p.char === 'wiener');
  const fresh = !B.match.fkDone; B.match.kill(eb[0], B.me, 'ak47', false, false); const notHis = B.match.fkDone;   // (asked at once: the AI Wiener is fighting too, and his own first kill would set it off, rightly)
  B.match.kill(eb[1], mate, 'nova', false, false); const his = B.match.fkDone; let gb = 0; while (!said(B).length && gb++ < 240) { B.match.talkEnd = Math.min(B.match.talkEnd || 0, B.match.clock); B.step(0.25); }
  check('somebody else\'s kill does not set it off; an AI Wiener\'s does', fresh && !notHis && !!mate && mate.bot && his && said(B).length === 1, `after Ricky's kill: ${notHis}, after Wiener's: ${his}, said ${said(B).length}`);
  const D = mission('m5', { char: 'wiener' }); D.toObj(1); D.skip(); wipe(D); D.step(12); const L = mission('m2', { char: 'wiener', obj: 2 }); L.step(1.2); L.skip(); L.step(3); wipe(L); L.step(10);
  check('not in any other mission, and not again from a save past the shooting goal', said(D).length === 0 && said(L).length === 0);
  // 3. shouts when a player drops under 25 health
  const all = new Set(Object.values(ST.LOW_HEALTH).flat());
  const S = mission('m5'); S.toObj(1); S.skip(); S.step(9); const foe = () => [...S.match.enemies].map((id) => S.match.players.get(id)).find((e) => e && e.alive);
  const shouts = () => S.evs.filter((e) => e.type === 'bark' && e.data.say);
  // one hit from an enemy that takes the player from 60 to the given health. The fight around it goes on by itself, so the
  // things the rule looks at are put in a known state first: an enemy to be hit by, squadmates standing, no silence being held
  const hit = (to) => { S.me.hp = 60; S.me.alive = true; S.me.armor = 0; for (const q of S.match.players.values()) if (q.squad && q.bot) { q.alive = true; q.downed = false; q.hp = q.maxHp || 100; q.x = S.me.x + 2; q.z = S.me.z + 2; } if (S.match.state) S.match.state.hushUntil = 0;
    const f = foe() || S.match.enemy([S.me.x + 20, S.me.z + 20]), d = S.match.diff.enemyDmg; S.match.damage(S.me, f, (60 - to) / d, 'ak47', 'chest', false); };
  // (counted hit by hit: the fight goes on between them, and a real hit may earn a real shout of its own)
  const got = (to) => { const n = shouts().length; hit(to); return shouts().slice(n); }, quiet = () => { S.match.talkEnd = 0; S.match.lowAt = 0; };
  quiet(); const none = got(40).length, first = got(18);
  check('a player drops under 25: the nearest squadmate shouts one of their three lines, heard as well as read', none === 0 && first.length === 1 && all.has(first[0].data.text) && ST.LOW_HEALTH[first[0].data.who].includes(first[0].data.text) && first[0].data.who !== S.me.char && first[0].data.low === 'me' && /if \(data\.say\) say\(\{ who: data\.who, text: data\.text \}, false, true\);/.test(cl), first.map((e) => `${e.data.who}: ${e.data.text}`).join(' | ') + ` (health ${Math.round(S.me.hp)})`);
  S.match.talkEnd = 0; const soon = got(18).length + got(10).length, due = S.match.lowAt - S.match.clock; S.match.lowAt = S.match.clock; S.match.talkEnd = 0; const later = got(18).length;
  check('not more often than the words file allows', soon === 0 && Math.abs(due - WORDS.beats.lowHealth.every) < 0.2 && later === 1, `${soon} right after, next allowed in ${due.toFixed(1)} s, ${later} once that has passed`);
  quiet(); S.match.talk([['wiener', 'A scripted line that takes a few seconds to say out loud.']]); const overTalk = got(18).length;
  quiet(); S.match.sceneT = 5; const overScene = got(18).length; S.match.sceneT = 0; quiet(); const againAfter = got(18).length;
  check('never over a scripted line or a scene (and again once they are over)', overTalk === 0 && overScene === 0 && againAfter === 1, `${overTalk} ${overScene} ${againAfter}`);
  const Vc = mission('v1'); Vc.toObj(1); Vc.skip(); Vc.step(3); const vf = [...Vc.match.enemies].map((id) => Vc.match.players.get(id)).find((e) => e && e.alive); Vc.me.hp = 30; Vc.match.talkEnd = 0; if (vf) Vc.match.damage(Vc.me, vf, 10, 'knife', 'chest', false);
  check('the Velvet Rope is left as it was (no shouts added)', !!vf && Vc.me.hp < 25 && !Vc.evs.some((e) => e.type === 'bark' && e.data.say), `health ${Math.round(Vc.me.hp)}`);
}

// ---- missions 36 and 37: the long call ("press one") and the year after ---------------------------------------------------
export async function call() {
  clock.on();
  console.log('story: Overpants Park ends on the long call: no skip the first time, "press one" waits for a player, pause and leaving never trap anyone');
  const { lineTime } = await import(new URL('story_time.js', K)); const { readFileSync } = await import('node:fs');
  const end = (opt = {}) => { const T = mission('s5', { char: 'ricky', ...opt }); T.toObj(4); return T; };   // drive the level to its closing scene
  const ended = (T) => T.evs.some((e) => e.type === 'storyEnd'), waits = (T) => T.evs.filter((e) => e.type === 'pressWait').length, pressedN = (T) => T.evs.filter((e) => e.type === 'pressed').length;
  const toWait = (T, n, max = 400) => { let g = 0; while (waits(T) < n && !ended(T) && g++ < max * 4) T.step(0.25); return waits(T) >= n; };
  const T = end(); const cut = T.evs.filter((e) => e.type === 'cut' && e.data.which === 'out').pop();
  const total = cut ? cut.data.lines.reduce((s, l) => s + lineTime(l), 0) : 0;
  check('the level reaches its closing scene: 64 lines, three of them wait for "press one", and it is marked no-skip', !!T.match.result && !!cut && cut.data.lines.length === 64 && cut.data.press.length === 3 && cut.data.noSkip === true && cut.data.press.every((i) => /press one/i.test(cut.data.lines[i].text)), cut ? `${cut.data.lines.length} lines, press at ${cut.data.press.join(' ')}` : 'no scene');
  check('it runs its whole length (the 120 s cap is raised for this level)', total > 240 && total < T.match.mission.sceneCap && Math.abs(T.match.endT - (1.5 + total + 3)) < 1, `${total.toFixed(0)} s of lines, ends ${T.match.endT.toFixed(0)} s after it starts`);
  const alive = [...T.match.enemies].map((id) => T.match.players.get(id)).filter((e) => e && e.alive).length;
  check('nobody is shooting in it, and no banner or fanfare follows (it ends in silence)', alive === 0 && T.match.enemies.size === 0 && !!T.match.mission.somber && !T.evs.some((e) => e.type === 'banner' && e.data.text === 'MISSION COMPLETE'), `${alive} enemies`);
  // skip is refused on a first play
  const e0 = T.match.endT, k0 = T.evs.length; T.step(1); for (let i = 0; i < 6; i++) { T.match.skipVote(T.me); T.step(0.2); }
  check('asking to skip does nothing the first time through', !T.evs.slice(k0).some((e) => e.type === 'cutSkip') && T.evs.slice(k0).some((e) => e.type === 'skipNo') && T.match.endT > e0 - 3 && !ended(T), `${(e0 - T.match.endT).toFixed(1)} s passed`);
  // press one: the scene stops and stays stopped
  const got1 = toWait(T, 1), w0 = T.match.endT; T.step(90);
  check('at "press one" the scene stops and does not move on by itself (90 s of nobody pressing)', got1 && T.match.endT === w0 && pressedN(T) === 0 && !ended(T) && T.match.press.wait === true, `waited at line ${T.evs.filter((e) => e.type === 'pressWait').pop().data.i}`);
  T.match.pressOne([...T.match.players.values()].find((p) => p.bot)); T.step(0.2); const botPress = pressedN(T);
  T.match.pressOne(T.me); T.step(0.2);
  check('a player\'s press carries it on (an AI squadmate cannot press)', botPress === 0 && pressedN(T) === 1 && T.match.press.wait === false && T.evs.filter((e) => e.type === 'pressed').pop().data.i === cut.data.press[0]);
  const got2 = toWait(T, 2); T.match.pressOne(T.me); const got3 = toWait(T, 3); T.step(5); const stuck = !ended(T); T.match.pressOne(T.me); let gd = 0; while (!ended(T) && gd++ < 400) T.step(0.25);
  check('three presses in all, then the scene plays out and the level ends by itself', got2 && got3 && stuck && pressedN(T) === 3 && ended(T), `${pressedN(T)} presses`);
  // pause: solo, the scene stands still while the pause menu is open
  const P = end(); P.step(5); const p0 = P.match.endT; P.match.hold(P.me, true); P.step(30); const held = P.match.endT; P.match.hold(P.me, false); P.step(2);
  check('solo: opening the pause menu stops the scene, closing it carries on', held === p0 && P.evs.filter((e) => e.type === 'sceneHold').map((e) => e.data.on).join() === 'true,false' && P.match.endT < p0 - 1.5, `${(p0 - held).toFixed(1)} s lost while paused`);
  // co-op: one player pausing, pressing or leaving never holds the other up
  const C = mission('s5', { char: 'ricky' }); const p2 = C.match.add('p2', { name: 'B', char: 'wiener' }); C.match.spawn(p2); C.match.loadout(p2); C.toObj(4); C.step(3);
  const c0 = C.match.endT; C.match.hold(p2, true); C.step(10); const ran = C.match.endT < c0 - 8;
  toWait(C, 1); C.match.remove('p2'); C.step(1); const stillWaiting = C.match.press.wait, freed = !C.match.pausedIds.has('p2'); C.match.pressOne(C.me); C.step(0.3);
  check('co-op: a paused player does not stop it for the other; if they leave at "press one" the one who stayed presses', ran && stillWaiting && freed && pressedN(C) === 1 && !C.match.sceneHeld());
  const C2 = mission('s5', { char: 'ricky' }); const q2 = C2.match.add('p2', { name: 'B', char: 'wiener' }); C2.match.spawn(q2); C2.match.loadout(q2); C2.toObj(4); toWait(C2, 1); C2.match.pressOne(q2); C2.step(0.3);
  C2.match.hold(C2.me, true); C2.match.hold(q2, true); C2.step(5); const bothHeld = C2.match.sceneHeld(); C2.match.remove('p2'); C2.match.hold(C2.me, false); C2.step(1);
  check('either player may press; both paused holds it, and a leaver takes their pause with them', pressedN(C2) === 1 && bothHeld && !C2.match.sceneHeld());
  // a press a moment early is kept
  const E = end(); let g2 = 0; while (E.match.press.clock < E.match.press.at[0] - 1 && g2++ < 3000) E.step(0.1); E.match.pressOne(E.me); const early = pressedN(E); E.step(1.5);
  check('a press up to a second early is used when the line arrives', early === 0 && pressedN(E) === 1 && waits(E) === 1 && E.match.press.wait === false);
  // once the level has been finished, the scene can be skipped
  const S2 = end({ seen: true }); const cut2 = S2.evs.filter((e) => e.type === 'cut' && e.data.which === 'out').pop(); const k2 = S2.evs.length; S2.step(1); S2.match.skipVote(S2.me); S2.step(1.5);
  check('on a replay it can be skipped like any other', cut2.data.noSkip === false && S2.evs.slice(k2).some((e) => e.type === 'cutSkip') && ended(S2));
  const gs = readFileSync(new URL('game.js', K), 'utf8');
  check('the game tells the level whether it has been finished before, passes presses and pauses to the host, and keeps Start working in a scene', (gs.match(/seen: storyProgress\(\)\.unlocked > /g) || []).length === 2 && /if \(t === 'storyPress'\) \{ if \(match\.pressOne\) match\.pressOne\(p\); return; \}/.test(gs) && /if \(t === 'storyPause'\) \{ if \(match\.hold\) match\.hold\(p, !!d\); return; \}/.test(gs) && /'skipVote', 'storyPress', 'storyPause',/.test(gs) && /if \(SC\.cutscene && !uiOpen && !ended && E\.input\.touch\.tapped\.has\('menu'\)\) openPause\(\);/.test(gs) && /toHost\('storyPause', pz \? 1 : 0\)/.test(gs));
  // the carry down to the drain is quiet
  const Q = mission('s5', { char: 'ricky' }); Q.toObj(3); Q.skip(); for (const eid of [...Q.match.enemies]) { const e = Q.match.players.get(eid); if (e && e.alive) Q.match.kill(e, Q.me, 'ak47', false, false); } Q.me.x = Q.me.x; const n0 = Q.match.eid; Q.step(40);
  check('nobody attacks on the thirty steps down', Q.match.obj === 3 && Q.match.eid === n0, `${Q.match.eid - n0} spawned in 40 s`);
}

// the screen's side of "press one", with a page that records what is shown: keyboard, controller and touch
export async function press() {
  clock.on();
  console.log('story: "press one" on the screen: a prompt for keyboard, controller and touch, and each one presses');
  const THREE = await import(new URL('../sdk/three.module.min.js', K)); const { storyClient } = await import(new URL('story_client.js', K)); const { lineTime } = await import(new URL('story_time.js', K));
  const lines = [{ who: 'hold', name: 'Hold Line', text: 'To stay on the line, press one.' }, { who: 'dale', name: 'Dale', text: '(You press one.)', o: { press: 1 } }, { who: 'dale', name: 'Dale', text: 'They got a machine in the hall here.' }];
  const D = globalThis.document, AE = globalThis.addEventListener, RE = globalThis.removeEventListener; const out = [];
  for (const kind of ['keys', 'pad', 'touch']) {
    const els = new Map(), keys = [];
    const mk = () => { const e = { style: {}, dataset: {}, L: {}, _cls: new Set(), textContent: '', innerHTML: '', className: '', offsetWidth: 0, appendChild() {}, remove() {}, addEventListener(t, f) { (e.L[t] = e.L[t] || []).push(f); }, querySelectorAll: () => [], classList: { toggle(c, on) { if (on === undefined ? !e._cls.has(c) : on) e._cls.add(c); else e._cls.delete(c); }, add(c) { e._cls.add(c); }, remove(c) { e._cls.delete(c); }, contains: (c) => e._cls.has(c) } };
      e.style.setProperty = () => {}; e.querySelector = (s) => { if (!els.has(s)) els.set(s, mk()); return els.get(s); }; return e; };
    const body = mk(); globalThis.document = { ...D, createElement: () => { const e = mk(); e.querySelector = body.querySelector; return e; }, body, head: mk() };
    globalThis.addEventListener = (t, f) => { if (t === 'keydown') keys.push(f); }; globalThis.removeEventListener = () => {};
    const sent = [], paused = [], skipped = [];
    const SC = storyClient({ scene: new THREE.Scene(), myId: 'me', audio: null, isHost: true, canvas: null, music: null, onSkip: () => skipped.push(1), onPress: (i) => sent.push(i), onPause: () => paused.push(1), inputKind: () => kind });
    const $ = (s) => els.get(s), fire = (s, t) => (($(s) || {}).L || {})[t] && $(s).L[t].forEach((f) => f({ stopPropagation() {}, code: '' })), key = (code) => keys.forEach((f) => f({ code, repeat: false }));
    const run = (sec) => { for (let t = 0; t < sec; t += 0.1) { clock.t += 0.1; SC.tick(0.1, () => 0, clock.t); } };
    SC.onEvent('cut', { lines, title: '', which: 'out', noSkip: true, press: [1] });
    run(1); const before = SC.waiting; run(lineTime(lines[0]) + 0.5);
    const shown = $('.sc-press').style.display, keyTxt = $('.sc-press').querySelector('kbd').textContent, hint = $('.sc-press').querySelector('span').textContent, lineUp = $('.sc-line p').textContent;
    run(60); const stays = SC.waiting && $('.sc-line p').textContent === lines[0].text;
    key('Space'); key('Space'); key('Enter'); key('Enter'); const noSkipKeys = skipped.length === 0 && sent.length === 0;
    if (kind === 'keys') key('Digit1'); if (kind === 'pad') SC.skip(); if (kind === 'touch') fire('.sc-press', 'pointerdown');
    const asked = sent.slice(); SC.onEvent('pressed', { i: 1 }); run(0.3); const after = $('.sc-line p').textContent, hidden = $('.sc-press').style.display; run(lineTime(lines[1]) + 0.3); const next = $('.sc-line p').textContent;
    key('Escape'); fire('.sc-pause', 'pointerdown');
    out.push({ kind, ok: !before && shown === 'flex' && lineUp === lines[0].text && stays && noSkipKeys && asked.length === 1 && asked[0] === 1 && !SC.waiting && hidden === 'none' && after === lines[1].text && next === lines[2].text && paused.length === 2, keyTxt, hint, n: asked.length, paused: paused.length });
    if (kind === 'touch') { SC.onEvent('cut', { lines, title: '', which: 'out', noSkip: true, press: [1] }); run(lineTime(lines[0]) + 1.5); const b = sent.length; fire('.sc-cut', 'pointerdown'); out.push({ kind: 'touch (tap anywhere)', ok: sent.length === b + 1, keyTxt: '', hint: '', n: sent.length - b, paused: 0 }); }
    if (kind === 'keys') { SC.onEvent('cut', { lines, title: '', which: 'out', noSkip: true, press: [1] }); run(1); SC.onEvent('pressed', { i: 1 }); run(lineTime(lines[0]) + 0.5); out.push({ kind: 'a screen that was behind', ok: !SC.waiting && $('.sc-line p').textContent === lines[1].text, keyTxt: '', hint: '', n: 0, paused: 0 }); }
    SC.dispose();
  }
  globalThis.document = D; globalThis.addEventListener = AE; globalThis.removeEventListener = RE;
  const by = (k) => out.find((o) => o.kind === k) || {};
  check('keyboard: the prompt shows the 1 key, the scene waits, Space and Enter do not skip, 1 presses, Esc pauses', by('keys').ok && by('keys').keyTxt === '1' && /press 1/.test(by('keys').hint), JSON.stringify(by('keys')));
  check('controller: the prompt shows A, and A presses', by('pad').ok && by('pad').keyTxt === 'A' && /press A/.test(by('pad').hint), JSON.stringify(by('pad')));
  check('touch: the prompt says tap, tapping it presses, so does a tap anywhere, and the pause button pauses', by('touch').ok && /tap/.test(by('touch').hint) && by('touch (tap anywhere)').ok, JSON.stringify(by('touch')));
  check('a screen that had not reached the prompt when someone pressed does not stop at it', by('a screen that was behind').ok);
}

export async function yearlater() {
  clock.on();
  console.log('story: Two O\'Clock (a year later): nobody armed, nothing attacks, Ricky is the one missing, and it ends without a jingle');
  const ST = await import(new URL('story.js', K)); const { lineTime } = await import(new URL('story_time.js', K)); const { readFileSync } = await import('node:fs');
  const T = mission('s6', { char: 'cancer' }); T.skip(); T.step(1);
  const squad = [...T.match.players.values()].filter((p) => p.squad), chars = squad.map((p) => p.char).sort().join(' ');
  check('the squad is Wiener, Igor, Pudding and Dale; Ricky is not in it', chars === 'cancer igor recruit wiener' && T.me.char === 'cancer' && /\(Dale\)$/.test(T.me.name) && T.match.nameOf('cancer') === 'Dale', chars + ' · ' + T.me.name);
  const R = mission('s6', { char: 'ricky' }); R.skip(); R.step(1);
  check('whoever played Ricky plays Pudding', R.me.char === 'recruit' && [...R.match.players.values()].filter((p) => p.squad && p.char === 'recruit').length === 1 && ![...R.match.players.values()].some((p) => p.squad && p.char === 'ricky'), R.me.char);
  check('nobody carries a weapon', squad.every((p) => Object.keys(p.inv || {}).length === 0 && !(p.nades || []).length && !p.armor), squad.map((p) => Object.values(p.inv || {}).map((v) => v.wid).join('+') || '-').join(' '));
  let foes = 0, guard = 0; const seen = [];
  while (!T.match.result && guard++ < 4000) { const mk = T.match.markers.find((q) => !q.done); if (T.match.cutT > 0 || T.match.sceneT > 0) T.match.skipVote(T.me); else if (mk) { T.me.x = mk.x; T.me.z = mk.z; T.me.y = T.W.groundAt(mk.x, mk.z, 60); } foes = Math.max(foes, T.match.enemies.size); if (T.match.state && !seen.includes(T.match.state.kind + T.match.obj)) seen.push(T.match.state.kind + T.match.obj); T.step(0.25); }
  check('its three goals are walked through with no enemy ever appearing', !!T.match.result && foes === 0 && seen.join(' ') === 'reach0 reach1 explore2', `${seen.join(' ')}, ${foes} enemies`);
  const cut = T.evs.filter((e) => e.type === 'cut' && e.data.which === 'out').pop(), total = cut ? cut.data.lines.reduce((s, l) => s + lineTime(l), 0) : 0, tape = cut && cut.data.lines.find((l) => l.o && l.o.music === 'tape'), ttl = cut && cut.data.lines.find((l) => l.o && l.o.title);
  check('the last scene runs whole: the tape plays through with its middle, then the title, small', !!cut && total > 100 && total < T.match.mission.sceneCap && !!tape && tape.o.hold >= 42 && !!ttl && cut.data.lines.indexOf(ttl) === cut.data.lines.length - 1 && cut.data.lines.every((l) => l.who !== 'stage') && Math.abs(T.match.endT - (1.5 + total + 3)) < 1.5, `${total.toFixed(0)} s`);
  check('Dale\'s lines are under his own name, and the camera finds him', cut.data.lines.filter((l) => l.who === 'dale').length >= 4 && cut.data.lines.filter((l) => l.who === 'dale').every((l) => l.name === 'Dale') && /const BODY = \{ dale: 'cancer'/.test(readFileSync(new URL('story_client.js', K), 'utf8')));
  let g = 0; while (!T.evs.some((e) => e.type === 'storyEnd') && g++ < 2000) T.step(0.25);
  const endEv = T.evs.find((e) => e.type === 'storyEnd');
  check('it ends the campaign in silence: no banner, no fanfare, the small title card', !!endEv && endEv.data.chapterEnd && !T.evs.some((e) => e.type === 'banner' && e.data.text === 'MISSION COMPLETE') && ST.MISSIONS[36].somber && ST.CARDS.end[0] === 'Operation Ballin\' Out' && ST.CARDS.end.slice(1).every((x) => x === '') && ST.CARDS.mainEnd.join('|') === 'Operation Ballin\' Out|Thanks for playing!||Side B unlocked');
  // the hold song
  const M = await import(new URL('music.js', K)); const SI = globalThis.setInterval, CI = globalThis.clearInterval; let fn = null, cleared = 0; globalThis.setInterval = (f) => { fn = f; return 7; }; globalThis.clearInterval = () => { cleared++; fn = null; };
  const made = { square: [], saw: 0, delay: 0, pan: 0, src: 0 }, prm = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = (k) => { const n = { type: '', connect() {}, disconnect() {}, stop() {}, frequency: prm(), gain: prm(), Q: prm(), delayTime: prm(), pan: prm(), loop: false, buffer: null, start(t) { if (n.type === 'square') made.square.push(t); if (n.type === 'sawtooth') made.saw++; if (k === 'src') made.src++; } }; return n; };
  const ctx = { currentTime: 0, sampleRate: 8000, createOscillator: () => node('osc'), createGain: () => node('gain'), createBiquadFilter: () => node('f'), createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }), createBufferSource: () => node('src'), createDelay: () => { made.delay++; return node('d'); }, createStereoPanner: () => { made.pan++; return node('p'); } };
  const mu = M.makeMusic({ ctx: () => ctx, bus: () => node('bus') });
  const play = (mood, sec) => { made.square.length = 0; made.saw = 0; made.delay = 0; made.pan = 0; mu.set(mood); for (let t = 0; t < sec && fn; t += 0.09) { ctx.currentTime += 0.09; fn(); } return made.square.length; };
  const one = play('hold', M.HOLD_SECONDS - 0.4), monoDelay = made.delay; mu.set(''); const two = play('hold', M.HOLD_SECONDS * 2 - 0.4); mu.set(''); play('hold2', 3); const twoPhones = made.delay === 1 && made.pan === 2; mu.set('');
  check('the hold song: one original eight-bar tune, 14 s, that loops; out of two phones one is a breath late', Math.abs(M.HOLD_SECONDS - 14) < 0.05 && one === 26 && two === 52 && monoDelay === 0 && twoPhones, `${M.HOLD_SECONDS.toFixed(2)} s, ${one} notes a time through, ${two} in two`);
  cleared = 0; const keysNotes = play('tape', M.HOLD_SECONDS * 3 + 6), sung = made.saw;
  check('the tape plays once and stops by itself: the tune, the sung middle, the tune', keysNotes === 52 && sung === 26 && mu.mood === '' && cleared >= 1, `${keysNotes} keyboard notes, ${sung} sung`);
  mu.stop(); globalThis.setInterval = SI; globalThis.clearInterval = CI;
}

// ---- what the script asks of single missions (the parts that are not props) -------------------------------------------------
export async function notes() {
  clock.on();
  console.log('story: per-mission notes from the script: names, clue text, labels, friendly guards, four handles, the hold song\'s cues');
  const ST = await import(new URL('story.js', K)); const by = (id) => ST.MISSIONS.find((m) => m.id === id);
  const dirOf = (M, start) => { let o = null; const walk = (ls) => (ls || []).forEach((l) => { if (String(l[1]).startsWith(start)) o = l[2] || {}; }); walk(M.cut.in); walk(M.cut.out); M.objectives.forEach((g) => { walk(g.say); walk(g.scene); walk(g.done); (g.points || []).forEach((p) => walk(p.say)); }); return o; };
  check('The Wrong House: the hold song runs quietly under the level, and the suits are all Sals and Vinnies', by('r1').music === 'holdlow' && by('r1').enemyNames.join('|') === 'Big Sal|Little Sal|Medium Sal|Sal\'s Friend|New Sal|Not Sal|Vinnie|Vinnie (Other)');
  check('the song is heard where the story points at it (the captain\'s belt, the phone tree, the long call)', (dirOf(by('m12'), '(The captain has a Brotherhood radio') || {}).music === 'hold' && (dirOf(by('m19'), 'Thank you for calling.') || {}).music === 'hold' && (dirOf(by('s5'), '(A glass room.') || {}).music === 'hold2' && (dirOf(by('s5'), '(The song stops.') || {}).music === '');
  const i1 = by('i1'); check('Twelve Winters Ago: the new clue answers, no strike (shell flashes, then snow)', i1.objectives.map((o) => o.answer).filter(Boolean).join('|') === 'BLUE SEAL 0600|RELAY 4.47|FOLDER K-7: ALERT' && i1.objectives[2].options.join('|') === 'FOLDER K-1: ALERT|FOLDER K-7: ALERT|FOLDER K-7: LAUNDRY' && (dirOf(i1, '(The whole valley goes white.)') || {}).vision === 'shells');
  check('labels: label books in Returns, shipping seals in Clean-Up; Pudding has his name', by('m23').objectives[2].item === 'label book' && by('s1').objectives[2].item === 'shipping seal' && ST.CHARACTERS.recruit.short === 'Pudding');
  const L = mission('s6', { char: 'cancer' }); L.step(0.5); const looks = Object.fromEntries([...L.match.players.values()].filter((p) => p.squad).map((p) => [p.char, p.lookAs]));
  check('Two O\'Clock: Dale, Wiener and Pudding wear their year-later looks, each a real body with a plain fallback', looks.cancer === 'dale_later' && looks.wiener === 'wiener_off' && looks.recruit === 'pudding_home' && !looks.igor && ['dale_later', 'wiener_off', 'pudding_home'].every((k) => ST.STORY_LOOKS[k] && ST.STORY_LOOKS[k].person && ST.STORY_LOOKS[k].body && ST.STORY_LOOKS[k].head) && ST.STORY_LOOKS.dale_later.head === ST.CHARACTERS.ricky.look.head && ST.STORY_LOOKS.dale_later.face.hair !== 'none', JSON.stringify(looks));
  check('Dale has his son\'s skin tone', ST.CHARACTERS.cancer.look.head === ST.CHARACTERS.ricky.look.head, ST.CHARACTERS.cancer.look.head);
  // friendly guards: caught, he is walked back; nobody opens fire and nobody runs in
  const T = mission('i1', { char: 'igor' }); T.skip(); T.step(0.5); const st = T.match.state, from = st.from.me.slice(), g0 = T.match.enemies.size, guard = T.match.players.get(st.guards[0]);
  T.me.x = guard.x + 0.5; T.me.z = guard.z + 0.5; T.me.y = T.W.groundAt(T.me.x, T.me.z, 60); const n0 = T.evs.length; T.step(1);
  const walked = Math.hypot(T.me.x - from[0], T.me.z - from[1]) < 0.01, ban = T.evs.slice(n0).filter((e) => e.type === 'banner').map((e) => e.data.text);
  const hp = guard.hp; T.match.damage(guard, T.me, 60, 'ssg08', 'chest', false); T.step(3);
  check('caught in the snow: "GARY!", back to where the goal began, no alarm, no reinforcements, and his friends cannot be shot', walked && ban.includes('GARY!') && !ban.includes('SPOTTED') && T.match.enemies.size === g0 && !st.spotted && guard.passive && guard.hp === hp && T.match.obj === 0, `${ban.join(',')} · ${T.match.enemies.size} guards`);
  // four handles: the AI squad walks at the pot's corners
  const W = mission('m26', { char: 'cancer' }); W.skip(); W.step(0.5); let far = 0, sum = 0, n = 0;
  for (let k = 0; k < 40 && W.match.obj === 0; k++) { W.me.hp = W.me.maxHp; W.step(0.5); if (k > 12) for (const p of W.match.players.values()) if (p.squad && p.bot && p.alive) { const d = Math.hypot(p.x - W.me.x, p.z - W.me.z); far = Math.max(far, d); sum += d; n++; } }
  check('The Walk: the three AI squadmates keep to the pot while they fight (they used to trail up to 6 m behind a player)', n > 20 && sum / n < 2.5, `${(sum / n).toFixed(1)} m on average, ${far.toFixed(1)} m at the furthest, ${n} samples`);
}
