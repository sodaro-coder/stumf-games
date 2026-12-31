import { check } from './env.mjs';
import { world, clock } from './sim.test.mjs';
const K = new URL('../../kysgo/', import.meta.url);
const { StoryMatch } = await import(new URL('story_sim.js', K)); const { Bots } = await import(new URL('bots.js', K)); const { MISSIONS } = await import(new URL('story.js', K));

// one story mission, played headless: the local player is moved to each marker and holds USE, enemies of the stage are removed
export function mission(id, { char = 'ricky', diff = 'normal', obj = 0, seed = 7, W: W0 = null } = {}) {
  const m = MISSIONS.find((q) => q.id === id), W = W0 || world(m.map);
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
  check('Tape Four: he is not there before the script has him arrive', !squad(M27).split(' ').includes('recruit'), squad(M27));
  const C = mission('s1', { char: 'cancer' }); C.skip(); C.step(1);
  check('whoever played Cancer plays the recruit, and no second recruit is added', C.me.char === 'recruit' && squad(C).split(' ').filter((c) => c === 'recruit').length === 1, squad(C));
  const W4 = mission('w4', { char: 'ricky' }); W4.step(0.5);
  check('a featured level remembers who you picked', W4.me.char === 'wiener' && W4.me.homeChar === 'ricky', `${W4.me.char} (home ${W4.me.homeChar})`);
  const { MISSIONS: MS } = await import(new URL('story.js', K)); const { readFileSync } = await import('node:fs'); const g = readFileSync(new URL('game.js', K), 'utf8');
  check('the next level is started with the character you picked', /const own = p\.homeChar \|\| p\.char;/.test(g));
  check('five levels that end on a loss play no fanfare and show no reward line or banner', MS.filter((m) => m.somber).map((m) => m.id).join(' ') === 'w3 w4 i1 m26 m27' && /if \(!m\.somber\) audio\.play\('win'\)/.test(g) && /SC\.reward\(m\.somber \? '' : rw\)/.test(g));
  const E = mission('m26'); E.skip(); E.match.complete(); const F = mission('m2'); F.skip(); F.match.complete();
  check('The Walk ends without a MISSION COMPLETE banner; an ordinary level still shows it', !E.evs.some((e) => e.type === 'banner' && e.data.text === 'MISSION COMPLETE') && F.evs.some((e) => e.type === 'banner' && e.data.text === 'MISSION COMPLETE'));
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
  check('no old recording was deleted', Object.keys(idx).length >= 767 && Object.values(idx).every((id) => { try { readFileSync(new URL('vo/' + id + '.mp3', K)); return true; } catch (e) { return false; } }), Object.keys(idx).length + ' recordings');
  check('fight shouts, the low-health shouts and Wiener\'s line come from the same file', ST.BARKS === WORDS.barks && ST.LOW_HEALTH === WORDS.lowHealth && ST.FIRST_KILL[1] === 'Huh. That\'s one of our hats.' && Object.values(WORDS.lowHealth).every((l) => l.length === 3));
}

// ---- saves written before the new script still load where they were ------------------------------------------------------
// goal kinds that changed on purpose (the goal count did not): Two O'Clock has no fight
const KIND_NOW = {};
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
  const A = mission('m2', { char: 'wiener' }); A.toObj(1); A.skip(); A.step(8); A.match.talkEnd = 0; const before = said(A).length;
  const en = () => [...A.match.enemies].map((id) => A.match.players.get(id)).filter((e) => e && e.alive);
  A.match.kill(en()[0], A.me, 'nova', false, false); A.step(0.5); const early = said(A).length; A.step(12); const one = said(A).length;
  A.match.kill(en()[0], A.me, 'nova', false, false); A.match.kill(en()[0], A.me, 'nova', false, false); A.step(14);
  check('Wiener kills for the first time in Take Fourteen: his line follows, a moment later, once', before === 0 && early === 0 && one === 1 && said(A).length === 1, `${before} before, ${early} at once, ${one} after, ${said(A).length} after three kills`);
  const B = mission('m2', { char: 'ricky' }); B.toObj(1); B.skip(); B.step(8); const eb = [...B.match.enemies].map((id) => B.match.players.get(id)).filter((e) => e && e.alive);
  B.match.kill(eb[0], B.me, 'ak47', false, false); B.step(10); const notHis = said(B).length; const mate = [...B.match.players.values()].find((p) => p.squad && p.char === 'wiener');
  B.match.kill(eb[1], mate, 'nova', false, false); B.step(12);
  check('somebody else\'s kill does not set it off; an AI Wiener\'s does', notHis === 0 && !!mate && mate.bot && said(B).length === 1, `${notHis} then ${said(B).length}`);
  const D = mission('m5', { char: 'wiener' }); D.toObj(1); D.skip(); wipe(D); D.step(12); const L = mission('m2', { char: 'wiener', obj: 2 }); L.step(1.2); L.skip(); L.step(3); wipe(L); L.step(10);
  check('not in any other mission, and not again from a save past the shooting goal', said(D).length === 0 && said(L).length === 0);
  // 3. shouts when a player drops under 25 health
  const all = new Set(Object.values(ST.LOW_HEALTH).flat());
  const S = mission('m5'); S.toObj(1); S.skip(); S.step(9); const foe = () => [...S.match.enemies].map((id) => S.match.players.get(id)).find((e) => e && e.alive);
  const shouts = () => S.evs.filter((e) => e.type === 'bark' && e.data.say);
  const hit = (to) => { S.me.hp = 60; S.me.alive = true; S.me.armor = 0; const f = foe(), d = S.match.diff.enemyDmg; S.match.damage(S.me, f, (60 - to) / d, 'ak47', 'chest', false); };
  S.match.talkEnd = 0; hit(40); const none = shouts().length; hit(18); const first = shouts().slice();
  check('a player drops under 25: the nearest squadmate shouts one of their three lines, heard as well as read', none === 0 && first.length === 1 && all.has(first[0].data.text) && ST.LOW_HEALTH[first[0].data.who].includes(first[0].data.text) && first[0].data.who !== S.me.char && first[0].data.low === 'me' && /if \(data\.say\) say\(\{ who: data\.who, text: data\.text \}, false, true\);/.test(cl), first.map((e) => `${e.data.who}: ${e.data.text}`).join(' | ') + ` (health ${Math.round(S.me.hp)})`);
  hit(18); hit(10); const soon = shouts().length; S.step(WORDS.beats.lowHealth.every + 0.5); S.match.talkEnd = 0; hit(18); const later = shouts().length;
  check('not more often than the words file allows', soon === 1 && later === 2, `${soon} within ${WORDS.beats.lowHealth.every} s, ${later} after`);
  S.step(WORDS.beats.lowHealth.every + 0.5); S.match.talk([['wiener', 'A scripted line that takes a few seconds to say out loud.']]); hit(18); const overTalk = shouts().length;
  S.step(WORDS.beats.lowHealth.every + 8); S.match.sceneT = 5; hit(18); const overScene = shouts().length; S.match.sceneT = 0;
  check('never over a scripted line or a scene', overTalk === 2 && overScene === 2, `${overTalk} ${overScene}`);
  const Vc = mission('v1'); Vc.toObj(1); Vc.skip(); Vc.step(3); const vf = [...Vc.match.enemies].map((id) => Vc.match.players.get(id)).find((e) => e && e.alive); Vc.me.hp = 30; Vc.match.talkEnd = 0; if (vf) Vc.match.damage(Vc.me, vf, 10, 'knife', 'chest', false);
  check('the Velvet Rope is left as it was (no shouts added)', !!vf && Vc.me.hp < 25 && !Vc.evs.some((e) => e.type === 'bark' && e.data.say), `health ${Math.round(Vc.me.hp)}`);
}
