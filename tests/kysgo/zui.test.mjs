import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
// UI pass: controller reach, TV type, HUD, menus, loading. Pure helpers run; the stylesheet and wiring are read as text
// (no browser here: nothing in this file measures a real page).
const read = (f) => readFileSync(new URL('../../kysgo/' + f, import.meta.url), 'utf8');

export default async function () {
  const P = await import(new URL('../../kysgo/gamepad.js', import.meta.url));
  const src = read('gamepad.js'), tvCss = src.slice(src.indexOf('const TV_CSS'), src.indexOf('let tvCss'));
  console.log('ui pass: a controller reaches and works everything, type reads from a couch');
  const t = { buttons: new Set(), tapped: new Set() }, H = { 7: 'fire', 5: 'use', 0: 'jump' }, b = [], prev = [];
  b[7] = true; P.holdInto(H, b, prev, t); const tap1 = t.tapped.has('fire') && t.buttons.has('fire');
  t.tapped.clear(); const prev2 = b.slice(); P.holdInto(H, b, prev2, t); const noRe = !t.tapped.has('fire') && t.buttons.has('fire');
  const b3 = []; P.holdInto(H, b3, prev2, t); const up = !t.buttons.has('fire');
  check('pad: pressing a held button is also a tap (semi-auto guns, grenades, pick-ups and spectating work), once per press', tap1 && noRe && up);
  check('pad: the match reads held buttons through that one function', /holdInto\(L\.hold, b, prev, t\);/.test(src) && !/if \(b\[i\]\) t\.buttons\.add\(n\); else if \(prev\[i\]\)/.test(src));
  const el = (tag, type, inPanel) => ({ tagName: tag, type, closest: (s) => (inPanel && /cs-panel/.test(s) ? {} : null) });
  check('the prompt bar names what A does: a list steps, a slider moves, a text box types, a window closes with B', P.promptKey(el('SELECT')) === 'list' && P.promptKey(el('INPUT', 'range')) === 'slider' && P.promptKey(el('INPUT', 'text')) === 'text' && P.promptKey(el('BUTTON', '', true)) === 'window' && P.promptKey(el('BUTTON')) === 'page' && P.promptKey(null) === 'page'
    && Object.values(P.PROMPTS).every((r) => r.some(([k]) => k === 'B' || k === 'A')));
  const gcs = globalThis.getComputedStyle; globalThis.getComputedStyle = (e) => ({ overflowY: e.oy || 'visible' });
  const page = { scrollHeight: 3000, clientHeight: 900, oy: 'auto', parentElement: null }, grid = { scrollHeight: 400, clientHeight: 400, oy: 'visible', parentElement: page }, tile = { parentElement: grid };
  const stuck = { scrollHeight: 3000, clientHeight: 900, oy: 'hidden', parentElement: null }, t2 = { parentElement: stuck };
  const fakeDoc = { querySelector: (s) => (s === '.cs-page' ? 'PAGE' : null), scrollingElement: 'DOC' };
  check('the right stick scrolls the box that scrolls round the focus (a menu page, not the document)', P.scroller(tile, fakeDoc) === page && P.scroller(t2, fakeDoc) === 'PAGE' && P.scroller(null, { querySelector: () => null, scrollingElement: 'DOC' }) === 'DOC');
  globalThis.getComputedStyle = gcs;
  check('the scroll and the prompt bar are wired into the menu half of the pad loop', /const sc = scroller\(focusEl\)/.test(src) && /showBar\(osk \|\| cur \? '' : promptKey\(focusEl\)\)/.test(src) && /if \(focusEl\) setFocus\(null\); showBar\(''\);/.test(src));
  check('the focus ring is drawn inside boxes in strips that clip (top bar tabs, tabs, buy rows) and lifts tiles as hover does', /\.cs-nav button\.kc-pad-focus[^{]*\{outline-offset:-4px!important/.test(src) && /\.cs-tile\.kc-pad-focus[^{]*\{transform:translateY\(-3px\)/.test(src) && /body\.kc-tv \.kc-pad-focus\{outline-width:4px/.test(src));
  check('TV type: floors are a share of the screen height (same size on the glass at 1920x1080 or 960x540 CSS pixels)', /--kc-s:max\(calc\(13px\*var\(--kc-f,1\)\),calc\(1\.6vh\*var\(--kc-f,1\)\)\)/.test(tvCss) && /--kc-l:max\(calc\(15px\*var\(--kc-f,1\)\),calc\(1\.9vh/.test(tvCss));
  check('TV type: the top bar\'s labels get the floor over the PC rule that shrinks them (both !important)', /body\.kc-tv \.cs-topnav \.cs-nav button\{font-size:var\(--kc-s\)!important/.test(tvCss));
  const ui = read('ui.js'), inl = [...new Set([...ui.matchAll(/style="[^"]*?(font-size:(?:9|10|11|12)px|font:\d{3} (?:10|11|12)px|font:(?:11|12)px)/g)].map((m) => m[1]))];
  check('TV type: every inline small size written in ui.js has a floor', inl.every((f) => tvCss.includes(`[style*="${f}"]`)), inl.filter((f) => !tvCss.includes(`[style*="${f}"]`)).join(' '));
}
