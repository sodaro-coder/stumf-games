import { check } from './env.mjs';
// The installed app's update logic (kysgo/sw.js) run for real in a node sandbox: a fake site (files served by path, with a
// CDN that can lag behind the origin), fake Cache Storage and fake pages. Plus the release list tool, the net version
// handshake and the save code. Nothing here is a phone: it checks the rules, not WebKit.
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import vm from 'node:vm';
import * as R from '../../tools/app/release.mjs';
import { PROTO, PROTO_MIN, compat, rangeOf, refusal, TOO_NEW_FOR_OLD } from '../../kysgo/netver.js';
import { where, offerInstall, exportSaves, readSaves, writeSaves, SAVE_KEYS, installHtml } from '../../kysgo/appshell.js';
import { LAUNCH, launchLinks } from '../../kysgo/applaunch.js';

const K = new URL('../../kysgo/', import.meta.url), ROOT = new URL('../../', import.meta.url);
const ORIGIN = 'https://game.test', BASE = ORIGIN + '/kysgo/';
const te = new TextEncoder(), td = new TextDecoder();

// ---- a fake site: origin files by path; a CDN copy per address that may be stale; a switch for "offline" ----
function site() {
  const S = { origin: new Map(), cdn: new Map(), offline: false, log: [] };
  S.set = (p, body) => S.origin.set(p, te.encode(body));
  S.stale = (p, body) => S.cdn.set(ORIGIN + p, te.encode(body));   // the CDN keeps serving this for the plain address
  S.fetch = async (input, opt = {}) => {
    const url = typeof input === 'string' ? input : input.url, u = new URL(url); S.log.push(u.pathname + u.search);
    if (S.offline) throw new TypeError('network down');
    const bare = ORIGIN + u.pathname, busted = /[?&](kb|c)=/.test(u.search);
    const b = !busted && S.cdn.has(bare) ? S.cdn.get(bare) : S.origin.get(u.pathname);
    if (!b) return new Response('nope', { status: 404 });
    return new Response(b.slice(), { status: 200, headers: { 'content-type': u.pathname.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' } });
  };
  return S;
}
// ---- Cache Storage (what sw.js uses of it) ----
function cacheStorage() {
  const all = new Map();
  const mk = () => { const m = new Map(); return {
    m, async match(r) { const e = m.get(typeof r === 'string' ? r : r.url); return e ? new Response(e.b.slice(), { headers: { 'content-type': e.t } }) : undefined; },
    async put(r, res) { m.set(typeof r === 'string' ? r : r.url, { b: new Uint8Array(await res.arrayBuffer()), t: res.headers.get('content-type') || '' }); },
    async keys() { return [...m.keys()].map((url) => ({ url })); }, async delete(r) { return m.delete(typeof r === 'string' ? r : r.url); } }; };
  return { all, async open(n) { if (!all.has(n)) all.set(n, mk()); return all.get(n); }, async keys() { return [...all.keys()]; }, async delete(n) { return all.delete(n); } };
}
// ---- one service worker instance over a site and a cache store (a new instance = the worker woke up again) ----
function worker(S, CS, pages) {
  const L = {};
  const self = { location: { href: BASE + 'sw.js' }, addEventListener: (t, f) => { L[t] = f; }, skipWaiting: async () => {},
    clients: { matchAll: async () => pages, claim: async () => {} } };
  const ctx = vm.createContext({ self, caches: CS, fetch: S.fetch, crypto: globalThis.crypto, Response, Request, URL, TextEncoder, location: { origin: ORIGIN }, console, setTimeout });
  vm.runInContext(readFileSync(new URL('sw.js', K), 'utf8'), ctx, { filename: 'sw.js' });
  const fire = async (t, ev) => { const w = []; ev.waitUntil = (p) => w.push(p); let resp = null; ev.respondWith = (p) => { resp = p; }; L[t](ev); await Promise.all(w); return resp ? await resp : null; };
  return {
    install: () => fire('install', {}), activate: () => fire('activate', {}),
    get: async (path, mode = 'cors') => { const r = await fire('fetch', { request: { url: ORIGIN + path, method: 'GET', mode, headers: new Headers() } }); return r ? td.decode(await r.arrayBuffer()) : 'PASS:' + td.decode(await (await S.fetch(ORIGIN + path)).arrayBuffer()); },
    msg: (data, page) => fire('message', { data, source: page }),
  };
}
const page = (id) => ({ id, got: [], postMessage(m) { this.got.push(m); } });
const last = (p, st) => p.got.filter((m) => m.state === st).pop();
// a tiny game: a root with kysgo/ and sdk/, released with the real tool
function release(dir, files) {
  rmSync(dir, { recursive: true, force: true }); mkdirSync(join(dir, 'kysgo'), { recursive: true }); mkdirSync(join(dir, 'sdk'), { recursive: true });
  for (const [p, b] of Object.entries(files)) { mkdirSync(join(dir, p, '..'), { recursive: true }); writeFileSync(join(dir, p), b); }
  const m = R.build(dir); return { m, list: R.text(m), rel: JSON.stringify({ v: 1, rel: m.rel, n: m.files.length }) };
}
function publish(S, files, r) { S.origin.clear(); for (const [p, b] of Object.entries(files)) S.set('/' + p, b); S.set('/kysgo/precache.json', r.list); S.set('/kysgo/release.json', r.rel); }

export default async function () {
  console.log('app: the installed app takes whole releases only and switches at a safe moment (sw.js in a sandbox)');
  const tmp = mkdtempSync(join(tmpdir(), 'kysgo-app-')), dir = join(tmp, 'site');
  try {
    const v1 = { 'kysgo/index.html': '<html>one</html>', 'kysgo/game.js': 'game one', 'kysgo/data.json': '{"v":1}', 'kysgo/a.jpg': 'picture A one', 'kysgo/b.jpg': 'picture B one', 'sdk/engine.js': 'engine one' };
    const r1 = release(dir, v1), S = site(), CS = cacheStorage(), P = page('p1'), pages = [P];
    publish(S, v1, r1);
    CS.open('kysgo-v18');   // the old one-cache worker's cache
    let W = worker(S, CS, pages);
    await W.install(); await W.activate();
    check('first install takes the release the site lists, and tells the page', !!last(P, 'installed') && last(P, 'installed').rel === r1.m.rel);
    check('the old worker\'s cache is removed on activate', !CS.all.has('kysgo-v18'));
    const files = CS.all.get('kysgo-files').m, held = (p) => [...files.keys()].some((k) => k.startsWith(BASE + p + '?kh=') || k.startsWith(ORIGIN + '/sdk/' + p.replace('../sdk/', '') + '?kh='));
    check('all code is kept on the device at once (page, scripts, data, the shared engine)', held('index.html') && held('game.js') && held('data.json') && held('../sdk/engine.js'));
    check('pictures are not fetched before the game asks for them', !held('a.jpg') && !held('b.jpg'));
    S.log.length = 0;
    check('the game\'s code is served from the device', await W.get('/kysgo/game.js') === 'game one' && await W.get('/sdk/engine.js') === 'engine one' && !S.log.length);
    check('the page itself is served from the device, with or without a query', await W.get('/kysgo/', 'navigate') === '<html>one</html>' && await W.get('/kysgo/index.html?smoke', 'navigate') === '<html>one</html>');
    check('a picture is fetched the first time, checked and kept', await W.get('/kysgo/a.jpg') === 'picture A one' && held('a.jpg'));
    S.log.length = 0; await W.get('/kysgo/a.jpg');
    check('... and served from the device after that', !S.log.length);
    S.set('/kysgo/extra.txt', 'x'); check('files the list does not name go to the network untouched', (await W.get('/kysgo/extra.txt')) === 'x' && ![...files.keys()].some((k) => k.includes('extra.txt')));

    // ---- a new release goes up ----
    const v2 = { ...v1, 'kysgo/game.js': 'game two', 'kysgo/a.jpg': 'picture A two', 'kysgo/b.jpg': 'picture B two', 'kysgo/c.jpg': 'picture C two' };
    const r2 = release(dir, v2); publish(S, v2, r2);
    W = worker(S, CS, pages);   // the worker slept and woke: it reads its state back
    await W.msg({ type: 'safe', safe: false }, P);
    await W.msg({ type: 'check' }, P);
    check('a new release is fetched whole and announced as ready', last(P, 'ready') && last(P, 'ready').rel === r2.m.rel && last(P, 'ready').from === r1.m.rel);
    check('a running page keeps getting the release it started with (no mixing)', await W.get('/kysgo/game.js') === 'game one' && await W.get('/kysgo/a.jpg') === 'picture A one');
    check('pictures already on the device are fetched again for the new release before it starts', [...files.keys()].some((k) => k.includes('/kysgo/a.jpg?kh=' + r2.m.files.find((f) => f[0] === 'a.jpg')[1])));
    check('pictures never used are still not fetched', !held('c.jpg') && ![...files.keys()].some((k) => k.includes('/kysgo/b.jpg')));
    const P2 = page('p2'); pages.push(P2);
    await W.msg({ type: 'safe', safe: false }, P2);
    await W.msg({ type: 'apply' }, P);
    check('no switch while another page of the game is mid-match', !!last(P, 'waiting') && await W.get('/kysgo/game.js') === 'game one');
    await W.msg({ type: 'safe', safe: true }, P2); await W.msg({ type: 'apply' }, P);
    check('at a safe moment the switch happens and every page is told to reload', !!last(P, 'applied') && !!last(P2, 'applied'));
    check('after the switch the new release is served', await W.get('/kysgo/game.js') === 'game two' && await W.get('/kysgo/a.jpg') === 'picture A two' && await W.get('/kysgo/c.jpg') === 'picture C two');
    check('files no release lists any more are removed', ![...files.keys()].some((k) => k.includes('/kysgo/game.js?kh=' + r1.m.files.find((f) => f[0] === 'game.js')[1])));
    pages.pop();

    // ---- a torn upload: the list says v3, one script is still old everywhere ----
    const v3 = { ...v2, 'kysgo/game.js': 'game three', 'kysgo/data.json': '{"v":3}' }, r3 = release(dir, v3);
    publish(S, { ...v3, 'kysgo/data.json': '{"v":2,"old":1}' }, r3);
    await W.msg({ type: 'check' }, P);
    check('a release with a missing or wrong file is not used (the phone keeps the one it has)', !!last(P, 'failed') && !P.got.some((m) => m.state === 'ready' && m.rel === r3.m.rel) && await W.get('/kysgo/game.js') === 'game two');
    S.set('/kysgo/data.json', v3['kysgo/data.json']); S.stale('/kysgo/data.json', '{"v":2,"old":1}');
    await W.msg({ type: 'check' }, P);
    check('a stale CDN copy is got past with one cache-busted request, then the release is ready', !!P.got.find((m) => m.state === 'ready' && m.rel === r3.m.rel));
    await W.msg({ type: 'apply' }, P);
    check('... and it starts whole', await W.get('/kysgo/game.js') === 'game three' && await W.get('/kysgo/data.json') === '{"v":3}');
    S.cdn.clear();

    // ---- lists that do not hold together ----
    const v4 = { ...v3, 'kysgo/game.js': 'game four' }, r4 = release(dir, v4);
    publish(S, v4, r4); S.set('/kysgo/precache.json', r4.list.replace('game.js","', 'game.js","0'));
    P.got.length = 0; await W.msg({ type: 'check' }, P);
    check('an edited or torn release list is refused', !!last(P, 'failed') && /torn|release list/.test(last(P, 'failed').why));
    publish(S, v4, r4); S.set('/kysgo/precache.json', r3.list);
    P.got.length = 0; await W.msg({ type: 'check' }, P);
    check('the two lists from different uploads (CDN mid-update): nothing happens, tried later', !P.got.some((m) => m.state === 'ready' || m.state === 'fetching'));

    // ---- offline ----
    S.offline = true; P.got.length = 0; await W.msg({ type: 'check' }, P);
    check('offline: the check gives up quietly and the game plays from the device', !last(P, 'failed') && await W.get('/kysgo/game.js') === 'game three' && await W.get('/kysgo/c.jpg') === 'picture C two');
    check('offline: a file never fetched answers 504, not a crash', (await W.get('/kysgo/b.jpg')).length === 0);
    S.offline = false;

    // ---- the site moved on while an old page runs: a lazily fetched file is newer than the running release ----
    publish(S, v4, r4); const v5 = { ...v4, 'kysgo/b.jpg': 'picture B five' }, r5 = release(dir, v5); publish(S, v5, r5);
    P.got.length = 0; const got = await W.get('/kysgo/b.jpg');
    await new Promise((r) => setTimeout(r, 50));
    check('a file newer than the running release is still shown, and the newer release is fetched', got === 'picture B five' && !!P.got.find((m) => m.state === 'ready' && m.rel === r5.m.rel));
    check('... but it is not kept under the running release\'s hash', !files.has(BASE + 'b.jpg?kh=' + r3.m.files.find((f) => f[0] === 'b.jpg')[1]));

    // ---- the real game ----
    const st = R.stale();
    check('kysgo/precache.json and release.json match the files (run: node tools/app/release.mjs)', !st.diff.length, st.diff.slice(0, 5).join(', '));
    const real = JSON.parse(readFileSync(new URL('precache.json', K), 'utf8')), names = new Set(real.files.map((f) => f[0]));
    check('the release list names every script and the page as core, and the shared engine', real.files.filter((f) => /\.(js|html)$/.test(f[0])).every((f) => f[3] === 1) && ['index.html', 'game.js', 'appshell.js', '../sdk/three.module.min.js', '../sdk/engine.js', '../sdk/net.js'].every((p) => names.has(p)));
    check('the release list leaves out the worker, itself, database scripts and notes', !['sw.js', 'precache.json', 'release.json', 'supabase.sql'].some((p) => names.has(p)) && ![...names].some((p) => /\.(sql|txt|md)$/.test(p)));
    check('the release id is the hash of its own list (what the worker checks)', real.rel === R.relOf(real.files));
    const sw = readFileSync(new URL('sw.js', K), 'utf8');
    check('the worker never touches other servers or ranged media requests', /u\.origin !== location\.origin/.test(sw) && /headers\.has\('range'\)/.test(sw));
    const g = readFileSync(new URL('game.js', K), 'utf8');
    check('game.js says when it is safe to switch: yes at the menu, no when a match starts', /const showMenu = \(\) => \{ if \(app\.setSafe\) app\.setSafe\(true\)/.test(g) && /function runMatch\(opt\) \{\n\s*if \(app\.setSafe\) app\.setSafe\(false\)/.test(g));
  } finally { rmSync(tmp, { recursive: true, force: true }); }

  console.log('app: online players on different versions are told apart, never crashed (netver.js)');
  check('the live build (sends nothing) counts as version 1', rangeOf({})[1] === 1 && rangeOf(undefined)[0] === 1);
  check('this build plays with itself', compat({ proto: PROTO, pmin: PROTO_MIN }));
  check('this build and the live build are refused both ways (maps, prices and missions differ)', !compat({}) && PROTO_MIN > 1);
  check('a future build that still plays with this one is allowed; one that does not is refused', compat({ proto: PROTO + 1, pmin: PROTO }) && !compat({ proto: PROTO + 1, pmin: PROTO + 1 }));
  check('junk in the version fields is read as the live build, not a crash', compat({ proto: 'x', pmin: -4 }) === compat({}) && compat({ proto: 1e9 }) === compat({}));
  check('every message a live player can see fits its 80-character toast', [TOO_NEW_FOR_OLD, refusal({}), refusal({ proto: PROTO + 1, pmin: PROTO + 1 })].every((t) => t.length <= 80));
  {
    const g = readFileSync(new URL('game.js', K), 'utf8'), hi = g.indexOf("if (t === 'hello') {"), add = g.indexOf('match.add(peer, clean);', hi), ref = g.indexOf('if (!compat(info))', hi);
    check('the host refuses another version before it is added or sent the map', hi > 0 && ref > hi && ref < add && g.indexOf("send('lobby'", hi) > add);
    check('the host tells a live-build guest in a toast it already shows, and newer guests with a version message', /if \(!\(info\.proto > PROTO\)\) send\('toast', TOO_NEW_FOR_OLD, peer\);\s*\n?\s*send\('ver', mine\(\), peer\)/.test(g));
    check('hello and the lobby message carry the version; a guest leaves cleanly on a host it cannot play with', /\.\.\.mine\(\) \};/.test(g) && /cmap: cmapOf\(mapId\), \.\.\.mine\(\) \}/.test(g) && /if \(peer === session\.hostId && d && !compat\(d\)\) \{ verStop\(d\); return; \}/.test(g) && /const verStop = \(d\) => \{ if \(ended\) return; toast\(refusal\(d\)\); quit\(\); \}/.test(g));
  }

  console.log('app: iPhone install screen and moving saves from Safari into the app');
  const mm = (on) => (q) => on && q.includes('standalone');
  const iphoneSafari = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1', maxTouchPoints: 5 };
  const ipadSafari = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15', maxTouchPoints: 5 };
  const iphoneChrome = { userAgent: iphoneSafari.userAgent.replace('Version/26.2', 'CriOS/140.0'), maxTouchPoints: 5 };
  const macSafari = { userAgent: ipadSafari.userAgent, maxTouchPoints: 0 }, android = { userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36', maxTouchPoints: 5 };
  const mem = () => { const d = new Map(); return { d, get length() { return d.size; }, key: (i) => [...d.keys()][i], getItem: (k) => (d.has(k) ? d.get(k) : null), setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k) }; };
  const st0 = mem();
  check('the install screen shows in iPhone and iPad Safari', offerInstall(where(iphoneSafari, mm(false)), st0) && offerInstall(where(ipadSafari, mm(false)), st0));
  check('... not in the installed app, other iPhone browsers, a Mac or Android', !offerInstall(where(iphoneSafari, mm(true)), st0) && !offerInstall(where({ ...iphoneSafari, standalone: true }, mm(false)), st0) && !offerInstall(where(iphoneChrome, mm(false)), st0) && !offerInstall(where(macSafari, mm(false)), st0) && !offerInstall(where(android, mm(false)), st0));
  st0.setItem('kysgo:installHide', String(Date.now() - 86400000));
  check('"Got it" hides it for three days, then it may show again', !offerInstall(where(iphoneSafari, mm(false)), st0) && offerInstall(where(iphoneSafari, mm(false)), st0, Date.now() + 3 * 86400000));
  st0.setItem('kysgo:installHide', 'never');
  check('"Don\'t show again" hides it for good', !offerInstall(where(iphoneSafari, mm(false)), st0, Date.now() + 400 * 86400000));
  const html = installHtml(where(iphoneSafari, mm(false)));
  check('the screen gives the Share → Add to Home Screen steps, says it is free, and explains the saves', /Share/.test(html) && /Add to Home Screen/.test(html) && /Free, no App Store/.test(html) && /keeps its own/.test(html) && /Copy save code/.test(html));

  const safari = mem();
  safari.setItem('cs:story:v1', JSON.stringify({ unlocked: 7, best: { 0: 91 } })); safari.setItem('cs:settings:v1', JSON.stringify({ vol: 0.4, touchSens: 1.3 }));
  safari.setItem('cs:story:char', 'dale'); safari.setItem('kysgo_kz_climb', '83.2'); safari.setItem('bd:name', 'Ricky');
  safari.setItem('cs:profile:v1', JSON.stringify({ coins: 500, xp: 20 })); safari.setItem('cs:session:v1', JSON.stringify({ access_token: 'SECRET', refresh_token: 'SECRET2' }));
  safari.setItem('cs:igpu', '1');
  const ex = await exportSaves(safari);
  check('a save code carries story, settings, best times and name', ['cs:story:v1', 'cs:settings:v1', 'cs:story:char', 'kysgo_kz_climb', 'bd:name'].every((k) => ex.keys.includes(k)));
  check('... never the sign-in token, nor the profile of a signed-in player (the server has it), nor device settings', !ex.code.includes('SECRET') && !ex.keys.includes('cs:session:v1') && !ex.keys.includes('cs:profile:v1') && !ex.keys.includes('cs:igpu'));
  const app1 = mem(); app1.setItem('cs:settings:v1', JSON.stringify({ vol: 1 }));
  const got = writeSaves(await readSaves('  ' + ex.code.slice(0, 40) + '\n' + ex.code.slice(40) + ' '), app1);
  check('the app reads a pasted code (line breaks and spaces from the paste ignored) and restores it', got.length === ex.keys.length && JSON.parse(app1.getItem('cs:story:v1')).unlocked === 7 && app1.getItem('kysgo_kz_climb') === '83.2');
  let err = ''; try { await readSaves(ex.code.slice(0, -6)); } catch (e) { err = e.message; }
  check('a code cut short is refused with a sentence the player can act on', /incomplete|damaged/.test(err));
  err = ''; try { await readSaves('hello'); } catch (e) { err = e.message; }
  check('something that is not a code is refused the same way', /not a KYS:GO save code/.test(err));
  const guest = mem(); guest.setItem('cs:profile:v1', JSON.stringify({ coins: 900 })); guest.setItem('cs:story:v1', '{"unlocked":2}');
  const gx = await exportSaves(guest), signed = mem(); signed.setItem('cs:session:v1', '{"t":1}'); signed.setItem('cs:profile:v1', '{"coins":5}');
  writeSaves(await readSaves(gx.code), signed);
  check('an offline profile moves to an app that is not signed in, but never over a signed-in one', gx.keys.includes('cs:profile:v1') && JSON.parse(signed.getItem('cs:profile:v1')).coins === 5);
  const bad = mem(); const n = writeSaves({ v: 1, d: { 'cs:session:v1': 'x', 'cs:wallet': 'y', 'cs:story:v1': '{not json', 'cs:settings:v1': '{"vol":1}' } }, bad);
  check('a crafted code writes only known keys with valid values', n.length === 1 && n[0] === 'cs:settings:v1' && !bad.getItem('cs:session:v1'));
  check('SAVE_KEYS holds no token, wallet or device key', !SAVE_KEYS.some((k) => /session|wallet|igpu|autoq|boot|xb/.test(k)));

  console.log('app: icons and launch screens for every listed iPhone');
  const png = (p) => { const b = readFileSync(new URL(p, K)); return b.readUInt32BE(0) === 0x89504e47 ? [b.readUInt32BE(16), b.readUInt32BE(20), b[25]] : null; };
  const links = launchLinks(), miss = links.filter((l) => { const m = l.href.match(/launch_(\d+)x(\d+)/), s = png(l.href); return !s || s[0] !== +m[1] || s[1] !== +m[2]; });
  check(`a launch picture of the exact size for each of ${LAUNCH.length} iPhone screens, both ways round (${links.length} links)`, !miss.length && links.length === LAUNCH.length * 2, miss.slice(0, 3).map((l) => l.href).join(' '));
  check('each launch media query names width, height, pixel ratio and orientation', links.every((l) => /device-width: \d+px\) and \(device-height: \d+px\) and \(-webkit-device-pixel-ratio: [23]\) and \(orientation: (portrait|landscape)\)/.test(l.media)));
  const ic = (p) => png(p) || [0, 0, 0];
  check('Home Screen icons are square at 180 / 167 / 152 and opaque (iOS fills transparency with black)', [180, 167, 152].every((n) => { const s = ic(`app/touch_${n}.png`); return s[0] === n && s[1] === n && (s[2] === 2 || s[2] === 0); }));
  const man = JSON.parse(readFileSync(new URL('manifest.json', K), 'utf8'));
  check('the manifest has "any" and "maskable" icons apart (one file for both crops badly), full screen and the dark start colour', man.icons.some((i) => i.purpose === 'maskable') && man.icons.filter((i) => i.purpose === 'any').length >= 2 && !man.icons.some((i) => /any maskable/.test(i.purpose)) && man.display === 'fullscreen' && man.background_color === '#11151a');
  const idx = readFileSync(new URL('index.html', K), 'utf8');
  check('the page covers the notch and home bar area, does not bounce, zoom or flash a grey tap box, and starts on the launch colour', /viewport-fit=cover/.test(idx) && /overscroll-behavior:none/.test(idx) && /-webkit-tap-highlight-color:transparent/.test(idx) && /background:#11151a/.test(idx));
  const pv = readFileSync(new URL('tools/preview/make.mjs', ROOT), 'utf8');
  check('a preview copy leaves the app shell and its release lists out', /'kysgo\/appshell\.js'/.test(pv) && /'kysgo\/precache\.json'/.test(pv) && /'kysgo\/release\.json'/.test(pv));
}
