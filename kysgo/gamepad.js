// Controllers: Xbox / PlayStation / Switch pads and console browsers (Xbox Edge, PlayStation, Steam Deck, smart TVs).
// In a match the pad writes into the same touch input the phone controls use (move stick, look, held buttons, taps),
// so every action the game knows works from a controller without special cases. Out of a match (menus, inventory,
// modals) the left stick / d-pad moves a focus ring between buttons and tiles, A clicks, B goes back.
// Layout (standard mapping):
//   left stick move · right stick look (curved, deadzone) · RT fire · LT aim (hold) · A jump · B crouch (hold)
//   X reload · Y swap weapon · LB grenade · RB use / plant / defuse (hold) · L3 sprint · R3 inspect
//   d-pad up buy · d-pad down prone · d-pad left / right lean · View/Back scoreboard (hold) · Start/Menu pause
//   View/Back tapped: the quick menu (chat, radio, emotes, drop, spray: everything that only has a key on a keyboard)
// Settings > Controller: inner and outer deadzone, look speed across and up/down, the response curve, how far each
// trigger is pulled before it counts, vibration (only where the pad has an actuator).
const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
const HOLD = { [B.RT]: 'fire', [B.A]: 'jump', [B.B]: 'crouch', [B.RB]: 'use', [B.L3]: 'sprint', [B.BACK]: 'score' };
const TAP = { [B.X]: 'reload', [B.Y]: 'swap', [B.LB]: 'nade', [B.R3]: 'inspect', [B.UP]: 'buy', [B.DOWN]: 'prone', [B.LEFT]: 'leanL', [B.RIGHT]: 'leanR', [B.START]: 'menu' };
// button layouts (Settings → Controller): each one moves a few actions; 'southpaw' also swaps the sticks
const swapIn = (m, a, b) => { const o = { ...m }; const va = o[a], vb = o[b]; delete o[a]; delete o[b]; if (vb) o[a] = vb; if (va) o[b] = va; return o; };
export const PAD_LAYOUTS = {
  default: { name: 'Default', hold: HOLD, tap: TAP, help: 'A jump · B crouch · X reload · Y swap · LB grenade · RB use · L3 sprint · R3 inspect' },
  bumper: { name: 'Bumper jumper', hold: { ...swapIn(HOLD, B.A, B.LB), [B.LB]: 'jump' }, tap: { ...swapIn(TAP, B.LB, B.A), [B.A]: 'nade' }, help: 'LB jump (thumbs stay on the sticks) · A grenade' },
  tactical: { name: 'Tactical', hold: { ...swapIn(HOLD, B.B, B.R3), [B.R3]: 'crouch' }, tap: { ...swapIn(TAP, B.R3, B.B), [B.B]: 'inspect' }, help: 'R3 crouch (crouch-shoot without letting go of the right stick) · B inspect' },
  southpaw: { name: 'Southpaw', hold: HOLD, tap: TAP, swap: true, help: 'Left stick looks, right stick moves' },
};
// radial deadzone: nothing inside `dead`, full push from 1 - outer (a worn stick that no longer reaches its edge still
// gives full speed), rescaled in between so the first movement past the deadzone starts from zero
export function stick(x, y, dead = 0.16, outer = 0) {
  const m = Math.hypot(x, y); if (!(m > dead)) return [0, 0];
  const k = Math.min(1, (m - dead) / Math.max(0.05, 1 - outer - dead)) / m; return [x * k, y * k];
}
// look response: the push's length is raised to expo (1 = linear, more = finer aim near the centre and the same top
// speed), its direction kept, so a diagonal turns as fast as a straight push (per axis it was a quarter slower)
export function lookCurve(x, y, expo = 1.7) {
  const m = Math.hypot(x, y); if (!(m > 0)) return [0, 0];
  const k = Math.pow(Math.min(1, m), Math.max(0.5, expo)) / m; return [x * k, y * k];
}
// a trigger counts once pulled past th, and stays on until it falls a little under it (no flutter at the edge)
export const trigger = (value, was, th = 0.15) => (was ? value > Math.max(0.02, th - 0.06) : value > th);
// vibration: [milliseconds, strong (low) motor, weak (high) motor] at full strength; amount scales a hit or a blast
export const RUMBLE = { fire: [36, 0, 0.32], hit: [140, 0.7, 0.4], blast: [320, 1, 0.8] };
export function rumbleOf(kind, amount = 1, strength = 1) {
  const r = RUMBLE[kind]; if (!r || !(strength > 0)) return null;
  const a = Math.max(0.3, Math.min(1, +amount || 0)) * Math.min(1, strength);
  return { duration: r[0], strongMagnitude: Math.min(1, r[1] * a), weakMagnitude: Math.min(1, r[2] * (kind === 'fire' ? Math.min(1, strength) : a)) };
}
// what each button does in a layout, in the order Settings lists them (triggers and bumpers first)
const ACT = { fire: 'Fire', jump: 'Jump', crouch: 'Crouch (hold)', use: 'Use / plant / defuse (hold)', sprint: 'Sprint', score: 'Scoreboard (hold) · tap: quick menu (chat, radio, emotes, drop)', reload: 'Reload', swap: 'Swap weapon', nade: 'Grenade', inspect: 'Inspect', buy: 'Buy menu (story: ability)', prone: 'Prone', leanL: 'Lean left', leanR: 'Lean right', menu: 'Pause' };
const BTN_ROWS = [[6, 'LT'], [7, 'RT'], [4, 'LB'], [5, 'RB'], [0, 'A'], [1, 'B'], [2, 'X'], [3, 'Y'], [10, 'L3 (click left stick)'], [11, 'R3 (click right stick)'], [12, 'D-pad up'], [13, 'D-pad down'], [14, 'D-pad left'], [15, 'D-pad right'], [8, 'View / Back'], [9, 'Menu / Start']];
export function padMap(id) {
  const L = PAD_LAYOUTS[id] || PAD_LAYOUTS.default, out = [[L.swap ? 'Right stick' : 'Left stick', 'Move'], [L.swap ? 'Left stick' : 'Right stick', 'Look']];
  for (const [i, n] of BTN_ROWS) out.push([n, i === 6 ? 'Aim (hold)' : ACT[L.hold[i] || L.tap[i]] || '-']);
  return out;
}
export const isConsole = () => /Xbox|PlayStation|Nintendo|SMART-TV|SmartTV|Tizen|Web0S|webOS|CrKey|AFT[A-Z]|Valve Steam/i.test(navigator.userAgent || '');

// ---- TV layout: a safe margin and couch-distance text (consoles and TV browsers by default, anyone by setting) -------
// safe margin: some TVs crop the picture's edges, so menus and the HUD are kept inside a margin on every side (the
// page's body is scaled about its centre, as before, but by a margin the player can set: it was a fixed 5%). The 3D
// picture and the full-screen overlays (scope, sights, flash, hurt) are scaled back out to cover every pixel: a cropped
// edge of the world costs nothing, and the scope stays the size it is on a desk.
// text: the smallest type in the menus and HUD (9-13 px, fine at a desk) gets a floor, times the player's size.
// Nothing here uses a zoom: the menus size their scrolling boxes from the screen's height, and a zoom would push them off it.
export function tvLayout(safe = 0) { const m = Math.max(0, Math.min(0.1, +safe || 0)), k = 1 - 2 * m; return { m, k, inv: 1 / k }; }
// saved settings -> what applies: tvSafe is a percentage (-1: 3% on a console, else none); tvText -1 auto (large on a
// console, the page's own sizes elsewhere), 0 off, or the size factor
export const TV_TEXT = [1, 1.15, 1.3];
export function tvPrefs(S, con = isConsole()) {
  const o = S || {}, sv = typeof o.tvSafe === 'number' ? o.tvSafe : NaN, tv = typeof o.tvText === 'number' ? o.tvText : NaN;
  return { safe: sv >= 0 && sv <= 10 ? sv / 100 : con ? 0.03 : 0, text: tv === 0 ? 0 : TV_TEXT.includes(tv) ? tv : con ? 1.15 : 0 };
}
// Each floor is the larger of a desk size and a share of the screen's height (vh), times the player's text size: a TV
// browser may report 1920x1080 or 960x540 CSS pixels for the same screen, and vh keeps the type the same size on the
// glass either way. At 1080 lines with Auto (x1.15): small print 1.75vh = 21.7 px, body 1.9vh = 23.6 px, labels 2.05vh =
// 25.5 px, titles 2.35vh = 29 px; the top bar's one-word tabs 1.6vh = 19.9 px so that thirteen of them fit across. On a 55"
// screen at 3 m one CSS pixel at 1080 lines is about 0.73 arcminutes, so 23.6 px type has capitals about 12 arcminutes
// tall (the old 13-16 px floors: 7-8). TV guidance asks for about 24 px at 1080 for body text; Largest (x1.3) gets 26.7 px.
// Rules elsewhere that are !important (the PC top bar shrinks its labels with the window) are matched with !important here,
// and inline small print (font-size:9-12px written on an element) gets the same floor through an attribute match.
const TV_CSS = `html.kc-tvsafe{background:#000}html.kc-tvsafe body{width:100vw;height:100vh;transform:scale(var(--kc-k,1));transform-origin:50% 50%;overflow:hidden}
html.kc-tvsafe body>.kc-full,html.kc-tvsafe body>.cs-scope,html.kc-tvsafe body>.cs-ads,html.kc-tvsafe body>.cs-flash,html.kc-tvsafe body>.cs-hurt{transform:scale(var(--kc-inv,1));transform-origin:50% 50%}
html.kc-tvsafe .cs-menu{box-shadow:0 0 0 100vmax #0b0e13}html.kc-tvsafe .cs-modal{box-shadow:0 0 0 100vmax rgba(0,0,0,.7)}html.kc-tvsafe .sc-card{box-shadow:0 0 0 100vmax #05070b}
body.kc-tv{--kc-nav:max(calc(13px*var(--kc-f,1)),calc(1.6vh*var(--kc-f,1)));--kc-s:max(calc(13px*var(--kc-f,1)),calc(1.75vh*var(--kc-f,1)));--kc-m:max(calc(14px*var(--kc-f,1)),calc(1.9vh*var(--kc-f,1)));--kc-l:max(calc(15px*var(--kc-f,1)),calc(2.05vh*var(--kc-f,1)));--kc-xl:max(calc(17px*var(--kc-f,1)),calc(2.35vh*var(--kc-f,1)))}
body.kc-tv .cs-btn{min-height:max(44px,4.4vh);padding:10px 18px;font-size:var(--kc-l,calc(15px*var(--kc-f,1)))}body.kc-tv .cs-tile{transform-origin:center}
body.kc-tv .cs-small{font-size:var(--kc-m,calc(14px*var(--kc-f,1)))}body.kc-tv .cs-h{font-size:var(--kc-l)}body.kc-tv .cs-sec,body.kc-tv .cs-tabs button,body.kc-tv .cs-seg button,body.kc-tv .cs-panel2 h3{font-size:var(--kc-m)}
body.kc-tv .cs-nav button,body.kc-tv .cs-menu .cs-nav button span,body.kc-tv .cs-topnav .cs-nav button{font-size:var(--kc-nav)!important;letter-spacing:.04em!important}body.kc-tv .cs-tag,body.kc-tv .cs-tile .st,body.kc-tv .cs-tile .eq{font-size:var(--kc-s)}
@media (max-width:1500px){body.kc-tv .cs-topnav .cs-nav button{letter-spacing:0!important;padding:0 4px!important}}body.kc-tv .cs-topnav .cs-rank{display:none}body.kc-tv .cs-topnav{height:max(60px,6.6vh)}body.kc-tv .cs-page{top:max(60px,6.6vh)}
body.kc-tv .cs-tile .w,body.kc-tv .cs-item .w,body.kc-tv .cs-map .nm small{font-size:var(--kc-s)}body.kc-tv .cs-tile .n,body.kc-tv .cs-item .n,body.kc-tv .cs-map .nm,body.kc-tv .cs-case b{font-size:var(--kc-l)}body.kc-tv .cs-tile .pr,body.kc-tv .cs-chip,body.kc-tv .cs-coinbox,body.kc-tv .cs-case span{font-size:var(--kc-m)}
body.kc-tv .cs-tiles{grid-template-columns:repeat(auto-fill,minmax(max(176px,13vw),1fr))}body.kc-tv .cs-grid{grid-template-columns:repeat(auto-fill,minmax(min(max(170px,12.5vw),100%),1fr))}body.kc-tv .cs-maps{grid-template-columns:repeat(auto-fill,minmax(max(220px,15vw),1fr))}
body.kc-tv .cs input,body.kc-tv .cs select{font-size:var(--kc-m,calc(16px*var(--kc-f,1)));min-height:max(40px,4.2vh)}
body.kc-tv .cs [style*="font-size:9px"],body.kc-tv .cs [style*="font-size:10px"],body.kc-tv .cs [style*="font-size:11px"],body.kc-tv .cs [style*="font-size:12px"],body.kc-tv .cs [style*="font:700 11px"],body.kc-tv .cs [style*="font:600 11px"],body.kc-tv .cs [style*="font:800 10px"],body.kc-tv .cs [style*="font:800 11px"],body.kc-tv .cs [style*="font:700 12px"],body.kc-tv .cs [style*="font:11px"],body.kc-tv .cs [style*="font:12px"]{font-size:var(--kc-s)!important}
body.kc-tv .cs-hud{font-size:var(--kc-l,calc(18px*var(--kc-f,1)))}body.kc-tv .cs-hud .hint,body.kc-tv .cs-hud .loc,body.kc-tv .cs-hud .money,body.kc-tv .cs-hud .kf,body.kc-tv .cs-hud .kf .wpn,body.kc-tv .cs-hud .banner small,body.kc-tv .cs-hud .slot,body.kc-tv .cs-hud .prog,body.kc-tv .cs-hud .chat,body.kc-tv .cs-hud .spec{font-size:var(--kc-m,calc(16px*var(--kc-f,1)))}body.kc-tv .cs-hud .banner{font-size:var(--kc-xl)}
body.kc-tv .cs-hud .stat{font-size:max(28px,3.1vh)}body.kc-tv .cs-hud .ammo{font-size:max(32px,3.5vh)}body.kc-tv .cs-hud .ammo small{font-size:var(--kc-l)}body.kc-tv .cs-hud .timer,body.kc-tv .cs-hud .scoreb{font-size:max(22px,2.4vh)}body.kc-tv .cs-hud canvas.radar{width:max(190px,19vh);height:max(190px,19vh)}
body.kc-tv .cs-buy .it,body.kc-tv .cs-buy .cat h4,body.kc-tv .cs-sb table,body.kc-tv .cs-radio,body.kc-tv .cs-chatin{font-size:var(--kc-m,calc(16px*var(--kc-f,1)))}body.kc-tv .sc-talk,body.kc-tv .sc-bark,body.kc-tv .sc-skip,body.kc-tv .sc-line{font-size:var(--kc-l,calc(18px*var(--kc-f,1)))}
body.kc-tv .sc-obj b,body.kc-tv .sc-m,body.kc-tv .sc-watch{font-size:var(--kc-s)}body.kc-tv .sc-obj span{font-size:var(--kc-l)}body.kc-tv .sc-title{font-size:max(30px,3.6vh)}body.kc-tv .kc-perf{font-size:calc(17px*var(--kc-f,1))!important}`;
let tvCss = null;
export function applyTv(S) {
  try {
    const p = tvPrefs(S), L = tvLayout(p.safe), de = document.documentElement;
    if (!tvCss) { tvCss = document.createElement('style'); tvCss.textContent = TV_CSS; document.head.appendChild(tvCss); }
    de.classList.toggle('kc-tvsafe', p.safe > 0); document.body.classList.toggle('kc-tv', p.text > 0);
    de.style.setProperty('--kc-k', String(L.k)); de.style.setProperty('--kc-inv', String(L.inv)); de.style.setProperty('--kc-f', String(p.text || 1));
    return p;
  } catch (e) { return null; }   // no page (the checks) or a browser without custom properties: the layout stays as it loads
}

// held buttons: down while held, and the press itself counts as a tap too, exactly as the touch buttons do (mobile.js).
// Without the tap a pad could not fire a pistol, a sniper or a shotgun that is not automatic, throw a grenade, pick a gun
// up or step to the next player while dead: the game reads those from the tap, and only touch made one.
export function holdInto(hold, b, prev, t) {
  for (const [i, n] of Object.entries(hold)) { if (b[i]) { if (!prev[i]) t.tapped.add(n); t.buttons.add(n); } else if (prev[i]) t.buttons.delete(n); }
}
// what the buttons do where the focus is, for the prompt bar (menus and in-match windows only)
export const PROMPTS = {
  page: [['A', 'Select'], ['B', 'Back'], ['LB', ''], ['RB', 'Tabs'], ['R', 'Scroll']],
  window: [['A', 'Select'], ['B', 'Close'], ['R', 'Scroll']],
  list: [['A', 'Next choice'], ['X', 'Previous'], ['B', 'Back']],
  slider: [['◀▶', 'Change'], ['B', 'Back']],
  text: [['A', 'Type'], ['B', 'Back']],
};
export function promptKey(el) {
  if (el && el.tagName === 'SELECT') return 'list';
  if (el && el.tagName === 'INPUT' && el.type === 'range') return 'slider';
  if (el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|email|password|number|tel|url|)$/.test(el.type || '')))) return 'text';
  try { if (el && el.closest && el.closest('.cs-modal,.cs-panel')) return 'window'; } catch (e) { /* detached */ }
  return 'page';
}
// the box that scrolls round an element: its nearest ancestor that can scroll up and down, else the window on top, the
// open in-match window, the menu page, the document
export function scroller(el, doc = typeof document !== 'undefined' ? document : null) {
  for (let e = el && el.parentElement; e; e = e.parentElement) {
    if (e.scrollHeight > e.clientHeight + 2) { let oy = ''; try { oy = getComputedStyle(e).overflowY; } catch (x) { /* no styles */ } if (oy === 'auto' || oy === 'scroll') return e; }
  }
  if (!doc) return null;
  return doc.querySelector('.cs-modal .cs-card') || doc.querySelector('.cs-panel') || doc.querySelector('.cs-page') || doc.scrollingElement || null;
}

let inst = null;
// one controller for the whole page: calling again (menu -> match -> menu) just swaps what it drives
export function gamepadControls(input, opt = {}) {
  if (inst) { inst.setOpt(opt); return inst; }
  const t = input.touch;
  if (!t.tapped) t.tapped = new Set();
  try { if ('gamepadInputEmulation' in navigator) navigator.gamepadInputEmulation = 'gamepad'; } catch (e) { /* Xbox Edge only: stop the pad driving a mouse cursor */ }
  let prev = [], active = false, focusEl = null, navT = 0, lastUse = 0, raf = 0, aimHeld = false, fireOn = false, backAt = 0, refocusT = 0, buzzUntil = 0, buzzK = 0, fireBuzz = 0;
  const lastPos = { x: 0, y: 0 };
  let cur = null;   // the map editor's controller cursor
  const ptr = (type) => { try { cur.el.dispatchEvent(new PointerEvent(type, { clientX: cur.x, clientY: cur.y, pointerId: 7, bubbles: true, cancelable: true, buttons: type === 'pointerup' ? 0 : 1 })); } catch (e) { /* old browser */ } };
  const css = document.createElement('style');
  // the ring: thick enough to find from a couch, never clipped (a box that fills a strip which hides its overflow, as the
  // top bar's tabs do, gets it drawn inside its own edge), and it does what hovering does (tiles lift, rows light up),
  // since a pad never hovers. The prompt bar at the foot says what each button does here (only while a pad is in use).
  css.textContent = `.kc-pad-focus{outline:3px solid #f2a33a!important;outline-offset:3px;box-shadow:0 0 0 6px #f2a33a33!important;border-radius:8px}
  body.kc-tv .kc-pad-focus{outline-width:4px!important;outline-offset:4px;box-shadow:0 0 0 9px #f2a33a40,0 0 26px 4px #f2a33a55!important}
  .cs-nav button.kc-pad-focus,.cs-tabs button.kc-pad-focus,.cs-seg button.kc-pad-focus,.cs-buy .it.kc-pad-focus,.cs-panel .kc-pad-focus,.cs-sb .kc-pad-focus{outline-offset:-4px!important;box-shadow:inset 0 0 0 9px #f2a33a26!important}
  .cs-nav button.kc-pad-focus,.cs-tabs button.kc-pad-focus{color:#fff!important;background:rgba(242,163,58,.14)!important}
  .cs-tile.kc-pad-focus,.cs-map.kc-pad-focus,.cs-case.kc-pad-focus{transform:translateY(-3px) scale(1.03);border-color:#f2a33a!important;z-index:2}.cs-card.click.kc-pad-focus,.cs-buy .it.kc-pad-focus{border-color:#f2a33a!important}
  .cs-btn.kc-pad-focus,.cs-go.kc-pad-focus{filter:brightness(1.12)}
  @media (prefers-reduced-motion:reduce){.cs-tile.kc-pad-focus,.cs-map.kc-pad-focus,.cs-case.kc-pad-focus{transform:none}}
  .kc-prompts{position:fixed;left:50%;bottom:max(10px,1.2vh);transform:translateX(-50%);z-index:450;display:none;gap:max(18px,1.8vw);align-items:center;padding:max(7px,.8vh) max(16px,1.4vw);border-radius:999px;background:rgba(10,12,16,.9);border:1px solid rgba(255,255,255,.14);box-shadow:0 10px 30px #0008;font:700 max(14px,1.6vh)/1 "Segoe UI",system-ui,sans-serif;color:#e9edf3;pointer-events:none;white-space:nowrap}
  body.kc-padon .kc-prompts.on{display:flex}body.kc-padon .cs-page{padding-bottom:max(70px,8vh)!important}
  .kc-prompts span{display:inline-flex;align-items:center;gap:.45em}.kc-prompts b{display:inline-grid;place-items:center;min-width:1.7em;height:1.7em;padding:0 .35em;border-radius:999px;font-size:.86em;color:#0b0e13;background:#c8d0da}
  .kc-prompts b.A{background:#6cc04a}.kc-prompts b.B{background:#e5533d;color:#fff}.kc-prompts b.X{background:#3d8fe5;color:#fff}.kc-prompts b.Y{background:#f2c23a}.kc-prompts b.sh{border-radius:6px;min-width:2.3em}
  .kc-osk{z-index:400}.kc-osk .kc-oskbox{background:#171c23;border:1px solid #343d4b;border-radius:12px;padding:16px;width:min(900px,92vw)}
  .kc-osk .kc-oskval{font:600 26px/1.3 system-ui,sans-serif;color:#fff;background:#0d1015;border:1px solid #343d4b;border-radius:8px;padding:10px 14px;min-height:40px;margin-bottom:12px;word-break:break-all}
  .kc-osk .kc-oskrow{display:flex;gap:8px;margin-top:8px;justify-content:center}.kc-osk button{min-width:58px;min-height:52px;font:600 20px system-ui,sans-serif;border-radius:8px;border:1px solid #343d4b;background:#202631;color:#fff}
  .kc-osk button.wide{min-width:140px}.kc-osk .kc-oskhelp{margin-top:12px;color:#9aa4b2;font:15px system-ui,sans-serif;text-align:center}`;
  document.head.appendChild(css);
  const bar = document.createElement('div'); let barKey = ''; try { bar.className = 'kc-prompts'; } catch (e) { /* no page */ }
  const showBar = (key) => {   // rebuilt only when what it says changes (not every frame)
    if (key === barKey) return; barKey = key; try { bar.classList.toggle('on', !!key); } catch (e) { return; } if (!key) return;
    try { bar.innerHTML = PROMPTS[key].map(([b, t]) => `<span><b class="${b.length > 1 ? 'sh' : b}">${b}</b>${t}</span>`).join(''); if (!bar.isConnected) document.body.appendChild(bar); } catch (e) { /* no page */ }
  };
  if (!tvCss) applyTv(opt.tv ? opt.tv() : null);   // the TV layout (above), unless the game already set it from the saved settings
  const pads = () => { try { return Array.from(navigator.getGamepads ? navigator.getGamepads() : []).filter(Boolean); } catch (e) { return []; } };
  const pressed = (p, i) => !!(p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.5));

  // ---- menus: spatial focus between visible, clickable things ----
  const SEL = 'button:not([disabled]), [data-uid], [data-tab], [data-see], [data-claim], .cs-tile, .cs-case, input, select, a[href], [data-x], [data-padcanvas]';
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && getComputedStyle(el).visibility !== 'hidden'; };
  // anything else that is clickable (a map card, a gun card, the featured case: its cursor is a pointer) is reachable too,
  // taking the outermost clickable element so one card is one stop
  const pointer = (el) => { try { return getComputedStyle(el).cursor === 'pointer'; } catch (e) { return false; } };
  // the window on top owns the pad: the last one in the page that is actually showing (a hidden one left in the page
  // must not swallow the focus), else the page itself
  const scope = () => Array.from(document.querySelectorAll('.cs-modal')).filter(visible).pop() || document;
  const candidates = () => {
    const root = scope(), list = Array.from(root.querySelectorAll(SEL));
    for (const el of root.querySelectorAll('div, li, label, img, canvas, span, td, tr, article, section')) {
      if (!pointer(el) || el.closest(SEL) || el.querySelector(SEL) || (el.parentElement && pointer(el.parentElement))) continue;
      list.push(el);
    }
    return list.filter(visible);
  };
  // the ring is ours; the browser's own focus follows it, except onto a text box: there a console would raise its
  // system keyboard as well as this page's (A opens ours), so whatever held the focus just lets go of it
  const setFocus = (el) => { if (focusEl) focusEl.classList.remove('kc-pad-focus'); focusEl = el; if (el) { el.classList.add('kc-pad-focus'); try { if (isText(el)) { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); } else el.focus({ preventScroll: true }); } catch (e) { /* not focusable */ } try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* old browser */ } } };
  const move = (dx, dy) => {
    const all = candidates(); if (!all.length) return;
    if (!focusEl || !all.includes(focusEl)) return setFocus(all[0]);
    const a = focusEl.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    // nearest in the pushed direction, preferring things inside a 45-degree cone (the box beside you, not the one
    // diagonally above it); edges count too, so a wide box next to a narrow button is "beside" it
    let best = null, bs = Infinity, coneBest = null, cs = Infinity;
    for (const el of all) {
      if (el === focusEl) continue;
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2 - ax, y = r.top + r.height / 2 - ay;
      const along = x * dx + y * dy; if (along <= 4) continue;            // must lie in the pushed direction
      const gapX = Math.max(0, r.left - a.right, a.left - r.right), gapY = Math.max(0, r.top - a.bottom, a.top - r.bottom);
      const across = dx ? gapY : gapX, near = dx ? gapX : gapY, score = along + across * 2.5;
      if (score < bs) { bs = score; best = el; }
      if (across <= near + 8) { const s2 = near + across * 3; if (s2 < cs) { cs = s2; coneBest = el; } }
    }
    best = coneBest || best;
    if (best) setFocus(best);
  };
  // ---- an on-screen keyboard for typing with a controller (names, codes, searches) ----
  // A on a text box opens it: the d-pad / stick moves over the keys, A types, X deletes, Y adds a space, Start (or Done)
  // keeps the text, B cancels. The text goes into the box with the usual input/change events, so every form works.
  let osk = null;
  const OSK_ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL-', 'ZXCVBNM_.@'];
  function oskOpen(inp) {
    const num = inp.type === 'number' || inp.inputMode === 'numeric', max = inp.maxLength > 0 ? inp.maxLength : 64;
    let val = String(inp.value || ''), lower = false;
    const wrap = document.createElement('div'); wrap.className = 'cs-modal kc-osk';
    const box = document.createElement('div'); box.className = 'kc-oskbox'; wrap.appendChild(box);
    const show = document.createElement('div'); show.className = 'kc-oskval'; box.appendChild(show);
    const paint = () => { show.textContent = (inp.type === 'password' ? '•'.repeat(val.length) : val) || (inp.placeholder || ' '); };
    const key = (label, fn, wide) => { const b = document.createElement('button'); b.textContent = label; if (wide) b.className = 'wide'; b.onclick = (e) => { e.stopPropagation(); fn(); paint(); }; return b; };
    const type = (ch) => { if (val.length < max) val += lower ? ch.toLowerCase() : ch; };
    for (const row of (num ? ['123', '456', '789', '0'] : OSK_ROWS)) { const r = document.createElement('div'); r.className = 'kc-oskrow'; for (const ch of row) r.appendChild(key(ch, () => type(ch))); box.appendChild(r); }
    const r = document.createElement('div'); r.className = 'kc-oskrow';
    if (!num) { r.appendChild(key('Shift', () => { lower = !lower; }, true)); r.appendChild(key('Space', () => type(' '), true)); }
    r.appendChild(key('Delete', () => { val = val.slice(0, -1); }, true));
    const done = key('Done', () => oskClose(true), true); r.appendChild(done);
    const cancel = key('Cancel', () => oskClose(false), true); cancel.setAttribute('data-x', ''); r.appendChild(cancel);
    box.appendChild(r);
    const help = document.createElement('div'); help.className = 'kc-oskhelp'; help.textContent = 'A type · X delete · Y space · Start done · B cancel'; box.appendChild(help);
    document.body.appendChild(wrap); osk = { wrap, inp, done: () => oskClose(true), del: () => { val = val.slice(0, -1); paint(); }, space: () => { if (!num) { type(' '); paint(); } }, get val() { return val; } };
    function oskClose(keep) {
      if (keep) { inp.value = val; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); }
      wrap.remove(); osk = null; setFocus(inp);
    }
    paint(); setFocus(box.querySelector('button'));
  }
  const TEXT = /^(text|search|email|password|number|tel|url|)$/;
  function isText(el) { return (el.tagName === 'INPUT' && TEXT.test(el.type || '')) || el.tagName === 'TEXTAREA'; }
  const nudge = (el, dir) => {   // a <select> steps through its options, a slider moves one step
    if (el.tagName === 'SELECT') { const n = el.options.length; if (!n) return; el.selectedIndex = (el.selectedIndex + dir + n) % n; }
    else { const st = +el.step || 1, v = Math.max(+el.min || 0, Math.min(el.max === '' ? Infinity : +el.max, (+el.value || 0) + st * dir)); el.value = String(v); }
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const back = () => { const x = document.querySelector('.cs-modal [data-x]'); if (x) x.click(); else dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' })); };

  // the mouse or a key takes over again: the pad's ring and prompt bar step aside until the pad is touched
  const padOn = (on) => { try { document.body.classList.toggle('kc-padon', on); } catch (e) { /* no page */ } };
  addEventListener('pointerdown', () => { if (active && !(opt.playing && opt.playing())) { active = false; padOn(false); showBar(''); if (focusEl) setFocus(null); } }, true);
  function poll() {
    raf = requestAnimationFrame(poll);
    const ps = pads(); if (!ps.length) { if (active) { active = false; t.move.x = t.move.y = 0; padOn(false); showBar(''); } return; }
    const p = ps[0], now = performance.now(), dt = Math.min(0.05, (now - (poll.last || now)) / 1000); poll.last = now;
    const b = p.buttons.map((_, i) => pressed(p, i)), edge = (i) => b[i] && !prev[i];
    const anyInput = b.some(Boolean) || p.axes.some((v) => Math.abs(v) > 0.3);
    if (anyInput) { lastUse = now; if (!active) { active = true; padOn(true); opt.onActive && opt.onActive(); }
      try { if (document.hasFocus && !document.hasFocus()) window.focus(); } catch (e) { /* the page takes the pad's input back (a console can leave it on the address bar) */ } }
    const inGame = opt.playing ? opt.playing() : false;
    if (inGame) {
      if (focusEl) setFocus(null); showBar('');
      t.active = true;
      const L = PAD_LAYOUTS[opt.layout ? opt.layout() : 'default'] || PAD_LAYOUTS.default, dz = opt.dead ? opt.dead() : 0.16, dzo = opt.deadOut ? opt.deadOut() : 0;
      const ax = L.swap ? [2, 3, 0, 1] : [0, 1, 2, 3];
      const [mx, my] = stick(p.axes[ax[0]] || 0, p.axes[ax[1]] || 0, dz, dzo); t.move.x = mx; t.move.y = -my;
      // look: a response curve (fine aim near the centre, fast turns at the edge), scaled by the touch sensitivity
      // and the controller's own across / up-down speeds
      const [lx, ly] = stick(p.axes[ax[2]] || 0, p.axes[ax[3]] || 0, dz, dzo), sens = (opt.sens ? opt.sens() : 1) * 1050 * dt;
      const [cx, cy] = lookCurve(lx, ly, opt.curve ? opt.curve() : 1.7);
      t.look.dx += cx * sens * (opt.sensX ? opt.sensX() : 1); t.look.dy += cy * sens * 0.8 * (opt.sensY ? opt.sensY() : 1) * (opt.invert && opt.invert() ? -1 : 1);
      // triggers are analogue: each counts from the pull its setting says (a digital one reads 0 or 1 and just works)
      const tv = (i) => (p.buttons[i] ? (p.buttons[i].value || (p.buttons[i].pressed ? 1 : 0)) : 0);
      fireOn = trigger(tv(B.RT), fireOn, opt.trigFire ? opt.trigFire() : 0.15); b[B.RT] = fireOn;
      holdInto(L.hold, b, prev, t);
      for (const [i, n] of Object.entries(L.tap)) if (edge(+i)) t.tapped.add(n);
      // aim down sights while LT is held (the game's aim is a toggle: tap on press and on release)
      const lt = trigger(tv(B.LT), aimHeld, opt.trigAim ? opt.trigAim() : 0.15);
      if (lt !== aimHeld) { aimHeld = lt; t.tapped.add('alt'); }
      // View / Back: held it is the scoreboard (above); let go within a third of a second it opens the quick menu
      if (edge(B.BACK)) backAt = now; else if (!b[B.BACK] && prev[B.BACK] && now - backAt < 330) t.tapped.add('quick');
      if (edge(B.START)) t.tapped.add('menu');
    } else {
      if (active) { t.buttons.clear(); t.move.x = t.move.y = 0; aimHeld = false; fireOn = false; }
      navT -= dt;
      const [mx, my] = stick(p.axes[0] || 0, p.axes[1] || 0);
      let dx = (b[B.RIGHT] ? 1 : 0) - (b[B.LEFT] ? 1 : 0), dy = (b[B.DOWN] ? 1 : 0) - (b[B.UP] ? 1 : 0);
      if (!dx && !dy && Math.hypot(mx, my) > 0.5) { if (Math.abs(mx) > Math.abs(my)) dx = Math.sign(mx); else dy = Math.sign(my); }
      const dpadEdge = edge(B.UP) || edge(B.DOWN) || edge(B.LEFT) || edge(B.RIGHT);
      // drawing on a canvas (the map editor): A on it gives a cursor that the stick / d-pad moves; hold A to drag
      // (draw a wall, a ramp, a site), B hands the stick back to the menu
      if (cur) {
        const sp = 520 * dt, r = cur.el.getBoundingClientRect();
        let cx = mx, cy = my; if (b[B.LEFT]) cx = -0.6; if (b[B.RIGHT]) cx = 0.6; if (b[B.UP]) cy = -0.6; if (b[B.DOWN]) cy = 0.6;
        if (cx || cy) { cur.x = Math.max(r.left, Math.min(r.right - 1, cur.x + cx * sp)); cur.y = Math.max(r.top, Math.min(r.bottom - 1, cur.y + cy * sp)); ptr('pointermove'); }
        if (edge(B.A)) ptr('pointerdown'); else if (!b[B.A] && prev[B.A]) ptr('pointerup');
        cur.dot.style.left = cur.x - 9 + 'px'; cur.dot.style.top = cur.y - 9 + 'px';
        if (edge(B.B) || !document.contains(cur.el)) { cur.dot.remove(); cur = null; }
        prev = b; return;
      }
      const slider = focusEl && focusEl.tagName === 'INPUT' && focusEl.type === 'range';
      if ((dx || dy) && (dpadEdge || navT <= 0)) { if (slider && dx && !dy) nudge(focusEl, dx); else move(dx, dy); navT = dpadEdge ? 0.35 : 0.18; }   // a slider takes left / right
      if (osk) { if (edge(B.X)) osk.del(); if (edge(B.Y)) osk.space(); if (edge(B.START)) osk.done(); }
      if (edge(B.A)) {
        if (!focusEl || !document.contains(focusEl) || !scope().contains(focusEl)) move(0, 1);   // (never a click on something behind the window on top)
        else if (isText(focusEl)) oskOpen(focusEl);
        else if (focusEl.hasAttribute('data-padcanvas')) { const r = focusEl.getBoundingClientRect(), dot = document.createElement('div'); dot.style.cssText = 'position:fixed;width:18px;height:18px;border:3px solid #f2a33a;border-radius:50%;z-index:500;pointer-events:none;box-shadow:0 0 0 2px #000'; document.documentElement.appendChild(dot); cur = { el: focusEl, x: r.left + r.width / 2, y: r.top + r.height / 2, dot }; }
        else if (focusEl.tagName === 'SELECT') nudge(focusEl, 1);   // A: the next choice (X: the one before)
        else focusEl.click();
      }
      if (!osk && edge(B.X) && focusEl && focusEl.tagName === 'SELECT') nudge(focusEl, -1);
      // the focus ring is always somewhere: after a click re-renders the page, or a menu opens, it lands on whatever is
      // now nearest to where it was (or the first thing on screen)
      if (active && (!focusEl || !document.contains(focusEl) || !visible(focusEl) || !scope().contains(focusEl))) {
        refocusT -= dt;
        if (refocusT <= 0) { refocusT = 0.25; const all = candidates(); if (all.length) { let best = all[0], bd = Infinity; for (const el of all) { const r = el.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - lastPos.x, r.top + r.height / 2 - lastPos.y); if (d < bd) { bd = d; best = el; } } setFocus(best); } }
      }
      if (focusEl) { const r = focusEl.getBoundingClientRect(); if (r.width) { lastPos.x = r.left + r.width / 2; lastPos.y = r.top + r.height / 2; } }
      if (edge(B.B)) { if (osk) { const x = osk.wrap.querySelector('[data-x]'); if (x) x.click(); } else back(); }
      if (edge(B.LB) || edge(B.RB)) {   // shoulder buttons flip between the menu's tabs
        const tabs = Array.from(document.querySelectorAll('[data-tab]')).filter(visible), on = tabs.findIndex((x) => x.classList.contains('on'));
        const nx = tabs[(on + (edge(B.RB) ? 1 : -1) + tabs.length) % tabs.length]; if (nx) { nx.click(); setFocus(nx); }
      }
      // the right stick scrolls long pages: the box that actually scrolls round the focus (a menu page scrolls inside
      // .cs-page, not the document: the stick used to scroll the document there, which never moves)
      const ry = stick(0, p.axes[3] || 0)[1]; if (ry) { const sc = scroller(focusEl); if (sc) sc.scrollBy(0, ry * 900 * dt); }
      showBar(osk || cur ? '' : promptKey(focusEl));
    }
    prev = b;
  }
  addEventListener('gamepadconnected', () => { if (!raf) poll(); opt.onConnect && opt.onConnect(); });
  addEventListener('gamepaddisconnected', () => { if (active && !pads().length && opt.onDisconnect) opt.onDisconnect(); });   // the pad's batteries died mid-round: the game pauses
  // a console browser that turns the pad into key presses as well (older Xbox Edge without gamepadInputEmulation)
  // would click the focused button a second time: while the pad drives this page, those keys do nothing here
  addEventListener('keydown', (e) => { if (active && ((e.keyCode >= 195 && e.keyCode <= 218) || /^Gamepad/.test(e.code || e.key || ''))) { e.preventDefault(); e.stopPropagation(); } }, true);
  if (pads().length) poll();
  inst = {
    get active() { return active && performance.now() - lastUse < 60000; },
    setOpt(o) { opt = o || {}; },
    get osk() { return !!osk; },
    nav: { set: (el) => setFocus(el), move: (dx, dy) => move(dx, dy), get at() { return focusEl; } },   // the focus ring, for a page that wants to place it (and for the checks)
    // vibration, only where the pad in use has an actuator that can play an effect (Xbox pads in Edge and Chrome do;
    // others silently don't). kind: fire | hit | blast; amount 0-1 scales a hit or blast; strength is the player's setting.
    // A weaker effect never cuts off a stronger one still playing; automatic fire is limited to one tick per 70 ms.
    rumble(kind, amount = 1, strength = 1) {
      const now = performance.now(); if (!active || now - lastUse > 60000) return false;
      const fx = rumbleOf(kind, amount, strength); if (!fx) return false;
      const k = fx.strongMagnitude + fx.weakMagnitude * 0.5; if (now < buzzUntil && k < buzzK) return false;
      if (kind === 'fire') { if (now - fireBuzz < 70) return false; fireBuzz = now; }
      const a = (pads()[0] || {}).vibrationActuator; if (!a || typeof a.playEffect !== 'function') return false;
      try { const pr = a.playEffect('dual-rumble', { startDelay: 0, ...fx }); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { return false; }
      buzzUntil = now + fx.duration; buzzK = k; return true;
    },
    get canRumble() { const a = (pads()[0] || {}).vibrationActuator; return !!(a && typeof a.playEffect === 'function'); },
  };
  return inst;
}
