// Puts a built preview folder (tools/preview/make.mjs) into a CLEAN checkout of the site's branch as one commit that
// touches nothing outside that folder, and pushes only with --push. Used by make.mjs --place, or on its own:
//   node tools/preview/place.mjs --from DIR/next-xxxxxxxx --repo CHECKOUT_OF_MAIN [--site-dir docs] [--update] [--as "name <email>"] [--push]
// It refuses when: the checkout is not on the site's branch, not clean, or (with --push) behind the server; the folder
// breaks one of the preview's rules; any file of the site names the folder (robots.txt and sitemaps are only read,
// never written); another preview folder is already there; or the staged change holds a path outside the folder.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, cpSync, realpathSync, statSync } from 'node:fs';
import { join, resolve, basename, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verify, siteMentions, NAME_RE } from './make.mjs';
const fail = (m) => { throw new Error('preview: ' + m); };

export async function placeFolder({ from, repo, siteDir = '.', update = false, as = null, push = false, branch = 'main', note = '', log = console.log } = {}) {
  if (!from || !repo) fail('place needs --from (the built folder) and --repo (a clean checkout of the site)');
  from = resolve(from); repo = resolve(repo); const name = basename(from);
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 }).replace(/\n$/, '');
  const bad = verify(from); if (bad.length) fail('the folder breaks a rule:\n  - ' + bad.join('\n  - '));
  if (JSON.parse(readFileSync(join(from, 'build.json'), 'utf8')).codeOnly) fail('this is a --code-only build (no pictures or sound): never for the site');
  let top; try { top = realpathSync(git('rev-parse', '--show-toplevel')); } catch (e) { fail(repo + ' is not a git checkout'); }
  if (top !== realpathSync(repo)) fail('--repo must be the top folder of the checkout (' + top + ')');
  const on = git('rev-parse', '--abbrev-ref', 'HEAD'); if (on !== branch) fail(`the checkout is on "${on}", not "${branch}"`);
  if (git('status', '--porcelain')) fail('the checkout is not clean (git status shows changes or stray files): start from a fresh clone');
  if (push) { git('fetch', '-q', 'origin', branch); if (git('rev-parse', 'HEAD') !== git('rev-parse', 'FETCH_HEAD')) fail(`the checkout is not at origin/${branch}: pull first (nothing was changed)`); }
  const site = join(repo, siteDir), rel = posix.normalize(posix.join(siteDir.split('\\').join('/'), name)), target = join(site, name);
  if (!existsSync(join(site, 'index.html'))) fail(`${site} has no index.html: it does not look like the folder the site is served from`);
  // a service worker at the top of the site would control the preview's pages too (the live game's own sits in its folder and does not)
  if (readdirSync(site).some((n) => /^(sw|service-?worker)\.js$/i.test(n)) || /serviceWorker/.test(readFileSync(join(site, 'index.html'), 'utf8'))) fail('the site has a service worker at its top level: it would also cache and control the preview (nothing was changed)');
  const others = readdirSync(site).filter((n) => NAME_RE.test(n) && n !== name && statSync(join(site, n)).isDirectory());
  if (others.length) fail(`another preview folder is already there (${others.join(', ')}): rebuild with --name ${others[0]} and --update to replace it in place, or have it removed first`);
  if (existsSync(target) && !update) fail(`${rel} is already there: pass --update to replace it (the commit then changes only files inside it)`);
  if (!existsSync(target) && update) fail(`--update, but ${rel} is not there yet`);
  const named = siteMentions(site, name); let grep = ''; try { grep = git('grep', '-l', '-F', '-e', name, '--', '.', `:(exclude)${rel}`); } catch (e) { grep = ''; }   // git grep exits 1 when nothing matches
  if (grep) named.push(...grep.split('\n').map((f) => f + ' names the preview folder'));
  if (named.length) fail('the site already points at this folder name, so it would not be unlinked:\n  - ' + [...new Set(named)].join('\n  - '));
  const undo = () => { try { git('reset', '-q', '--', rel); } catch (e) { /* nothing staged */ } if (update) { try { git('checkout', '-q', '--', rel); git('clean', '-fdq', '--', rel); } catch (e) { /* as far as it goes */ } } else rmSync(target, { recursive: true, force: true }); };
  if (update) rmSync(target, { recursive: true, force: true });
  cpSync(from, target, { recursive: true });
  try {
    const bad2 = verify(target); if (bad2.length) fail('the copy in the checkout breaks a rule:\n  - ' + bad2.join('\n  - '));
    if (readFileSync(join(target, 'build.json'), 'utf8') !== readFileSync(join(from, 'build.json'), 'utf8')) fail('the copy differs from the built folder');
    git('add', '-A', '--', rel);
    const staged = git('diff', '--cached', '--name-status', '--no-renames').split('\n').filter(Boolean).map((l) => l.split('\t'));
    if (!staged.length) fail('nothing to commit: the folder in the checkout is already this build');
    const out = staged.filter(([st, p]) => !p.startsWith(rel + '/') || (!update && st !== 'A'));
    if (out.length) fail('the change would touch more than the one folder:\n  - ' + out.slice(0, 20).map((x) => x.join(' ')).join('\n  - '));
    const stray = git('status', '--porcelain').split('\n').filter((l) => l && !l.slice(3).replace(/^"|"$/g, '').startsWith(rel + '/'));
    if (stray.length) fail('something outside the folder changed:\n  - ' + stray.slice(0, 20).join('\n  - '));
    // commits as the owner: the author of the branch's latest commit when that is the owner's account, else --as says who
    let who = as ? (as.match(/^\s*(.+?)\s*<([^<>\s]+)>\s*$/) || []).slice(1) : git('log', '-1', '--format=%an%x09%ae').split('\t');
    if (who.length !== 2 || !who[0] || !who[1]) fail('--as must look like "name <email>"');
    if (!as && who[0] !== 'sodaro-coder') fail(`the latest commit on ${branch} is by "${who[0]}", not the owner's account: pass --as "name <email>" for the owner`);
    git('-c', 'user.name=' + who[0], '-c', 'user.email=' + who[1], 'commit', '-q', '-m', (update ? 'Update the preview build of KYS:GO (changes only inside its folder)' : 'Add a preview build of KYS:GO in its own folder (not linked from the site)') + (note ? '\n\n' + note : ''));
    const made = git('show', '--name-status', '--no-renames', '--format=', 'HEAD').split('\n').filter(Boolean).map((l) => l.split('\t'));
    if (made.some(([st, p]) => !p.startsWith(rel + '/')) || git('status', '--porcelain') || git('rev-list', '--count', 'HEAD^..HEAD') !== '1') fail('the commit is not what was checked: do not push; reset the checkout');
    log(`committed ${git('rev-parse', '--short', 'HEAD')} on ${branch} as ${who[0]}: ${made.length} files, all inside ${rel}/ (${made.filter(([st]) => st === 'A').length} added, ${made.filter(([st]) => st === 'M').length} changed, ${made.filter(([st]) => st === 'D').length} removed); nothing else in the checkout changed`);
  } catch (e) { if (!/the commit is not what was checked/.test(String(e.message))) undo(); throw e; }
  const host = existsSync(join(site, 'CNAME')) ? readFileSync(join(site, 'CNAME'), 'utf8').trim() : 'THE-SITE';
  if (push) { git('push', '-q', 'origin', `HEAD:${branch}`); log(`pushed to origin/${branch}. The address, once the site has rebuilt (a minute or more): https://${host}/${name}/`); }
  else log(`NOT pushed. To publish: git -C ${repo} push origin HEAD:${branch}   (then the address is https://${host}/${name}/)`);
  log(`then check what is served: node tools/preview/check.mjs --site https://${host} --built ${from} --repo ${repo}${siteDir === '.' ? '' : ' --site-dir ' + siteDir}`);
  return { name, rel, commit: git('rev-parse', 'HEAD') };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const A = process.argv.slice(2), opt = (k) => { const i = A.indexOf('--' + k); return i < 0 ? null : A[i + 1] && !A[i + 1].startsWith('--') ? A[i + 1] : true; };
  const s = (k) => (typeof opt(k) === 'string' ? opt(k) : null);
  placeFolder({ from: s('from'), repo: s('repo'), siteDir: s('site-dir') || '.', update: !!opt('update'), as: s('as'), push: !!opt('push') }).catch((e) => { console.error(String(e.message || e)); process.exit(1); });
}
