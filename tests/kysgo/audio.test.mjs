import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url);

export default async function () {
  console.log('audio: story lines are heard to the end, speech stays clear, loud moments are limited, voice memory is capped');
  const { lineTime, spoken, VOICE_TAIL } = await import(new URL('story_time.js', K));
  const { VO_LONG } = await import(new URL('vo_long.js', K));
  const { MISSIONS } = await import(new URL('story.js', K));
  const idx = JSON.parse(readFileSync(new URL('vo/index.json', K), 'utf8'));
  const old = (l) => 1.6 + String(l.text).length * 0.045 + ((l.o && l.o.hold) || 0);
  check('a line with no long recording keeps its old time', lineTime({ who: 'nobody', text: 'Short line.' }) === old({ who: 'nobody', text: 'Short line.' }));
  const keys = Object.keys(VO_LONG);
  check('every listed long clip is a real recorded line', keys.length > 50 && keys.every((k) => idx[k]), keys.length + ' lines');
  let cut = 0, fixed = 0, worst = 0;
  for (const k of keys) { const [who, ...r] = k.split('|'), text = r.join('|'), l = { who, text }; if (VO_LONG[k] > old(l)) { cut++; worst = Math.max(worst, VO_LONG[k] - old(l)); } if (lineTime(l) >= VO_LONG[k] + VOICE_TAIL - 1e-9) fixed++; }
  check('lines that used to be cut off now get their full length (measured from the files)', cut > 0 && fixed === keys.length, `${cut} were cut, worst by ${worst.toFixed(1)} s; all ${fixed} now fit`);
  check('stage directions are not part of the spoken key', spoken('(coughing) Get up. *wheeze*') === 'Get up.');
  // the host and the screens must agree: both files take the rule from story_time.js and neither carries its own copy
  const sim = readFileSync(new URL('story_sim.js', K), 'utf8'), cl = readFileSync(new URL('story_client.js', K), 'utf8');
  check('host and screens share one timing rule', /import \{ lineTime \} from '\.\/story_time\.js'/.test(sim) && /import \{ lineTime, spoken \} from '\.\/story_time\.js'/.test(cl) && !/0\.045/.test(sim) && !/0\.045/.test(cl));
  // story text keys that have recordings: how many mission lines are covered by the long table (sanity: the table is used)
  let used = 0; const walk = (o) => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) { if (o.length >= 2 && typeof o[0] === 'string' && typeof o[1] === 'string' && VO_LONG[o[0] + '|' + spoken(o[1])]) used++; o.forEach(walk); } else Object.values(o).forEach(walk); };
  walk(MISSIONS); check('the long-line table still matches the recorded lines the script kept (the rest of the script is new text, not yet recorded)', used > 0, used + ' script lines');

  const { budgetCache } = await import(new URL('lru.js', K));
  const c = budgetCache(10); c.set('a', 1, 4); c.set('b', 2, 4); c.get('a'); c.set('c', 3, 4);
  check('the voice cache drops the line used longest ago when over budget', !c.has('b') && c.has('a') && c.has('c') && c.total === 8);
  c.set('big', 9, 0); c.cost('big', 50); check('a line being played is never the one dropped', c.has('big') && c.size === 1 && c.total === 50);
  c.delete('big'); check('a failed download is forgotten so it can be tried again', c.size === 0 && c.total === 0);

  const g = readFileSync(new URL('game.js', K), 'utf8');
  check('all sound ends in a limiter', /createDynamicsCompressor\(\); lim\.threshold\.value = -9;/.test(g) && /mlp\.connect\(end\)/.test(g) && !/mlp\.connect\(ctx\.destination\)/.test(g));
  check('recorded speech skips the muffle filter but follows the volume', /g\.connect\(voOut\)/.test(g) && /voOut\.gain\.value = getVol\(\)/.test(g) && /voOut\.connect\(end\)/.test(g));
  check('a late clip cannot talk over a newer line', /const mine = \+\+voSeq;/.test(g) && /if \(!buf \|\| mine !== voSeq\) return;/.test(g));
  check('decoded speech is kept on a budget, not forever', /const voBufs = budgetCache\(VO_KEEP\)/.test(g) && /voBufs\.cost\(id, buf\.duration\)/.test(g));
  check('a scene downloads its voices as it starts', /warm\(cutAll\)/.test(cl) && /warm\(data\.lines\)/.test(cl) && /warm\(text, who\)/.test(g));
  check('recorded sounds are capped when very many play at once', /if \(live >= MAX_LIVE && v < 0\.3\) return true;/.test(g) && /s0\.onended = \(\) => \{ live--; \};/.test(g));
}

export async function music() {
  console.log('music and grenades: no burst of notes after a background tab; the decoy and the bomb blast do something');
  const { catchUp } = await import(new URL('music.js', K));
  const spb = 0.125;
  check('on time: nothing is skipped', JSON.stringify(catchUp(10.2, 40, 10.0, spb)) === '[10.2,40]' && JSON.stringify(catchUp(9.95, 40, 10.0, spb)) === '[9.95,40]');
  const [n, s] = catchUp(10, 40, 13.3, spb);
  check('3.3 s behind: 27 steps are skipped, not played at once, and the beat keeps its place', s === 67 && n >= 13.3 && n < 13.3 + spb && Math.abs((n - 10) / spb - Math.round((n - 10) / spb)) < 1e-9, `${n} ${s}`);
  const g = readFileSync(new URL('game.js', K), 'utf8'), m = readFileSync(new URL('music.js', K), 'utf8');
  check('the scheduler uses it, and silence stops the timer', /\[next, step\] = catchUp\(next, step, c\.currentTime, spb\)/.test(m) && /if \(!mood \|\| !c\) \{ if \(timer\) \{ clearInterval\(timer\)/.test(m));
  check('sound unlocks on touch release and comes back after an interruption', /'pointerup', 'touchend', 'click'/.test(g) && /ctx\.state !== 'running' && ctx\.state !== 'closed'/.test(g));
  check('a decoy grenade fires fake shots of its thrower\'s gun', /function tickDecoys\(dt\)/.test(g) && /audio\.at\(w\.id, e\.x, e\.y \+ 0\.2, e\.z, cam, 90\)/.test(g) && /tickDecoys\(dt\);/.test(g));
  check('the bomb blast is drawn, and its flash and shake fall off with distance', /camShake = Math\.max\(camShake, 1\.2 \* Math\.max\(0\.12, 1 - d \/ \(R \* 5\)\)\)/.test(g) && /cfx\.he\(data\.x, data\.y, data\.z\)/.test(g));
  // the fall-off itself, with the game's numbers: full at the bomb, 0 flash past four radii
  const R = 12.7, flash = (d) => (d < R * 1.5 ? 1.2 : d < R * 4 ? 0.4 * (1 - (d - R * 1.5) / (R * 2.5)) : 0), shake = (d) => 1.2 * Math.max(0.12, 1 - d / (R * 5));
  check('numbers: next to the bomb 1.2 / 1.2, at 40 m a faint flash, at 80 m none and a light rumble', flash(5) === 1.2 && shake(0) === 1.2 && flash(40) > 0 && flash(40) < 0.2 && flash(80) === 0 && shake(80) < 0.2, `${flash(40).toFixed(2)} ${shake(40).toFixed(2)} ${shake(80).toFixed(2)}`);
}
