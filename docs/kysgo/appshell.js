// The installed-app shell (loaded by game.js's install block; a preview copy never loads it):
//  - the service worker (sw.js): keeps one whole release on the device and switches to a new one only at a safe moment
//    (the menu; game.js calls app.setSafe), then reloads the page once
//  - iPhone / iPad Home Screen: icons, launch pictures for every iPhone size, full screen under the status bar
//  - an Install screen with the iPhone steps, shown only in iPhone / iPad Safari when the game is not installed
//  - moving saves: iOS keeps a Home Screen app's storage apart from Safari's (WebKit bug 181849: "intentional"), so the
//    account comes back by signing in, and story progress / settings travel as a save code the player copies and pastes
import { launchLinks } from './applaunch.js';
import { app } from './netver.js';

// ---- where we are ---------------------------------------------------------------------------------------------------
export function where(nav = navigator, mm = (q) => matchMedia(q).matches) {
  const ua = nav.userAgent || '', ios = /iPhone|iPod|iPad/.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1);
  const other = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|GSA\/|FBAN|FBAV|Instagram|Line\/|Snapchat|musical_ly|Twitter|TikTok/.test(ua);
  let standalone = nav.standalone === true; try { standalone = standalone || mm('(display-mode: standalone)') || mm('(display-mode: fullscreen)'); } catch (e) { /* old browser */ }
  return { ios, safari: ios && /Safari\//.test(ua) && !other, inApp: ios && other, standalone, iphone: /iPhone|iPod/.test(ua) };
}
const HIDE = 'kysgo:installHide', WELCOME = 'kysgo:appWelcome', LATER_MS = 3 * 86400000;
// the Install screen: iPhone / iPad Safari only, not when already installed, not after "don't show again", and not for
// three days after "not now"
export function offerInstall(w, store, now = Date.now()) {
  if (!w.ios || !w.safari || w.standalone) return false;
  let v = null; try { v = store.getItem(HIDE); } catch (e) { /* private mode */ }
  return !(v === 'never' || (v && now - +v < LATER_MS));
}

// ---- save codes -------------------------------------------------------------------------------------------------------
// what moves: story progress and choices, settings, best times, custom maps, your name and bot skill, and the offline
// profile only when the phone is not signed in (a signed-in profile lives on the server and comes back by signing in).
// Never the sign-in token (cs:session:v1) or anything not listed.
export const SAVE_KEYS = ['cs:settings:v1', 'cs:story:v1', 'cs:story:camp', 'cs:story:claimed', 'cs:story:char', 'kysgo_skill', 'bd:name', 'kysgo_maps_v1'];
const PROFILE = 'cs:profile:v1', TOKEN = 'cs:session:v1', KZ = /^kysgo_kz_[a-z0-9_]{1,40}$/, MAXV = 2e6, TAG = 'KYSGO-SAVE-1';
const keysOf = (store) => { const out = []; try { for (let i = 0; i < store.length; i++) out.push(store.key(i)); } catch (e) { /* no listing */ } return out; };
const b64u = { enc: (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec: (s) => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; } };
async function pipe(u8, T) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new T('deflate-raw'))).arrayBuffer()); }
const sum = async (u8) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', u8)).slice(0, 4), (b) => b.toString(16).padStart(2, '0')).join('');
export async function exportSaves(store) {
  const d = {}, signedIn = !!store.getItem(TOKEN);
  for (const k of [...SAVE_KEYS, ...(signedIn ? [] : [PROFILE]), ...keysOf(store).filter((k) => KZ.test(k))]) { const v = store.getItem(k); if (v != null && v.length < MAXV) d[k] = v; }
  let body = new TextEncoder().encode(JSON.stringify({ v: 1, t: Date.now(), d })), z = 'j';
  if (typeof CompressionStream === 'function') { body = await pipe(body, CompressionStream); z = 'z'; }   // about a fifth of the size: easier to paste
  return { code: `${TAG}.${z}.${await sum(body)}.${b64u.enc(body)}`, keys: Object.keys(d) };
}
// reads a code (spaces and line breaks from a paste are ignored); throws a sentence the player can act on
export async function readSaves(code) {
  const m = String(code || '').replace(/\s+/g, '').match(/^KYSGO-SAVE-1\.([jz])\.([0-9a-f]{8})\.([A-Za-z0-9_-]+)$/);
  if (!m) throw new Error('That is not a KYS:GO save code. Copy the whole code, from KYSGO-SAVE-1 to the end.');
  let body; try { body = b64u.dec(m[3]); } catch (e) { throw new Error('The code is damaged: copy it again.'); }
  if (await sum(body) !== m[2]) throw new Error('The code is incomplete or changed: copy the whole code again.');
  if (m[1] === 'z') { if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot read compressed codes: update iOS.'); body = await pipe(body, DecompressionStream); }
  const j = JSON.parse(new TextDecoder().decode(body));
  if (!j || j.v !== 1 || !j.d || typeof j.d !== 'object') throw new Error('The code is from another version of KYS:GO.');
  return j;
}
// writes only known keys, only string values that parse where the game expects JSON; the offline profile only on a
// phone that is not signed in (the server's copy wins there). Returns the keys written.
export function writeSaves(j, store) {
  const signedIn = !!store.getItem(TOKEN), done = [];
  for (const [k, v] of Object.entries(j.d)) {
    if (typeof v !== 'string' || v.length >= MAXV || k === TOKEN) continue;
    if (!(SAVE_KEYS.includes(k) || KZ.test(k) || (k === PROFILE && !signedIn))) continue;
    if (k !== 'bd:name' && k !== 'kysgo_skill' && !KZ.test(k) && k !== 'cs:story:char') { try { JSON.parse(v); } catch (e) { continue; } }
    try { store.setItem(k, v); done.push(k); } catch (e) { /* storage full */ }
  }
  return done;
}

// ---- screens ----------------------------------------------------------------------------------------------------------
const CSS = `.ks-ov{position:fixed;inset:0;z-index:600;display:grid;place-items:center;background:rgba(5,7,10,.72);padding:calc(10px + env(safe-area-inset-top,0px)) calc(10px + env(safe-area-inset-right,0px)) calc(10px + env(safe-area-inset-bottom,0px)) calc(10px + env(safe-area-inset-left,0px));-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
.ks-card{width:min(560px,100%);max-height:100%;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;background:#151a21;border:1px solid #2a323d;border-radius:14px;color:#e9edf1;padding:18px 20px;box-shadow:0 24px 70px rgba(0,0,0,.6);font:15px/1.4 -apple-system,system-ui,"Segoe UI",Roboto,sans-serif}
.ks-card h2{margin:0 0 4px;font-size:21px;letter-spacing:.01em}.ks-card h2 i{color:#ff9a3a;font-style:normal}.ks-sub{color:#9aa5b3;font-size:13.5px;margin-bottom:12px}
.ks-steps{display:grid;gap:8px;margin:10px 0 12px}.ks-step{display:grid;grid-template-columns:30px 1fr;gap:10px;align-items:center;background:#1b222b;border-radius:10px;padding:9px 11px}
.ks-step b.n{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#ff9a3a;color:#111;font-weight:800}.ks-ico{display:inline-block;vertical-align:-4px;width:20px;height:20px;margin:0 2px}
.ks-note{font-size:13px;color:#aeb7c2;background:#11161c;border:1px solid #242c36;border-radius:10px;padding:9px 11px;margin:8px 0}
.ks-row{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:12px}.ks-btn{min-height:44px;padding:0 16px;border-radius:10px;border:1px solid #333d4a;background:#222a34;color:#e9edf1;font-weight:700;font-size:14.5px;font-family:inherit}
.ks-btn.go{background:#ff9a3a;border-color:#ff9a3a;color:#15100a}.ks-btn.ghost{background:none;border-color:transparent;color:#9aa5b3}
.ks-code{width:100%;box-sizing:border-box;min-height:86px;border-radius:10px;border:1px solid #333d4a;background:#0d1116;color:#cfe3ff;font:12px/1.35 ui-monospace,Menlo,monospace;padding:8px;word-break:break-all;-webkit-user-select:text;user-select:text}
.ks-btn.ghost{margin-right:auto}
@media (max-height:480px){.ks-card{width:min(720px,100%);padding:12px 16px}.ks-card h2{font-size:19px}.ks-steps{grid-template-columns:1fr 1fr;gap:6px;margin:8px 0}.ks-step{padding:7px 10px;font-size:14px}.ks-sub{display:none}.ks-note{font-size:12.5px;padding:7px 10px;margin:6px 0}.ks-row{margin-top:8px}}`;   /* a phone on its side: wider, two columns, the line under the title dropped */
// small line icons drawn here (the share box with its arrow, the plus in a square), in the colours of iOS's own menus
const ICO = { share: '<svg class="ks-ico" viewBox="0 0 24 24" fill="none" stroke="#4da3ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2"/></svg>',
  add: '<svg class="ks-ico" viewBox="0 0 24 24" fill="none" stroke="#e9edf1" stroke-width="2" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>',
  more: '<svg class="ks-ico" viewBox="0 0 24 24" fill="#e9edf1"><circle cx="6" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="18" cy="12" r="1.8"/></svg>' };
let cssIn = false;
function overlay(html) {
  if (!cssIn) { const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); cssIn = true; }
  const ov = document.createElement('div'); ov.className = 'ks-ov'; ov.innerHTML = `<div class="ks-card" role="dialog" aria-modal="true">${html}</div>`;
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) ov.remove(); }); document.body.appendChild(ov); return ov;
}
export const installHtml = (w) => `<h2>Play <i>KYS:GO</i> as an app</h2>
  <div class="ks-sub">Free, no App Store: full screen with no Safari bars, starts faster, and the game stays on your ${w.iphone ? 'iPhone' : 'iPad'}.</div>
  <div class="ks-steps">
    <div class="ks-step"><b class="n">1</b><span>Tap <b>Share</b> ${ICO.share} in Safari's bar. On iOS 26 and later it can sit under ${ICO.more} <b>More</b>.</span></div>
    <div class="ks-step"><b class="n">2</b><span>Scroll down and tap <b>Add to Home Screen</b> ${ICO.add}.</span></div>
    <div class="ks-step"><b class="n">3</b><span>Leave <b>Open as Web App</b> on (if you see it), then tap <b>Add</b>.</span></div>
    <div class="ks-step"><b class="n">4</b><span>Open KYS:GO from your Home Screen and turn the phone sideways.</span></div>
  </div>
  <div class="ks-note"><b>Your saves:</b> the app keeps its own, apart from Safari. Your account comes back when you sign in inside the app (skins, coins, level). Story progress and settings: tap <b>Copy save code</b> now, then paste it when the app opens.</div>
  <div class="ks-row"><button class="ks-btn ghost" data-k="never">Don't show again</button><button class="ks-btn" data-k="code">Copy save code</button><button class="ks-btn go" data-k="later">Got it</button></div>`;
export function installScreen(store = localStorage, w = where()) {
  const ov = overlay(installHtml(w));
  ov.querySelector('[data-k=later]').onclick = () => { try { store.setItem(HIDE, String(Date.now())); } catch (e) { /* private */ } ov.remove(); };
  ov.querySelector('[data-k=never]').onclick = () => { try { store.setItem(HIDE, 'never'); } catch (e) { /* private */ } ov.remove(); };
  ov.querySelector('[data-k=code]').onclick = () => { ov.remove(); codeScreen(store); };
  return ov;
}
// Safari side: the code, copied for the player when the browser allows it (and selectable when it does not)
export async function codeScreen(store = localStorage) {
  const { code, keys } = await exportSaves(store), ov = overlay(`<h2>Your save code</h2>
    <div class="ks-sub">${keys.length ? 'Story progress, settings and best times (' + keys.length + ' saves). It holds no password and no sign-in.' : 'Nothing saved in this browser yet: there is nothing to move.'}</div>
    <textarea class="ks-code" readonly>${code}</textarea>
    <div class="ks-note">Open KYS:GO from the Home Screen: it asks for this code once. Sign in there for your account.</div>
    <div class="ks-row"><button class="ks-btn" data-k="x">Close</button><button class="ks-btn go" data-k="copy">Copy</button></div>`);
  const ta = ov.querySelector('textarea'), cp = ov.querySelector('[data-k=copy]');
  ov.querySelector('[data-k=x]').onclick = () => ov.remove();
  cp.onclick = async () => { try { await navigator.clipboard.writeText(code); cp.textContent = 'Copied ✓'; } catch (e) { ta.focus(); ta.select(); cp.textContent = 'Select all, then Copy'; } };
  return ov;
}
// app side, once: bring saves over (or skip); "later" asks again next launch
export function welcomeScreen(store = localStorage, toast = () => {}) {
  const ov = overlay(`<h2>Welcome to the <i>KYS:GO</i> app</h2>
    <div class="ks-sub">Played in Safari before? The app keeps its own saves, so bring them over once.</div>
    <div class="ks-steps"><div class="ks-step"><b class="n">1</b><span><b>Account</b> (skins, coins, level): sign in from the menu. It all comes back from the server.</span></div>
      <div class="ks-step"><b class="n">2</b><span><b>Story and settings</b>: paste the save code you copied in Safari.</span></div></div>
    <textarea class="ks-code" placeholder="Paste your save code here (KYSGO-SAVE-1...)"></textarea>
    <div class="ks-row"><button class="ks-btn ghost" data-k="new">I'm new</button><button class="ks-btn" data-k="later">Later</button><button class="ks-btn go" data-k="go">Bring my saves</button></div>`);
  const ta = ov.querySelector('textarea'), go = ov.querySelector('[data-k=go]');
  ov.querySelector('[data-k=new]').onclick = () => { try { store.setItem(WELCOME, 'done'); } catch (e) { /* private */ } ov.remove(); };
  ov.querySelector('[data-k=later]').onclick = () => ov.remove();
  go.onclick = async () => {
    try { const n = writeSaves(await readSaves(ta.value), store); store.setItem(WELCOME, 'done'); go.textContent = 'Done ✓'; toast(n.length + ' saves brought over: restarting'); setTimeout(() => location.reload(), 900); }
    catch (e) { toast(e.message); }
  };
  return ov;
}

// ---- service worker client -------------------------------------------------------------------------------------------
export function boot({ cfg = {}, toast = () => {} } = {}) {
  const w = where(), head = document.head, add = (tag, attrs) => { const el = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); head.appendChild(el); };
  // Home Screen look: read by iOS when the player taps Add to Home Screen (a page's head is read at that moment)
  try {
    for (const n of [180, 167, 152]) add('link', { rel: 'apple-touch-icon', sizes: n + 'x' + n, href: `app/touch_${n}.png` });
    add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' }); add('meta', { name: 'mobile-web-app-capable', content: 'yes' });
    add('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' });   // the game draws under the status bar; the HUD keeps to the safe-area insets
    add('meta', { name: 'apple-mobile-web-app-title', content: cfg.title || 'KYS:GO' });
    if (w.ios) for (const l of launchLinks()) add('link', { rel: 'apple-touch-startup-image', media: l.media, href: l.href });
  } catch (e) { /* no head */ }
  // pinch-zoom and double-tap zoom: Safari ignores user-scalable=no, so its own gesture events are stopped; menus still scroll
  addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  try { const s = document.createElement('style'); s.textContent = ':where(.cs-page,.cs-menu,#mBody,.sc-card,.sc-hub,.cs-side2){touch-action:pan-x pan-y}'; head.appendChild(s); } catch (e) { /* no head */ }
  // an installed app's storage is kept: WebKit grants persistence to Home Screen apps (it would otherwise be cleared first when the phone runs short)
  if (w.standalone && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const C = navigator.serviceWorker;
  let safe = true, ready = null, applying = false, lastCheck = 0, reg = null;
  const post = (m) => { const t = C && (C.controller || (reg && reg.active)); if (t) t.postMessage(m); };
  const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
  const applyNow = () => {
    if (!ready || applying || !safe) return;
    if (typing()) { setTimeout(applyNow, 4000); return; }   // not under a player's thumbs while they type a name or a code
    applying = true; post({ type: 'safe', safe: true }); post({ type: 'apply' });
  };
  const check = (force) => { const now = Date.now(); if (!force && now - lastCheck < 10 * 60000) return; lastCheck = now; post({ type: 'check' }); };
  app.setSafe = (b) => { safe = !!b; post({ type: 'safe', safe }); if (safe) applyNow(); };
  app.behind = () => check(true);
  if (C) {
    C.addEventListener('message', (e) => {
      const d = e.data || {}; if (d.type !== 'kysgo-sw') return;
      if (d.state === 'status' || d.state === 'installed') app.build = d.rel || app.build;
      if (d.state === 'status' && d.pending) { ready = d.pending; applyNow(); }
      if (d.state === 'ready') { ready = d.rel; applyNow(); }
      if (d.state === 'waiting') applying = false;   // another tab of the game is mid-match: try again at the next menu
      if (d.state === 'applied') { if (safe || applying) { toast('KYS:GO updated: restarting'); setTimeout(() => location.reload(), 700); } }
    });
    C.register('sw.js').then((r) => { reg = r; post({ type: 'status' }); post({ type: 'safe', safe }); check(true); }).catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(false); });   // a Home Screen app is resumed, not reopened: look for an update then
    setInterval(() => check(false), 30 * 60000);
  }
  window.__kysgoShell = { installScreen: () => installScreen(), codeScreen: () => codeScreen(), welcomeScreen: () => welcomeScreen(localStorage, toast), where: () => where() };
  // the first screens: Install in iPhone Safari, Welcome the first times the app opens from the Home Screen
  setTimeout(() => {
    if (!safe || document.querySelector('.ks-ov')) return;
    try { if (offerInstall(w, localStorage)) installScreen(); else if (w.ios && w.standalone && localStorage.getItem(WELCOME) !== 'done' && !localStorage.getItem('cs:story:v1')) welcomeScreen(localStorage, toast); } catch (e) { /* storage off */ }
  }, 2500);
}
