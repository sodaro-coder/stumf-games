// The release list for the installed app (kysgo/sw.js): every file the game serves, with a content hash, so a phone can
// take a whole release or nothing, and never run old and new files together. Run it before every publish:
//   node tools/app/release.mjs           writes kysgo/precache.json and kysgo/release.json
//   node tools/app/release.mjs --check   exits 1 (and says which files) when the committed list no longer matches the files
// Paths are relative to kysgo/ (the service worker's folder); the shared engine files are listed as ../sdk/*.js.
// core = fetched and checked before a release may start (code, data, the page); every other file is fetched the first
// time the game asks for it and kept, and on the next release only the files a phone already holds are fetched again.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const HASH_LEN = 20;   // hex digits of SHA-256 kept per file (80 bits: a collision between two builds is not a real risk)
// never listed: the service worker itself (the browser updates it on its own), the two lists, database scripts, notes
const SKIP = /^(sw\.js|precache\.json|release\.json)$|\.(sql|txt|md)$|(^|\/)\./;
const CORE = /\.(js|json|html)$/;
export const hashOf = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, HASH_LEN);
// the release id: a hash of the sorted list itself, so the same files always give the same id and the service worker can
// tell a torn or half-served list from a whole one (it recomputes this from the entries it got)
export const relOf = (files) => createHash('sha256').update(files.map((f) => f.join(' ')).join('\n')).digest('hex').slice(0, 12);
function walk(dir, base = '') {
  const out = [];
  for (const n of readdirSync(join(dir, base)).sort()) { const rel = base ? base + '/' + n : n, st = statSync(join(dir, rel)); if (st.isDirectory()) out.push(...walk(dir, rel)); else out.push(rel); }
  return out;
}
export function build(root = ROOT) {
  const files = [];
  for (const rel of walk(join(root, 'kysgo'))) { if (SKIP.test(rel)) continue; const b = readFileSync(join(root, 'kysgo', rel)); files.push([rel, hashOf(b), b.length, CORE.test(rel) ? 1 : 0]); }
  for (const rel of walk(join(root, 'sdk'))) { if (!rel.endsWith('.js')) continue; const b = readFileSync(join(root, 'sdk', rel)); files.push(['../sdk/' + rel, hashOf(b), b.length, 1]); }
  files.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return { v: 1, rel: relOf(files), files };
}
// one entry per line: a merge conflict stays readable (and is resolved by running this tool again, never by hand)
export const text = (m) => '{"v":' + m.v + ',"rel":"' + m.rel + '","files":[\n' + m.files.map((f) => JSON.stringify(f)).join(',\n') + '\n]}\n';
export function stale(root = ROOT) {
  const m = build(root); let old = null; try { old = JSON.parse(readFileSync(join(root, 'kysgo/precache.json'), 'utf8')); } catch (e) { return { m, diff: ['kysgo/precache.json is missing or does not parse'] }; }
  const a = new Map(old.files.map((f) => [f[0], f[1]])), b = new Map(m.files.map((f) => [f[0], f[1]])), diff = [];
  for (const [p, h] of b) if (a.get(p) !== h) diff.push((a.has(p) ? 'changed ' : 'new ') + p);
  for (const p of a.keys()) if (!b.has(p)) diff.push('gone ' + p);
  let r = null; try { r = JSON.parse(readFileSync(join(root, 'kysgo/release.json'), 'utf8')); } catch (e) { /* missing */ }
  if (!r || r.rel !== m.rel) diff.push('kysgo/release.json does not name this release');
  if (old.rel !== relOf(old.files)) diff.push('kysgo/precache.json: its release id does not match its own list');
  return { m, diff };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) { const { m, diff } = stale(); if (diff.length) { console.log(`release list out of date (${diff.length}): ${diff.slice(0, 12).join(', ')}${diff.length > 12 ? ' ...' : ''}\nrun: node tools/app/release.mjs`); process.exit(1); } console.log('release list up to date: ' + m.rel + ' (' + m.files.length + ' files)'); }
  else { const m = build(); writeFileSync(join(ROOT, 'kysgo/precache.json'), text(m)); writeFileSync(join(ROOT, 'kysgo/release.json'), JSON.stringify({ v: 1, rel: m.rel, n: m.files.length }) + '\n');
    const core = m.files.filter((f) => f[3]), mb = (a) => (a.reduce((s, f) => s + f[2], 0) / 1e6).toFixed(1);
    console.log(`release ${m.rel}: ${m.files.length} files, ${mb(m.files)} MB; core ${core.length} files, ${mb(core)} MB`); }
}
