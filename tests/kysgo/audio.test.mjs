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
  walk(MISSIONS); check('the long-line table matches lines in the story script', used > 20, used + ' script lines');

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
