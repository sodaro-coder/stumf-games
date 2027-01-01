// Builds a PREVIEW copy of KYS:GO: one folder with a hard-to-guess name that can sit on the same site as the live game
// without the two ever touching each other. It only reads kysgo/ and sdk/ and writes into --out; it runs no git.
//   node tools/preview/make.mjs --out DIR [--name next-xxxxxxxx] [--live DIR] [--code-only] [--update]
//   (the day it goes up: add --place CHECKOUT_OF_MAIN [--site-dir docs] [--push]; see README.md here)
// --live: a folder holding the live game's kysgo/ and sdk/ to compare keys and details against; --update: rebuild a
// folder that is already in --out (and, with --place, replace the one already on the site under the same name)
// What the copy differs in, and why (the game's own files are not edited: the copies are):
//   storage   every `localStorage` in the copied code becomes `kysgoPreviewStore`, a small object the preview's page
//             defines, which keeps every key under "kysgo-preview:" (same site = same browser storage as the live game)
//   offline   no sw.js and no manifest.json are copied; game.js skips the install block when cfg.preview is set
//   online    its own room names (config id) and its own app id in sdk/net.js, so it never meets live matches
//   accounts  config.json without `backend` and `topup`: local profile only; top-up and wallet are refusing stand-ins;
//             the page's own rule (CSP) allows no https request to another site at all
//   page      noindex, no referrer, a PREVIEW tag with the build id, Show FPS starts on Detail
// verify() reads the finished folder back and fails the build on anything that breaks one of those; scan() looks for
// keys and personal details and fails on any the live game does not already serve.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, rmSync, statSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { join, dirname, resolve, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

export const STORE = 'kysgoPreviewStore', PREFIX = 'kysgo-preview:', APP_LIVE = 'stumf-games-v1', APP_PREVIEW = 'stumf-games-preview-v1';
export const NAME_RE = /^next-[0-9a-f]{8}$/;
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '../..');
const TEXT = new Set(['js', 'json', 'html', 'txt']), HEAVY = new Set(['jpg', 'png', 'webp', 'glb', 'bin', 'lmz', 'rgbe', 'mp3']);
// never copied (the reason is the rule): the service worker and app manifest (the live game's stay the only ones on the
// site), database scripts (not needed to play), and the files this tool writes its own version of
const LEFT_OUT = { 'kysgo/sw.js': 'service worker', 'kysgo/manifest.json': 'app manifest', 'kysgo/appshell.js': 'installed-app shell (registers the service worker)', 'kysgo/precache.json': 'release list for the service worker', 'kysgo/release.json': 'release id for the service worker', 'sdk/qrcode.js': 'only the top-up screen used it' };
const REWRITTEN = new Set(['kysgo/index.html', 'kysgo/config.json', 'kysgo/wallet.js', 'sdk/topup.js']);
const CFG_KEEP = ['kit', 'title', 'tagline', 'menu', 'maxPlayers', 'seed'];   // any other key in config.json stops the build: someone has to decide whether the preview may carry it
const sha = (b) => createHash('sha256').update(b).digest('hex');
const ext = (p) => (p.includes('.') ? p.slice(p.lastIndexOf('.') + 1).toLowerCase() : '');
const fail = (m) => { throw new Error('preview: ' + m); };
const once = (s, a, b, what) => { const n = s.split(a).length - 1; if (n !== 1) fail(`${what}: expected one "${a.slice(0, 60)}" and found ${n} (the game changed: update tools/preview/make.mjs)`); return s.replace(a, () => b); };

export function walk(dir, base = '') {   // every file under dir, sorted, as posix paths
  const out = [];
  for (const n of readdirSync(join(dir, base)).sort()) { const rel = base ? base + '/' + n : n, st = statSync(join(dir, rel)); if (st.isDirectory()) out.push(...walk(dir, rel)); else out.push(rel); }
  return out;
}

// ---- the pieces the preview gets instead of the game's own -------------------------------------------------------------
// the page's storage: classic script, runs before any module. Only its own keys exist for the game (get/set/remove, and
// key/length/clear see nothing else). A cap keeps the preview from filling the storage the live game shares with it.
export const storeScript = (prefix = PREFIX) => `/*preview-store*/(function () {
  var P = ${JSON.stringify(prefix)}, CAP = 1500000, used = -1, L = function () { return window.localStorage; };
  var own = function () { var s = L(), o = []; for (var i = 0; i < s.length; i++) { var k = s.key(i); if (k && k.indexOf(P) === 0) o.push(k); } return o; };
  var size = function () { if (used < 0) { var s = L(), ks = own(); used = 0; for (var i = 0; i < ks.length; i++) used += ks[i].length + (s.getItem(ks[i]) || '').length; } return used; };
  window.${STORE} = {
    getItem: function (k) { return L().getItem(P + k); },
    setItem: function (k, v) { v = String(v); var s = L(), old = s.getItem(P + k), d = v.length - (old == null ? -(P + k).length : old.length); if (size() + d > CAP) throw new Error('preview storage is full'); s.setItem(P + k, v); used += d; },
    removeItem: function (k) { var s = L(), old = s.getItem(P + k); if (old != null) { size(); s.removeItem(P + k); used -= (P + k).length + old.length; } },
    key: function (i) { var k = own()[i]; return k == null ? null : k.slice(P.length); },
    get length() { return own().length; },
    clear: function () { var s = L(), ks = own(); for (var i = 0; i < ks.length; i++) s.removeItem(ks[i]); used = 0; }
  };
  try { if (window.${STORE}.getItem('cs:settings:v1') == null) window.${STORE}.setItem('cs:settings:v1', '{"fps":2}'); } catch (e) { /* storage off: the game runs without saving */ }
})();/*end preview-store*/`;
const TAG_CSS = '#pvTag{position:fixed;right:0;top:50%;transform:translateY(-50%);writing-mode:vertical-rl;font:800 11px/1 system-ui,sans-serif;letter-spacing:.28em;padding:10px 4px;background:#f2a33a;color:#14171c;border-radius:6px 0 0 6px;opacity:.85;z-index:450;pointer-events:none}'
  + '#mTop,#hDl{display:none!important}';   // the top-up and "Download / install" buttons: nothing to buy or install in a preview
const ROBOTS = '<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">';
const CSP_LIVE = "connect-src 'self' wss: https:;", CSP_PREVIEW = "connect-src 'self' wss:;";

function pageFor(html) {
  let s = html;
  s = once(s, '<meta charset="utf-8">', '<meta charset="utf-8">' + ROBOTS, 'index.html head');
  s = once(s, CSP_LIVE, CSP_PREVIEW, 'index.html CSP');   // multiplayer relays are wss; with https gone the browser itself refuses any call to an account or wallet server
  s = once(s, '</head>', `<style>${TAG_CSS}</style>\n</head>`, 'index.html head end');
  s = once(s, '<div id="bdErr"></div>', '<div id="bdErr"></div>\n<div id="pvTag" aria-hidden="true">PREVIEW</div>', 'index.html error box');
  s = once(s, '<script type="module">', `<script>\n${storeScript()}\n</script>\n<script type="module">`, 'index.html module script');
  s = once(s, 'document.title = cfg.title;', "document.title = cfg.title + ' (preview)'; document.getElementById('pvTag').textContent = 'PREVIEW ' + cfg.preview.build;", 'index.html title line');
  return s;
}
const DOOR = `<!doctype html><html lang="en"><head><meta charset="utf-8">${ROBOTS}<title>KYS:GO preview</title><meta http-equiv="refresh" content="1;url=play/"></head>
<body style="background:#000;color:#ccc;font:14px system-ui,sans-serif"><script>location.replace('play/' + location.search + location.hash);</script><a href="play/" style="color:#f2a33a">Open the preview</a></body></html>
`;
// same exported names as the real module and none of its code: nothing in it can reach a wallet or a payment. The wallet's
// refuse out loud (only a signed-in player ever got to them); the top-up screen's do nothing (its one button is hidden, and
// an error from a click would put the page's red crash text on screen)
async function standIn(file, what, quiet) {
  const names = Object.keys(await import(pathToFileURL(file).href)).filter((n) => n !== 'default').sort();
  return `// PREVIEW: ${what} is switched off in the preview. This file stands in for the game's own; every entry point ${quiet ? 'does nothing' : 'refuses'}.\nconst off = () => ${quiet ? 'null' : `{ throw new Error(${JSON.stringify(what + ' is switched off in the preview')}); }`};\n${names.map((n) => `export const ${n} = off;`).join('\n')}\n`;
}

// what must be true of the game before a preview can be cut from it (each is a premise one of the six points rests on)
function premises(src) {
  const rd = (p) => readFileSync(join(src, p), 'utf8'), g = rd('kysgo/game.js'), ui = rd('kysgo/ui.js'), be = rd('kysgo/backend.js'), net = rd('sdk/net.js'), bad = [];
  const need = (ok, m) => { if (!ok) bad.push(m); };
  need(g.includes('if (!smoke && !cfg.preview) {'), 'game.js no longer skips the install block for cfg.preview');
  need(g.includes("SET_KEY = 'cs:settings:v1'") && /data-k="fps">.*<option value="2">Detail/.test(ui), 'the settings key or the Show FPS "Detail" option moved (the preview starts with it on)');
  need(ui.includes('id="mTop"') && ui.includes('id="hDl"'), 'ui.js: the top-up (#mTop) or download (#hDl) button changed id (the preview hides them)');
  need(ui.includes("import * as WAL from './wallet.js'") && ui.includes("import { topUp as sdkTopUp } from '../sdk/topup.js'"), 'ui.js imports wallet.js / topup.js differently (the stand-ins assume these two lines)');
  need(be.includes('this.cloud = !!(cfg.backend && cfg.backend.url && cfg.backend.anonKey)') && be.includes('get signedIn() { return this.cloud && !!this.sess; }'), 'backend.js: a config without `backend` no longer means a local profile');
  need(be.includes("rpc(fn, args = {}) { return this.req('/rest/v1/rpc/' + fn, args); }") && be.includes('const b = this.cfg.backend, h = { apikey: b.anonKey'), 'backend.js: server calls no longer all pass through req(), which needs cfg.backend');
  let admins = 0; for (const f of walk(join(src, 'kysgo')).filter((f) => f.endsWith('.js'))) admins += (rd('kysgo/' + f).match(/\.admin\s*=(?!=)/g) || []).length;
  need(admins === 1 && be.includes('this.admin = !!p.admin;'), 'admin is set somewhere other than the signed-in sync() in backend.js');
  need(net.split(`const APP = '${APP_LIVE}';`).length === 2 && net.includes('({ appId: APP }, room)') && net.includes("gameId + '/lobby'") && net.includes("gameId + '/' + code"), 'sdk/net.js names rooms differently');
  if (bad.length) fail('the game changed under the preview tool:\n  - ' + bad.join('\n  - '));
}

// ---- build ---------------------------------------------------------------------------------------------------------
export async function build({ src = ROOT, out, name, codeOnly = false, replace = false, quiet = true } = {}) {
  if (!out) fail('no --out folder');
  name = name || 'next-' + randomBytes(4).toString('hex');
  if (!NAME_RE.test(name)) fail(`the folder name must look like next-1a2b3c4d (got "${name}")`);
  premises(src);
  const dir = join(out, name); if (existsSync(dir)) { if (replace) rmSync(dir, { recursive: true, force: true }); else fail(dir + ' already exists (--update rebuilds it)'); }
  const files = new Map();   // path in the folder -> Buffer
  for (const [from, to] of [['kysgo', 'play'], ['sdk', 'sdk']]) for (const rel of walk(join(src, from))) {
    const key = from + '/' + rel, e = ext(rel);
    if (rel.split('/').some((p) => p.startsWith('.'))) fail('hidden file in the game folder: ' + key);
    if (key in LEFT_OUT || REWRITTEN.has(key) || e === 'sql') continue;
    if (!TEXT.has(e) && !HEAVY.has(e)) fail(`${key}: a kind of file this tool does not know (.${e}); add it to make.mjs on purpose or remove it`);
    if (codeOnly && HEAVY.has(e)) continue;
    let b = readFileSync(join(src, key));
    if (e === 'js' || e === 'html') { const s0 = b.toString('utf8'); let s = s0.replace(/\blocalStorage\b/g, STORE); if (key === 'sdk/net.js') s = once(s, `const APP = '${APP_LIVE}';`, `const APP = '${APP_PREVIEW}';`, 'sdk/net.js app id'); if (s !== s0) b = Buffer.from(s, 'utf8'); }
    files.set(to + '/' + rel, b);
  }
  files.set('play/wallet.js', Buffer.from(await standIn(join(src, 'kysgo/wallet.js'), 'The wallet')));
  files.set('sdk/topup.js', Buffer.from(await standIn(join(src, 'sdk/topup.js'), 'Top-up', true)));
  files.set('play/index.html', Buffer.from(pageFor(readFileSync(join(src, 'kysgo/index.html'), 'utf8'))));
  files.set('index.html', Buffer.from(DOOR));
  // the build id: the same files give the same id. It names the online rooms, so two different builds never share a match
  const paths = [...files.keys()].sort(), id = sha(paths.map((p) => p + '\0' + sha(files.get(p)) + '\n').join('')).slice(0, 8);
  const c0 = JSON.parse(readFileSync(join(src, 'kysgo/config.json'), 'utf8')), cfg = {};
  for (const k of Object.keys(c0)) { if (CFG_KEEP.includes(k)) cfg[k] = c0[k]; else if (k !== 'id' && k !== 'backend' && k !== 'topup') fail(`config.json has a key this tool does not know ("${k}"): decide in make.mjs whether the preview may carry it`); }
  cfg.id = 'kysgo-preview-' + id; cfg.preview = { build: id, store: PREFIX };
  files.set('play/config.json', Buffer.from(JSON.stringify(cfg, null, 1) + '\n'));
  const list = [...files.keys()].sort().map((p) => [p, files.get(p).length, sha(files.get(p))]);
  files.set('build.json', Buffer.from(JSON.stringify({ build: id, codeOnly: codeOnly || undefined, files: list }) + '\n'));
  for (const [p, b] of files) { const f = join(dir, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, b); }
  const bytes = [...files.values()].reduce((a, b) => a + b.length, 0);
  if (!quiet) console.log(`built ${name} (build ${id}): ${files.size} files, ${(bytes / 1048576).toFixed(1)} MB`);
  return { dir, name, build: id, files: files.size, bytes };
}

// ---- read the folder back: every rule, from the files as they would be served -------------------------------------
const SHARED = [/\blocalStorage\b/, /\bsessionStorage\b/, /\bindexedDB\b/, /\bcaches\s*\.\s*(?:open|keys|match|delete|has)\b/, /\bdocument\s*\.\s*cookie\b/, /\bBroadcastChannel\b/, /\bSharedWorker\b/];
export function verify(dir, { src = ROOT } = {}) {
  const bad = [], need = (ok, m) => { if (!ok) bad.push(m); }, all = walk(dir), rd = (p) => readFileSync(join(dir, p), 'utf8'), has = (p) => all.includes(p);
  const name = posix.basename(dir.split('\\').join('/'));
  need(NAME_RE.test(name), 'folder name is not next-<8 hex>');
  for (const p of ['index.html', 'play/index.html', 'play/config.json', 'play/game.js', 'play/wallet.js', 'sdk/net.js', 'sdk/topup.js', 'build.json']) need(has(p), 'missing ' + p);
  if (bad.length) return bad;
  // 1. hidden from search engines, and nothing else in the folder is a page
  for (const p of all.filter((f) => f.endsWith('.html'))) { need(p === 'index.html' || p === 'play/index.html', 'unexpected page ' + p); need(rd(p).includes(ROBOTS), p + ' has no noindex,nofollow'); }
  // 2. nothing shared with the live game: no service worker or manifest, and no way to browser storage except through the prefixed store
  for (const p of all) { const b = posix.basename(p), e = ext(p);
    need(!/^(sw|service-?worker)\.js$/i.test(b) && p !== 'play/manifest.json' && !/\.webmanifest$/.test(b), 'must not ship ' + p);   // (models/manifest.json is the model list, not an app manifest)
    need(TEXT.has(e) || HEAVY.has(e), 'unknown kind of file ' + p); need(!p.split('/').some((x) => x.startsWith('.')), 'hidden file ' + p); }
  const page = rd('play/index.html'), a = page.indexOf('/*preview-store*/'), z = page.indexOf('/*end preview-store*/');
  need(a > 0 && z > a && page.indexOf('<script type="module">') > z, 'the store script is missing or comes after the game module');
  need(page.slice(a, z).includes(`var P = ${JSON.stringify(PREFIX)}`), 'the store does not use the preview prefix');
  for (const p of all.filter((f) => /\.(js|html)$/.test(f))) { let s = rd(p); if (p === 'play/index.html') s = s.slice(0, a) + s.slice(z);
    for (const re of SHARED) need(!re.test(s), `${p} reaches shared browser state directly (${re.source})`); }
  const g = rd('play/game.js'), g0 = g.indexOf('if (!smoke && !cfg.preview) {'), g1 = g.indexOf('let S = loadSet();');
  need(g0 > 0 && g1 > g0, 'game.js: the install block is not behind cfg.preview');
  const INST = /serviceWorker|beforeinstallprompt|['"`]manifest\.json['"`]|rel\s*=\s*['"]?manifest/g, inBlock = (g.slice(g0, g1).match(INST) || []).length;
  for (const p of all.filter((f) => /\.(js|html)$/.test(f))) need((rd(p).match(INST) || []).length === (p === 'play/game.js' ? inBlock : 0), p + ' mentions the service worker or app manifest outside the block cfg.preview switches off');
  need(inBlock >= 3, 'game.js: the install block no longer holds the service worker and manifest lines (the check is stale)');
  // 3 + 4. its own rooms; no account server, no payment details, no way to call out
  let cfg = {}; try { cfg = JSON.parse(rd('play/config.json')); } catch (e) { bad.push('config.json does not parse'); }
  need(cfg.preview && cfg.preview.store === PREFIX && /^[0-9a-f]{8}$/.test(cfg.preview.build || ''), 'config.json has no preview block');
  need(cfg.id === 'kysgo-preview-' + (cfg.preview || {}).build, 'config.json id is not the preview room name');
  need(!('backend' in cfg) && !('topup' in cfg) && Object.keys(cfg).every((k) => CFG_KEEP.includes(k) || k === 'id' || k === 'preview'), 'config.json carries more than the preview may');
  const net = rd('sdk/net.js'); need(net.includes(`const APP = '${APP_PREVIEW}';`) && !net.includes(APP_LIVE), 'sdk/net.js still uses the live app id');
  for (const p of ['play/wallet.js', 'sdk/topup.js']) { const s = rd(p); need(s.startsWith('// PREVIEW: ') && s.includes('is switched off in the preview') && s.length < 2000 && !/fetch\s*\(|crypto\.|solana|createElement|import\b/.test(s), p + ' is not the refusing stand-in'); }
  need(!has('sdk/qrcode.js'), 'sdk/qrcode.js is shipped');
  need(page.includes(CSP_PREVIEW) && !page.includes('https:;') && /<meta http-equiv="Content-Security-Policy"/.test(page), 'the page still allows https calls to other sites');
  if (src && existsSync(join(src, 'kysgo/config.json'))) { const c0 = JSON.parse(readFileSync(join(src, 'kysgo/config.json'), 'utf8')), words = [];
    need(cfg.id !== c0.id, 'config.json id equals the live game id');
    (function leaf(v) { if (typeof v === 'string') { if (v.length >= 6) words.push(v); try { const h = new URL(v).host; if (h) words.push(h); } catch (e) { /* not an address */ } } else if (v && typeof v === 'object') Object.values(v).forEach(leaf); })([c0.backend, c0.topup]);
    for (const p of all.filter((f) => TEXT.has(ext(f)))) { const s = rd(p); for (const w of words) need(!s.includes(w), `${p} contains a value from the live config's backend/topup block ("${w.slice(0, 12)}...")`); } }
  // every module the page loads is inside the folder
  const seen = new Set(), todo = []; for (const m of page.matchAll(/\bfrom\s*['"]([^'"\n]+)['"]/g)) todo.push(['play/index.html', m[1]]);
  while (todo.length) { const [from, spec] = todo.pop();
    if (!/^\.\.?\//.test(spec)) { bad.push(`${from} imports "${spec}", which is not a file in the folder`); continue; }
    const p = posix.normalize(posix.join(posix.dirname(from), spec)); if (p.startsWith('..')) { bad.push(`${from} imports "${spec}" from outside the folder`); continue; }
    if (seen.has(p)) continue; seen.add(p); if (!has(p)) { bad.push(`${from} imports ${p}, which is not shipped`); continue; }
    const src = p === 'play/game.js' ? g.slice(0, g0) + g.slice(g1) : rd(p);   // (game.js's install block never runs in a preview: cfg.preview skips it, so what it loads is not shipped)
    for (const m of src.matchAll(/(?:^|[;}\n])\s*(?:import|export)\b[^'"\n;]*?\bfrom\s*['"]([^'"\n]+)['"]|(?:^|[;}\n])\s*import\s*['"]([^'"\n]+)['"]|\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g)) todo.push([p, m[1] || m[2] || m[3]]); }
  need(seen.has('play/game.js') && seen.has('sdk/net.js') && seen.has('sdk/three.module.min.js') && seen.has('play/backend.js'), 'the import walk did not reach the game (the check itself is broken)');
  for (const p of all.filter((f) => /\.(js|html)$/.test(f) && !/\.min\.js$/.test(f))) need(!/['"`]\/(?:kysgo|sdk|docs)\//.test(rd(p)), p + ' names a live folder by absolute path');
  // 6. the tag, and the numbers the owner reads
  need(page.includes('<div id="pvTag" aria-hidden="true">PREVIEW</div>') && page.includes('#pvTag{position:fixed') && page.includes('#mTop,#hDl{display:none!important}'), 'the PREVIEW tag or the hidden buttons are missing');
  need(page.slice(a, z).includes(`setItem('cs:settings:v1', '{"fps":2}')`), 'Show FPS does not start on Detail');
  // the folder is exactly what build.json lists
  let B = {}; try { B = JSON.parse(rd('build.json')); } catch (e) { bad.push('build.json does not parse'); }
  const listed = new Map((B.files || []).map((f) => [f[0], f])); need(B.build === (cfg.preview || {}).build, 'build.json and config.json disagree on the build id');
  for (const p of all) if (p !== 'build.json') { const f = listed.get(p); if (!f) bad.push(p + ' is not in build.json'); else { const b = readFileSync(join(dir, p)); if (b.length !== f[1] || sha(b) !== f[2]) bad.push(p + ' differs from build.json'); } }
  for (const p of listed.keys()) need(has(p), p + ' is listed in build.json and missing');
  return bad;
}

// ---- keys and personal details ---------------------------------------------------------------------------------------
// Shapes, not a list of anyone's details (this file is public too). Text files get every rule; pictures, sound and
// models only the shapes that cannot occur by chance, plus a GPS block in a photo's EXIF.
const TLD = '(?:com|org|net|edu|gov|io|co|us|uk|de|dev|app|me|info|biz|xyz|gg|ai)';
const RULES = [
  ['email', new RegExp(`[A-Za-z0-9][A-Za-z0-9._%+-]{1,63}@[A-Za-z0-9][A-Za-z0-9-]{1,62}(?:\\.[A-Za-z0-9-]{2,})*\\.${TLD}\\b`, 'g'), 1],
  ['email', /[A-Za-z0-9][A-Za-z0-9._%+-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g, 0],
  ['key', /\b(?:sb_(?:publishable|secret)_[A-Za-z0-9_-]{16,}|[srp]k_(?:live|test)_[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[abprs]-[A-Za-z0-9-]{10,}|hf_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{24,})\b/g, 1],
  ['token', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, 1],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g, 1],
  ['account server', /https?:\/\/[a-z0-9-]+\.(?:supabase\.(?:co|in)|firebaseio\.com|firebaseapp\.com|herokuapp\.com)\b/g, 1],
  ['phone', /(?<![\w.+-])(?:\+?1[ .-]?)?(?:\(\d{3}\)[ .-]?|\d{3}[ .-])\d{3}[ .-]\d{4}(?![\w.-])/g, 0],
  ['phone', /(['"`])\+?1?\d{10}\1/g, 0],
  ['street address', /\b\d{1,5} (?:[NSEW]\.? )?[A-Z][a-z]+ (?:St|Street|Ave|Avenue|Blvd|Boulevard|Rd|Road|Dr|Drive|Ln|Lane|Ct|Court|Pl|Place|Hwy|Highway)\b/g, 0],
  ['wallet or key', /(['"`])(?=[1-9A-HJ-NP-Za-km-z]*[0-9])(?=[1-9A-HJ-NP-Za-km-z]*[a-z])(?=[1-9A-HJ-NP-Za-km-z]*[A-Z])[1-9A-HJ-NP-Za-km-z]{32,88}\1/g, 0],
  ['cash tag', /(?<![\w$\\])\$[a-z][a-z0-9]{5,19}(?![\w$({.[])/g, 0],
  ['secret value', /\b(?:api[_-]?key|apikey|anon[_-]?key|secret|passw(?:or)?d|access[_-]?token|private[_-]?key)["']?\s*[:=]\s*(['"`])[^'"`\s]{12,}\1/gi, 0],
];
const GPS_BE = Buffer.from([0x88, 0x25, 0x00, 0x04, 0x00, 0x00, 0x00, 0x01]), GPS_LE = Buffer.from([0x25, 0x88, 0x04, 0x00, 0x01, 0x00, 0x00, 0x00]);   // the EXIF tag that points at a GPS block
export function scan(dir, files = walk(dir)) {   // -> Map of "kind: text" -> first file it was seen in
  const out = new Map(), add = (k, t, f) => { const key = k + ': ' + t; if (!out.has(key)) out.set(key, f); };
  for (const f of files) { const e = ext(f), text = TEXT.has(e), b = readFileSync(join(dir, f)), s = b.toString(text ? 'utf8' : 'latin1');
    for (const [kind, re, anywhere] of RULES) if (text || anywhere) for (const m of s.matchAll(re)) add(kind, m[0], f);
    if (['jpg', 'webp', 'png'].includes(e) && b.includes('Exif') && (b.includes(GPS_BE) || b.includes(GPS_LE))) add('photo with a GPS position', f, f);
    for (const [kind, re, anywhere] of RULES) if (anywhere) for (const m of f.matchAll(re)) add(kind + ' in a file name', m[0], f); }
  return out;
}
// what the preview holds that the live game (liveDirs: folders already served) does not; allow: exact "kind: text" lines someone has read and accepted
export function newFindings(dir, liveDirs = [], allow = []) {
  const known = new Set(allow); for (const d of liveDirs) if (existsSync(d)) for (const k of scan(d).keys()) known.add(k);
  return [...scan(dir)].filter(([k]) => !known.has(k)).map(([k, f]) => `${k}  (${f})`);
}
// the site must not point at the folder: robots.txt and sitemaps are only READ (never written), pages and lists too
export function siteMentions(siteDir, name) {
  const bad = []; if (!existsSync(siteDir)) return bad;
  for (const n of readdirSync(siteDir)) { const p = join(siteDir, n); if (!statSync(p).isFile() || !/\.(txt|xml|html|json|md)$/i.test(n) && n !== 'CNAME') continue;
    const s = readFileSync(p, 'utf8'); if (s.includes(name) || (/^(robots\.txt|sitemap.*\.xml)$/i.test(n) && /\bnext-[0-9a-f]{8}\b/.test(s))) bad.push(`${n} names the preview folder`); }
  return bad;
}

// ---- command line ----------------------------------------------------------------------------------------------------
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const A = process.argv.slice(2), opt = (k) => { const i = A.indexOf('--' + k); return i < 0 ? null : A[i + 1] && !A[i + 1].startsWith('--') ? A[i + 1] : true; };
  (async () => {   // (not a top-level await: place.mjs imports this file back)
    const out = opt('out'), place = opt('place'), siteDir = opt('site-dir') === true || !opt('site-dir') ? '.' : opt('site-dir');
    if (!out || out === true) { console.error('usage: node tools/preview/make.mjs --out DIR [--name next-xxxxxxxx] [--live DIR] [--code-only] [--update] [--place CHECKOUT [--site-dir docs] [--as "name <email>"] [--push]]'); process.exit(2); }
    if (place && opt('code-only')) fail('a --code-only build has no pictures or sound: it is for the checks, never for the site');
    // what goes up is a commit of this tree, not half-done work in it (read-only git, in the tree this tool sits in)
    let note = ''; if (place) { const git = (...a) => execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); let dirty = null; try { dirty = git('status', '--porcelain', '--', 'kysgo', 'sdk'); note = 'Built from ' + git('rev-parse', '--short', 'HEAD') + '.'; } catch (e) { fail('the tree this tool sits in is not a git checkout, so there is no commit to say the preview was built from'); }
      if (dirty) fail('kysgo/ or sdk/ here has uncommitted changes: commit or drop them first, so the preview is a known commit'); }
    const live = []; for (const d of [place, opt('live')]) if (d && d !== true) for (const s of ['kysgo', 'sdk', 'docs/kysgo', 'docs/sdk']) if (existsSync(join(d, s))) live.push(join(d, s));
    const r = await build({ out, name: opt('name') === true ? null : opt('name'), codeOnly: !!opt('code-only'), replace: !!opt('update'), quiet: false });
    const stop = (what, list) => { if (list.length) { rmSync(r.dir, { recursive: true, force: true }); fail(`${what}:\n  - ${list.join('\n  - ')}\n(the folder was removed again)`); } };
    stop('the built folder breaks a rule', verify(r.dir));
    const allow = existsSync(join(HERE, 'allow.json')) ? JSON.parse(readFileSync(join(HERE, 'allow.json'), 'utf8')).allow || [] : [];
    stop(live.length ? 'the preview would serve something the live game does not, that looks like a key or personal details' : 'something in the preview looks like a key or personal details (no --live folder was given to compare with)', newFindings(r.dir, live, allow));
    console.log(`checked: storage, service worker, rooms, accounts, page, file list; nothing that looks like a key or personal details${live.length ? ' beyond what ' + live[0] + ' already serves' : ''}`);
    console.log(`folder: ${r.dir}`);
    if (place && place !== true) { const { placeFolder } = await import('./place.mjs'); await placeFolder({ from: r.dir, repo: place, siteDir, update: !!opt('update'), as: opt('as') === true ? null : opt('as'), push: !!opt('push'), note }); }
  })().catch((e) => { console.error(String(e.message || e)); process.exit(1); });
}
