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
  check('TV type: floors are a share of the screen height (same size on the glass at 1920x1080 or 960x540 CSS pixels)', /--kc-s:max\(calc\(13px\*var\(--kc-f,1\)\),calc\(1\.75vh\*var\(--kc-f,1\)\)\)/.test(tvCss) && /--kc-l:max\(calc\(15px\*var\(--kc-f,1\)\),calc\(2\.05vh/.test(tvCss));
  check('TV type: the top bar\'s labels get the floor over the PC rule that shrinks them (both !important)', /body\.kc-tv \.cs-topnav \.cs-nav button\{font-size:var\(--kc-nav\)!important/.test(tvCss));
  const ui = read('ui.js'), inl = [...new Set([...ui.matchAll(/style="[^"]*?(font-size:(?:9|10|11|12)px|font:\d{3} (?:10|11|12)px|font:(?:11|12)px)/g)].map((m) => m[1]))];
  check('TV type: every inline small size written in ui.js has a floor', inl.every((f) => tvCss.includes(`[style*="${f}"]`)), inl.filter((f) => !tvCss.includes(`[style*="${f}"]`)).join(' '));

  console.log('ui pass: the HUD reads over snow and night, points at the shooter, says when you are low');
  const g = read('game.js'), css = ui.slice(ui.indexOf('/* HUD readability'), ui.indexOf('`;', ui.indexOf('/* HUD readability')));
  const body = ui.slice(ui.indexOf('  hurt(angle, bearing'), ui.indexOf('  flashAmt('));
  const Arcs = new Function('return class { ' + body + ' }')();
  const h = new Arcs(); h.hurtEl = { style: {} }; h.q = () => null; h.arcs = [0, 1, 2, 3].map(() => ({ el: { style: {} }, t: 0, b: 0, rel: 0, k: 0, track: false, sh: '' }));
  const yaw0 = 0.3, bearing = 2.0; h.hurt(yaw0 - bearing, bearing, yaw0, 30); const a = h.arcs.find((x) => x.t > 0), r0 = parseFloat(a.el.style.transform.slice(7));
  h.dmgTick(yaw0 + 1, 0.1); const r1 = parseFloat(a.el.style.transform.slice(7));
  check('damage arc: points at the shooter when hit and keeps pointing there as you turn (rotation = view yaw - shooter bearing)', Math.abs(r0 - (yaw0 - bearing)) < 1e-3 && Math.abs(r1 - (yaw0 + 1 - bearing)) < 1e-3);
  for (let i = 0; i < 5; i++) h.hurt(0.1 * i, null, 0, 10);
  h.dmgTick(0, 1.5); const gone = h.arcs.every((x) => x.el.style.opacity === '0');
  check('damage arc: four arcs reused (a fifth hit takes the oldest), each gone after 1.4 s; a hit with no position still shows', h.arcs.length === 4 && gone);
  check('the match passes the shooter\'s bearing and turns the arcs every frame', /hud\.hurt\(ang != null \? -ang : null, m\.from \? Math\.atan2\(-\(m\.from\[0\] - me\.x\), -\(m\.from\[1\] - me\.z\)\) : null, me\.yaw, m\.dmg \| 0\)/.test(g) && /hud\.dmgTick\(me\.yaw, dt\);/.test(g));
  // contrast of white type on the plate over pure white (the snow map), WCAG formula
  const lin = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), over = (a2, c2) => (1 - a2) * 1 + a2 * c2, Lp = (a2) => lin(over(a2, 0.024)), cr = (a2) => 1.05 / (Lp(a2) + 0.05);
  const pa = +((css.match(/\.cs-hud \.stat,\.cs-hud \.ammo\{background:linear-gradient\(90deg,rgba\(6,8,11,(\.\d+)\),rgba\(6,8,11,(\.\d+)\)/) || [])[2] || 0);
  check('HUD plates: white numbers over pure white snow reach 4.5:1 even at the plate\'s light end (the old 35% plate gave 2.4:1)', pa >= 0.54 && cr(pa) >= 4.5 && cr(0.35) < 3, `light end ${pa}: ${cr(pa).toFixed(2)}:1, old ${cr(0.35).toFixed(2)}:1`);
  check('low health turns the plate red and beating, an empty magazine turns the count red; both still when motion is reduced', /\.cs-hud \.stat\.low\{color:#fff;background:linear-gradient/.test(css) && /\.cs-hud \.ammo\.empty\{color:#ff5a4a;animation:csLow/.test(css) && /prefers-reduced-motion:reduce\)\{\.cs-hud \.stat\.low,\.cs-hud \.ammo\.empty\{animation:none\}/.test(css) && /hp <= 20 && hp > 0 \? 'stat low' : 'stat'/.test(ui) && /frac <= 0 \? 'ammo empty' : 'ammo low'/.test(ui));
  check('minimal HUD: a saved setting (default Full) with its row in Settings; the HUD reads it when built', /hudMin: 0, hitFx: 2 \}/.test(g) && /<select data-k="hudMin"><option value="0">Full<\/option><option value="1">Minimal<\/option>/.test(ui) && /this\.setMin\(settings && settings\.hudMin\)/.test(ui) && /\.cs-hud\.min \.money:not\(\.buy\)\{display:none\}/.test(css));
  check('in-match words name the pad\'s buttons when a pad is in use (buy, plant, defuse, pick up, reload, next player)', /pk \? 'D-pad ↑' : mob \? 'tap BUY' : 'press B'/.test(g) && /Hold \$\{useK\} to defuse/.test(g) && /\$\{useK\}: pick up/.test(g) && /\$\{pk \? 'X' : mob \? 'Tap RELOAD' : 'R'\}: reload/.test(g) && /pad\.active \? 'RT' : mob \? 'tap' : 'click'\} for next/.test(g));
  check('Gore and Hit effects keep their keys and choices, now under Comfort & content', /<div class="cs-h">Comfort & content<\/div><div class="cs-grid">\s*<label class="cs-card"><div class="cs-small cs-mut">Gore<\/div><select data-k="gore">/.test(ui) && (ui.match(/data-k="gore"/g) || []).length === 1 && (ui.match(/data-k="hitFx"/g) || []).length === 1);

  console.log('ui pass: the loading card counts what the match waits for');
  const L = await import(new URL('../../kysgo/loading.js', import.meta.url));
  check('loading: files are named by what they are (surfaces, sky, people, soldiers, models, light)', L.groupOf('tx_brick_512.jpg') === 'Surfaces' && L.groupOf('sky_dusk_1024.jpg') === 'Sky' && L.groupOf('models/people/man_tee.s1.webp') === 'People' && L.groupOf('soldier_t_1024.jpg') === 'Soldiers' && L.groupOf('models/crate.glb') === 'Models' && L.groupOf('env_day.rgbe') === 'Light' && L.groupOf('x.png') === 'Pictures');
  check('loading: the build is the first quarter of the bar, the counted downloads the rest', L.fillOf(false, 5, 10) === 0 && L.fillOf(true, 0, 0) === 1 && Math.abs(L.fillOf(true, 1, 4) - 0.4375) < 1e-9 && L.fillOf(true, 9, 4) === 1);
  const ends = [], mgr = { itemStart(u) { ends.push('s' + u); }, itemEnd(u) { ends.push('e' + u); } }, o0 = mgr.itemStart, o1 = mgr.itemEnd;
  const card = L.loadingCard({ THREE: { DefaultLoadingManager: mgr }, title: 'KYS:GO', map: 'Outpost', mode: 'Deathmatch', max: 8 });
  for (const f of ['tx_a.jpg', 'tx_b.jpg', 'sky_c.jpg']) mgr.itemStart(f);
  let res; const pr = new Promise((r) => { res = r; }); card.track('People', pr); mgr.itemEnd('tx_a.jpg'); mgr.itemEnd('tx_b.jpg'); card.built();
  const mid = card.state, still = card.open; mgr.itemEnd('sky_c.jpg'); res(true); await pr; await null;
  check('loading: counts three.js\'s pictures and tracked downloads by group, still calls three\'s own bookkeeping', mid.total === 4 && mid.done === 2 && still && Math.abs(mid.fill - (0.25 + 0.75 * 0.5)) < 1e-9 && mid.groups.join() === 'Surfaces,Sky,People' && ends.length === 6);
  check('loading: the card goes by itself once everything counted is in, and gives three.js its functions back', !card.open && mgr.itemStart === o0 && mgr.itemEnd === o1);
  check('loading: Play puts the card up and draws a frame before the map is built; story and the smoke test skip it', /play: \(o\) => \{ menu\.hide\(\); playWithCard\(o\); \}/.test(g) && /requestAnimationFrame\(\(\) => setTimeout\(\(\) => \{ try \{ runMatch\(\{ \.\.\.o, lc \}\);/.test(g) && /o && !o\.story && !o\.smoke \? loadingCard/.test(g));
  check('loading: the match counts people, soldiers, arms and the reflection light, marks the build done, and closes the card on leaving', /lc\.track\('People', loadPerson\(n, lv\)\)/.test(g) && /lc\.track\('Soldiers', c\)/.test(g) && /lc\.track\('Arms', a\)/.test(g) && /lc\.track\('Light', got\)/.test(g) && /if \(lc && lc\.open\) lc\.built\(\);/.test(g) && /function quit\(next\) \{\n      if \(lc\) lc\.close\(\);/.test(g));
  const lsrc = read('loading.js');
  check('loading: never up more than 30 s, never more than 8 s after the build, any key, click or pad button waves it away', /setTimeout\(close, 30000\)/.test(lsrc) && /max = 8/.test(lsrc) && /addEventListener\('keydown', skip, true\); addEventListener\('pointerdown', skip, true\)/.test(lsrc) && /lc\.padSkip\(\)/.test(g));

  console.log('ui pass: menus answer a press, fade in without moving, and Settings has section buttons');
  const mcss = ui.slice(ui.indexOf('/* Menu states'), ui.indexOf('`;', ui.indexOf('/* Menu states')));
  check('menus: tiles, maps, cases, cards, tabs and GO all show a pressed state', /\.cs-tile:active,\.cs-map:active,\.cs-case:active,\.cs-card\.click:active\{transform:scale\(\.985\)/.test(mcss) && /\.cs-nav button:active,\.cs-tabs button:active,\.cs-seg button:active\{/.test(mcss) && /\.cs-go:active:not\(:disabled\)/.test(mcss));
  check('menus: a new tab fades in by opacity only (no transform that would carry fixed buttons), only on a tab change, from the top; none when motion is reduced', /@keyframes csIn\{from\{opacity:0\}\}/.test(mcss) && !/csIn\{[^}]*transform/.test(mcss) && /if \(this\.shownTab !== this\.tab\) \{ this\.shownTab = this\.tab;[^\n]*B\.scrollTop = 0; \}/.test(ui) && /prefers-reduced-motion:reduce\)\{\.cs-page\.cs-in>\*\{animation:none\}/.test(mcss));
  check('settings: a row of section buttons stays at the top; each scrolls its section into view below the row', /j\.className = 'cs-jump'/.test(ui) && /h\.scrollIntoView\(\{ block: 'start'/.test(ui) && /\.cs-jump\{position:sticky/.test(mcss) && /\.cs-page \.cs-h\{scroll-margin-top:72px\}/.test(mcss));
  check('TV top bar: between 1181 and 1500 CSS px the tab labels lose their letter spacing so thirteen tabs still fit (measured with canvas text widths: 1219 of 1280 px)', /@media \(max-width:1500px\)\{body\.kc-tv \.cs-topnav \.cs-nav button\{letter-spacing:0!important/.test(tvCss));
}
