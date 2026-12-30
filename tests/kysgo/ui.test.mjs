import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
// ui.js builds the whole menu and wants a real page, so the small pure helpers are read out of the source and run alone
const src = readFileSync(new URL('../../kysgo/ui.js', import.meta.url), 'utf8');
const grab = (from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
const num = new Function(grab('export const num =', '\n').replace('export const num =', 'return'))();
const xh = new Function(grab("const XH_KEYS =", 'export function drawXh').replace(/export const/g, 'const') + '; return { xhParse, xhCode };')();

export default async function () {
  console.log('ui: values from the match host and from pasted codes cannot carry markup into the page');
  const evil = '<img src=x onerror=alert(1)>';
  check('num() turns markup into 0', num(evil) === 0 && num('12') === 12 && num(3.9) === 3 && num(undefined) === 0 && num(NaN) === 0);
  const sb = grab('const rows = (team) =>', 'const hist =');
  check('scoreboard: every host number goes through num()', !/\$\{p\.(k|a|d|score|money|mvp)\}/.test(sb) && /num\(p\.k\)/.test(sb));
  check('scoreboard and end screen: round and team scores go through num()', !/\$\{d\.round\}/.test(src) && !/\$\{d\.score\.(T|CT)\}/.test(src));
  const code = (arr) => 'KYSXH-' + Buffer.from(JSON.stringify(arr)).toString('base64').replace(/=+$/, '');
  const bad = xh.xhParse(code([evil, evil, evil, evil, 'red;background:url(//x)', evil, evil, evil]));
  check('crosshair code: markup in any slot is dropped', !JSON.stringify(bad).includes('<') && !('xColor' in bad) && !('xStyle' in bad) && !('xSize' in bad), JSON.stringify(bad));
  const good = xh.xhParse(code([5, 0, 2, 0.6, '#55ff55', 0, 1, 't']));
  check('crosshair code: a real code still loads unchanged', good.xSize === 5 && good.xGap === 0 && good.xThick === 2 && good.xOutline === 0.6 && good.xColor === '#55ff55' && good.xDyn === 0 && good.xDot === 1 && good.xStyle === 't', JSON.stringify(good));
  check('crosshair code: round trip through the game\'s own code maker', JSON.stringify(xh.xhParse(xh.xhCode({ xSize: 7, xGap: 3, xThick: 1, xOutline: 0, xColor: '#ff00ff', xDyn: 1, xDot: 0, xStyle: 'circle' }))) === JSON.stringify({ xSize: 7, xGap: 3, xThick: 1, xOutline: 0, xColor: '#ff00ff', xDyn: 1, xDot: 0, xStyle: 'circle' }));
  const g = readFileSync(new URL('../../kysgo/game.js', import.meta.url), 'utf8');
  check('grenades: the host checks the throw starts at the thrower', /Math\.hypot\(\+pos\.x - p\.x, \+pos\.z - p\.z\) < 3/.test(g));
}

export async function skins() {
  const K = new URL('../../kysgo/', import.meta.url);
  const S = await import(new URL('skins.js', K));
  console.log('skins: every joke-finish sound names a finish that exists');
  const finishes = new Set(Object.values(S.ITEM_BY_ID).filter((d) => d.finish).map((d) => d.finish));
  const knives = new Set(['dildo', 'hotdog', 'plunger', 'chicken', 'baguette', 'fish', 'banana']);
  const orphans = Object.keys(S.SKIN_SOUNDS).filter((k) => !finishes.has(k) && !knives.has(k));
  check('no sound entry points at a missing finish (was: "BRRRT" for the finish "BRRRRT")', finishes.size > 100 && orphans.length === 0, orphans.join(', ') || `${finishes.size} finishes`);
  const fx = readFileSync(new URL('fx.js', K), 'utf8'); const keys = [...fx.matchAll(/'([^']+)': (?:'(?:spin|shake|jiggle)'|\{ colors:)/g)].map((m) => m[1]).filter((k) => !finishes.has(k) && !knives.has(k));
  check('inspect and kill-effect tables too', keys.length === 0, keys.join(', '));
}

export async function pad() {
  console.log('controls: touch and controller players can plant, and a controller turns at a usable speed');
  const g = readFileSync(new URL('../../kysgo/game.js', import.meta.url), 'utf8'), gp = readFileSync(new URL('../../kysgo/gamepad.js', import.meta.url), 'utf8');
  check('the bomb is in the touch/pad weapon cycle', /const order = \[1, 2, 3, 5\]\.filter\(\(k\) => me\.inv\[k\]\)/.test(g));
  check('holding USE or FIRE plants for clients too (the flag read only the mouse and E)', /const fl = \(me\.cur === 5 && \(mouseBtn\[0\] \|\| kd\('KeyE'\) \|\| E\.input\.touch\.buttons\.has\('use'\) \|\| E\.input\.touch\.buttons\.has\('fire'\)\)/.test(g));
  // the pad adds sens * 1050 * dt look units per frame at full stick (gamepad.js); the game turns S.sens * 0.022 degrees per unit
  const padUnits = +(gp.match(/\* (\d+) \* dt;/) || [])[1], m = g.match(/sens: \(\) => \(S\.touchSens \|\| 1\) \* (\d+) \/ (\d+) \/ Math\.max\(0\.002, S\.sens \* 0\.022\)/);
  const degPerSec = (S) => (m ? (1 * +m[1] / +m[2] / Math.max(0.002, S * 0.022)) : 1) * padUnits * S * 0.022;
  check('full stick turns about 220 degrees a second at any mouse sensitivity (was about 37 at the defaults)', !!m && Math.abs(degPerSec(1.6) - 220) < 1 && Math.abs(degPerSec(0.5) - 220) < 1 && Math.abs(degPerSec(4) - 220) < 1, `${Math.round(degPerSec(1.6))} deg/s; before: ${Math.round(padUnits * 1.6 * 0.022)} deg/s`);
}

export async function names() {
  const K = new URL('../../kysgo/', import.meta.url);
  const S = await import(new URL('skins.js', K)), D = await import(new URL('data.js', K));
  const { readFileSync, readdirSync } = await import('node:fs');
  console.log('names: nothing a player reads is taken from another game or company, and no saved id moved');
  const src = readdirSync(K).filter((f) => /\.(js|html)$/.test(f) && f !== 'controller.js').map((f) => readFileSync(new URL(f, K), 'utf8')).join('\n');
  const shown = src.replace(/\/\/[^\n]*/g, '');   // code and text only: comments are not shown to players
  for (const bad of ['StatTrak', 'STATTRAK', 'Factory New', 'Minimal Wear', 'Field-Tested', 'Well-Worn', 'Battle-Scarred', 'Played CS:GO', 'Arms Race', 'Wingmen', 'Global Elite', 'Roger that', 'Sector clear'])
    check(`"${bad}" is gone from what players read`, !shown.includes(bad));
  const infos = Object.values(S.ITEM_BY_ID).map((d) => S.itemInfo({ def: d.id, float: 0.2, st: true, seed: 1 }));
  const taken = ['Sand Dune', 'Night Ops', 'Blue Steel', 'Tiger Tooth', 'Red Laminate', 'Damascus', 'Hellfire', 'Asii-Not-Mov', 'Wyvern Lore', 'Fire Serpent-ish', 'Dong Doppler', 'Vanilla', 'Fade', 'Doppler', 'Crimson Web',
    'Marble Fade', 'Long A', 'Mid Doors', 'Half-Life Hex', 'Temple Run', 'Rainbow Road Rage', 'Medal of Honor', 'Mountain Dew', 'Cheeto Dust', 'Tamagotchi', 'Dead Tamagotchi', 'Blockbuster', 'Sour Patch', 'Shark Week', 'Neon Genesis',
    'Skibidi Flush', 'Black Sabbath-ish', 'Iron Maiden-ish', 'Golden Arches-ish', 'Toxic Avenger', 'Swamp Thing', 'Jurassic Spark', "Willy's Factory", 'Fanum Tax', 'Mountain Dew Gamer'];
  const still = infos.filter((i) => taken.includes(i.finish)).map((i) => i.id);
  check('every taken finish name shows the game\'s own name instead', still.length === 0, still.slice(0, 5).join(', '));
  const seen = new Map(), dup = [];   // a rename must not land on a name the same weapon already has (the same finish in two cases is the game's own design)
  for (const i of infos) { const raw = S.ITEM_BY_ID[i.id].finish, k = i.kind + '|' + i.weapon + '|' + i.finish; if (seen.has(k) && seen.get(k) !== raw) dup.push(i.id + ' vs ' + seen.get(k)); else seen.set(k, raw); }
  check('no rename lands on a name that weapon already has', dup.length === 0, dup.slice(0, 4).join('; '));
  const ids = Object.keys(S.ITEM_BY_ID);
  check('item ids are untouched (old saves still point at their items)', ids.length === 796 && ids.some((k) => k.endsWith(':Sand Dune')) && ids.some((k) => k.endsWith(':Fade')) && ids.includes('agents:a_t_gamer'));
  const lab = infos.find((i) => i.kind === 'skin').label;
  check('a counted gun reads "Tally <gun> | <finish>"', lab.startsWith('Tally '), lab);
  check('wear ranges are unchanged, so the server prices the same items the same way', JSON.stringify(S.WEARS.map((w) => [w.max, w.mult])) === '[[0.07,1.5],[0.15,1.15],[0.38,1],[0.45,0.85],[1,0.7]]' && S.wearOf(0.2).name === 'Broken In');
  check('mode and level ids are unchanged', ['1v1', '2v2', '3v3', '5v5', 'dm', 'arms', 'retake', 'zombies', 'kz', 'story'].every((k) => D.MODES[k]) && ['easy', 'normal', 'hard', 'expert', 'auto'].every((k) => D.BOT_LEVELS[k]) && D.RANKS.length === 11);
  check('three radio menus of six lines each', ['v', 'x', 'c'].every((k) => D.RADIO[k].length === 6 && D.RADIO[k].every((t) => typeof t === 'string' && t.length > 2)));
}

export async function phone() {
  console.log('phone layout: panels stay on screen, two-column pages stack, the case reel stops on the won item');
  const reelTarget = new Function(grab('export function reelTarget', '\nexport const num').replace('export function reelTarget', 'return function reelTarget'))();
  const cellAt = (w, gap) => [{ offsetLeft: 0, offsetWidth: w }, { offsetLeft: w + gap, offsetWidth: w }];
  for (const [name, w, reelW] of [['desktop', 130, 720], ['phone', 108, 340]]) {
    const [c0, c1] = cellAt(w, 8), WIN = 40; let ok = true, lo = 1e9, hi = -1e9;
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) { const { cell, target } = reelTarget(WIN, reelW, c0, c1, r); const marker = target + reelW / 2, left = WIN * cell, off = marker - left; lo = Math.min(lo, off); hi = Math.max(hi, off); if (off < 10 || off > w - 10) ok = false; }
    check(`${name}: the marker always lands inside the won cell`, ok, `${lo.toFixed(0)}..${hi.toFixed(0)} px into a ${w} px cell`);
  }
  { const [c0, c1] = cellAt(108, 8), reelW = 340, WIN = 40, marker = WIN * 138 - reelW / 2 + 65 + reelW / 2, wonLeft = WIN * 116;
    check('the old fixed step missed the won cell on a phone (it now reads the size from the page)', marker - wonLeft > 108, `${(marker - wonLeft).toFixed(0)} px past the cell's left edge`); }
  check('desktop numbers are unchanged', JSON.stringify(reelTarget(40, 720, ...cellAt(130, 8), 0.5)) === JSON.stringify({ cell: 138, target: 40 * 138 - 360 + 65 }));
  check('in-match panels drop the centring shift on phones', /\.cs-panel\{transform:none!important;left:8px!important;right:8px!important/.test(src));
  check('Play, Friends, Guns and the case view stack into one column at 760 px and below', (src.match(/class="cs-cols"/g) || []).length === 4 && /\.cs-story,\.cs-cols\{grid-template-columns:1fr!important\}/.test(src));
}
