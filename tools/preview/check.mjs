// After the push: reads the preview back FROM THE SITE and compares it with the folder that was built, and checks that
// the site does not point at it and that the live game is still served as it was.
//   node tools/preview/check.mjs --site https://THE-SITE --built DIR/next-xxxxxxxx [--repo CHECKOUT [--site-dir docs]] [--all] [--wait 900]
// --built  the folder make.mjs made (its build.json lists every file with size and SHA-256)
// --repo   the checkout the folder was committed in: the live game's files as served are compared with it byte for byte
// --all    fetch every file (about 216 MB); without it: all code and settings, and every 25th picture / sound / model
// --wait   seconds to keep trying until the site has rebuilt (default 900)
// It only reads. Exit code 0 = every line ok.
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verify, NAME_RE } from './make.mjs';
const sha = (b) => createHash('sha256').update(b).digest('hex');

export async function checkSite({ site, built, repo = null, siteDir = '.', all = false, wait = 900, log = console.log, every = 15 } = {}) {
  let bad = 0; const ok = (name, pass, detail = '') => { if (!pass) bad++; log((pass ? '  ok   ' : '  FAIL ') + name + (detail && !pass ? '  [' + detail + ']' : '')); return pass; };
  site = String(site).replace(/\/+$/, ''); built = resolve(built); const name = basename(built);
  if (!NAME_RE.test(name)) throw new Error('--built must be the next-xxxxxxxx folder');
  const B = JSON.parse(readFileSync(join(built, 'build.json'), 'utf8')), base = `${site}/${name}/`;
  const get = async (u) => { try { const r = await fetch(u, { cache: 'no-store', redirect: 'follow' }); return { status: r.status, body: Buffer.from(await r.arrayBuffer()) }; } catch (e) { return { status: 0, body: Buffer.alloc(0), err: String(e.cause && e.cause.code || e.message) }; } };
  const local = verify(built); ok('the built folder itself passes every rule', !local.length, local.slice(0, 3).join('; '));
  // the site rebuilds a while after a push: wait for THIS build to be the one served
  const t0 = Date.now(); let seen = null;
  for (;;) { seen = await get(base + 'build.json'); if (seen.status === 200 && seen.body.equals(readFileSync(join(built, 'build.json')))) break; if ((Date.now() - t0) / 1000 >= wait) break; await new Promise((r) => setTimeout(r, every * 1000)); }
  if (!ok(`${base} serves build ${B.build}`, seen.status === 200 && seen.body.equals(readFileSync(join(built, 'build.json'))), seen.status === 200 ? 'another build is served' : 'status ' + seen.status + (seen.err ? ' ' + seen.err : ''))) return bad;
  const pick = B.files.filter((f, i) => all || /\.(js|json|html|txt)$/.test(f[0]) || i % 25 === 0); let wrong = [], bytes = 0, at = 0;
  await Promise.all(Array.from({ length: 8 }, async () => { while (at < pick.length) { const f = pick[at++], r = await get(base + f[0]); bytes += r.body.length; if (r.status !== 200 || r.body.length !== f[1] || sha(r.body) !== f[2]) wrong.push(`${f[0]} (${r.status})`); } }));
  ok(`${pick.length} of ${B.files.length} files are served byte for byte as built (${(bytes / 1048576).toFixed(1)} MB read${all ? '' : '; --all reads the rest'})`, !wrong.length, wrong.slice(0, 5).join(', '));
  for (const p of ['play/sw.js', 'play/manifest.json', 'play/supabase.sql', 'sdk/qrcode.js']) { const r = await get(base + p); ok(`${p} is not there`, r.status === 404, 'status ' + r.status); }
  const cfg = JSON.parse((await get(base + 'play/config.json')).body.toString('utf8') || '{}');
  ok('the served settings have no account server and no top-up, and their own room name', !cfg.backend && !cfg.topup && cfg.preview && cfg.id === 'kysgo-preview-' + B.build);
  // not linked: the site's own pages and lists do not name it; robots.txt and sitemaps are absent or silent about it
  for (const p of ['robots.txt', 'sitemap.xml', '', 'games.json', 'kysgo/', 'kysgo/index.html']) { const r = await get(`${site}/${p}`), s = r.body.toString('utf8'), txt = /robots|sitemap/.test(p);
    ok(`${site}/${p} does not name the folder`, r.status !== 0 && (r.status === 404 ? txt : r.status === 200 && !s.includes(name) && !(txt && /\bnext-[0-9a-f]{8}\b/.test(s))), 'status ' + r.status); }
  // the live game: still its own settings, service worker and rooms
  const liveCfg = await get(`${site}/kysgo/config.json`); let lc = {}; try { lc = JSON.parse(liveCfg.body.toString('utf8')); } catch (e) { lc = {}; }
  ok('the live game still has its own settings (its id, its account server, no preview flag)', liveCfg.status === 200 && lc.id && lc.id !== cfg.id && !lc.preview && !!lc.backend);
  ok('the live game still has its service worker', (await get(`${site}/kysgo/sw.js`)).status === 200);
  { const r = await get(`${site}/sw.js`), home = (await get(`${site}/`)).body.toString('utf8'); ok('the site has no service worker at its top (one there would also take over the preview\'s pages)', r.status === 404 && !/serviceWorker/.test(home), 'status ' + r.status); }
  if (repo) { const root = join(resolve(repo), siteDir), diff = [];
    for (const p of ['index.html', 'games.json', 'kysgo/index.html', 'kysgo/config.json', 'kysgo/game.js', 'kysgo/backend.js', 'kysgo/ui.js', 'kysgo/sw.js', 'sdk/net.js', 'sdk/engine.js']) { if (!existsSync(join(root, p))) continue; const r = await get(`${site}/${p}`); if (r.status !== 200 || !r.body.equals(readFileSync(join(root, p)))) diff.push(p); }
    ok('the live game is served byte for byte as in the checkout (10 files: pages, settings, game, accounts, menus, service worker, net)', !diff.length, diff.join(', ')); }
  log(`\n${bad ? bad + ' FAILED' : 'all ok'}: ${base}play/`);
  return bad;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const A = process.argv.slice(2), opt = (k) => { const i = A.indexOf('--' + k); return i < 0 ? null : A[i + 1] && !A[i + 1].startsWith('--') ? A[i + 1] : true; }, s = (k) => (typeof opt(k) === 'string' ? opt(k) : null);
  if (!s('site') || !s('built')) { console.error('usage: node tools/preview/check.mjs --site https://THE-SITE --built DIR/next-xxxxxxxx [--repo CHECKOUT [--site-dir docs]] [--all] [--wait 900]'); process.exit(2); }
  checkSite({ site: s('site'), built: s('built'), repo: s('repo'), siteDir: s('site-dir') || '.', all: !!opt('all'), wait: s('wait') ? +s('wait') : 900 }).then((bad) => process.exit(bad ? 1 : 0)).catch((e) => { console.error(String(e.message || e)); process.exit(1); });
}
