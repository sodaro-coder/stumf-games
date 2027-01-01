// Phone and tablet controls, laid out like the big mobile shooters: a floating stick wherever your left thumb lands,
// drag anywhere on the right to look, a big fire button you can also drag to aim while shooting, a second fire button
// on the left, and every action a PC player has a key for (aim, lean, crouch, jump, reload, grenade, swap, use, buy,
// scoreboard, menu). Writes into the engine's touch input, so the game reads phones and PCs the same way.
// Buttons: held ones go in touch.buttons while pressed; taps go in touch.tapped for one frame.
export function mobileControls(input, o = {}) {
  const t = input.touch; t.active = true;
  const lefty = () => !!(o.lefty && o.lefty()), buzz = (ms) => { if ((!o.haptics || o.haptics()) && navigator.vibrate) try { navigator.vibrate(ms); } catch (x) { /* fine */ } };
  const css = document.createElement('style');
  css.textContent = `.kc-t{position:fixed;inset:0;z-index:45;pointer-events:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
  .kc-t .zone{position:absolute;top:0;bottom:0;pointer-events:auto;touch-action:none}
  .kc-t .zl{left:0;width:42%;top:64px}.kc-t .zr{right:0;width:58%}
  .kc-t .stick{position:absolute;width:118px;height:118px;margin:-59px 0 0 -59px;border-radius:50%;background:rgba(255,255,255,.07);border:2px solid rgba(255,255,255,.22);display:none;pointer-events:none}
  .kc-t .stick.on{display:block}.kc-t .stick i{position:absolute;left:34px;top:34px;width:46px;height:46px;border-radius:50%;background:rgba(255,255,255,.38)}
  .kc-t .stick.ghost{display:block;opacity:.45;left:calc(env(safe-area-inset-left,0px) + 92px);top:calc(100% - 92px)}
  .kc-t b{position:absolute;pointer-events:auto;touch-action:none;border-radius:50%;display:grid;place-items:center;background:rgba(10,12,16,.2);border:1.5px solid rgba(255,255,255,.3);
    color:#fff;font:800 11px system-ui,sans-serif;letter-spacing:.04em;text-shadow:0 1px 2px #000}
  .kc-t b.dn{background:rgba(242,163,58,.45);border-color:#f2a33a}.kc-t b.tog{background:rgba(242,163,58,.3);border-color:#f2a33a}
  .kc-t b svg{width:52%;height:52%;fill:none;stroke:#fff;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
  /* one compact cluster in the bottom-right corner and the small buttons in a 3x2 block up the right edge: the middle
     and bottom of the screen stay clear so the arms and gun show (as in the big mobile shooters); every button >= 44 px */
  .kc-t b.fire{width:76px;height:76px;right:calc(env(safe-area-inset-right,0px) + 14px);bottom:30px;background:rgba(200,40,30,.32);border-color:rgba(255,120,100,.55)}
  .kc-t b.fire2{width:56px;height:56px;left:calc(env(safe-area-inset-left,0px) + 150px);bottom:150px;background:rgba(200,40,30,.28);border-color:rgba(255,120,100,.45)}
  .kc-t b.aim{width:52px;height:52px;right:calc(env(safe-area-inset-right,0px) + 100px);bottom:30px}
  .kc-t b.jump{width:46px;height:46px;right:calc(env(safe-area-inset-right,0px) + 30px);bottom:118px}
  .kc-t b.crouch{width:46px;height:46px;right:calc(env(safe-area-inset-right,0px) + 103px);bottom:94px}
  .kc-t b.reload{width:44px;height:44px;right:calc(env(safe-area-inset-right,0px) + 162px);bottom:34px}
  .kc-t b.leanL,.kc-t b.leanR{width:44px;height:44px;right:calc(env(safe-area-inset-right,0px) + 162px);display:none}.kc-t.aiming b.leanL,.kc-t.aiming b.leanR{display:grid}
  .kc-t b.leanL{bottom:140px}.kc-t b.leanR{bottom:88px}
  .kc-t .row{position:absolute;top:calc(env(safe-area-inset-top,0px) + 8px);right:calc(env(safe-area-inset-right,0px) + 8px);display:flex;gap:6px;pointer-events:none}
  .kc-t .row b{position:static;width:44px;height:44px;border-radius:10px;font-size:9px}
  .kc-t .row2{position:absolute;right:calc(env(safe-area-inset-right,0px) + 8px);top:calc(env(safe-area-inset-top,0px) + 58px);display:grid;grid-template-columns:repeat(3,44px);gap:6px;pointer-events:none}
  .kc-t .row2 b{position:static;width:44px;height:44px;font-size:8.5px;border-radius:12px}
  .kc-t.aiming .row2{opacity:.35}
  .kc-rot{position:fixed;inset:0;z-index:200;background:#101317;color:#fff;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;font:600 15px system-ui;text-align:center}
  .kc-rot div{font-size:56px}.kc-rot span{color:#8d97a5;font-size:13px}
  @media (orientation:portrait){.kc-rot{display:flex}}
  .kc-t b{transform:scale(var(--ks,1))}.kc-t.lefty{transform:scaleX(-1)}.kc-t.lefty .row{right:auto;left:calc(env(safe-area-inset-right,0px) + 8px);flex-direction:row-reverse}.kc-t.lefty b{transform:scaleX(-1) scale(var(--ks,1))}
  @media (max-height:340px){.kc-t .row2{top:calc(env(safe-area-inset-top,0px) + 54px)}.kc-t b.jump{bottom:110px}.kc-t b.crouch{bottom:88px}}`;
  document.head.appendChild(css);
  const root = document.createElement('div'); root.className = 'kc-t'; document.body.appendChild(root); document.body.classList.add('kc-touch');
  const rot = document.createElement('div'); rot.className = 'kc-rot'; rot.innerHTML = '<div>📱↻</div><b>Turn your phone sideways</b><span>The game plays in landscape</span>'; document.body.appendChild(rot);
  const I = {   // tiny line icons
    aim: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/></svg>',
    jump: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>', crouch: '<svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
    reload: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/></svg>', fire: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/></svg>',
    leanL: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', leanR: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  };
  const zl = document.createElement('div'); zl.className = 'zone zl'; root.appendChild(zl);
  const zr = document.createElement('div'); zr.className = 'zone zr'; root.appendChild(zr);
  const stick = document.createElement('div'); stick.className = 'stick ghost'; stick.innerHTML = '<i></i>'; root.appendChild(stick);
  const knob = stick.firstChild;
  // left thumb: the stick appears where you touch; push past the rim and it follows your thumb
  let sid = null, cx = 0, cy = 0;
  zl.addEventListener('pointerdown', (e) => { if (sid != null) return; sid = e.pointerId; cx = e.clientX; cy = e.clientY; stick.className = 'stick on'; stick.style.left = (lefty() ? innerWidth - cx : cx) + 'px'; stick.style.top = cy + 'px'; try { zl.setPointerCapture(sid); } catch (x) { /* fine */ } e.preventDefault(); });
  zl.addEventListener('pointermove', (e) => {
    if (e.pointerId !== sid) return;
    let x = (e.clientX - cx) / 46, y = (e.clientY - cy) / 46; const l = Math.hypot(x, y);
    if (l > 1.25) { cx += (x / l) * (l - 1.25) * 46; cy += (y / l) * (l - 1.25) * 46; stick.style.left = (lefty() ? innerWidth - cx : cx) + 'px'; stick.style.top = cy + 'px'; }
    if (l > 1) { x /= l; y /= l; }
    // round deadzone, rescaled so a push just past it starts slow and smooth (a per-axis one made diagonals stick)
    const m = Math.min(1, l), DZ = 0.1, out = m < DZ ? 0 : Math.min(1, ((m - DZ) / (1 - DZ)) * 1.06), s = m > 0 ? out / m : 0;
    t.move.x = x * s; t.move.y = -y * s; knob.style.transform = `translate(${(lefty() ? -x : x) * 36}px,${y * 36}px)`;   // the mirrored layout draws the knob mirrored back
  });
  const endStick = (e) => { if (e.pointerId !== sid) return; sid = null; t.move.x = t.move.y = 0; knob.style.transform = ''; stick.className = 'stick ghost'; stick.style.left = stick.style.top = ''; };
  zl.addEventListener('pointerup', endStick); zl.addEventListener('pointercancel', endStick); zl.addEventListener('lostpointercapture', endStick);
  // a finger that lifted while the controls were hidden (a menu opened, the app was switched away, a system gesture
  // took over) never sends pointerup here: forget every touch, or the stick would stay "held" by a finger that's gone
  // and ignore every new touch (you could no longer move after leaving a menu)
  const resetTouches = () => {
    sid = null; t.move.x = t.move.y = 0; knob.style.transform = ''; stick.className = 'stick ghost'; stick.style.left = stick.style.top = '';
    looks.clear(); for (const n of [...t.buttons]) if (n !== 'crouch') t.buttons.delete(n);
    root.querySelectorAll('b.dn').forEach((b) => b.classList.remove('dn'));
  };
  // right thumb: look. Several fingers can look at once (each moves the view by its own drag)
  const looks = new Map(), sens = { k: 1 };
  const lookStart = (e) => looks.set(e.pointerId, [e.clientX, e.clientY]);
  const lookMove = (e) => { const p = looks.get(e.pointerId); if (!p) return; t.look.px = (t.look.px || 0) + (e.clientX - p[0]) * sens.k; t.look.py = (t.look.py || 0) + (e.clientY - p[1]) * sens.k; p[0] = e.clientX; p[1] = e.clientY; };   // raw finger pixels: the game turns them into degrees
  const lookEnd = (e) => looks.delete(e.pointerId);
  zr.addEventListener('pointerdown', (e) => { lookStart(e); try { zr.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } e.preventDefault(); });
  zr.addEventListener('pointermove', lookMove); zr.addEventListener('pointerup', lookEnd); zr.addEventListener('pointercancel', lookEnd); zr.addEventListener('lostpointercapture', lookEnd);
  const onHide = () => { if (document.hidden) resetTouches(); };
  document.addEventListener('visibilitychange', onHide); addEventListener('blur', resetTouches); addEventListener('orientationchange', resetTouches);
  // buttons. kind: 'hold' (pressed while down), 'tap' (one frame), 'toggle' (on/off). drag: also looks while held
  const btn = (parent, cls, name, label, kind = 'tap', drag = false) => {
    const el = document.createElement('b'); el.className = cls; el.innerHTML = I[label] || label; parent.appendChild(el);
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
      if (kind === 'toggle') { const on = !t.buttons.has(name); if (on) t.buttons.add(name); else t.buttons.delete(name); el.classList.toggle('tog', on); }
      else { el.classList.add('dn'); t.tapped.add(name); if (kind === 'hold') t.buttons.add(name); }
      if (drag) lookStart(e);
      buzz(8);
    });
    if (drag) el.addEventListener('pointermove', lookMove);
    const up = (e) => { el.classList.remove('dn'); if (kind === 'hold') t.buttons.delete(name); if (drag) lookEnd(e); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    return el;
  };
  btn(root, 'fire', 'fire', 'fire', 'hold', true);
  btn(root, 'fire2', 'fire', 'fire', 'hold', false);
  btn(root, 'aim', 'alt', 'aim', 'tap', true);
  btn(root, 'jump', 'jump', 'jump', 'hold');
  const crouchB = btn(root, 'crouch', 'crouch', 'crouch', 'toggle');
  btn(root, 'reload', 'reload', 'reload');
  btn(root, 'leanL', 'leanL', 'leanL'); btn(root, 'leanR', 'leanR', 'leanR');
  const row = document.createElement('div'); row.className = 'row'; root.appendChild(row);
  btn(row, '', 'buy', 'BUY'); btn(row, '', 'score', 'TAB', 'hold'); btn(row, '', 'menu', '❚❚');
  const row2 = document.createElement('div'); row2.className = 'row2'; root.appendChild(row2);
  btn(row2, '', 'prone', 'PRONE'); btn(row2, '', 'sprint', 'RUN', 'hold'); btn(row2, '', 'swap', 'SWAP'); btn(row2, '', 'nade', 'NADE'); btn(row2, '', 'use', 'USE', 'hold'); btn(row2, '', 'inspect', 'LOOK');
  // the player's own layout (Settings > Arrange touch buttons): each moved button's middle as a share of the screen
  const movable = { fire: root.querySelector('b.fire'), fire2: root.querySelector('b.fire2'), aim: root.querySelector('b.aim'), jump: root.querySelector('b.jump'), crouch: crouchB, reload: root.querySelector('b.reload'), row2 };
  const place = (L) => { for (const [k, el] of Object.entries(movable)) { const at = L && L[k]; el.style.left = el.style.top = el.style.right = el.style.bottom = ''; if (!at) continue; const w = el.offsetWidth || SIZE[k][0], h = el.offsetHeight || SIZE[k][1]; Object.assign(el.style, placeStyle(at, w, h)); } };
  place(cleanLayout(o.layout && o.layout()));
  let aiming = false;
  return {
    movable, place,
    root,
    setAiming(on) { if (on !== aiming) { aiming = on; root.classList.toggle('aiming', on); } },
    setCrouch(on) { if (!on && t.buttons.has('crouch')) { t.buttons.delete('crouch'); crouchB.classList.remove('tog'); } },
    setSens(k) { sens.k = k; },
    style(size, alpha, left) { root.style.setProperty('--ks', String(size || 1)); root.style.opacity = String(alpha || 1); root.classList.toggle('lefty', !!left); },
    buzz,
    show(on) { root.style.display = on ? '' : 'none'; resetTouches(); if (!on) { t.buttons.clear(); crouchB.classList.remove('tog'); } else place(cleanLayout(o.layout && o.layout())); },   // (shown again after a menu: a layout arranged in the pause menu's settings takes effect)
    destroy() { document.body.classList.remove('kc-touch'); root.remove(); rot.remove(); css.remove(); t.buttons.clear(); t.active = false; document.removeEventListener('visibilitychange', onHide); removeEventListener('blur', resetTouches); removeEventListener('orientationchange', resetTouches); },
  };
}

// ---- the player's own button layout --------------------------------------------------------------------------------
// Saved as { name: [x, y] }: the button's middle as a share of the screen's width and height (so it fits any phone),
// clamped so every button stays whole on the screen. Only these can move; the top row (buy, score, pause) stays put.
export const MOVABLE = ['fire', 'fire2', 'aim', 'jump', 'crouch', 'reload', 'row2'];
const SIZE = { fire: [76, 76], fire2: [56, 56], aim: [52, 52], jump: [46, 46], crouch: [46, 46], reload: [44, 44], row2: [144, 94] };
export function cleanLayout(L) {   // what comes out of storage is someone's text: known names, two numbers each, on the screen
  const o = {}; if (!L || typeof L !== 'object') return o;
  for (const k of MOVABLE) { const v = L[k]; if (Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number' && Number.isFinite(x))) o[k] = [Math.min(0.98, Math.max(0.02, v[0])), Math.min(0.98, Math.max(0.02, v[1]))]; }
  return o;
}
// inline style for a button whose middle sits at [x, y] (shares of the screen), kept whole inside it and off the notch
export function placeStyle(at, w, h) {
  const l = `clamp(env(safe-area-inset-left,0px), calc(${(at[0] * 100).toFixed(2)}% - ${w / 2}px), calc(100% - env(safe-area-inset-right,0px) - ${w}px))`, t = `clamp(env(safe-area-inset-top,0px), calc(${(at[1] * 100).toFixed(2)}% - ${h / 2}px), calc(100% - env(safe-area-inset-bottom,0px) - ${h}px))`;
  return { left: l, top: t, right: 'auto', bottom: 'auto' };
}
// Settings > Arrange touch buttons: the controls over the menu, each movable one dragged where the thumb wants it. Done
// saves (onDone(layout)), Reset puts the standard places back, Cancel leaves it as it was.
export function touchLayoutEditor(saved, onDone, o = {}) {
  const input = { touch: { active: false, buttons: new Set(), tapped: new Set(), move: { x: 0, y: 0 }, look: { dx: 0, dy: 0 } } };
  const mc = mobileControls(input, { layout: () => saved, lefty: o.lefty }); mc.root.classList.add('kc-edit'); mc.style(o.size, 1, o.lefty && o.lefty());
  const css = document.createElement('style'); css.textContent = `.kc-t.kc-edit{z-index:205;background:rgba(6,8,12,.55)}.kc-t.kc-edit b{outline:2px dashed rgba(242,163,58,.8);outline-offset:3px}.kc-t.kc-edit .row2{pointer-events:auto;outline:2px dashed rgba(242,163,58,.8);outline-offset:4px;border-radius:12px}
  .kc-ebar{position:fixed;z-index:210;left:50%;top:calc(env(safe-area-inset-top,0px) + 8px);transform:translateX(-50%);display:flex;gap:8px;align-items:center;background:rgba(14,17,22,.92);border:1px solid #2c3442;border-radius:12px;padding:6px 8px;font:600 13px system-ui;color:#dfe6ee}
  .kc-ebar button{min-width:64px;min-height:44px;border-radius:10px;border:0;font:700 14px system-ui;color:#fff;background:#253246}.kc-ebar button.ok{background:#f2a33a;color:#111}`;
  document.head.appendChild(css);
  const bar = document.createElement('div'); bar.className = 'kc-ebar'; bar.innerHTML = '<span>Drag a button to move it</span><button class="rs">Reset</button><button class="cx">Cancel</button><button class="ok">Done</button>'; document.body.appendChild(bar);
  const L = cleanLayout(saved), mir = () => !!(o.lefty && o.lefty());
  let drag = null;
  const keyOf = (t) => { for (const [k, el] of Object.entries(mc.movable)) if (el === t || el.contains(t)) return k; return null; };
  const down = (e) => { const k = keyOf(e.target); e.preventDefault(); e.stopPropagation(); if (!k) return; const el = mc.movable[k], r = el.getBoundingClientRect(); drag = { k, el, id: e.pointerId, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2) }; try { el.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } };
  const move = (e) => { if (!drag || e.pointerId !== drag.id) return; e.preventDefault(); e.stopPropagation(); let x = (e.clientX - drag.dx) / innerWidth; const y = (e.clientY - drag.dy) / innerHeight; if (mir()) x = 1 - x; L[drag.k] = cleanLayout({ [drag.k]: [x, y] })[drag.k]; mc.place(L); };
  const up = (e) => { if (drag && e.pointerId === drag.id) { e.stopPropagation(); drag = null; } };
  mc.root.addEventListener('pointerdown', down, true); mc.root.addEventListener('pointermove', move, true); mc.root.addEventListener('pointerup', up, true); mc.root.addEventListener('pointercancel', up, true);
  const had = document.body.classList.contains('kc-touch'), close = () => { mc.destroy(); if (had) document.body.classList.add('kc-touch'); bar.remove(); css.remove(); };   // (opened from the pause menu: the match's own controls keep their class)
  bar.querySelector('.rs').onclick = () => { for (const k of Object.keys(L)) delete L[k]; mc.place(L); };
  bar.querySelector('.cx').onclick = () => close();
  bar.querySelector('.ok').onclick = () => { close(); onDone(cleanLayout(L)); };
  return { close, layout: L };
}
