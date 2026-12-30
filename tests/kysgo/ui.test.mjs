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
