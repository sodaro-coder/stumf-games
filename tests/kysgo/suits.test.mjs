// The costumes left after the last round (worker suits, Dec 31): mascots in padded plush suits, the log as a person in a log costume (the
// old cartoon log kept behind one constant), the two standard agents on person bodies, hair kept under hats, grandma's skirt in seated poses.
import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url), DIR = new URL('models/people/', K);
const meta = (n) => JSON.parse(readFileSync(new URL(n + '.json', DIR), 'utf8')), bin = (n) => { const b = readFileSync(new URL(n + '.bin', DIR)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const posOf = (n, part) => { const m = meta(n), p = m.parts.find((q) => q.name === part); return p ? new Float32Array(bin(n), p.pos, p.n * 3) : null; };
// front-to-back depth of a part between two heights (cm, the body at rest)
const depth = (a, z0, z1) => { let lo = 1e9, hi = -1e9; for (let i = 0; i < a.length; i += 3) if (a[i + 2] > z0 && a[i + 2] < z1 && Math.abs(a[i]) < 8) { lo = Math.min(lo, a[i + 1]); hi = Math.max(hi, a[i + 1]); } return hi - lo; };
export default async function () {
  console.log('suits: padded mascots, the log costume, the standard agents, hair under hats, the skirt');
  const T = await import(new URL('../../tools/people/people.mjs', import.meta.url)), spec = (n) => T.PEOPLE.find((p) => p.name === n);
  const ps = readFileSync(new URL('people.js', K), 'utf8');
  for (const n of ['man_mascot', 'woman_mascot']) {
    const m = meta(n), top = m.parts.find((p) => p.name === 'top'), hood = m.parts.find((p) => p.name === 'hood');
    check(n + ': the suit is plush (fleece pile, a zip down the front), the hood too', top && top.fab === 'plush' && top.pat === 'zip' && hood && hood.fab === 'plush' && m.parts.find((p) => p.name === 'legs').fab === 'plush');
    const zc = [110, 128], dT = depth(posOf(n, 'top'), ...zc), d0 = depth(posOf('man_tee', 'top'), ...zc);
    check(n + ': the suit stands well off the body at the chest (padded): its front-to-back depth there against the gamer\'s tee, cm (measured from the built file)', dT > d0 + 5 && spec(n).wear.some((w) => w.pad), dT.toFixed(1) + ' vs ' + d0.toFixed(1));
  }
  // the log costume
  const S = await import(new URL('skins.js', K)), cs = readFileSync(new URL('chars.js', K), 'utf8'), lg = S.AGENT_BY_ID.a_t_log.look, ml = meta('man_log'), part = (n) => ml.parts.find((p) => p.name === n);
  check('the log is a person in a log costume where people are drawn (man_log: bark tube with its own normal map, a lining, a sawn end), keeping its id and the cartoon log for the weak tiers', S.LOG_COSTUME === true && lg.model === 'log' && lg.person && lg.person.n === 'man_log' && part('log') && part('log').nmap && part('lining') && part('logend') && part('body') && part('top'));
  check('the old cartoon log is kept behind one constant (skins.js LOG_COSTUME): its builder is still there and the costume only replaces it once the body is loaded', /function logBody\(B, hq\)/.test(cs) && /if \(L\.model === 'log' && L\.person && personReady\(/.test(cs) && /\.\.\.\(LOG_COSTUME \? \{ person:/.test(readFileSync(new URL('skins.js', K), 'utf8')));
  const tube = posOf('man_log', 'log'); let zl = 1e9, zh = -1e9, xm = 0; for (let i = 0; i < tube.length; i += 3) { zl = Math.min(zl, tube[i + 2]); zh = Math.max(zh, tube[i + 2]); xm = Math.max(xm, Math.abs(tube[i])); }
  const head = posOf('man_log', 'hair'); let ht = -1e9; for (let i = 2; i < head.length; i += 3) ht = Math.max(ht, head[i]);
  check('the tube runs from the hips to above the head and stands clear of it (measured from the built file: bottom, top, top of the hair, half width, cm)', zh > ht + 3 && zl < 95 && xm > 18 && xm < 30, [zl, zh, ht, xm].map((x) => x.toFixed(1)).join(' '));
  // the two standard agents
  const T0 = S.AGENT_BY_ID.a_t_default.look, C0 = S.AGENT_BY_ID.a_ct_default.look;
  check('the two standard agents keep their ids, team colours and hats, and wear the masked operator body in those colours (camouflage on shirt and trousers; the CT carrier and helmet dark)', T0.plain && C0.plain && T0.person.n === 'man_op' && C0.person.n === 'man_op' && T0.person.tint.top === T0.body && C0.person.tint.top === C0.body && T0.person.tint.legs === T0.legs && C0.person.tint.legs === C0.legs && T0.hat === 'balaclava' && C0.hat === 'helmet' && T0.person.pattern.top === 'camo' && C0.gear === 'black');
  check('the scanned operator model is drawn only until the person body has loaded (and on tiers without people)', /MD = isHuman\(L\) && L\.plain && hq && !\(L\.person && personReady\(/.test(cs));
  // hair under a cap
  check('hair inside a cap\'s crown is not drawn (people.js discards it above the band capParts draws, in the hat frame from the head bone at rest; every body with a cap, any cap look)', /if \(hr < 0\.2 && hq\.y > pHat2\.x - pHat2\.y \* pow\(/.test(ps) && /return t === 'cap' \? \[0\.2435, 0\.032, \(f\[0\] \+ f\[1\]\) \/ 2/.test(cs) && /YF = 0\.2435, DB = 0\.032/.test(cs) && /hatClip: hc/.test(cs));
  // knife blades: polished steel (metalness 1) shows only what it reflects. The game gives every place a built knife is drawn a reflection map: your own view
  // (vmScene, beside the map's), the item pictures (the studio's); in other hands it is the real Ka-Bar (coated blade). The check rig's studio has none (black there only)
  const gs = readFileSync(new URL('game.js', K), 'utf8'), th = readFileSync(new URL('thumbs.js', K), 'utf8'), ms = readFileSync(new URL('models.js', K), 'utf8');
  check('knives: every scene that draws a built knife has a reflection map (the view model\'s with the map\'s, the thumbnails\' studio); third person shows the real Ka-Bar', /scene\.environment = envRT\.texture; vmScene\.environment = envRT\.texture;/.test(gs) && /sc\.environment = env\.texture/.test(th) && /cat === 'knife' \? makeKnife\(null, null, undefined, undefined, false\)/.test(ms) && /if \(kb\) realGun\(g, 'kabar', 'knife'/.test(ms));
  check('plush cloth: matte, a wide soft sheen, a short pile; patterns combine (the hot dog\'s mustard over the zip)', /plush: \{ rough: 1, weave: 'nap'/.test(ps) && /patCode = \(p\)/.test(ps) && /zip: 'if \(vRest\.y > 2\.0\)/.test(ps));
}
