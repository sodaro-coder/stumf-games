// KYS:GO as an installed app (iPhone Home Screen, Android, PC): the game's files are kept on the device, one release at a
// time. A release is the list in precache.json (tools/app/release.mjs: every file with a content hash). Rules:
//  - all or nothing: a new release is fetched and every file checked against its hash BEFORE it may start; if any file is
//    missing or wrong (a half-finished upload, a cache still serving yesterday's copy) the release is not used and the
//    phone keeps playing the one it has. Files are stored by hash, so unchanged files are never fetched again.
//  - one release per page: a running page is only ever served the release it started with. The new one starts when the
//    page says it is at a safe moment (the menu, never mid-match), then the page reloads (appshell.js).
//  - code (js/json/html) is all fetched up front; pictures, models and sounds the first time the game asks for them, and on
//    the next release only those already on the phone are fetched again (before the switch), so they stay in step.
// Anything on another server (accounts, multiplayer relays) is never touched. No list yet (first visit, or the list
// cannot be read): the network is used as if there were no service worker.
const FMT = 1, FILES = 'kysgo-files', META = 'kysgo-meta', BASE = new URL('./', self.location.href).href, SDK = new URL('../sdk/', BASE).href, PAR = 6;
let st = null, loading = null, checking = null, behind = false;
const safeOf = new Map();   // client id -> true/false: what each open page last said about being at a safe moment (lost when the worker sleeps: pages say it again before asking to switch)
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (data) => hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data));
const keyOf = (path, h) => new URL(path, BASE).href + '?kh=' + h;
class Mismatch extends Error { constructor(path, got, res) { super('hash mismatch: ' + path); this.got = got; this.res = res; } }
// a release list as the site serves it: checked whole (its id is the hash of its own entries) before it is used
async function readList(m) {
  if (!m || m.v !== 1 || !Array.isArray(m.files) || !/^[0-9a-f]{12}$/.test(m.rel || '')) throw new Error('not a release list');
  if ((await sha(m.files.map((f) => f.join(' ')).join('\n'))).slice(0, 12) !== m.rel) throw new Error('release list torn or edited');
  m.map = new Map(m.files.map((f) => [f[0], { h: f[1], n: f[2], core: !!f[3] }])); return m;
}
async function load() {
  if (st) return st;
  return loading || (loading = (async () => {
    let s = { active: null, pending: null };
    try { const r = await (await caches.open(META)).match(BASE + '__state'); if (r) { const j = await r.json(); if (j.fmt === FMT) s = { active: j.active && await readList(j.active), pending: j.pending && await readList(j.pending) }; } } catch (e) { /* no state or a broken one: start clean */ }
    st = s; loading = null; return st;
  })());
}
const plain = (m) => m && { v: m.v, rel: m.rel, files: m.files };
async function save() { await (await caches.open(META)).put(BASE + '__state', new Response(JSON.stringify({ fmt: FMT, active: plain(st.active), pending: plain(st.pending) }), { headers: { 'content-type': 'application/json' } })); }
// one file, checked against its hash. A wrong copy is asked for once more past every cache on the way (?kb= makes a new
// address for the site's CDN; the site itself ignores it); still wrong = the server holds another release than the list
async function fetchFile(path, e) {
  const url = new URL(path, BASE).href;
  for (const u of [url, url + '?kb=' + e.h]) {
    const r = await fetch(u, { cache: u === url ? 'no-cache' : 'reload' });
    if (!r.ok) throw new Error(r.status + ' ' + path);
    const buf = await r.arrayBuffer(), got = (await sha(buf)).slice(0, e.h.length), res = new Response(buf, { status: 200, headers: { 'content-type': r.headers.get('content-type') || 'application/octet-stream' } });
    if (got === e.h) return res;
    if (u !== url) throw new Mismatch(path, got, res);
  }
}
async function pool(jobs) { let i = 0; const run = async () => { while (i < jobs.length) await jobs[i++](); }; await Promise.all(Array.from({ length: Math.min(PAR, jobs.length) }, run)); }
// everything a release needs before it may start: all core files, plus the new copy of every other file this phone
// already holds an older copy of. Any failure throws and leaves the release unused (a later check resumes: files
// already fetched are kept, by hash)
async function prepare(m) {
  const c = await caches.open(FILES), have = new Map();
  for (const req of await c.keys()) { const u = new URL(req.url), h = u.searchParams.get('kh'); if (h) { u.search = ''; have.set(u.href, (have.get(u.href) || new Set()).add(h)); } }
  const jobs = [];
  for (const [path, e] of m.map) {
    const hs = have.get(new URL(path, BASE).href);
    if (hs && hs.has(e.h)) continue;
    if (e.core || hs) jobs.push(async () => { await c.put(keyOf(path, e.h), await fetchFile(path, e)); });
  }
  await pool(jobs); return jobs.length;
}
// files that no release in use lists any more
async function sweep() {
  const keep = new Set(); for (const m of [st.active, st.pending]) if (m) for (const [p, e] of m.map) keep.add(keyOf(p, e.h));
  const c = await caches.open(FILES); for (const req of await c.keys()) if (!keep.has(req.url)) await c.delete(req);
}
async function tell(msg) { for (const cl of await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })) cl.postMessage(msg); }
// is there a newer release on the site? If so fetch all of it, then tell the pages it is ready (they choose the moment)
async function check() {
  if (checking) return checking;
  return (checking = (async () => {
    try {
      await load();
      let r; try { r = await fetch(BASE + 'release.json?c=' + Date.now(), { cache: 'no-store' }); } catch (e) { return 'offline'; }
      if (!r.ok) return 'offline';
      const rel = (await r.json()).rel;
      if (st.active && rel === st.active.rel) { behind = false; if (st.pending) { st.pending = null; await save(); } return 'current'; }
      if (st.pending && st.pending.rel === rel) { await tell({ type: 'kysgo-sw', state: 'ready', rel, from: st.active && st.active.rel }); return 'ready'; }
      const m = await readList(await (await fetch(BASE + 'precache.json?c=' + rel, { cache: 'no-store' })).json());
      if (m.rel !== rel) return 'lagging';   // the two lists come from different uploads: the CDN is mid-update, try later
      await tell({ type: 'kysgo-sw', state: 'fetching', rel });
      await prepare(m);
      if (!st.active) { st.active = m; await save(); await tell({ type: 'kysgo-sw', state: 'installed', rel }); return 'installed'; }   // first release on this phone: nothing to mix with
      st.pending = m; await save(); await tell({ type: 'kysgo-sw', state: 'ready', rel, from: st.active.rel }); return 'ready';
    } catch (e) { await tell({ type: 'kysgo-sw', state: 'failed', why: String(e.message || e).slice(0, 120) }); return 'failed'; } finally { checking = null; }
  })());
}
// the switch: only when every open page of the game has said it is at a safe moment (a page that never said anything
// is an old page without this logic: it cannot be asked, so it does not block)
async function apply(from) {
  await load(); if (!st.pending) return false;
  const open = await self.clients.matchAll({ type: 'window' });
  if (open.some((cl) => cl.id !== from && safeOf.get(cl.id) === false)) { await tell({ type: 'kysgo-sw', state: 'waiting' }); return false; }
  st.active = st.pending; st.pending = null; behind = false; await save();
  await tell({ type: 'kysgo-sw', state: 'applied', rel: st.active.rel });
  await sweep().catch(() => {}); return true;
}
// the path a release list uses for an address, or null when the list has nothing to say about it
function relPath(u, nav) {
  const bare = u.href.split(/[?#]/)[0];
  if (nav) return bare === BASE || bare === BASE + 'index.html' ? 'index.html' : null;   // the page itself, with or without ?smoke and the like
  if (u.search) return null;   // anything with a query (a cache-busted fetch, the account confirm link) goes to the network
  return bare.startsWith(BASE) ? bare.slice(BASE.length) : bare.startsWith(SDK) ? '../sdk/' + bare.slice(SDK.length) : null;
}
async function serve(req, u) {
  await load(); const m = st.active, path = m && relPath(u, req.mode === 'navigate'), e = path && m.map.get(path);
  if (!e) return fetch(req);
  const c = await caches.open(FILES), hit = await c.match(keyOf(path, e.h));
  if (hit) return hit;
  try { const r = await fetchFile(path, e); await c.put(keyOf(path, e.h), r.clone()); return r; }
  catch (err) {
    if (err instanceof Mismatch) { if (!behind) { behind = true; check(); } return err.res; }   // the site already holds a newer release than this page runs: play on with the file, and fetch that release
    return new Response('', { status: 504, statusText: 'offline' });
  }
}
self.addEventListener('install', (e) => { e.waitUntil(check().then(() => self.skipWaiting())); });   // the first release is fetched during install (the page works from the network meanwhile); a new worker reads the same state, so it may take over at once
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== FILES && k !== META && /^kysgo/.test(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });   // (drops the old one-cache worker's 'kysgo-vNN')
self.addEventListener('fetch', (e) => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin || req.headers.has('range')) return;
  e.respondWith(serve(req, u));
});
self.addEventListener('message', (e) => {
  const d = e.data || {}, id = e.source && e.source.id;
  if (d.type === 'safe' && id) safeOf.set(id, !!d.safe);
  if (d.type === 'check') e.waitUntil(check());
  if (d.type === 'apply') e.waitUntil(apply(id));
  if (d.type === 'status') e.waitUntil(load().then(() => { if (e.source) e.source.postMessage({ type: 'kysgo-sw', state: 'status', rel: st.active && st.active.rel, pending: st.pending && st.pending.rel }); }));
});
