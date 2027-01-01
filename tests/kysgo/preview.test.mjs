// The hidden preview (tools/preview): a second copy of the game on the same site must never touch the live one. These
// checks build a preview from this tree (code only: no pictures or sound are copied) and then run BOTH builds against
// one stand-in for the browser's storage, one stand-in for the peer library, and a fetch that counts every call.
// Nothing here opens a connection, starts a browser or touches a real git checkout (the placing step is tried in a
// throw-away repository under the temp folder). What a real browser does with the page is NOT checked here.
import { check } from './env.mjs';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync, cpSync, existsSync, readdirSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = fileURLToPath(new URL('../../', import.meta.url)), T = await import(new URL('../../tools/preview/make.mjs', import.meta.url));
const { placeFolder } = await import(new URL('../../tools/preview/place.mjs', import.meta.url)), { checkSite } = await import(new URL('../../tools/preview/check.mjs', import.meta.url));
const url = (...p) => pathToFileURL(join(...p)).href;
const throws = async (fn) => { try { await fn(); return ''; } catch (e) { return String(e.message || e) || 'threw'; } };
// the browser's storage, whole (the preview's store asks for key() and length, which the shared stand-in lacks)
const mkStorage = () => { const d = new Map(); return { _d: d, get length() { return d.size; }, key: (i) => [...d.keys()][i] ?? null, getItem: (k) => (d.has(String(k)) ? d.get(String(k)) : null), setItem: (k, v) => { d.set(String(k), String(v)); }, removeItem: (k) => { d.delete(String(k)); }, clear: () => d.clear() }; };
const XBOX = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0', hardwareConcurrency: 8 };
// everything in one build that saves and can be reached without a page: the profile and session, the story save (read),
// the console's automatic quality, this device's own maps, the engine's own little store
async function play(root, game, cfg) {
  const { Profile } = await import(url(root, game, 'backend.js')), G = await import(url(root, game, 'graphics.js')), M = await import(url(root, game, 'mapedit.js')), E = await import(url(root, 'sdk/engine.js')), GM = await import(url(root, game, 'game.js'));
  const P = new Profile(cfg); P.d.name = 'Tester'; await P.reward('match', 120, 80); const sess = P.sess; P.signOut();
  new G.GraphicsSettingsManager(0, { navigator: XBOX }); M.deleteLocal('nothing'); E.save.set('name', 'Tester');
  return { P, coins: P.d.coins, sess, story: GM.storyProgress().unlocked, GM };
}
// a small copy of this tree that the tool can build from and a throw-away repository can hold: the code, plus one picture
function miniSite(dir) {
  for (const top of ['kysgo', 'sdk']) for (const f of T.walk(join(ROOT, top))) if (/\.(js|json|html|txt|sql)$/.test(f)) { mkdirSync(dirname(join(dir, top, f)), { recursive: true }); copyFileSync(join(ROOT, top, f), join(dir, top, f)); }
  writeFileSync(join(dir, 'kysgo/icon_192.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
  for (const f of ['index.html', 'games.json']) copyFileSync(join(ROOT, f), join(dir, f));
  writeFileSync(join(dir, 'CNAME'), 'site.invalid\n'); writeFileSync(join(dir, '.nojekyll'), '');
}

export default async function () {
  console.log('preview: a hidden copy that shares nothing with the live game');
  const tmp = mkdtempSync(join(tmpdir(), 'kysgo-preview-')), liveStore = globalThis.localStorage, liveFetch = globalThis.fetch;
  let calls = 0; const cfgLive = JSON.parse(readFileSync(join(ROOT, 'kysgo/config.json'), 'utf8'));
  try {
    const b = await T.build({ out: join(tmp, 'a'), codeOnly: true }), dir = b.dir, cfg = JSON.parse(readFileSync(join(dir, 'play/config.json'), 'utf8')), page = readFileSync(join(dir, 'play/index.html'), 'utf8');
    const text = (d) => T.walk(d).filter((f) => /\.(js|json|html|txt)$/.test(f)).map((f) => readFileSync(join(d, f), 'utf8')).join('\n');
    // ---- 1. its own folder, hard to guess, not indexed, not linked ----
    check('the folder gets a random name (next- and 8 hex) and the tool takes no other shape', T.NAME_RE.test(b.name) && /folder name/.test(await throws(() => T.build({ out: join(tmp, 'x'), name: 'kysgo-next', codeOnly: true }))), b.name);
    check('a fresh build passes every rule the tool checks', T.verify(dir).length === 0, T.verify(dir).slice(0, 3).join(' | '));
    check('both pages (the door and the game) tell search engines to stay out and send no referrer', [readFileSync(join(dir, 'index.html'), 'utf8'), page].every((s) => s.includes('<meta name="robots" content="noindex,nofollow">') && s.includes('<meta name="referrer" content="no-referrer">')));
    check('nothing in this tree links to a preview folder (pages, game list, readme)', ['index.html', 'games.json', 'README.md', 'kysgo/index.html'].every((f) => !/next-[0-9a-f]{8}/.test(readFileSync(join(ROOT, f), 'utf8'))));
    { const site = join(tmp, 'robots'); mkdirSync(site); writeFileSync(join(site, 'robots.txt'), `User-agent: *\nDisallow: /${b.name}/\n`); writeFileSync(join(site, 'sitemap.xml'), '<urlset></urlset>'); const before = readFileSync(join(site, 'robots.txt'), 'utf8');
      check('a robots.txt or sitemap that lists the folder is reported, and the tool only reads them', T.siteMentions(site, b.name).length === 1 && readFileSync(join(site, 'robots.txt'), 'utf8') === before && T.siteMentions(site, 'next-00000000').length === 1 && readdirSync(site).length === 2);
      writeFileSync(join(site, 'robots.txt'), 'User-agent: *\nAllow: /\n'); check('one that does not list it passes', T.siteMentions(site, b.name).length === 0); }
    { const again = await T.build({ out: join(tmp, 'b'), name: b.name, codeOnly: true });
      check('the same tree and name build the same folder byte for byte (only the name is random)', again.build === b.build && readFileSync(join(again.dir, 'build.json'), 'utf8') === readFileSync(join(dir, 'build.json'), 'utf8') && T.walk(dir).every((f) => readFileSync(join(dir, f)).equals(readFileSync(join(again.dir, f))))); }

    // ---- 2. storage: both builds against ONE browser storage ----
    const store = mkStorage(); globalThis.localStorage = store; globalThis.fetch = () => { calls++; return Promise.reject(new Error('no network in the checks')); };
    const shim = page.slice(page.indexOf('/*preview-store*/'), page.indexOf('/*end preview-store*/'));
    check('the copied code has no way to browser storage but the preview store', !/\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b/.test(text(dir).replace(shim, '')) && (text(dir).match(/\bkysgoPreviewStore\b/g) || []).length >= (text(join(ROOT, 'kysgo')) + text(join(ROOT, 'sdk'))).match(/\blocalStorage\b/g).length - (readFileSync(join(ROOT, 'kysgo/appshell.js'), 'utf8').match(/\blocalStorage\b/g) || []).length);   // (appshell.js, the installed-app shell, is left out of a preview)
    check('the live code never lists, clears or removes storage keys (so it cannot reach a key it does not name)', !/localStorage\s*\.\s*(clear|key|removeItem|length)\b|Object\.keys\(\s*localStorage/.test(text(join(ROOT, 'kysgo')) + readFileSync(join(ROOT, 'sdk/engine.js'), 'utf8') + readFileSync(join(ROOT, 'sdk/net.js'), 'utf8')));
    const L1 = await play(ROOT, 'kysgo', cfgLive), liveKeys = [...store._d.keys()];
    store.setItem('cs:session:v1', JSON.stringify({ access_token: 'LIVE', refresh_token: 'R' })); store.setItem('cs:story:v1', JSON.stringify({ unlocked: 9, best: {}, chars: {} })); store.setItem('cs:profile:v1', JSON.stringify({ ...JSON.parse(store.getItem('cs:profile:v1')), coins: 4242 })); store.setItem('cs:settings:v1', '{"fps":0,"sens":2.5}');
    const snap = JSON.stringify([...store._d]);
    new Function(shim)();   // the page's own store script, as shipped
    const warn = console.warn; console.warn = () => {};   // (the copy brings its own three.js: importing a second one in this process makes three say so)
    const P1 = await play(dir, 'play', cfg).finally(() => { console.warn = warn; }), mine = [...store._d.keys()].filter((k) => !JSON.parse(snap).some(([q]) => q === k));
    check('the live game saved under its usual names', ['cs:profile:v1', 'cs:session:v1', 'cs:autoq', 'cs:xb1', 'kysgo_maps_v1', 'bd:name'].every((k) => liveKeys.includes(k)), liveKeys.join(' '));
    check('the preview saved the same things, every key under its own prefix', mine.length >= 6 && mine.every((k) => k.startsWith(T.PREFIX)) && ['cs:profile:v1', 'cs:session:v1', 'cs:autoq', 'cs:xb1', 'kysgo_maps_v1', 'bd:name', 'cs:settings:v1'].every((k) => mine.includes(T.PREFIX + k)), mine.join(' '));
    check('the two sets of keys share nothing, and the live values are byte for byte what they were', mine.every((k) => !liveKeys.includes(k)) && JSON.stringify([...store._d].filter(([k]) => !k.startsWith(T.PREFIX))) === snap);
    check('the preview does not see the live sign-in, coins or story progress', P1.sess === null && P1.coins < 4242 && P1.story === 0 && L1.GM !== P1.GM, `${P1.coins} coins, story ${P1.story}`);
    globalThis.kysgoPreviewStore.setItem('cs:story:v1', JSON.stringify({ unlocked: 3 }));
    check('story progress made in the preview stays there', P1.GM.storyProgress().unlocked === 3 && L1.GM.storyProgress().unlocked === 9);
    { const before = JSON.stringify([...store._d].filter(([k]) => k.startsWith(T.PREFIX))); store.removeItem('cs:session:v1'); await play(ROOT, 'kysgo', cfgLive);
      check('playing the live game afterwards leaves every preview key as it was', JSON.stringify([...store._d].filter(([k]) => k.startsWith(T.PREFIX))) === before); }
    { const S = globalThis.kysgoPreviewStore, n = S.length, names = Array.from({ length: n }, (_, i) => S.key(i));
      check('the store lists only its own keys, without the prefix', n === [...store._d.keys()].filter((k) => k.startsWith(T.PREFIX)).length && n > mine.length && names.includes('cs:story:v1') && !names.some((k) => k.startsWith(T.PREFIX)) && S.key(n) === null);
      const full = await throws(() => S.setItem('big', 'x'.repeat(1600000)));
      check('it refuses to fill the storage the live game shares (1.5 million characters at most)', /full/.test(full) && S.getItem('big') === null && !(await throws(() => S.setItem('ok', 'x'.repeat(1000)))) && S.getItem('ok').length === 1000);
      S.removeItem('ok'); const liveLeft = [...store._d.keys()].filter((k) => !k.startsWith(T.PREFIX)).length; S.clear();
      check('clearing it removes the preview keys only', S.length === 0 && [...store._d.keys()].length === liveLeft && store.getItem('cs:story:v1') !== null); }
    { store.clear(); new Function(shim)(); check('a first visit starts with Show FPS on Detail, in the preview only', store.getItem(T.PREFIX + 'cs:settings:v1') === '{"fps":2}' && store.getItem('cs:settings:v1') === null && /SET_KEY = 'cs:settings:v1'/.test(readFileSync(join(ROOT, 'kysgo/game.js'), 'utf8')));
      store.setItem(T.PREFIX + 'cs:settings:v1', '{"fps":0}'); new Function(shim)(); check('and a later choice is kept', store.getItem(T.PREFIX + 'cs:settings:v1') === '{"fps":0}'); }
    check('no service worker and no app manifest are shipped, and the game skips the install block for a preview', !T.walk(dir).some((f) => /(^|\/)sw\.js$|^play\/manifest\.json$|\.sql$/.test(f)) && cfg.preview && readFileSync(join(dir, 'play/game.js'), 'utf8').includes('if (!smoke && !cfg.preview) {') && !cfgLive.preview);

    // ---- 3. online: its own rooms ----
    { const stub = "const calls = globalThis.__pvRooms || (globalThis.__pvRooms = []); const room = () => ({ makeAction: () => ({ send() {}, onMessage: null }), getPeers: () => ({}), leave() {}, ping: () => Promise.resolve(1), addStream() {} });\nexport const joinNostr = (o, r) => { calls.push(o.appId + ' | ' + r); return room(); }, joinTorrent = (o, r) => { calls.push(o.appId + ' | ' + r); return room(); }, selfId = 'me';\n";
      const rooms = {}; for (const [k, from, c] of [['live', join(ROOT, 'sdk/net.js'), cfgLive], ['preview', join(dir, 'sdk/net.js'), cfg]]) { const d = join(tmp, 'net-' + k); mkdirSync(d); copyFileSync(from, join(d, 'net.js')); writeFileSync(join(d, 'p2p.min.js'), stub);
        globalThis.__pvRooms = []; const N = await import(url(d, 'net.js')); N.session(c.id, { code: 'ABCDE', host: true, name: 'x' }); N.session(c.id, { code: 'ABCDE', strategy: 'torrent' }); N.lobbyBrowser(c.id, () => {}).close(); rooms[k] = globalThis.__pvRooms; }
      delete globalThis.__pvRooms;
      check('the live game joins its rooms as before', rooms.live.length === 3 && rooms.live[0] === 'stumf-games-v1 | stumf-counter-strife/ABCDE' && rooms.live[2] === 'stumf-games-v1 | stumf-counter-strife/lobby', rooms.live.join(' ; '));
      check('with the same invite code the preview lands in other rooms, on another app id, for matches and the lobby list alike', rooms.preview.length === 3 && rooms.preview.every((r) => !rooms.live.includes(r) && r.startsWith(T.APP_PREVIEW + ' | kysgo-preview-' + b.build + '/')) && !rooms.preview.some((r) => r.includes(T.APP_LIVE) || r.includes(cfgLive.id)), rooms.preview.join(' ; ')); }

    // ---- 4. accounts and money ----
    { const { Profile } = await import(url(dir, 'play/backend.js')), W = await import(url(dir, 'play/wallet.js')), TU = await import(url(dir, 'sdk/topup.js'));
      store.clear(); new Function(shim)(); store.setItem('cs:session:v1', JSON.stringify({ access_token: 'LIVE', refresh_token: 'R', user: { id: 'u' } }));
      globalThis.location = { href: 'https://site.invalid/next/play/', hash: '#access_token=a&refresh_token=b&type=signup', pathname: '/next/play/', search: '' };   // even the link a sign-up mail carries
      const P = new Profile(cfg); calls = 0; let refused = 0, tried = 0;
      check('the preview profile is a local one: no account server, not signed in, not admin', !('backend' in cfg) && !('topup' in cfg) && P.cloud === false && P.signedIn === false && P.sess === null && !P.admin);
      for (const f of [() => P.sync(), () => P.signIn('a@b.invalid', 'x'), () => P.signUp('a@b.invalid', 'x', 'n'), () => P.refresh(), () => P.rpc('cs_reward', {}), () => P.req('/rest/v1/cs_listings', null, 'GET'), () => P.market(), () => P.houseBuy(1), () => P.buyListing(1), () => P.listItem('u', 5), () => P.saveWallet({ address: 'x' }), () => P.uploadCard('u', 'blob'), () => P.mintNft('u'),
        () => P.adminFind('x'), () => P.adminGrant('u', 99999, null, 1), () => P.adminCollection(), () => P.adminNftCfg({}), () => P.giftCoins('u', 5), () => P.offerTrade('u', [], 5, [], 0), () => P.publishMap({ name: 'x' }), () => P.mapList('new'), () => P.mapGet(1), () => P.mapPlayed(1), () => P.mapDelete(1), () => P.tourClaim(), () => P.clanCreate('TAG', 'n'), () => P.setUsername('tester'), () => P.friends(), () => P.leaderboard('k'), () => P.poolStatus(), () => P.tourAdd({ win: 1 })]) {
        tried++; let r, err = ''; try { r = await f(); } catch (e) { err = String(e.message || e); } if (err || !r || (Array.isArray(r) && !r.length) || r.error) refused++; }
      delete globalThis.location;
      check(`${tried} server actions (sign-in, market, gifts, trades, wallet, admin grants, maps, clans) each refuse or come back empty, and not one request leaves`, refused === tried && calls === 0 && !P.admin && !P.signedIn, `${refused}/${tried} refused, ${calls} requests`);
      const c0 = P.d.coins; await P.reward('match', 100, 50); await P.openCrate(Object.keys((await import(url(dir, 'play/skins.js'))).CRATE_BY_ID)[0]).catch(() => {});
      check('what still works is local: match coins and cases change the preview profile in this browser only', P.d.coins !== c0 && calls === 0 && JSON.parse(store.getItem(T.PREFIX + 'cs:profile:v1')).coins === P.d.coins && store.getItem('cs:profile:v1') === null);
      const dead = (M) => Object.keys(M).length > 0 && Object.values(M).every((f) => typeof f === 'function' && /switched off in the preview/.test((() => { try { f(); return ''; } catch (e) { return e.message; } })()));
      check('the wallet and the top-up screen are stand-ins (same names as the real modules, none of their code): the wallet refuses, top-up does nothing', dead(W) && Object.values(TU).every((f) => f({}, {}) === null) && Object.keys(await import(url(ROOT, 'kysgo/wallet.js'))).every((k) => k in W) && 'topUp' in TU && !existsSync(join(dir, 'sdk/qrcode.js')) && !/Phantom|Cash App|crypto\.subtle/.test(readFileSync(join(dir, 'sdk/topup.js'), 'utf8') + readFileSync(join(dir, 'play/wallet.js'), 'utf8')));
      const secret = []; (function leaf(v) { if (typeof v === 'string') secret.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(leaf); })([cfgLive.backend, cfgLive.topup]);
      const all = text(dir); check('no value from the live settings\' account or top-up blocks is anywhere in the folder', secret.length >= 4 && secret.filter((s) => s.length >= 6).every((s) => !all.includes(s)) && !all.includes(new URL(cfgLive.backend.url).host));
      check('the page itself allows no https call to another site (multiplayer relays are wss), the live page still does', /connect-src 'self' wss:;/.test(page) && !/connect-src[^;]*https:/.test(page) && /connect-src 'self' wss: https:;/.test(readFileSync(join(ROOT, 'kysgo/index.html'), 'utf8')));
      check('the top-up and install buttons are hidden and still exist in the menu code under those ids', page.includes('#mTop,#hDl{display:none!important}') && /id="mTop"/.test(readFileSync(join(dir, 'play/ui.js'), 'utf8')) && /id="hDl"/.test(readFileSync(join(dir, 'play/ui.js'), 'utf8')));
      check('admin can only come from a signed-in sync, which a preview cannot do', (text(join(ROOT, 'kysgo')).match(/\.admin\s*=(?!=)/g) || []).length === 1 && (await P.sync()) === false && !P.admin); }

    // ---- 5. keys and personal details ----
    { const allow = JSON.parse(readFileSync(join(ROOT, 'tools/preview/allow.json'), 'utf8')).allow, live = [join(ROOT, 'kysgo'), join(ROOT, 'sdk')].map((d) => { const o = join(tmp, 'live-' + d.split(/[\\/]/).pop()); for (const f of T.walk(d)) if (/\.(js|json|html|txt|sql)$/.test(f)) { mkdirSync(dirname(join(o, f)), { recursive: true }); copyFileSync(join(d, f), join(o, f)); } return o; });
      check('the folder holds nothing that looks like a key or personal details, even with nothing to compare against (four read-and-accepted story lines aside)', T.newFindings(dir, [], allow).length === 0 && allow.length === 4, T.newFindings(dir, [], allow).slice(0, 3).join(' | '));
      check('the live tree does hold a public key and an account server (so the scan sees them), the preview holds neither', [...T.scan(live[0]).keys()].some((k) => /^key: sb_/.test(k)) && [...T.scan(live[0]).keys()].some((k) => /^account server: /.test(k)) && ![...T.scan(dir).keys()].some((k) => /^(key|account server|token|private key|email)/.test(k)));
      const d2 = join(tmp, 'leak'); cpSync(dir, d2, { recursive: true }); const at = 'play/data.js', K = (...p) => p.join('');
      const plant = { key: K('sb_', 'secret_', 'A1b2C3d4E5f6G7h8I9j0'), email: K('someone', '@', 'mailbox', '.com'), phone: K('(555) ', '010-', '4477'), token: K('eyJ', 'hbGciOiJIUzI1NiJ9', '.eyJ', 'zdWIiOiIxMjM0NTY3ODkwIn0', '.', 'c2lnbmF0dXJlLXNpZw'), 'account server': K('https://', 'abcdefgh', '.supabase', '.co'), 'street address': K('12 ', 'Example ', 'Blvd'), 'secret value': K('api', 'Key: "', 'q7w8e9r0t1y2u3', '"') };
      writeFileSync(join(d2, at), readFileSync(join(d2, at), 'utf8') + '\n// ' + Object.values(plant).join(' ; ') + '\n');
      const found = T.newFindings(d2, live, allow);
      check('a key, a token, an email, a phone number, an address, a server or a named secret that the live game does not serve stops the build', Object.keys(plant).every((k) => found.some((f) => f.startsWith(k + ': '))) && found.every((f) => f.includes(at)), found.length + ' found');
      writeFileSync(join(d2, 'play/photo.jpg'), Buffer.concat([Buffer.from('ffd8ffe1', 'hex'), Buffer.from('Exif\0\0MM\0*'), Buffer.from([0x88, 0x25, 0, 4, 0, 0, 0, 1])]));
      check('so does a photo that carries a GPS position', T.newFindings(d2, live, allow).some((f) => f.startsWith('photo with a GPS position')));
      check('what the live game already serves is not counted as new', T.newFindings(live[0], live, []).length === 0 && T.newFindings(live[0], [], []).length > 4); }

    // ---- the rules catch a broken folder ----
    { const breakIt = (how) => { const d = join(tmp, 'broken', b.name); rmSync(join(tmp, 'broken'), { recursive: true, force: true }); cpSync(dir, d, { recursive: true }); how(d); return T.verify(d).join(' | '); };
      const edit = (d, f, a, z) => writeFileSync(join(d, f), readFileSync(join(d, f), 'utf8').split(a).join(z));
      check('a direct storage call is caught', /play\/hurt\.js reaches shared browser state/.test(breakIt((d) => writeFileSync(join(d, 'play/hurt.js'), readFileSync(join(d, 'play/hurt.js'), 'utf8') + "\ntry { localStorage.setItem('x', 1); } catch (e) {}\n"))));
      check('a service worker file or a registration outside the switched-off block is caught', /must not ship play\/sw\.js/.test(breakIt((d) => copyFileSync(join(ROOT, 'kysgo/sw.js'), join(d, 'play/sw.js')))) && /outside the block/.test(breakIt((d) => writeFileSync(join(d, 'play/ui.js'), readFileSync(join(d, 'play/ui.js'), 'utf8') + "\nnavigator.serviceWorker.register('x.js');\n"))) && /not behind cfg\.preview/.test(breakIt((d) => edit(d, 'play/game.js', 'if (!smoke && !cfg.preview) {', 'if (!smoke) {'))));
      check('the live settings, room names or app id are caught', /carries more than the preview may/.test(breakIt((d) => writeFileSync(join(d, 'play/config.json'), JSON.stringify({ ...cfg, backend: cfgLive.backend })))) && /id is not the preview room name/.test(breakIt((d) => writeFileSync(join(d, 'play/config.json'), JSON.stringify({ ...cfg, id: cfgLive.id })))) && /live app id/.test(breakIt((d) => edit(d, 'sdk/net.js', T.APP_PREVIEW, T.APP_LIVE))));
      check('the real wallet or top-up module, or a page that may call out, is caught', /wallet\.js is not the refusing stand-in/.test(breakIt((d) => copyFileSync(join(ROOT, 'kysgo/wallet.js'), join(d, 'play/wallet.js')))) && /topup\.js is not the refusing stand-in/.test(breakIt((d) => copyFileSync(join(ROOT, 'sdk/topup.js'), join(d, 'sdk/topup.js')))) && /still allows https/.test(breakIt((d) => edit(d, 'play/index.html', "connect-src 'self' wss:;", "connect-src 'self' wss: https:;"))));
      check('a page without noindex, a missing tag, or a module from outside the folder is caught', /no noindex/.test(breakIt((d) => edit(d, 'index.html', 'noindex,nofollow', 'index,follow'))) && /PREVIEW tag/.test(breakIt((d) => edit(d, 'play/index.html', '<div id="pvTag" aria-hidden="true">PREVIEW</div>', ''))) && /from outside the folder/.test(breakIt((d) => writeFileSync(join(d, 'play/hurt.js'), "import '../../kysgo/game.js';\n" + readFileSync(join(d, 'play/hurt.js'), 'utf8')))));
      check('any file changed after the build is caught', /play\/data\.js differs from build\.json/.test(breakIt((d) => writeFileSync(join(d, 'play/data.js'), readFileSync(join(d, 'play/data.js'), 'utf8') + '\n'))) && /is not in build\.json/.test(breakIt((d) => writeFileSync(join(d, 'play/extra.js'), '// x\n')))); }

    // ---- 6. the tag ----
    check('the page shows a PREVIEW tag with the build id (out of the way of clicks) and says so in the tab title; the live page has neither', page.includes('<div id="pvTag" aria-hidden="true">PREVIEW</div>') && /#pvTag\{position:fixed;[^}]*pointer-events:none\}/.test(page) && page.includes("document.getElementById('pvTag').textContent = 'PREVIEW ' + cfg.preview.build") && page.includes("cfg.title + ' (preview)'") && !/pvTag|preview/i.test(readFileSync(join(ROOT, 'kysgo/index.html'), 'utf8')));
    check('Show FPS still offers Detail in Settings, for everyone (no account or admin needed)', /<select data-k="fps"><option value="0">Off<\/option><option value="1">On<\/option><option value="2">Detail/.test(readFileSync(join(dir, 'play/ui.js'), 'utf8')) && /const fpsM = S\.fps \? /.test(readFileSync(join(dir, 'play/game.js'), 'utf8')) && /detail = S\.fps >= 2/.test(readFileSync(join(dir, 'play/game.js'), 'utf8')));
    globalThis.localStorage = liveStore; globalThis.fetch = liveFetch; delete globalThis.kysgoPreviewStore;

    // ---- the day it goes up: one commit, one folder (a throw-away repository stands in for the site's) ----
    console.log('preview: placing it is one commit that adds one folder');
    { const repo = join(tmp, 'site'), git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(), me = ['-c', 'user.name=sodaro-coder', '-c', 'user.email=owner@site.invalid'];
      mkdirSync(repo); miniSite(repo); execFileSync('git', ['init', '-q', '-b', 'main', repo]); git('add', '-A'); git(...me, 'commit', '-q', '-m', 'the site');
      const built = await T.build({ src: repo, out: join(tmp, 'c') }), nope = async (o) => throws(() => placeFolder({ from: built.dir, repo, log: () => {}, ...o }));
      const tree = () => git('ls-tree', '-r', 'HEAD').split('\n').filter((l) => !l.split('\t')[1].startsWith(built.name + '/')).join('\n'), t0 = tree(), h0 = git('rev-parse', 'HEAD');
      writeFileSync(join(repo, 'stray.txt'), 'x'); const e1 = await nope({}); rmSync(join(repo, 'stray.txt'));
      git('checkout', '-q', '-b', 'other'); const e2 = await nope({}); git('checkout', '-q', 'main'); git('branch', '-q', '-D', 'other');
      check('it refuses a checkout that is not clean or not on the site\'s branch, and leaves it as it was', /not clean/.test(e1) && /not "main"/.test(e2) && !existsSync(join(repo, built.name)) && git('rev-parse', 'HEAD') === h0 && !git('status', '--porcelain'), e1.slice(0, 60) + ' / ' + e2.slice(0, 60));
      writeFileSync(join(repo, 'robots.txt'), `Disallow: /${built.name}/\n`); git('add', 'robots.txt'); git(...me, 'commit', '-q', '-m', 'robots'); const e3 = await nope({}), robots = readFileSync(join(repo, 'robots.txt'), 'utf8'); git('reset', '-q', '--hard', h0);
      check('it refuses when robots.txt (or any file of the site) names the folder, and does not edit robots.txt', /names the preview folder/.test(e3) && robots === `Disallow: /${built.name}/\n` && !existsSync(join(repo, built.name)));
      const e4 = await throws(() => placeFolder({ from: dir, repo, log: () => {} }));
      check('a code-only build can never be placed', /code-only/.test(e4));
      const out = []; const r = await placeFolder({ from: built.dir, repo, log: (s) => out.push(s) }), names = git('show', '--name-status', '--format=', 'HEAD').split('\n');
      check('placing makes exactly one commit, by the owner of the branch, that only adds files inside the folder', git('rev-list', '--count', 'HEAD') === '2' && git('rev-parse', 'HEAD~1') === h0 && names.length === T.walk(built.dir).length && names.every((l) => l.startsWith('A\t' + built.name + '/')) && git('log', '-1', '--format=%an <%ae>') === 'sodaro-coder <owner@site.invalid>' && r.commit === git('rev-parse', 'HEAD'), names.length + ' files');
      check('everything else in the site is byte for byte what it was (no robots.txt made, CNAME and the live game untouched), nothing is left uncommitted, nothing was pushed', tree() === t0 && !existsSync(join(repo, 'robots.txt')) && !git('status', '--porcelain') && !git('remote') && out.some((l) => /NOT pushed/.test(l)) && T.verify(join(repo, built.name)).length === 0);
      check('the commit message says what it is and names no tool or assistant', /^Add a preview build of KYS:GO/.test(git('log', '-1', '--format=%B')) && !/claude|anthropic|\bAI\b|agent|generated|co-authored/i.test(git('log', '-1', '--format=%B')));
      const other = await T.build({ src: repo, out: join(tmp, 'd') });
      check('a second preview folder beside the first is refused', /another preview folder is already there/.test(await throws(() => placeFolder({ from: other.dir, repo, log: () => {} }))) && !existsSync(join(repo, other.name)) && !git('status', '--porcelain'));
      writeFileSync(join(repo, 'kysgo/hurt.js'), readFileSync(join(repo, 'kysgo/hurt.js'), 'utf8') + '\n// later work\n'); git('add', '-A'); git(...me, 'commit', '-q', '-m', 'later work'); const t1 = tree(), h1 = git('rev-parse', 'HEAD');
      const next = await T.build({ src: repo, out: join(tmp, 'e'), name: built.name }); const e5 = await throws(() => placeFolder({ from: next.dir, repo, log: () => {} })); await placeFolder({ from: next.dir, repo, update: true, log: () => {} });
      const ch = git('show', '--name-status', '--format=', 'HEAD').split('\n');
      check('a newer build under the same name replaces it only with --update, again as one commit inside the folder', /already there/.test(e5) && next.build !== built.build && git('rev-parse', 'HEAD~1') === h1 && ch.every((l) => /^[AMD]\t/.test(l) && l.slice(2).startsWith(built.name + '/')) && ch.some((l) => l === 'M\t' + built.name + '/play/hurt.js') && tree() === t1 && T.verify(join(repo, built.name)).length === 0, ch.length + ' files');

      { const repo2 = join(tmp, 'site2'), g2 = (...a) => execFileSync('git', ['-C', repo2, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); mkdirSync(repo2); miniSite(repo2); mkdirSync(join(repo2, 'docs')); copyFileSync(join(repo2, 'index.html'), join(repo2, 'docs/index.html'));
        writeFileSync(join(repo2, 'sw.js'), '// top'); execFileSync('git', ['init', '-q', '-b', 'main', repo2]); g2('add', '-A'); g2(...me, 'commit', '-q', '-m', 'the site');
        const e6 = await throws(() => placeFolder({ from: other.dir, repo: repo2, log: () => {} })); await placeFolder({ from: other.dir, repo: repo2, siteDir: 'docs', note: 'Built from abc1234.', log: () => {} });
        check('a site with a service worker at its top is refused; a site served from docs/ gets the folder there, with the source commit in the message', /service worker at its top/.test(e6) && g2('show', '--name-status', '--format=', 'HEAD').split('\n').every((l) => l.startsWith('A\tdocs/' + other.name + '/')) && !existsSync(join(repo2, other.name)) && /Built from abc1234\./.test(g2('log', '-1', '--format=%B')) && !g2('status', '--porcelain')); }

      // ---- after the push: the check reads the served site (here: this folder over a local port) ----
      const types = { html: 'text/html', js: 'text/javascript', json: 'application/json' };
      const srv = createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = join(repo, p); if (!f.startsWith(repo) || !existsSync(f) || /(^|\/)\.git(\/|$)/.test(p)) { s.writeHead(404); s.end('not found'); return; } s.writeHead(200, { 'content-type': types[p.split('.').pop()] || 'application/octet-stream' }); s.end(readFileSync(f)); });
      await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const site = 'http://127.0.0.1:' + srv.address().port, lines = [];
      try {
        const bad0 = await checkSite({ site, built: next.dir, repo, all: true, wait: 0, log: (s) => lines.push(s) });
        check('the after-push check passes on what was placed: every file as built, no service worker, nothing pointing at it, the live game as in the checkout', bad0 === 0 && lines.filter((l) => /^  ok /.test(l)).length >= 15, lines.filter((l) => /FAIL/.test(l)).join(' | '));
        const badOld = await checkSite({ site, built: built.dir, repo, wait: 0, log: () => {} });
        writeFileSync(join(repo, 'games.json'), readFileSync(join(repo, 'games.json'), 'utf8').replace('"kysgo"', `"${built.name}/play"`)); const l2 = []; const bad1 = await checkSite({ site, built: next.dir, repo, wait: 0, log: (s) => l2.push(s) }); git('checkout', '-q', '--', 'games.json');
        writeFileSync(join(repo, 'kysgo/config.json'), JSON.stringify({ ...cfgLive, backend: undefined })); const l3 = []; const bad2 = await checkSite({ site, built: next.dir, wait: 0, log: (s) => l3.push(s) }); git('checkout', '-q', '--', 'kysgo/config.json');
        check('it fails when another build is served, when the game list links to the folder, or when the live game lost its settings', badOld > 0 && bad1 > 0 && l2.some((l) => /FAIL .*games\.json does not name/.test(l)) && bad2 > 0 && l3.some((l) => /FAIL the live game still has its own settings/.test(l)));
      } finally { await new Promise((ok) => srv.close(ok)); }
    }
  } finally { globalThis.localStorage = liveStore; globalThis.fetch = liveFetch; delete globalThis.kysgoPreviewStore; delete globalThis.location; rmSync(tmp, { recursive: true, force: true }); }
}
