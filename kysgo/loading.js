// The loading card: what a match is waiting for, named, with a bar that fills as it arrives. Before, pressing Play froze
// the last menu frame while the map was built (seconds on a console) and the surfaces, people and models then popped in
// during play with nothing said.
// Two parts. While the map is built (one long piece of work the page cannot draw during) the bar runs a moving stripe:
// it is a transform animation, which browsers keep running on the compositor while the page is busy, so the card never
// looks frozen. After the build the bar counts real things: every picture three.js loads (its DefaultLoadingManager:
// surfaces, sky, soldiers' and people's textures) and every download the match hands to track() (people, soldiers,
// first-person arms, the reflection light), each group named with its own count.
// The card goes as soon as everything counted has arrived, after at most `max` seconds whatever is left (play is never
// held up for a slow download: a late picture still arrives in play, as before), or at once on any key, click or pad
// button. Nothing here changes what loads or when.
const GROUPS = [[/(^|\/)tx_|textures\//, 'Surfaces'], [/(^|\/)sky_/, 'Sky'], [/models\/people\//, 'People'], [/(^|\/)(soldier_|cloth_|chars\.)/, 'Soldiers'], [/models\//, 'Models'], [/(^|\/)env_/, 'Light'], [/\.(mp3|ogg|wav)$/, 'Sounds']];
export const groupOf = (url) => { const u = String(url || ''); for (const [re, n] of GROUPS) if (re.test(u)) return n; return 'Pictures'; };
// the bar's fill from counts: the build is the first quarter, the counted downloads the rest
export function fillOf(built, done, total) { return built ? 0.25 + 0.75 * (total > 0 ? Math.min(1, done / total) : 1) : 0; }
const CSS = `.kc-load{position:fixed;inset:0;z-index:420;display:grid;place-items:center;background:radial-gradient(1200px 700px at 70% 20%,#222a36,#0b0e13 70%);color:#e9edf3;font-family:"Segoe UI",system-ui,sans-serif;transition:opacity .35s ease}
.kc-load.out{opacity:0;pointer-events:none}
.kc-load .bx{width:min(720px,86vw);text-align:left}
.kc-load .lg{font:900 clamp(34px,5vh,64px)/1 "Segoe UI",system-ui;letter-spacing:.06em}.kc-load .lg i{color:#f2a33a;font-style:normal}
.kc-load .mp{margin-top:max(14px,1.6vh);font:800 clamp(18px,2.4vh,30px)/1.2 "Segoe UI",system-ui;letter-spacing:.04em}.kc-load .md{color:#9aa4b2;font:600 clamp(14px,1.7vh,22px) system-ui;margin-top:4px}
.kc-load .bar{position:relative;height:max(8px,.9vh);margin-top:max(22px,2.6vh);border-radius:999px;background:#1b212a;overflow:hidden;box-shadow:inset 0 0 0 1px #ffffff12}
.kc-load .bar i{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:999px;background:linear-gradient(90deg,#d8862a,#f2a33a);transition:width .25s ease}
.kc-load .bar b{position:absolute;top:0;bottom:0;width:30%;left:0;border-radius:999px;background:linear-gradient(90deg,transparent,#f2a33a,transparent);animation:kcStripe 1.1s linear infinite;will-change:transform}
.kc-load.counted .bar b{display:none}
@keyframes kcStripe{from{transform:translateX(-100%)}to{transform:translateX(340%)}}
.kc-load .now{margin-top:max(10px,1.2vh);font:700 clamp(15px,1.8vh,22px) system-ui;color:#e9edf3;min-height:1.3em}
.kc-load .gr{margin-top:6px;display:flex;flex-wrap:wrap;gap:6px 18px;color:#8f9aab;font:600 clamp(13px,1.6vh,20px) system-ui;min-height:1.3em}.kc-load .gr span.ok{color:#7ed957}
.kc-load .tip{margin-top:max(26px,3vh);color:#8f9aab;font:600 clamp(13px,1.6vh,20px)/1.45 system-ui;border-left:3px solid #f2a33a;padding-left:12px}
@media (prefers-reduced-motion:reduce){.kc-load .bar b{animation:none;width:100%;opacity:.35}.kc-load{transition:none}}`;
const TIPS = ['A pad works everywhere: LB / RB change tabs, B goes back, the right stick scrolls.', 'Settings > HUD has a Minimal layout: health, ammo, score, and little else.', 'Settings > Controller & touch: deadzones, look speed, the response curve, trigger pulls.', 'Reduced violence and Hit effects are under Settings > Comfort & content.', 'Show FPS: Detail (Settings > Graphics) shows frame times, memory and load time.'];
export function loadingCard({ THREE = null, title = 'KYS:GO', map = '', mode = '', max = 8, first = '' } = {}) {
  let el = null, built = false, gone = false, t0 = Date.now(), timer = 0;
  const groups = new Map(), track0 = []; let mgr = null, prev = null;
  const add = (n) => { let g = groups.get(n); if (!g) groups.set(n, (g = { done: 0, total: 0 })); return g; };
  const sums = () => { let d = 0, t = 0; for (const g of groups.values()) { d += g.done; t += g.total; } return [d, t]; };
  const paint = (now) => {
    if (!el) return; const [d, t] = sums();
    el.classList.toggle('counted', built);
    el.querySelector('.bar i').style.width = Math.round(fillOf(built, d, t) * 100) + '%';
    el.querySelector('.now').textContent = now || (built ? (t > d ? `Loading ${t - d} more…` : 'Ready') : first || 'Building the map…');
    el.querySelector('.gr').innerHTML = [...groups.entries()].map(([n, g]) => `<span class="${g.done >= g.total ? 'ok' : ''}">${n} ${g.done}/${g.total}</span>`).join('');
    if (built && t <= d) close();
  };
  try {
    if (!document.getElementById('kc-load-css')) { const s = document.createElement('style'); s.id = 'kc-load-css'; s.textContent = CSS; document.head.appendChild(s); }
    el = document.createElement('div'); el.className = 'kc-load';
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    el.innerHTML = `<div class="bx"><div class="lg">${esc(title).replace(/[:-]/, (m) => `<i>${m}</i>`)}</div><div class="mp">${esc(map)}</div><div class="md">${esc(mode)}</div>
      <div class="bar"><i></i><b></b></div><div class="now"></div><div class="gr"></div><div class="tip">${TIPS[Math.floor(Math.random() * TIPS.length)]}</div></div>`;
    document.body.appendChild(el);
  } catch (e) { el = null; }
  // three.js's own loader count (every TextureLoader that was not given its own manager): its itemStart / itemEnd are
  // wrapped (onStart fires only for the first item of a batch); a failed picture ends too (three calls itemEnd after
  // itemError), so a missing file never holds the bar
  const live = new Set();
  if (THREE && THREE.DefaultLoadingManager && typeof THREE.DefaultLoadingManager.itemStart === 'function') {
    mgr = THREE.DefaultLoadingManager; prev = { s: mgr.itemStart, e: mgr.itemEnd };
    mgr.itemStart = function (url) { if (!gone) { live.add(url); add(groupOf(url)).total++; paint(); } return prev.s.apply(this, arguments); };
    mgr.itemEnd = function (url) { if (!gone && live.delete(url)) { add(groupOf(url)).done++; paint(); } return prev.e.apply(this, arguments); };
  }
  const skip = () => { if (built) close(); };
  function close() {
    if (gone) return; gone = true; clearTimeout(timer);
    if (mgr) { mgr.itemStart = prev.s; mgr.itemEnd = prev.e; }
    try { removeEventListener('keydown', skip, true); removeEventListener('pointerdown', skip, true); } catch (e) { /* no page */ }
    if (el) { el.classList.add('out'); setTimeout(() => { try { el.remove(); } catch (e) { /* gone */ } }, 400); }
  }
  try { addEventListener('keydown', skip, true); addEventListener('pointerdown', skip, true); } catch (e) { /* no page */ }
  paint();
  timer = setTimeout(close, 30000);   // never more than 30 s up, whatever happens (a join that never hears from its host)
  return {
    get open() { return !gone; },
    // one download the match waits for, under a group name; its promise is returned unchanged
    track(name, p) { if (gone || !p || typeof p.then !== 'function') return p; const g = add(name); g.total++; paint(); const end = () => { g.done++; paint(); }; p.then(end, end); return p; },
    step(text) { paint(text); },
    // the map is built: the bar counts from here; the card goes when the counted items are in, or after `max` seconds
    built() { if (gone || built) return; built = true; clearTimeout(timer); paint(); timer = setTimeout(close, Math.max(1, max) * 1000); },
    padSkip() { skip(); },
    close,
    get state() { const [d, t] = sums(); return { built, done: d, total: t, fill: fillOf(built, d, t), ms: Date.now() - t0, groups: [...groups.keys()] }; },
  };
}
