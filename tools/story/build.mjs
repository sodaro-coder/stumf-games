// Turns a writer's script (the JSON the story rewrite hands over: chapters > missions > in / obj[n].say|scene|done|points /
// boss / out, plus firstKillLine, lowHealth and barks) into kysgo/story_words.js, the ONE file the game takes its story
// text from. Run:   node tools/story/build.mjs <full-script.json> [out.js]
// After that the words are edited by hand in story_words.js; run this again only to take in a whole new script (it
// overwrites the file, keeping the point labels, speaker names and cards already in it).
// It checks nothing about structure: tests/kysgo/story.test.mjs does (every slot filled, goal counts, kept slots).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const src = process.argv[2], out = process.argv[3] || fileURLToPath(new URL('../../kysgo/story_words.js', import.meta.url));
if (!src) { console.error('usage: node tools/story/build.mjs <full-script.json> [out.js]'); process.exit(2); }
const D = JSON.parse(readFileSync(src, 'utf8'));
let OLD = {}; if (existsSync(out)) { try { OLD = (await import(pathToFileURL(out).href + '?t=' + Date.now())).WORDS || {}; } catch (e) { OLD = {}; } }

// what the script does not carry. Names on screen for voices that are not one of the squad (the squad's own names are in story.js)
const SPEAKERS = { command: 'Colonel Brisket', tape: 'Dale (on tape)', doctor: 'Dr. Adebayo', nurse: 'Nurse Kowalczyk', chef: 'The Chili Chef', captain: 'The Captain', bouncer: 'The Bouncer', squad: 'Everyone', credits: '', dad: 'Dad', danny: 'Danny', radio: 'Radio', headliner: 'Mercedes (Headliner)', enemy: 'Guard',
  hold: 'Hold Line', door: 'Door', support: 'Customer Care', maya: 'Maya', death: 'Death', clerk: 'Clerk', director: 'Director', voiceover: 'Voiceover', kid_tv: 'Kid on TV', ricky_six: 'Ricky, age six', gary: 'Gary', igor_real: 'Igor (the real one)', accountant: 'The Accountant', dale: 'Dale' };
// the tags over walk-and-talk points (who or what is there)
const LABELS = { m1: { 0: ['Wiener', 'Ricky', 'Cancer', 'Igor'] }, m24: { 0: ['Igor', 'Ricky', 'Wiener', 'Cancer'] }, m27: { 0: ['His bunk', 'The coffee machine', 'The watchtower', 'Wiener'] }, s3: { 0: ['First stall', 'Can stall', 'Tea stall'] }, s6: { 2: ['The benches', 'The grill', 'The vent'] } };
const CARDS = { mainEnd: ['Operation Ballin\' Out', 'Thanks for playing!', '', 'Side B unlocked'], end: ['Operation Ballin\' Out', '', '', ''] };   // [small, title, line, foot]
// the three beats: seconds of silence after a firefight before anyone speaks (the same seconds hurt.js drops the score for); who says the
// first-kill line, where, and how long after the kill; when a squadmate shouts at a badly hurt player (health under, seconds between shouts, metres)
const BEATS = { silence: 3, firstKill: { mission: 'm2', who: 'wiener', after: 1.5 }, lowHealth: { under: 25, every: 12, reach: 30 } };
// directions the game needs on a line that the script leaves to the code notes: [mission, start of the line's text, directions].
// music: 'hold' is the hold song, 'hold2' the same song out of two phones, 'tape' the whole tape with the sung middle,
// 'credits' the cheerful one; vision: 'call' is the glass room (two phones in a lap); title: the small title in place of the text.
const DIRS = [
  ['s5', 'You are number. Four hundred', { music: 'hold' }], ['s5', '(A glass room.', { vision: 'call', music: 'hold2' }], ['s5', '(The song stops.', { music: '' }],
  ['s6', '(Tape hiss.', { music: '' }], ['s6', '(Then the song, all of it', { music: 'tape', hold: 44 }], ['s6', '(The title comes up small', { title: true, hold: 6 }],
  ['m12', '(The captain has a Brotherhood radio on his belt.', { music: 'hold', hold: 3 }], ['m19', 'Thank you for calling. We\'ve changed our name!', { music: 'hold' }], ['i1', '(The whole valley goes white.)', { vision: 'shells' }],
  ['m27', 'OPERATION BALLIN', { music: 'credits', vision: '', hold: 3 }], ['m27', 'Thanks for playing!', { hold: 4 }],
];
const ABILITY = { wiener: 'Every squadmate within 10 m back to full health. Learned on a little brother who fell off a lot of stuff.' };

const q = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n') + "'";
const val = (v) => (typeof v === 'string' ? q(v) : Array.isArray(v) ? '[' + v.map(val).join(', ') + ']' : v && typeof v === 'object' ? '{ ' + Object.entries(v).map(([k, x]) => `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : q(k)}: ${val(x)}`).join(', ') + ' }' : String(v));
const line = (l) => `[${q(l.who)}, ${q(l.text)}${l.dir && Object.keys(l.dir).length ? ', ' + val(l.dir) : ''}]`;
const kept = (ls) => Array.isArray(ls) && ls.length === 1 && ls[0].keep;
const lines = (ls, ind) => (kept(ls) ? "'keep'" : '[\n' + ls.map((l) => ind + '  ' + line(l) + ',\n').join('') + ind + ']');
const split = (ls) => ls.flatMap((l) => String(l.text).split(/\s+\|\s+/)).map((s) => s.trim()).filter(Boolean);
const BOSS_KEY = { 'bark beam': 'beam', 'bark beam cancelled': 'beamCancel', 'bark dunk': 'dunk', 'bark minions': 'minions', 'bark gas': 'gas' };
const LISTS = new Set(['miss', 'wall', 'beam', 'beamCancel', 'dunk', 'minions', 'gas']);   // one of these is said at random: plain strings

let n = 0, o = '';
o += `// The words of the story, all of them, in one place. story.js holds the structure (missions, goals, kinds, triggers) and
// takes every name, goal text and line from here: to change a line, change it here and nowhere else.
//   A line is [who, 'what is said', { directions }]. who is a squad member (wiener, cancer, ricky, igor, recruit), 'boss',
//   or a voice named in speakers below. 'stage' is a stage direction: shown in italics, never voiced, and the camera stays
//   with whoever spoke last. Text in (brackets) inside a spoken line is shown but not voiced.
//   directions: cam, look, place, walk, hold (extra seconds), vision, music, sfx, slowmo, press (the scene waits for the
//   player to press 1 / A / tap), and the ones that change play (give, unlock, down, capture, fullhp, bossEnd): leave those.
//   'keep' in place of a list: that slot stays exactly as story.js has it (the Velvet Rope).
// A recorded voice plays only when who and the spoken text match a recording exactly (vo/index.json); any changed line
// is read by the browser's voice until it is recorded again.
// Taking in a whole new script: node tools/story/build.mjs <script.json> (overwrites this file).
export const WORDS = {\n`;
o += `  speakers: ${val({ ...SPEAKERS, ...(OLD.speakers || {}) })},\n`;
o += `  cards: ${val({ ...CARDS, ...(OLD.cards || {}) })},   // [small line, title, line under it, foot]: mainEnd after Tape Four, end after the last level\n`;
o += `  ability: ${val({ ...ABILITY, ...(OLD.ability || {}) })},\n`;
o += `  beats: ${val({ ...BEATS, ...(OLD.beats || {}) })},   // silence: seconds nobody speaks after a firefight; firstKill: where and when Wiener's line plays; lowHealth: when a squadmate shouts\n`;
o += `  firstKill: [${q(D.firstKillLine.who)}, ${q(D.firstKillLine.text)}],   // Wiener, once, after his first kill in Take Fourteen\n`;
o += `  lowHealth: {   // shouted by a squadmate when a player drops under 25 health\n${Object.entries(D.lowHealth).map(([k, v]) => `    ${k}: ${val(v)},\n`).join('')}  },\n`;
const barks = {}; for (const b of D.barks) (barks[b.who] = barks[b.who] || {})[b.kind] = b.lines;
o += `  barks: {   // shouts during a fight\n${Object.entries(barks).map(([k, v]) => `    ${k}: ${val(v)},\n`).join('')}  },\n`;
o += `  chapters: {\n${D.chapters.map((c) => `    ${c.id}: ${val({ name: c.name, tease: c.tease || '', hub: c.hub || '' })},\n`).join('')}  },\n  missions: {\n`;
const every = (m, f) => { for (const w of ['in', 'out']) (m[w] || []).forEach(f); for (const g of Object.values(m.obj)) { for (const k of ['say', 'scene', 'done']) (g[k] || []).forEach(f); for (const p of g.points || []) p.say.forEach(f); } for (const b of m.boss || []) b.lines.forEach(f); };
for (const [id, start, dir] of DIRS) { let hit = 0; for (const c of D.chapters) for (const m of c.missions) if (m.id === id) every(m, (l) => { if (!hit && l.text && l.text.startsWith(start)) { l.dir = { ...(l.dir || {}), ...dir }; hit++; } }); if (!hit) console.warn(`direction not placed: ${id} "${start}" (that line is gone from the script)`); }
for (const c of D.chapters) for (const m of c.missions) {
  const oldM = (OLD.missions || {})[m.id] || {};
  o += `    // ---- ${c.name}: ${m.name}\n    ${m.id}: { name: ${q(m.name)}, intro: ${q(m.intro || '')},\n`;
  o += `      in: ${lines(m.in || [], '      ')},\n      obj: [\n`;
  const keys = Object.keys(m.obj).map(Number).sort((a, b) => a - b);
  for (const i of keys) {
    const g = m.obj[i]; let s = `        { hint: ${q(g.hint || '')}`;
    if (g.points) s += ', points: [\n' + g.points.map((p, j) => { const lab = ((oldM.obj || [])[i] && (oldM.obj[i].points || [])[j] && oldM.obj[i].points[j].label) ?? ((LABELS[m.id] || {})[i] || [])[j] ?? ''; n += p.say.length; return `          { zone: ${q(p.zone)}, label: ${q(lab)}, say: ${lines(p.say, '          ')} },\n`; }).join('') + '        ]';
    for (const k of ['say', 'scene', 'done']) if (g[k]) { s += `, ${k}: ${lines(g[k], '        ')}`; if (!kept(g[k])) n += g[k].length; }
    o += s + ' },\n';
  }
  o += '      ],\n';
  if (m.boss && m.boss.length) {
    const B = {}; for (const b of m.boss) { const k = BOSS_KEY[b.kind] || b.kind; if (LISTS.has(k)) B[k] = (B[k] || []).concat(split(b.lines)); else B[k] = (B[k] || []).concat(b.lines); }
    o += '      boss: {\n' + Object.entries(B).map(([k, v]) => { n += v.length; return `        ${k}: ${LISTS.has(k) ? val(v) : lines(v, '        ')},\n`; }).join('') + '      },\n';
  }
  o += `      out: ${lines(m.out || [], '      ')},\n    },\n`;
  for (const w of ['in', 'out']) if (!kept(m[w] || [])) n += (m[w] || []).length;
}
o += '  },\n};\n';
writeFileSync(out, o);
console.log(`${out}: ${D.chapters.length} chapters, ${D.chapters.reduce((s, c) => s + c.missions.length, 0)} missions, ${n} lines`);
